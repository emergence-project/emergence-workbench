// 앱이 스스로 닫힐 때(app.close → stopAll): 돌던 대화는 다시 켜면 이어 가고, 쉬던 대화는 쉬던 그대로다 (안정성 검토 #10)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type RunEvent, type RunInput, type ToolDecision } from './agentChats.js'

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
function open(dir: string, interrupt?: () => Promise<boolean>, run: (i: RunInput) => AsyncIterable<RunEvent> = runner(interrupt)): AgentChats {
  const c = new AgentChats({ dir, runner: run, limit: 5, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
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
  it('사용자가 멈춘 것은 바로 파일에 남는다: 마무리되기 전에 앱이 꺼져도 다시 켤 때 이어 가지 않는다', async () => {
    const never = () => new Promise<never>(() => undefined)
    // 멈추는 신호도 닫는 신호도 듣지 않는 에이전트. 끊는 부름이 있는 것과 없는 것
    for (const stoppable of [true, false]) {
      const dir = temp()
      const deaf = async function* (input: RunInput): AsyncIterable<RunEvent> {
        if (stoppable) input.control?.({ interrupt: never })
        yield { type: 'session', id: 's1' }
        yield { type: 'tool', tool: 'Bash', input: { command: 'python long.py' }, id: 't1' }
        await never()
      }
      const first = open(dir, undefined, deaf)
      const id = first.create({ rid: 'p', text: 'work' }).id
      await vi.waitFor(() => expect(first.get(id).items.some((i) => i.kind === 'step')).toBe(true))
      first.stop(id, 'user')
      first.stopAll()
      const again = open(dir, undefined, deaf) // 기다리지 않고 바로 다시 켠다
      expect(again.resumeRestarted()).toBe(0)
      expect(again.stoppedByUser(id)).toBe(true)
    }
  })
  it('스스로 닫힌 뒤 이어 간 것은 횟수에 세지 않는다: 여러 번 다시 켜도 이어 간다', async () => {
    const dir = temp()
    let chats = open(dir)
    const id = chats.create({ rid: 'p', text: 'work please' }).id
    const stay = async function* (input: RunInput): AsyncIterable<RunEvent> { yield* runner()({ ...input, prompt: 'work' }) }
    for (let n = 0; n < 4; n++) {
      await vi.waitFor(() => expect(chats.get(id).items.at(-1)?.kind).toBe('step'))
      await close(chats)
      chats = open(dir, undefined, stay)
      expect(chats.resumeRestarted(), `${n}`).toBe(1)
    }
  })
  it('에이전트가 닫히기 전에 서버가 꺼져도 횟수에 세지 않는다 (12/27)', async () => {
    const dir = temp()
    // 닫는 신호를 듣지 않는 에이전트: 서버는 차례가 끝나기를 기다리지 않고 꺼진다
    const deaf = async function* (): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's1' }
      yield { type: 'tool', tool: 'Bash', input: { command: 'python long.py' }, id: 't1' }
      await new Promise<never>(() => undefined)
    }
    let chats = open(dir, undefined, deaf)
    const id = chats.create({ rid: 'p', text: 'work' }).id
    for (let n = 0; n < 4; n++) {
      await vi.waitFor(() => expect(chats.get(id).items.at(-1)?.kind).toBe('step'))
      chats.stopAll()
      chats = open(dir, undefined, deaf) // 기다리지 않고 바로 다시 켠다
      expect(chats.resumeRestarted(), `${n}`).toBe(1)
    }
    // 신호 없이 꺼진 것(강제 종료)은 전처럼 두 번까지만 센다
    for (const want of [1, 1, 0]) {
      await vi.waitFor(() => expect(chats.get(id).items.at(-1)?.kind).toBe('step'))
      chats = open(dir, undefined, deaf)
      expect(chats.resumeRestarted()).toBe(want)
    }
  })
})

describe('멈추는 중인 차례', () => {
  it('늦게 온 부름은 전에 늘 허락한 것도 거절하고, 허락 카드도 질문 카드도 띄우지 않는다', async () => {
    const dir = temp()
    let go = () => {}
    const gate = new Promise<void>((ok) => { go = ok })
    const got: ToolDecision[] = []
    const chats = open(dir, undefined, async function* (input) {
      input.control?.({ interrupt: () => new Promise<never>(() => undefined) })
      yield { type: 'session', id: 's1' }
      got.push(await input.canUseTool('Bash', { command: 'python a.py' }))
      await gate
      for (const [tool, args] of [['Bash', { command: 'python b.py' }], ['Bash', { command: 'curl https://example.com' }], ['AskUserQuestion', { questions: [{ question: 'Which?', header: 'Pick', options: [{ label: 'A', description: '' }, { label: 'B', description: '' }], multiSelect: false }] }]] as const) got.push(await input.canUseTool(tool, args))
      await new Promise<never>(() => undefined)
    })
    const id = chats.create({ rid: 'p', text: 'go' }).id
    const cards = () => chats.get(id).items.flatMap((i) => (i.kind === 'ask' && !i.answer ? [i.id] : []))
    await vi.waitFor(() => expect(cards()).toHaveLength(1))
    chats.answer(id, cards()[0]!, 'always')
    await vi.waitFor(() => expect(got.map((d) => d.allow)).toEqual([true]))
    chats.stop(id, 'user')
    go()
    await vi.waitFor(() => expect(got.map((d) => d.allow)).toEqual([true, false, false, false]))
    expect(cards()).toEqual([])
  })
  it('카드의 상태를 적는 동안 멈추면 그 카드를 띄우지 않는다', async () => {
    const dir = temp()
    let d: ToolDecision | undefined, asked = false
    const chats = open(dir, undefined, async function* (input) {
      input.control?.({ interrupt: () => new Promise<never>(() => undefined) })
      yield { type: 'session', id: 's1' }
      const p = input.canUseTool('Bash', { command: 'python a.py' })
      asked = true
      d = await p
      await new Promise<never>(() => undefined)
    })
    const id = chats.create({ rid: 'p', text: 'go' }).id
    while (!asked) await Promise.resolve()
    chats.stop(id, 'user')
    await vi.waitFor(() => expect(d?.allow).toBe(false))
    expect(chats.get(id).items.some((i) => i.kind === 'ask')).toBe(false)
  })
})
