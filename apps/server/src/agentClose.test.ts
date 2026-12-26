// 앱이 스스로 닫힐 때(app.close → stopAll): 돌던 대화는 다시 켜면 이어 가고, 쉬던 대화는 쉬던 그대로다 (안정성 검토 #10)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type RunEvent, type RunInput } from './agentChats.js'

const dirs: string[] = []
const made: AgentChats[] = []
afterEach(async () => {
  for (const c of made.splice(0)) c.stopAll()
  await new Promise((ok) => setTimeout(ok, 50))
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

/** 'work' = 멈출 때까지 도는 차례, 'done' = 끝나고 열려 있는 에이전트. 멈출 수 있는 에이전트는 interrupt를 준다 */
const runner = (interrupt?: () => Promise<boolean>) => async function* (input: RunInput): AsyncIterable<RunEvent> {
  if (interrupt) input.control?.({ interrupt })
  yield { type: 'session', id: `s-${input.prompt.slice(0, 4)}` }
  const aborted = new Promise<void>((ok) => input.signal.addEventListener('abort', () => ok(), { once: true }))
  if (input.prompt.startsWith('work')) {
    yield { type: 'tool', tool: 'Bash', input: { command: 'python long.py' }, id: 't1' }
    await aborted
    throw new Error('aborted')
  }
  yield { type: 'result', ok: true }
  await aborted
}
function open(dir: string, interrupt?: () => Promise<boolean>): AgentChats {
  const c = new AgentChats({ dir, runner: runner(interrupt), limit: 5, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  made.push(c)
  return c
}
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-close-')); dirs.push(d); return d }
const close = async (chats: AgentChats) => { chats.stopAll(); await vi.waitFor(() => expect(chats.work().chats).toEqual([])); await new Promise((ok) => setTimeout(ok, 20)) }

describe('앱이 스스로 닫힐 때', () => {
  it('돌던 대화는 다시 켜면 저절로 이어 가고, 끊긴 명령을 알린다. 쉬던 대화는 멈춤이 되지 않는다', async () => {
    const dir = temp()
    const first = open(dir)
    const work = first.create({ rid: 'p', text: 'work please' }).id, done = first.create({ rid: 'p', text: 'done please' }).id
    await vi.waitFor(() => { expect(first.get(work).items.some((i) => i.kind === 'step')).toBe(true); expect(first.get(done).state).toBe('idle') })
    await close(first)
    const again = open(dir)
    expect(again.get(done).state).toBe('idle')
    expect(again.get(work).items.some((i) => i.kind === 'interrupted')).toBe(true)
    expect(again.resumeRestarted()).toBe(1)
    expect(again.get(work).state).toBe('running')
  })
  it('사용자가 멈추는 중이던 대화는 닫혀도 멈춤이다: 다시 켜도 이어 가지 않는다', async () => {
    for (const interrupt of [undefined, () => new Promise<boolean>(() => undefined)]) {
      const dir = temp()
      const first = open(dir, interrupt)
      const id = first.create({ rid: 'p', text: 'work please' }).id
      await vi.waitFor(() => expect(first.get(id).items.some((i) => i.kind === 'step')).toBe(true))
      first.stop(id, 'user')
      await close(first)
      const again = open(dir)
      expect(again.resumeRestarted()).toBe(0)
      expect(again.stoppedByUser(id)).toBe(true)
    }
  })
})
