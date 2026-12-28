// 수정 검토의 묶음과 사용자의 수정 (12/23): 에이전트가 새로 넣은 문단을 사용자가 다시 고쳐도 그 문단은 넣은 차례의 묶음에 남는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { agentWrite, AgentEditStore, decideBundle, listEdits, readTarget, reviewOf, type EditTarget, type TargetIo } from './agentEdits.js'

const target: EditTarget = { kind: 'concept', id: 'draft' }
const KEY = 'concept:draft'
const T1 = '2026-12-23T01:00:00.000Z', T2 = '2026-12-23T02:00:00.000Z'

describe('사용자가 다시 고친 문단의 묶음', () => {
  let dir: string, io: TargetIo, store: AgentEditStore
  const file = () => path.join(dir, 'concepts/draft.md')
  const write = (old: string, next: string, from: { chat?: string; turn?: string } = {}) =>
    // approved: 개념노트의 새 문단도 바로 써서 묶음을 만든다 (에이전트의 요청이면 제안으로 남는다, conceptParts.test.ts)
    expect(agentWrite(io, store, { approved: true, target, baseHash: readTarget(io, target).hash, edits: [{ old, new: next }], agent: 'claude', ...from }).ok).toBe(true)
  const byUser = (old: string, next: string) => fs.writeFileSync(file(), fs.readFileSync(file(), 'utf8').replace(old, next))
  const view = () => reviewOf(io, store, KEY)!
  /** 묶음마다 [종류, 대화, 지금 글들] */
  const shape = () => { const v = view(); return v.bundles.map((b) => [b.kind, b.chat, b.hunks.map((id) => v.hunks.find((h) => h.id === id)!.current)]) }
  const revertFirst = () => { const v = view(); return decideBundle(io, store, { key: KEY, hash: v.hash, bundle: v.bundles[0]!.id, action: 'revert' }) }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-bundles-user-'))
    fs.mkdirSync(path.join(dir, 'concepts'))
    fs.writeFileSync(file(), `---\n${YAML.stringify({ title: 'Draft' })}---\n# Draft\n\nA.\n\nB.\n\nC.\n\nD.\n`)
    io = { lib: dir, wbOf: () => { throw new Error('개념노트는 연구 저장소를 쓰지 않는다') } }
    store = new AgentEditStore(path.join(dir, 'edits.json'))
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('새 문단을 다시 고치면 뒤에 다른 차례가 있어도 제 묶음에 남고, 되돌릴 때 남은 수로 센다', () => {
    write('A.', 'A.\n\nNew.', { chat: 'c1', turn: T1 })
    write('D.', 'D1.')
    byUser('New.', 'Mine now.')
    expect(shape()).toEqual([['chat', 'c1', ['Mine now.']], ['outside', undefined, ['D1.']]])
    // 여러 번 이어 고쳐도 따라간다
    byUser('Mine now.', 'Rewritten again.')
    expect(shape()).toEqual([['chat', 'c1', ['Rewritten again.']], ['outside', undefined, ['D1.']]])
    expect(revertFirst().kept).toBe(1)
    expect(fs.readFileSync(file(), 'utf8')).toContain('Rewritten again.')
  })

  it('다시 고친 뒤에 다른 대화가 같은 노트를 고쳐도 옮겨 가지 않는다', () => {
    write('A.', 'A.\n\nNew.', { chat: 'c1', turn: T1 })
    byUser('New.', 'Mine now.')
    write('D.', 'D2.', { chat: 'c2', turn: T2 })
    expect(shape()).toEqual([['chat', 'c1', ['Mine now.']], ['chat', 'c2', ['D2.']]])
  })

  it('새 문단을 둘로 나누면 둘 다 제 묶음에 남는다', () => {
    write('A.', 'A.\n\nFirst part of it. Second part of it.', { chat: 'c1', turn: T1 })
    write('D.', 'D1.')
    byUser('First part of it. Second part of it.', 'First part of it, mine.\n\nSecond part of it.')
    expect(shape()).toEqual([['chat', 'c1', ['First part of it, mine.', 'Second part of it.']], ['outside', undefined, ['D1.']]])
    expect(revertFirst().kept).toBe(2)
  })

  it('기록을 고치지 않고 세는 목록도 같은 묶음 수를 보인다', () => {
    write('A.', 'A.\n\nNew.', { chat: 'c1', turn: T1 })
    write('D.', 'D1.')
    byUser('New.', 'Mine now.')
    const before = fs.readFileSync(path.join(dir, 'edits.json'), 'utf8')
    expect(listEdits(io, store, 'library', true).reviews).toMatchObject([{ changes: 2, bundles: 2 }])
    expect(fs.readFileSync(path.join(dir, 'edits.json'), 'utf8')).toBe(before)
  })
})
