// 수정 검토의 묶음 (12/23): 대화의 한 차례가 고친 곳을 한 묶음으로 나누고, 한 번에 승인하거나 되돌린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { splitInfo } from '@rw/core/contract/conceptInfo'
import { agentWrite, AgentEditStore, decideBundle, listEdits, readTarget, reviewOf, type EditTarget, type TargetIo } from './agentEdits.js'

const target: EditTarget = { kind: 'concept', id: 'draft' }
const KEY = 'concept:draft'
const T1 = '2026-12-23T01:00:00.000Z', T2 = '2026-12-23T02:00:00.000Z'

describe('수정 검토의 묶음', () => {
  let dir: string, io: TargetIo, store: AgentEditStore
  const file = () => path.join(dir, 'concepts/draft.md')
  const text = () => splitInfo(readTarget(io, target).text).body.trim()
  /** 에이전트가 문단 하나를 고친다 */
  const write = (old: string, next: string, from: { chat?: string; turn?: string } = {}, summary?: string) => {
    // approved: 개념노트의 새 문단도 바로 써서 묶음을 만든다 (에이전트의 요청이면 제안으로 남는다, conceptParts.test.ts)
    const r = agentWrite(io, store, { approved: true, target, baseHash: readTarget(io, target).hash, edits: [{ old, new: next }], agent: 'claude', ...from, ...(summary && { summary }) })
    expect(r.ok).toBe(true)
  }
  /** 사용자가 파일을 직접 고친다 */
  const byUser = (old: string, next: string) => fs.writeFileSync(file(), fs.readFileSync(file(), 'utf8').replace(old, next))
  const view = () => reviewOf(io, store, KEY)!
  /** 묶음마다 [종류, 차례, 지금 글들] */
  const shape = () => { const v = view(); return v.bundles.map((b) => [b.kind, b.at, b.hunks.map((id) => v.hunks.find((h) => h.id === id)!.current)]) }
  const decide = (n: number, action: 'accept' | 'revert') => { const v = view(); return decideBundle(io, store, { key: KEY, hash: v.hash, bundle: v.bundles[n]!.id, action }) }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-bundles-'))
    fs.mkdirSync(path.join(dir, 'concepts'))
    fs.writeFileSync(file(), `---\n${YAML.stringify({ title: 'Draft' })}---\n# Draft\n\nA.\n\nB.\n\nC.\n\nD.\n`)
    io = { lib: dir, wbOf: () => { throw new Error('개념노트는 연구 저장소를 쓰지 않는다') } }
    store = new AgentEditStore(path.join(dir, 'edits.json'))
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('한 차례에 여러 번 고쳐도 묶음은 하나이고, 차례가 다르면 나뉜다', () => {
    write('A.', 'A1.', { chat: 'c1', turn: T1 }, 'first')
    write('B.', 'B1.', { chat: 'c1', turn: T1 }, 'second')
    write('A1.', 'A2.', { chat: 'c1', turn: T1 })
    write('D.', 'D1.', { chat: 'c1', turn: T2 }, 'later')
    expect(shape()).toEqual([['chat', T1, ['A2.', 'B1.']], ['chat', T2, ['D1.']]])
    expect(view().bundles.map((b) => [b.chat, b.notes])).toEqual([['c1', ['first', 'second']], ['c1', ['later']]])
    expect(listEdits(io, store, 'library').reviews).toMatchObject([{ changes: 3, bundles: 2 }])
  })

  it('여러 차례가 고친 문단은 마지막으로 고친 차례의 묶음에만 나온다', () => {
    write('A.', 'A1.', { chat: 'c1', turn: T1 })
    write('B.', 'B1.', { chat: 'c1', turn: T1 })
    write('A1.', 'A2.', { chat: 'c2', turn: T2 })
    expect(shape()).toEqual([['chat', T1, ['B1.']], ['chat', T2, ['A2.']]])
  })

  it('지운 문단과 새 문단도 그 차례에 든다', () => {
    write('B.\n\n', '', { chat: 'c1', turn: T1 })
    write('D.', 'D.\n\nE.', { chat: 'c1', turn: T2 })
    expect(shape()).toEqual([['chat', T1, ['']], ['chat', T2, ['E.']]])
  })

  it('승인하면 그 묶음만 끝나고 파일은 그대로다', () => {
    write('A.', 'A1.', { chat: 'c1', turn: T1 })
    write('B.', 'B1.', { chat: 'c1', turn: T1 })
    write('D.', 'D1.', { chat: 'c1', turn: T2 })
    const before = fs.readFileSync(file(), 'utf8')
    expect(decide(0, 'accept').kept).toBe(0)
    expect(fs.readFileSync(file(), 'utf8')).toBe(before)
    expect(shape()).toEqual([['chat', T2, ['D1.']]])
    expect(decide(0, 'accept').review).toBeNull()
    expect(listEdits(io, store, 'library').reviews).toEqual([])
  })

  it('되돌리면 그 묶음의 곳만 수정 전 글로 돌아간다 (새 문단 · 지운 문단도)', () => {
    write('A.', 'A1.\n\nNew.', { chat: 'c1', turn: T1 })
    write('B.\n\n', '', { chat: 'c1', turn: T1 })
    write('D.', 'D1.', { chat: 'c1', turn: T2 })
    expect(decide(0, 'revert').kept).toBe(0)
    expect(text()).toBe('# Draft\n\nA.\n\nB.\n\nC.\n\nD1.')
    expect(shape()).toEqual([['chat', T2, ['D1.']]])
  })

  it('사용자가 다시 고친 문단은 되돌리지 않고 남기며 그 수를 알린다', () => {
    write('A.', 'A1.', { chat: 'c1', turn: T1 })
    write('B.', 'B1.', { chat: 'c1', turn: T1 })
    byUser('B1.', 'B1, mine.')
    const r = decide(0, 'revert')
    expect(r.kept).toBe(1)
    expect(text()).toBe('# Draft\n\nA.\n\nB1, mine.\n\nC.\n\nD.')
    expect(shape()).toEqual([['chat', T1, ['B1, mine.']]])
  })

  it('앱 밖 에이전트의 고침은 한 묶음이다', () => {
    write('A.', 'A1.')
    write('B.', 'B1.')
    expect(view().bundles).toMatchObject([{ kind: 'outside', hunks: [expect.any(String), expect.any(String)] }])
  })

  it('차례 기록이 없는 예전 고침은 「이전 수정」 한 묶음이고, 그 뒤의 고침은 따로 묶인다', () => {
    write('A.', 'A1.', {}, 'old')
    write('B.', 'B1.')
    store.update((d) => { for (const p of d.pending) { delete p.turns; delete p.tracked } })
    expect(view().bundles).toMatchObject([{ kind: 'before', notes: ['old'], at: view().since }])
    write('D.', 'D1.', { chat: 'c1', turn: T2 }, 'new')
    expect(view().bundles.map((b) => [b.kind, b.notes, b.hunks.length])).toEqual([['before', ['old'], 2], ['chat', ['new'], 1]])
    decide(0, 'revert')
    expect(text()).toBe('# Draft\n\nA.\n\nB.\n\nC.\n\nD1.')
  })

  it('노트가 바뀌었거나 묶음이 이미 끝났으면 거절한다', () => {
    write('A.', 'A1.', { chat: 'c1', turn: T1 })
    write('D.', 'D1.', { chat: 'c1', turn: T2 })
    const v = view()
    const ask = (hash: string, bundle: string) => () => decideBundle(io, store, { key: KEY, hash, bundle, action: 'accept' })
    expect(ask('stale', v.bundles[0]!.id)).toThrow(/바뀌/)
    ask(v.hash, v.bundles[0]!.id)()
    expect(ask(v.hash, v.bundles[0]!.id)).toThrow(/묶음이 더는 없습니다/)
  })
})
