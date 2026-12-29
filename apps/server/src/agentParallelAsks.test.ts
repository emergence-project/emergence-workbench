// 한 차례에 허락 카드가 둘 이상 열릴 때 (안정성 검토 #16): 하나만 답하면 대화는 아직 답을 기다린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type RunEvent, type RunInput, type ToolDecision } from './agentChats.js'
import { sampleAppWork } from './appWorktree.js'

const dirs: string[] = []
const made: AgentChats[] = []
afterEach(async () => {
  for (const c of made.splice(0)) c.stopAll()
  await new Promise((ok) => setTimeout(ok, 50))
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-asks-')); dirs.push(d); return d }
const QUESTION = { questions: [{ question: 'Which?', header: 'Pick', options: [{ label: 'A', description: '' }, { label: 'B', description: '' }], multiSelect: false }] }

describe('함께 열린 허락 카드', () => {
  it('하나를 답해도 남은 카드가 있으면 「기다림」이고, 모두 답해야 다시 일한다', async () => {
    const dir = temp()
    let finish = () => {}
    const got: ToolDecision[] = []
    async function* runner(input: RunInput): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's1' }
      await Promise.all([
        input.canUseTool('Bash', { command: 'python a.py' }).then((d) => got.push(d)),
        input.canUseTool('Bash', { command: 'python b.py' }).then((d) => got.push(d)),
        input.canUseTool('AskUserQuestion', QUESTION).then((d) => got.push(d)),
      ])
      await new Promise<void>((ok) => { finish = ok })
      yield { type: 'result', ok: true }
    }
    const chats = new AgentChats({ dir, runner, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    made.push(chats)
    const id = chats.create({ rid: 'p', text: 'go' }).id
    const open = () => chats.get(id).items.flatMap((i) => (i.kind === 'ask' && !i.answer ? [i] : []))
    await vi.waitFor(() => expect(open()).toHaveLength(3))
    for (const left of [2, 1, 0]) {
      const card = open()[0]!
      if (card.questions) chats.answer(id, card.id, 'allow', { answers: { 'Which?': 'A' }, pressed: true })
      else chats.answer(id, card.id, 'allow')
      await vi.waitFor(() => expect(got).toHaveLength(3 - left))
      expect(open()).toHaveLength(left)
      expect(chats.get(id).state).toBe(left ? 'waiting' : 'running')
    }
    finish()
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  })

  it('합치려고 PR을 읽는 동안 사용자가 멈추면 허락하지 않는다', async () => {
    const dir = temp()
    let read = () => {}
    const reading = new Promise<void>((ok) => { read = ok })
    const got: ToolDecision[] = []
    let asked = false
    async function* runner(input: RunInput): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's1' }
      asked = true
      got.push(await input.canUseTool('mcp__workbench__app_merge', {}))
    }
    const app = { ...sampleAppWork(path.join(dir, 'wt')), async risk() { await reading; return undefined } }
    const chats = new AgentChats({ dir: path.join(dir, 'chats'), runner, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, app })
    made.push(chats)
    const id = chats.create({ rid: '_app', text: 'merge', scope: { kind: 'app' } }).id
    await vi.waitFor(() => expect(asked).toBe(true))
    chats.stop(id, 'user')
    read()
    await vi.waitFor(() => expect(got).toHaveLength(1))
    expect(got[0]).toMatchObject({ allow: false })
  })
})
