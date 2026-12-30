// 자리를 기다리는 대화에 더 보낸 말 (12/28 피드백 22:14): 대화가 시작돼도 첫 차례가 끝날 때까지 「다음에 보냄」에 묶여 있었다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner, type RunEvent } from './agentChats.js'
import { turnOf } from './agentPrompts.js'

const img = { type: 'image/png' as const, data: 'aGk=' }
let chats: AgentChats, dir: string
/** 받은 차례의 글과 그림 수. gates를 풀 때까지 차례마다 붙든다 */
const turns: { prompt: string; images: number }[] = [], gates: (() => void)[] = []
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  yield { type: 'session', id: `s-${input.prompt.slice(0, 4)}` }
  const turn = async function* (prompt: string, images = 0): AsyncIterable<RunEvent> {
    turns.push({ prompt, images })
    await new Promise<void>((r) => { gates.push(r); input.signal.addEventListener('abort', () => r(), { once: true }) })
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  yield* turn(input.prompt, input.images?.length)
  if (input.inbox) for await (const x of input.inbox) yield* turn(x.prompt, x.images?.length)
}
/** 한 자리를 다른 대화가 쓰고 있어 줄 선 대화 */
const queued = async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-queued-send-'))
  chats = new AgentChats({ dir, runner, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
  chats.create({ rid: 'p', text: '앞 대화' })
  await vi.waitFor(() => expect(gates).toHaveLength(1))
  const c = chats.create({ rid: 'p', text: '첫 말' })
  expect(c.state).toBe('queued')
  return c.id
}
const waits = (id: string) => chats.get(id).items.flatMap((i) => (i.kind === 'user' && i.queued ? [i.text] : []))
/** n번째 차례를 끝내고 다음 차례가 시작되기를 기다린다 */
const pass = async (n: number) => { gates[n]!(); await vi.waitFor(() => expect(turns).toHaveLength(n + 2)) }

describe('자리를 기다리는 대화에 더 보낸 말', () => {
  afterEach(async () => { chats?.stopAll(); await new Promise((r) => setTimeout(r, 50)); fs.rmSync(dir, { recursive: true, force: true }); turns.length = 0; gates.length = 0 })

  it('대화가 시작될 때 첫 말과 함께 넘어가고, 「다음에 보냄」에 남지 않는다', async () => {
    const id = await queued()
    chats.send(id, { text: '둘째 말', images: [img] })
    chats.relay(id, '중앙의 말')
    expect(waits(id)).toEqual(['둘째 말', '중앙의 말'])
    await pass(0)
    expect(chats.get(id).state).toBe('running')
    expect(turns[1]!.prompt).toMatch(/첫 말[\s\S]*둘째 말[\s\S]*중앙의 말/)
    expect(turns[1]!.images).toBe(1)
    expect(waits(id)).toEqual([])
    // 시작한 뒤에 보낸 말도 줄 서지 않고 도는 차례로 간다
    chats.send(id, { text: '도는 중에 보낸 말' })
    expect(waits(id)).toEqual([])
  })

  it('명령은 섞지 않고 다음 차례에 홀로 간다', async () => {
    const id = await queued()
    chats.send(id, { text: '둘째 말' })
    chats.send(id, { text: '/compact' })
    chats.send(id, { text: '셋째 말' })
    await pass(0)
    expect(turns[1]!.prompt).toContain('둘째 말')
    expect(waits(id)).toEqual(['/compact', '셋째 말'])
    await pass(1)
    expect(turns[2]!.prompt).toBe('/compact')
    await pass(2)
    expect(turns[3]!.prompt).toContain('셋째 말')
  })

  it('「수정 검토」의 댓글과 기록에 단 글은 그 차례의 답을 받게 다음 차례로 남는다', async () => {
    const id = await queued()
    chats.send(id, { text: '둘째 말' })
    chats.send(id, { text: '댓글', comment: { key: 'k', target: { kind: 'note', rid: 'p', file: 'note.md' }, title: '노트' } })
    chats.send(id, { text: '기록 글', ask: { rid: 'p', target: 'project', id: 'm-1', seen: 0 } })
    await pass(0)
    expect(turns[1]!.prompt).toContain('둘째 말')
    expect(turns[1]!.prompt).not.toMatch(/댓글|기록 글/)
    expect(waits(id)).toEqual(['댓글', '기록 글'])
  })

  it('줄 선 차례가 기록에 단 글이면 뒤에 보낸 말을 섞지 않는다', async () => {
    const id = await queued()
    chats.stop(id)
    chats.send(id, { text: '기록 글', ask: { rid: 'p', target: 'project', id: 'm-1', seen: 0 } })
    expect(chats.get(id).state).toBe('queued')
    chats.send(id, { text: '뒤에 보낸 말' })
    await pass(0)
    expect(turns[1]!.prompt).toContain('기록 글')
    expect(turns[1]!.prompt).not.toContain('뒤에 보낸 말')
    expect(waits(id)).toEqual(['뒤에 보낸 말'])
  })

  it('한 차례의 그림이 넷을 넘으면 넘치게 하는 말부터 다음 차례로 간다 (그림을 버리지 않는다)', () => {
    const three = { prompt: 'a', images: [img, img, img] }, two = { prompt: 'b', images: [img, img] }
    expect(turnOf([three, two])).toMatchObject({ prompt: 'a', images: [img, img, img], rest: [two] })
  })
})

describe('도는 차례에 읽지 못하는 에이전트(Gemini 등)에게 보낸 말 (12/30)', () => {
  afterEach(async () => { chats?.stopAll(); await new Promise((r) => setTimeout(r, 50)); fs.rmSync(dir, { recursive: true, force: true }); turns.length = 0; gates.length = 0 })
  let opened = 0
  const open = async () => {
    opened = 0
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-queued-send-'))
    const late: AgentRunner = (input) => { opened++; input.control?.({ interrupt: async () => true, later: () => true }); return runner(input) }
    chats = new AgentChats({ dir, runner: late, limit: 1, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const { id } = chats.create({ rid: 'p', text: '첫 말' })
    await vi.waitFor(() => expect(gates).toHaveLength(1))
    return id
  }

  it('「다음에 보냄」으로 기다렸다가, 차례가 끝나면 열어 둔 에이전트가 함께 읽는다', async () => {
    const id = await open()
    chats.send(id, { text: '둘째 말' })
    chats.send(id, { text: '셋째 말' })
    chats.send(id, { text: '뺄 말' })
    expect(waits(id)).toEqual(['둘째 말', '셋째 말', '뺄 말'])
    chats.unqueue(id, 2)
    await pass(0)
    expect(turns[1]!.prompt).toMatch(/둘째 말[\s\S]*셋째 말/)
    expect(turns[1]!.prompt).not.toContain('뺄 말')
    expect(waits(id)).toEqual([])
    expect(chats.get(id).state).toBe('running')
    expect(opened).toBe(1)
  })

  it('쉬는 대화에 보낸 말은 바로 읽는다', async () => {
    const id = await open()
    gates[0]!()
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    chats.send(id, { text: '둘째 말' })
    expect(waits(id)).toEqual([])
    await vi.waitFor(() => expect(turns).toHaveLength(2))
    expect(opened).toBe(1)
  })

  it('모델을 바꾼 뒤 보낸 말은 전처럼 에이전트를 다시 열어 읽는다', async () => {
    const id = await open()
    chats.settings(id, { model: 'other' })
    chats.send(id, { text: '둘째 말' })
    await pass(0)
    expect(turns[1]!.prompt).toContain('둘째 말')
    expect(opened).toBe(2)
  })
})
