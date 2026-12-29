// 새 문단의 제안은 다른 대화의 제안과 서로 갈음하지 않는다 (12/27 사용자 결정, agentSuggest.ts replaces)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentWrite, AgentEditStore, readTarget, type EditTarget, type TargetIo } from './agentEdits.js'
import { addsOnly, decideSuggestion, listSuggestions, replaces } from './agentSuggest.js'
import { writtenText } from './mcpConceptEdit.js'

const target: EditTarget = { kind: 'concept', id: 'draft' }

describe('같은 문단 뒤에 온 새 문단의 제안', () => {
  let dir: string, io: TargetIo, store: AgentEditStore
  const file = () => path.join(dir, 'concepts/draft.md')
  /** 잠긴 노트에 쓴다: 모든 고침이 제안으로 남는다 */
  const write = (chat: string | undefined, next: string) =>
    agentWrite(io, store, { target, baseHash: readTarget(io, target, true, true).hash, edits: [{ old: 'Last.', new: next }], agent: 'claude', ...(chat && { chat }) })
  const left = () => listSuggestions(store).map((s) => s.after)
  const unlock = () => fs.writeFileSync(file(), fs.readFileSync(file(), 'utf8').replace('locked: true\n', ''))

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-add-'))
    fs.mkdirSync(path.join(dir, 'concepts'))
    fs.writeFileSync(file(), '---\ntitle: Draft\nlocked: true\n---\n# Draft\n\nLast.\n')
    io = { lib: dir, wbOf: () => { throw new Error('개념노트는 연구 저장소를 쓰지 않는다') } }
    store = new AgentEditStore(path.join(dir, 'edits.json'))
  })
  afterEach(() => { vi.useRealTimers(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('다른 대화의 것은 둘 다 남고, 차례로 승인하면 두 문단이 모두 들어간다. 같은 순간에 와도 id가 다르다', () => {
    vi.useFakeTimers({ now: new Date('2026-12-27T00:00:00Z') })
    write('c1', 'Last.\n\nFrom one.')
    expect(write('c2', 'Last.\n\nFrom two.')).toMatchObject({ suggested: 1 })
    expect(left()).toEqual(['Last.\n\nFrom one.', 'Last.\n\nFrom two.'])
    const ids = listSuggestions(store).map((s) => s.id)
    expect(new Set(ids).size).toBe(2)
    unlock()
    for (const id of ids) decideSuggestion(io, store, id, true)
    // 개념노트에서는 승인한 차례와 관계없이 온 차례대로 놓인다 (12/28, conceptParts.test.ts)
    expect(fs.readFileSync(file(), 'utf8')).toContain('# Draft\n\nLast.\n\nFrom one.\n\nFrom two.\n')
    expect(left()).toEqual([])
  })

  it('다른 대화가 앞 문단을 고치자고 해도 새 문단의 제안이 남는다. 차례가 거꾸로여도 같다', () => {
    write('c1', 'Last.\n\nFrom one.')
    write('c2', 'Last, rewritten.')
    write('c3', 'Last.\n\nFrom three.')
    expect(left()).toEqual(['Last.\n\nFrom one.', 'Last, rewritten.', 'Last.\n\nFrom three.'])
  })

  it('같은 대화가 같은 이름으로 다시 보내면 같은 카드에서 갈음하고 그 수를 알린다. 다른 대화의 것은 그대로다', () => {
    write('c1', 'Last.\n\n**Bound.** First.')
    write('c2', 'Last.\n\n**Bound.** Other.')
    const id = listSuggestions(store).find((s) => s.chat === 'c1')!.id
    const r = write('c1', 'Last.\n\n**Bound.** Second.')
    expect(r).toMatchObject({ suggested: 1, replaced: 1 })
    expect(writtenText(r)).toContain('This replaced 1 new-paragraph suggestion(s)')
    expect(left().sort()).toEqual(['Last.\n\n**Bound.** Other.', 'Last.\n\n**Bound.** Second.'])
    expect(listSuggestions(store).find((s) => s.chat === 'c1')!.id).toBe(id)
  })

  it('연구노트에서는 같은 대화가 같은 자리에 다시 보낸 새 문단이 앞의 것을 갈음한다', () => {
    const add = (chat: string | undefined, text: string) => ({ before: 'Last.', after: `Last.\n\n${text}`, ...(chat && { chat }) })
    expect(replaces(add('c1', 'B'), add('c1', 'A'))).toBe(true)
    expect(replaces(add('c2', 'B'), add('c1', 'A'))).toBe(false)
    expect(replaces(add(undefined, 'B'), add(undefined, 'A'))).toBe(false)
  })

  it('있던 문단을 고치는 제안끼리는 다른 대화의 것도 나중 것이 갈음하고, 갈음한 수는 알리지 않는다', () => {
    write('c1', 'Last, one.')
    const r = write('c2', 'Last, two.')
    expect(r.replaced).toBeUndefined()
    expect(writtenText(r)).not.toContain('This replaced')
    expect(left()).toEqual(['Last, two.'])
  })

  it('대화를 모르는 제안은 글까지 같을 때만 갈음한다', () => {
    write(undefined, 'Last.\n\nA.')
    write(undefined, 'Last.\n\nA.')
    expect(left()).toEqual(['Last.\n\nA.'])
    write(undefined, 'Last.\n\nB.')
    expect(left()).toEqual(['Last.\n\nA.', 'Last.\n\nB.'])
  })

  it('새 문단만 넣는 제안을 가린다: 같은 문단에 글을 잇거나 있던 글을 고친 것은 아니다', () => {
    const adds = (after: string) => addsOnly({ before: 'Last.', after })
    expect(['Last.\n\nNew.', 'New.\n\nLast.', 'Last.\r\n\r\nNew.'].map(adds)).toEqual([true, true, true])
    expect(['Last. More.', 'Last.\nMore.', 'Changed.\n\nNew.', '', 'At Last.'].map(adds)).toEqual([false, false, false, false, false])
  })
})
