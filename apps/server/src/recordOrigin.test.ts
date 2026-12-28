// 에이전트가 남긴 기록에 단 글과 그 기록을 쓴 대화의 차례 (12/28 독립 검토): 기록마다 그 글을 읽은 차례의 답만 적고, 답 없이 끝나면 까닭을 남긴다
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent } from './agentChats.js'
import type { Turn } from './agentRun.js'
import { buildApp } from './app.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

/**
 * 실제 SDK처럼 일하는 중에 온 지시를 곧바로 가져가 제 줄에 둔다(unread). 차례마다 지시 하나를 읽고 `답 <글 속의 표시들>`로 답한다.
 * 「붙잡아」 = release까지 기다림, 「섞어」 = 놓아준 뒤 줄에 있던 지시까지 같은 차례에 읽음, 「오류」 = 실패, 「말없이」 = 글 없이 끝남
 */
let release: () => void = () => undefined
const last = (s: string) => s.slice(Math.max(s.lastIndexOf('The user\'s message:'), 0))
const tags = (prompts: string[]) => prompts.flatMap((p) => /** 기록 글은 사용자의 말만 */ last(p).match(/#\w+/g) ?? []).join(' ')
const runner: AgentRunner = async function* (input) {
  const taken: Turn[] = []
  let closed = false, wake: () => void = () => undefined, cut: () => void = () => undefined, stopped = false
  input.control?.({ interrupt: async () => { stopped = true; cut(); return !taken.length }, unread: () => [...taken] })
  input.signal.addEventListener('abort', () => { stopped = true; cut() }, { once: true })
  void (async () => { for await (const x of input.inbox!) { taken.push(x); wake() } closed = true; wake() })()
  async function* turn(prompt: string): AsyncGenerator<RunEvent> {
    const read = [prompt], said = last(prompt)
    stopped = false
    if (said.includes('붙잡아')) {
      yield { type: 'text', text: '찾는 중' }
      await new Promise<void>((r) => { cut = r; release = r })
      if (stopped) { yield { type: 'result', ok: false, error: 'error_during_execution' }; return }
    }
    if (said.includes('섞어')) read.push(...taken.splice(0).map((x) => x.prompt))
    if (said.includes('오류')) { yield { type: 'result', ok: false, error: '한도' }; return }
    if (!said.includes('말없이')) yield { type: 'text', text: `답 ${tags(read)}` }
    yield { type: 'result', ok: true }
  }
  yield* turn(input.prompt)
  for (;;) {
    while (!taken.length && !closed) await new Promise<void>((r) => { wake = r })
    const x = taken.shift()
    if (!x) return
    yield* turn(x.prompt)
  }
}

describe('쓴 대화의 차례와 기록의 답', () => {
  type Row = { id: string; state: string; originAsks?: { rid: string; target: string; id: string; waiting?: true }[] }
  type Rec = { id: string; answers: { by: string; body: string }[] }
  let a: ReturnType<typeof buildApp>, rid: string, R: string
  beforeAll(async () => {
    a = buildApp({ configDir: path.join(tmp, 'config-record-origin'), agentRunner: runner })
    rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: makeRepo('record-origin') } })).json().id as string
    R = `/api/researches/${rid}/comments/project`
  })
  afterAll(async () => { release(); await a.close() })

  const row = async (id: string) => ((await a.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json().chats as Row[]).find((x) => x.id === id)!
  const settle = (id: string, state = 'idle') => vi.waitFor(async () => expect((await row(id)).state).toBe(state))
  const say = (id: string, text: string) => a.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text } })
  const stop = (id: string) => a.inject({ method: 'POST', url: `/api/agent-chats/${id}/stop` })
  const open = async () => {
    const id = (await a.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '#first' } })).json().chat.id as string
    await settle(id)
    return id
  }
  const memo = async (chat: string) => (await a.inject({ method: 'POST', url: R, payload: { kind: '메모', title: '프로젝트', text: '확인함', by: 'claude', chat } })).json().entry.id as string
  const reply = (id: string, text: string) => a.inject({ method: 'POST', url: `${R}/${id}/reply`, payload: { text } })
  const answers = async (id: string) => ((await a.inject({ method: 'GET', url: R })).json().comments as Rec[]).find((c) => c.id === id)!.answers
  const agentSaid = async (id: string) => (await answers(id)).filter((x) => x.by !== '사용자' && x.by !== '앱').map((x) => x.body)
  const appSaid = async (id: string) => (await answers(id)).filter((x) => x.by === '앱').map((x) => x.body)
  const hold = async (id: string, text: string) => { await say(id, text); await settle(id, 'running'); await vi.waitFor(async () => expect(JSON.stringify((await a.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.items.at(-1))).toContain('찾는 중')) }

  it('일하는 중에 온 기록 글은 하던 일의 답이 아니라 제 차례의 답을 받는다', async () => {
    const chat = await open(), m = await memo(chat)
    await hold(chat, '붙잡아 #work')
    await reply(m, '#memo')
    expect((await row(chat)).originAsks).toEqual([{ rid, target: 'project', id: m, waiting: true }])
    release()
    await vi.waitFor(async () => expect(await agentSaid(m)).toEqual(['답 #memo']))
    await settle(chat)
    expect((await row(chat)).originAsks).toBeUndefined()
  })

  it('기록과 무관한 말이 함께 기다려도, 기록에는 기록 글의 답만 적는다', async () => {
    for (const first of ['memo', 'talk']) {
      const chat = await open(), m = await memo(chat)
      await hold(chat, '붙잡아 #work')
      if (first === 'memo') { await reply(m, '#memo'); await say(chat, '#talk') } else { await say(chat, '#talk'); await reply(m, '#memo') }
      release()
      await vi.waitFor(async () => expect(JSON.stringify((await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat.items)).toContain('답 #talk'))
      await vi.waitFor(async () => expect((await row(chat)).originAsks).toBeUndefined())
      await settle(chat)
      expect(await agentSaid(m)).toEqual(['답 #memo'])
    }
  })

  it('다른 기록 둘이 함께 기다리면 저마다 제 답을 받는다', async () => {
    const chat = await open(), one = await memo(chat), two = await memo(chat)
    await hold(chat, '붙잡아 #work')
    await reply(one, '#one'); await reply(two, '#two')
    release()
    await vi.waitFor(async () => expect((await agentSaid(two)).length).toBeGreaterThan(0))
    await settle(chat)
    expect([await agentSaid(one), await agentSaid(two)]).toEqual([['답 #one'], ['답 #two']])
  })

  it('한 기록에 두 번 적으면 두 답이 차례로 달린다', async () => {
    const chat = await open(), m = await memo(chat)
    await reply(m, '붙잡아 #one')
    await settle(chat, 'running')
    await reply(m, '#two')
    release()
    await vi.waitFor(async () => expect(await agentSaid(m)).toEqual(['답 #one', '답 #two']))
  })

  it('답하는 동안 대화에 따로 한 말과 섞여 가릴 수 없으면, 적지 않고 까닭을 남긴다', async () => {
    const chat = await open(), m = await memo(chat)
    await reply(m, '붙잡아 섞어 #memo')
    await settle(chat, 'running')
    await say(chat, '#talk')
    release()
    await vi.waitFor(async () => expect(await appSaid(m)).toHaveLength(1))
    expect(await agentSaid(m)).toEqual([])
    expect((await appSaid(m))[0]).toContain('어느 답인지')
  })

  it('답하는 동안 온 말을 아직 읽지 않았으면 기록의 답은 그대로 적는다', async () => {
    const chat = await open(), m = await memo(chat)
    await reply(m, '붙잡아 #memo')
    await settle(chat, 'running')
    await say(chat, '#talk')
    release()
    await vi.waitFor(async () => expect(await agentSaid(m)).toEqual(['답 #memo']))
    await settle(chat)
    expect(await agentSaid(m)).toEqual(['답 #memo'])
  })

  it('멈춤 · 오류 · 글 없이 끝나면 까닭이 기록에 남고, 그 뒤 대화가 다른 일을 해도 답변 중으로 보이지 않는다', async () => {
    for (const [how, state] of [['붙잡아', 'stopped'], ['오류', 'error'], ['말없이', 'idle']] as const) {
      const chat = await open(), m = await memo(chat)
      await reply(m, `${how} #memo`)
      if (how === '붙잡아') { await settle(chat, 'running'); await stop(chat) }
      await vi.waitFor(async () => expect(await appSaid(m)).toHaveLength(1))
      await settle(chat, state)
      expect((await row(chat)).originAsks).toBeUndefined()
      await hold(chat, '붙잡아 #other')
      expect((await row(chat)).originAsks).toBeUndefined()
      release()
      await settle(chat)
      expect(await agentSaid(m)).toEqual([])
      expect(await appSaid(m)).toHaveLength(1)
    }
  })

  it('하던 일을 멈춰 아직 읽지 않은 기록 글은 기다리는 채로 남고, 대화를 이어 하면 답을 받는다', async () => {
    const chat = await open(), m = await memo(chat)
    await hold(chat, '붙잡아 #work')
    await reply(m, '#memo')
    await stop(chat)
    await settle(chat, 'stopped')
    expect((await row(chat)).originAsks).toMatchObject([{ id: m, waiting: true }])
    expect(await appSaid(m)).toEqual([])
    await say(chat, '#go')
    await vi.waitFor(async () => expect(await agentSaid(m)).toEqual(['답 #memo']))
  })

  it('기다리던 기록 글을 대화에서 빼면 까닭이 기록에 남는다', async () => {
    const chat = await open(), m = await memo(chat)
    await hold(chat, '붙잡아 #work')
    await reply(m, '#memo')
    const gone = await a.inject({ method: 'POST', url: `/api/agent-chats/${chat}/unqueue`, payload: { index: 0 } })
    expect(gone.statusCode).toBe(200)
    expect(await appSaid(m)).toHaveLength(1)
    release()
    await settle(chat)
    expect(await agentSaid(m)).toEqual([])
  })
})
