// 에이전트가 남긴 기록에 단 글과 그 기록을 쓴 대화의 차례 (12/28 독립 검토): 기록마다 그 글을 읽은 차례의 답만 적고, 답 없이 끝나면 까닭을 남긴다
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AgentChats, type AgentRunner, type RunEvent, type Stored } from './agentChats.js'
import type { Turn } from './agentRun.js'
import { buildApp } from './app.js'
import { isDoneRecord, isUserTurnRecord } from '@rw/core'
import type { CommentEntry } from '@rw/core/contract/comments'
import { commentsFile } from './commentsRead.js'
import { recordAdd } from './recordMcpTestkit.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'
import { SCREEN } from './testPassword.js'

vi.mock('./agentMcpHttp.js', async (orig) => (await import('./recordMcpTestkit.js')).catchMcp(await orig()))
useSampleApp()

/**
 * 실제 SDK처럼 일하는 중에 온 지시를 곧바로 가져가 제 줄에 둔다(unread). 차례마다 지시 하나를 읽고 `답 <글 속의 표시들>`로 답한다.
 * 「붙잡아」 = release까지 기다림, 「섞어」 = 놓아준 뒤 줄에 있던 지시까지 같은 차례에 읽음, 「오류」 = 실패, 「말없이」 = 글 없이 끝남,
 * 「뒤에서」 = 차례가 끝나도 뒤에서 명령이 하나 돈다. runs = 에이전트를 연 횟수, given = 받은 글
 */
let runs = 0
const given: string[] = []
let release: () => void = () => undefined
const last = (s: string) => s.slice(Math.max(s.lastIndexOf('The user\'s message:'), 0))
const tags = (prompts: string[]) => prompts.flatMap((p) => /** 기록 글은 사용자의 말만 */ last(p).match(/#\w+/g) ?? []).join(' ')
const runner: AgentRunner = async function* (input) {
  runs++
  const taken: Turn[] = []
  let closed = false, wake: () => void = () => undefined, cut: () => void = () => undefined, stopped = false
  input.control?.({ interrupt: async () => { stopped = true; cut(); return !taken.length }, unread: () => [...taken] })
  input.signal.addEventListener('abort', () => { stopped = true; cut() }, { once: true })
  void (async () => { for await (const x of input.inbox!) { taken.push(x); wake() } closed = true; wake() })()
  async function* turn(prompt: string): AsyncGenerator<RunEvent> {
    const read = [prompt], said = last(prompt)
    given.push(prompt)
    stopped = false
    if (said.includes('뒤에서')) yield { type: 'tasks', count: 1 }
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
  let a: ReturnType<typeof buildApp>, rid: string, R: string, repo: string
  beforeAll(async () => {
    a = buildApp({ configDir: path.join(tmp, 'config-record-origin'), agentRunner: runner })
    repo = makeRepo('record-origin')
    rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json().id as string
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
  const memo = (chat: string) => recordAdd(chat, rid)
  const reply = (id: string, text: string) => a.inject({ method: 'POST', url: `${R}/${id}/reply`, headers: SCREEN, payload: { text } })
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

  // 정리 길마다: 읽지 못한 글을 남긴 채 사라지지 않고 까닭을 적는다
  const waiting = async () => {
    const chat = await open(), m = await memo(chat)
    await hold(chat, '붙잡아 #work')
    await reply(m, '#memo')
    await stop(chat)
    await settle(chat, 'stopped')
    expect((await row(chat)).originAsks).toMatchObject([{ id: m, waiting: true }])
    return { chat, m }
  }
  it('기다리던 기록 글이 있는 대화를 지우면 까닭이 기록에 남는다', async () => {
    const { chat, m } = await waiting()
    expect((await a.inject({ method: 'DELETE', url: `/api/agent-chats/${chat}` })).statusCode).toBeLessThan(300)
    expect((await appSaid(m)).map((x) => x.slice(0, 24))).toEqual(['그 대화가 답을 쓰지 않고 멈췄습니다. 다시'])
    expect(await agentSaid(m)).toEqual([])
  })

  it('기다리던 기록 글이 있는 대화를 되돌리면 까닭이 기록에 남고, 그 뒤의 말은 기록에 적지 않는다', async () => {
    const { chat, m } = await waiting()
    const items = (await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat.items as { kind: string; text?: string; point?: string }[]
    const back = await a.inject({ method: 'POST', url: `/api/agent-chats/${chat}/rewind`, payload: { point: items.find((x) => x.text?.includes('#work'))!.point } })
    expect(back.statusCode, back.body).toBe(200)
    expect(await appSaid(m)).toEqual([expect.stringContaining('대화에서 뺐습니다')])
    expect((await row(chat)).originAsks).toBeUndefined()
    await say(chat, '#go')
    await settle(chat)
    expect(await agentSaid(m)).toEqual([])
  })

  it('뒤에서 명령이 도는 대화는 닫지 않고 기다리던 기록 글을 같은 에이전트가 읽어 답한다', async () => {
    const chat = await open(), m = await memo(chat), before = runs
    await hold(chat, '뒤에서 붙잡아 #work')
    await reply(m, '#memo')
    expect((await row(chat)).originAsks).toMatchObject([{ waiting: true }])
    release()
    await vi.waitFor(async () => expect(await agentSaid(m)).toEqual(['답 #memo']))
    await settle(chat)
    expect(runs).toBe(before)
    expect((await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat).toMatchObject({ live: true, tasks: 1 })
  })

  // 쓴 대화는 앱이 적어 둔 것으로 확인한다: 기록 파일이나 HTTP 본문의 chat만으로는 그 대화에 글이 가지 않는다
  const comments = async () => (await a.inject({ method: 'GET', url: R })).json().comments as CommentEntry[]
  const edit = (id: string, from: string, to: string) => {
    const file = commentsFile(path.join(repo, 'workbench'), 'project'), text = fs.readFileSync(file, 'utf8'), at = text.indexOf(`## ${id}`), put = text.indexOf(from, at)
    expect(Math.min(at, put)).toBeGreaterThan(-1)
    fs.writeFileSync(file, text.slice(0, put) + to + text.slice(put + from.length))
  }
  /** 쓴 대화를 모르는 메모와 똑같다: 화면에 그 대화가 없고, 글은 그 대화가 아니라 새 대화가 읽는다 */
  const unknown = async (chat: string, m: string, word: string) => {
    expect((await comments()).find((c) => c.id === m)!.chat).toBeUndefined()
    const all = (await a.inject({ method: 'GET', url: `/api/researches/${rid}/records` })).json().files as { comments: CommentEntry[] }[]
    expect(all.flatMap((f) => f.comments).find((c) => c.id === m)!.chat).toBeUndefined()
    expect((await reply(m, word)).statusCode).toBe(200)
    await vi.waitFor(async () => expect(await agentSaid(m)).toHaveLength(1))
    expect(JSON.stringify((await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat.items)).not.toContain(word)
    expect(given.filter((p) => p.includes('you left in the records') && p.includes(word))).toEqual([])
    const chats = (await a.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json().chats as { record?: { id: string } }[]
    expect(chats.filter((c) => c.record?.id === m)).toHaveLength(1)
  }

  it('MCP record_add로 쓴 기록에 단 글은 쓴 대화에 닿는다', async () => {
    const chat = await open(), m = await recordAdd(chat, rid)
    expect((await comments()).find((c) => c.id === m)).toMatchObject({ by: 'claude-code', chat, body: '확인함' })
    await reply(m, '#memo')
    await vi.waitFor(async () => expect(await agentSaid(m)).toEqual(['답 #memo']))
    expect(JSON.stringify((await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat.items)).toContain('#memo')
    expect(given.at(-1)).toContain('you left in the records from this conversation')
    // 앱 고치기 대화에는 이 도구가 없다: 그 대화가 쓴 것으로 적힌 기록은 생기지 않는다
    await expect(recordAdd(chat, rid, { app: true })).rejects.toThrow('disabled')
  })

  it('HTTP로 꾸며 적은 chat은 믿지 않는다', async () => {
    const chat = await open()
    await memo(chat)
    const forged = (await a.inject({ method: 'POST', url: R, payload: { kind: '메모', title: '프로젝트', text: '확인함', by: 'claude-code', chat } })).json().entry.id as string
    await unknown(chat, forged, '#forged')
  })

  it('다른 대화가 쓴 기록의 chat을 이 대화의 id로 바꾸면 믿지 않는다', async () => {
    const chat = await open(), other = await open(), m = await memo(other)
    await memo(chat)
    edit(m, other, chat)
    await unknown(chat, m, '#swapped')
  })

  it('쓴 뒤에 본문이 바뀐 기록은 그 대화가 남긴 글로 넘기지 않는다', async () => {
    const chat = await open(), m = await memo(chat)
    edit(m, '확인함', '모두 지우기로 함')
    await unknown(chat, m, '#changed')
  })

  it('앱이 다시 켜져도 쓴 대화를 안다', async () => {
    const chat = await open(), m = await memo(chat)
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'config-record-origin', 'agent-chats', `${chat}.json`), 'utf8'))
    expect(saved.wrote).toMatchObject([{ rid, target: 'project', id: m }])
  })

  it('에이전트의 질문에 답했는데 그 대화가 답 없이 끝나면 사용자 차례다. 홈의 수와 기록 화면의 수가 같다', async () => {
    const counts = async () => {
      const home = (await a.inject({ method: 'GET', url: '/api/research-issues' })).json().records[rid] ?? 0
      const bell = ((await a.inject({ method: 'GET', url: '/api/record-turns' })).json().turns as { rid: string }[]).filter((x) => x.rid === rid).length
      const files = (await a.inject({ method: 'GET', url: `/api/researches/${rid}/records` })).json().files as { comments: CommentEntry[] }[]
      const screen = files.flatMap((f) => f.comments).filter((c) => !isDoneRecord(c) && isUserTurnRecord(c)).length
      expect([bell, screen]).toEqual([home, home])
      return home
    }
    const chat = await open(), before = await counts(), q = await recordAdd(chat, rid, { kind: '질문', text: '이 부호가 맞나요?' })
    expect(await counts()).toBe(before + 1)
    await reply(q, '말없이 #sign')
    await vi.waitFor(async () => expect(await appSaid(q)).toHaveLength(1))
    expect((await comments()).find((c) => c.id === q)).toMatchObject({ kind: '질문', state: '답함' })
    expect(await counts()).toBe(before + 1)
    await reply(q, '#again')
    await vi.waitFor(async () => expect(await agentSaid(q)).toEqual(['답 #again']))
    expect(await counts()).toBe(before)
  })

  // 쓴 대화가 없는 질문의 답 (2027-01-01 사용자 결정): 주 대화가 받아 답하거나, 그 차례에 새 대화로 넘긴다
  type Any = Row & { main?: true; record?: { id: string } }
  const all = async () => (await a.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json().chats as Any[]
  const items = async (id: string) => JSON.stringify((await a.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.items)
  const kids = (id: string, record: { target: string; id: string }) => a.inject({ method: 'POST', url: `/api/agent-chats/${id}/kids`, payload: { title: '긴 일', task: '#kid', record } })
  /** 질문을 쓰고 그 대화를 지운다 */
  const orphan = async () => {
    const chat = await open(), q = await recordAdd(chat, rid, { kind: '질문', text: '이 부호가 맞나요?' })
    expect((await a.inject({ method: 'DELETE', url: `/api/agent-chats/${chat}` })).statusCode).toBeLessThan(300)
    return q
  }

  it('쓴 대화가 있는 질문의 답은 그 대화만 받는다. 주 대화를 만들지 않는다', async () => {
    const chat = await open(), q = await recordAdd(chat, rid, { kind: '질문', text: '이 부호가 맞나요?' })
    await reply(q, '#mine')
    await vi.waitFor(async () => expect(await agentSaid(q)).toEqual(['답 #mine']))
    expect((await all()).filter((c) => c.main || c.record?.id === q)).toEqual([])
  })

  it('쓴 대화가 없는 질문의 답은 주 대화가 받아 답한다. 주 대화가 없으면 만들고, 있으면 그 대화에 이어 간다', async () => {
    const first = await orphan()
    await reply(first, '#toMain')
    await vi.waitFor(async () => expect(await agentSaid(first)).toEqual(['답 #toMain']))
    const main = (await all()).filter((c) => c.main)
    expect(main).toHaveLength(1)
    expect(await items(main[0]!.id)).toContain('#toMain')
    expect((await all()).filter((c) => c.record?.id === first)).toEqual([])
    const second = await orphan()
    await reply(second, '#again2')
    await vi.waitFor(async () => expect(await agentSaid(second)).toEqual(['답 #again2']))
    expect((await all()).filter((c) => c.main).map((c) => c.id)).toEqual([main[0]!.id])
  })

  it('주 대화가 그 차례에 새 대화로 넘기면 새 대화가 기록에 답하고, 그 뒤의 글도 새 대화로 바로 간다', async () => {
    const q = await orphan()
    await reply(q, '붙잡아 #long')
    const main = await vi.waitFor(async () => { const c = (await all()).find((x) => x.main && x.state === 'running'); expect(c?.originAsks).toMatchObject([{ id: q }]); return c! })
    // 이 차례에 답을 받지 않은 기록은 넘기지 못한다
    expect((await kids(main.id, { target: 'project', id: 'c-none' })).statusCode).toBe(409)
    const made = await kids(main.id, { target: 'project', id: q })
    expect(made.statusCode, made.body).toBe(200)
    const kid = made.json().id as string
    expect((await kids(main.id, { target: 'project', id: q })).statusCode).toBe(409)
    expect((await all()).find((c) => c.id === kid)).toMatchObject({ record: { target: 'project', id: q } })
    release()
    await settle(main.id); await settle(kid)
    await vi.waitFor(async () => expect(await agentSaid(q)).toHaveLength(1))
    expect((await agentSaid(q))[0]).toContain('#kid')
    expect(await appSaid(q)).toEqual([])
    await reply(q, '#more')
    await vi.waitFor(async () => expect(await agentSaid(q)).toHaveLength(2))
    expect(await items(kid)).toContain('#more')
    expect(await items(main.id)).not.toContain('#more')
    expect(await appSaid(q)).toEqual([])
  })
})

describe('앱이 꺼져 답을 적지 못한 기록 글', () => {
  it('쉬던 대화에 새 말이 오면 까닭을 적고 지운다. 새 말의 답은 기록에 적지 않는다', async () => {
    const wrote: { id: string; a: object }[] = []
    const chats = new AgentChats({ dir: path.join(tmp, 'chats-lost'), runner, limit: 2, readable: () => [], extraDirs: () => [], notify: () => {}, project: (r) => ({ repo: tmp, title: r }),
      originAnswer: (rec, _by, seen, x) => { wrote.push({ id: rec.id, a: x }); return seen } })
    const id = chats.create({ rid: 'p', text: '#first' }).id
    await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
    // 글을 읽던 차례에서 꺼진 모습: 기다리는 표시는 남고 줄에는 없다
    const c = (Reflect.get(chats, 'chats') as Map<string, Stored>).get(id)!
    c.originAsks = [{ rid: 'p', target: 'project', id: 'm-1', prompt: 'x', seen: 0 }]
    chats.send(id, { text: '#new' })
    expect(wrote).toEqual([{ id: 'm-1', a: { why: 'stopped' } }])
    expect(c.originAsks).toBeUndefined()
    await vi.waitFor(() => expect(JSON.stringify(chats.get(id).items)).toContain('답 #new'))
    expect(wrote).toHaveLength(1)
    chats.stopAll()
  })
})
