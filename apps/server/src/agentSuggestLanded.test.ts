// 다시 쓰는 사이 승인한 새 문단: 뒤에 온 새 글은 넣은 문단의 고침이 된다 (12/28). 대화를 거치는 전체 길은 agentSuggestChat.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agentWrite, AgentEditStore, readTarget, type TargetIo } from './agentEdits.js'
import type { Suggestion } from './agentSuggest.js'
import { landedOf, onLanded, type Landed } from './agentSuggestLanded.js'
import { ReviseState } from './agentSuggestRevise.js'

const sug = (before: string, after: string, more: Partial<Suggestion> = {}): Suggestion => ({ id: 's1', key: 'k', target: { kind: 'note', rid: 'p', file: 'n.md' }, title: 'T', before, after, at: '', ...more })
const was = (more: Partial<Landed> = {}): Landed => ({ key: 'k', chat: 'c', before: '## A', text: 'The gap is open. Extra.', ...more })
const TEXT = '## A\n\nThe gap is open. Extra.\n\nLast.\n'
const run = (edits: { old: string; new: string; small?: boolean }[], l = was(), text = TEXT) => onLanded(text, edits, new Map([['s1', l]]))

describe('승인해 넣은 글', () => {
  it('새 문단을 넣는 제안이면 넣은 부분만 기억하고, 고쳐 승인했으면 고친 글이다', () => {
    const s = sug('## A', '## A\n\nNew.')
    expect(landedOf(s, s, s.after, 'c')).toEqual({ key: 'k', chat: 'c', before: '## A', text: 'New.' })
    expect(landedOf(s, s, '## A\n\nMine.\n', 'c')?.text).toBe('Mine.')
    const front = sug('Last.', 'New.\n\nLast.')
    expect(landedOf(front, front, front.after, 'c')?.text).toBe('New.')
    const blank = sug('', 'New.')
    expect(landedOf(blank, blank, blank.after, 'c')?.text).toBe('New.')
  })
  it('있던 문단을 고치거나 지우는 제안은 기억하지 않는다', () => {
    for (const s of [sug('Old.', 'Old, sharper.'), sug('Old.', '')]) expect(landedOf(s, s, s.after, 'c')).toBeUndefined()
  })
})

describe('뒤에 온 새 글', () => {
  it('같은 자리에 온 새 글은 넣은 문단의 고침이 되고, 작은 고침이어도 제안으로 남는다', () => {
    expect(run([{ old: '## A', new: '## A\n\nThe gap is open.', small: true }])).toEqual({ edits: [{ old: 'The gap is open. Extra.', new: 'The gap is open.', hold: true }], used: ['s1'] })
  })
  it('통째로 다시 쓴 글도 같은 자리면 한 번은 고침으로 보고, 그 뒤의 다른 새 글은 그대로 둔다', () => {
    const other = [{ old: '## A', new: '## A\n\nWholly different words here' }]
    expect(run(other).used).toEqual(['s1'])
    expect(run(other, was({ used: true }))).toEqual({ edits: other, used: [] })
  })
  it('붙을 자리가 옮겨 갔어도 닮은 글이면 고침으로 본다', () => {
    expect(run([{ old: 'Last.', new: 'Last.\n\nThe gap is open.' }]).edits[0]).toMatchObject({ old: 'The gap is open. Extra.', new: 'The gap is open.' })
    expect(run([{ old: 'Last.', new: 'Last.\n\nSomething else entirely' }]).used).toEqual([])
  })
  it('넣은 글을 이미 직접 고치는 쓰기, 그사이 바뀌었거나 여러 곳에 있는 글은 건드리지 않는다', () => {
    const direct = [{ old: 'The gap is open. Extra.', new: 'The gap is open.' }], again = [{ old: '## A', new: '## A\n\nThe gap is open.' }]
    expect(run(direct)).toEqual({ edits: direct, used: [] })
    expect(run(again, was(), '## A\n\nMine now.\n').used).toEqual([])
    expect(run(again, was(), `${TEXT}\nThe gap is open. Extra.\n`).used).toEqual([])
  })
})

describe('파일', () => {
  let tmp: string
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-landed-')) })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('확인하지 않은 개념노트에서도 바로 쓰지 않고, 바뀐 문단만 제안이 된다', () => {
    const md = '---\ntitle: Gap\n---\n## Definition\n\nThe gap is open. Extra.\n\n$$\nx\n$$\n\n## Examples\n'
    fs.mkdirSync(path.join(tmp, 'concepts'))
    fs.writeFileSync(path.join(tmp, 'concepts/gap.md'), md)
    const io: TargetIo = { lib: tmp, wbOf: () => { throw new Error('no project') } }, store = new AgentEditStore(path.join(tmp, 'edits.json'))
    const target = { kind: 'concept' as const, id: 'gap' }, st = readTarget(io, target)
    const l = was({ before: '## Definition', text: 'The gap is open. Extra.\n\n$$\nx\n$$' })
    const { edits } = onLanded(st.text, [{ old: '## Definition', new: '## Definition\n\nThe gap is open.\n\n$$\nx\n$$' }], new Map([['s1', l]]))
    expect(agentWrite(io, store, { target, baseHash: st.hash, edits, chat: 'c' })).toMatchObject({ changes: 0, suggested: 1 })
    expect(fs.readFileSync(path.join(tmp, 'concepts/gap.md'), 'utf8')).toBe(md)
    expect(store.read().suggestions).toMatchObject([{ before: 'The gap is open. Extra.', after: 'The gap is open.' }])
  })

  it('앱을 다시 켜도 기억하고, 지우면 파일도 없어진다', () => {
    const file = path.join(tmp, 'revise.json'), first = new ReviseState(file)
    first.landed.set('s1', was())
    const next = new ReviseState(file, new Set())
    expect([...next.landed]).toEqual([['s1', was()]])
    next.landed.delete('s1')
    expect(fs.existsSync(file)).toBe(false)
  })
})
