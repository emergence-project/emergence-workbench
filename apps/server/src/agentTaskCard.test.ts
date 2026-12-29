// 작업 제안 카드 (12/26 피드백 19:15): task_propose는 카드를 열 뿐이고, 사용자가 「만들기」를 눌러야 작업 파일 하나가 생긴다. 대화는 열리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { TaskCard } from '@rw/core/contract/taskCard'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { TASK_CARDS_MAX } from './agentTaskCard.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'

const tmp: string[] = [], apps: ReturnType<typeof buildApp>[] = [], seen: RunInput[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
  seen.length = 0
})
/** 이 말에는 앞부분을 덜어 낼 만큼 긴 답이 온다 */
const LONG = '길게 답해 줘'
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  seen.push(input)
  yield { type: 'session', id: 's1' }
  if (input.prompt.includes(LONG)) for (let i = 0; i < MAX_ITEMS + 50; i++) yield { type: 'text', text: `줄 ${i}` }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}

const DRAFT = { title: '초기 상태를 바꿔 보기', task: '수렴하지 않았다.\n\n- 무작위 상태에서 시작\n- $n = 3$의 답에서 시작', why: '나아지면 큰 크기도 이 방법으로 계산한다.' }
const ASK = { field: 'end', q: '둘 다 수렴하지 않으면 그만둘까요?' }

async function setup(format2 = true) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'taskcard-'))
  tmp.push(root)
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const made = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: '네 색 문제', parent: root, question: '' } })
  expect(made.statusCode, made.body).toBe(200)
  const rid = made.json().id as string
  const repo = fs.readdirSync(root).map((d) => path.join(root, d)).find((d) => fs.existsSync(path.join(d, 'workbench/research.yaml')))!
  // 새 프로젝트의 형식과 상관없이 스위치를 정한다
  const yaml = path.join(repo, 'workbench/research.yaml')
  fs.writeFileSync(yaml, `${fs.readFileSync(yaml, 'utf8').replace(/^task-format:.*\n?/m, '').trimEnd()}\n${format2 ? 'task-format: 2\n' : ''}`)
  fs.mkdirSync(path.join(repo, 'code'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'code/run.py'), 'print(1)\n')
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const main = (await app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid } })).json().chat.id as string
  await app.inject({ method: 'POST', url: `/api/agent-chats/${main}/open-main`, payload: {} })
  await idle(main)
  const ask = (draft: Record<string, unknown> = {}, more: Record<string, unknown> = {}, chat = main) =>
    app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/task`, payload: { draft: { ...DRAFT, ...draft }, slug: 'initial-state', ...more }, headers: { 'x-rw-agent': 'claude-code' } })
  const answer = (payload: Record<string, unknown>, headers?: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${main}/task-card`, payload, ...(headers && { headers }) })
  const cards = async (): Promise<TaskCard[]> => (await chatOf(main)).items.filter((x: ChatItem): x is TaskCard => x.kind === 'newtask')
  const dir = path.join(repo, 'workbench/tasks')
  const files = () => fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')) : []
  const doc = () => { expect(files()).toHaveLength(1); return fs.readFileSync(path.join(dir, files()[0]!), 'utf8') }
  const tasks = async () => (await app.inject({ method: 'GET', url: `/api/researches/${rid}/tasks` })).json().tasks as { id: string; title: string; v2?: { planBy: string; chat?: string; status: { top: string; note?: string } } }[]
  const chats = async () => (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${rid}` })).json().chats as { id: string; waiting?: unknown }[]
  const say = async (text: string) => {
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${main}/messages`, payload: { text } })
    expect(r.statusCode, r.body).toBe(200)
    await idle(main)
    return seen.at(-1)!.prompt
  }
  return { app, rid, repo, dir, main, idle, ask, answer, cards, files, doc, tasks, chats, say }
}
type S = Awaited<ReturnType<typeof setup>>
const open = async (s: S, draft: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => {
  const r = await s.ask(draft, more)
  expect(r.statusCode, r.body).toBe(200)
  return r.json().card as string
}

describe('작업 제안 카드 열기', () => {
  it('작업마다 카드가 따로 열리고, 누르기 전에는 작업이 없다. 대화는 사용자 차례로 보인다', async () => {
    const s = await setup()
    await open(s)
    expect((await s.ask({ title: '그림 3 다시 그리기' })).json()).toMatchObject({ title: '그림 3 다시 그리기', replaced: false, open: 2 })
    expect((await s.cards()).map((c) => [c.project, c.draft.title, c.answer])).toEqual([['네 색 문제', DRAFT.title, undefined], ['네 색 문제', '그림 3 다시 그리기', undefined]])
    expect(s.files()).toEqual([])
    expect((await s.chats()).find((c) => c.id === s.main)).toMatchObject({ waiting: { kind: 'question', text: '작업을 만들까요? · 네 색 문제 › 그림 3 다시 그리기' } })
  })

  it('프로젝트의 주 대화만 연다', async () => {
    const s = await setup()
    const other = (await s.app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: s.rid, text: '안녕' } })).json().chat.id as string
    await s.idle(other)
    expect((await s.ask({}, {}, other)).statusCode).toBe(403)
  })

  it('물음 셋, 한 칸에 물음 둘, 이유 없음, 긴 제목, 모르는 칸은 까닭과 함께 거절한다', async () => {
    const s = await setup()
    const three = await s.ask({}, { asks: [ASK, { field: 'limits', q: '언제까지?' }, { field: 'output', q: '무엇을?' }] })
    expect(three.statusCode).toBe(400)
    expect(three.body).toContain('2')
    for (const [draft, more] of [[{}, { asks: [ASK, ASK] }], [{ why: '' }, {}], [{ title: '가'.repeat(81) }, {}], [{ priority: '높음' }, {}], [{ task: ' ' }, {}]] as const) {
      expect((await s.ask(draft, { ...more })).statusCode, JSON.stringify([draft, more])).toBe(400)
    }
    expect(await s.cards()).toEqual([])
    await open(s, { why: '' }, { asks: [{ field: 'why', q: '무엇을 정하려고 하나요?' }] })
  })

  it('작업 문서의 절을 깨는 글은 누르기 전에 거절한다', async () => {
    const s = await setup()
    expect((await s.ask({ task: '할 일\n\n## 2. 요약과 결론\n\n끝' })).statusCode).toBe(400)
    expect(await s.cards()).toEqual([])
  })

  it('없는 파일 · 개념 · 문헌을 가리키면 그 이름을 돌려주고, 있는 파일과 보통 글은 받는다', async () => {
    const s = await setup()
    for (const ref of ['code/none.py', '../other/run.py', '[[없는 개념]]', '[@none2020]']) {
      const r = await s.ask({ refs: ['code/run.py', ref] })
      expect(r.statusCode, ref).toBe(400)
      expect(r.json().error, ref).toContain(ref)
    }
    await open(s, { refs: ['code/run.py', '12월 회의에서 정한 것'] })
    expect((await s.cards())[0]!.draft.refs).toEqual(['code/run.py', '12월 회의에서 정한 것'])
  })

  it('같은 제안은 카드를 더 열지 않고, 같은 제목의 새 제안은 옛 카드를 대신한다. 수에는 끝이 있다', async () => {
    const s = await setup()
    const first = await open(s)
    expect(await open(s)).toBe(first)
    expect((await s.ask({ task: '다른 내용' })).json()).toMatchObject({ replaced: true, open: 1 })
    expect((await s.cards()).map((c) => c.answer)).toEqual(['withdrawn', undefined])
    expect((await s.answer({ card: first, answer: 'create' })).statusCode).toBe(409)
    for (let i = 1; i < TASK_CARDS_MAX; i++) await open(s, { title: `작업 ${i}` })
    expect((await s.ask({ title: '하나 더' })).statusCode).toBe(409)
  })

  // 화면은 고치던 글을 줄기의 첫 카드 번호로 잇는다 (AgentTaskCard.tsx). 거둔 카드는 긴 대화에서 바로 잘린다 (#1754의 남은 일)
  it('대화가 길어 거둔 카드가 잘려도 새 카드가 줄기의 첫 카드를 안다. 답한 카드 뒤에는 새 줄기다', async () => {
    const s = await setup(), first = await open(s)
    await s.say(LONG)
    expect((await s.cards()).map((c) => c.id)).toEqual([first])
    const second = await open(s, { task: '둘째 내용' })
    expect((await s.cards()).map((c) => [c.id, c.root])).toEqual([[second, first]])
    const third = await open(s, { task: '셋째 내용' })
    expect((await s.cards()).find((c) => c.id === third)!.root).toBe(first)
    await s.answer({ card: third, answer: 'drop' })
    const next = await open(s)
    expect((await s.cards()).find((c) => c.id === next)!.root).toBeUndefined()
  })
})

describe('작업 제안 카드에 답하기', () => {
  it('에이전트는 답하지 못한다', async () => {
    const s = await setup(), card = await open(s)
    expect((await s.answer({ card, answer: 'create' }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(s.files()).toEqual([])
  })

  it('만들기는 그 작업 하나만 만들고 대화를 열지 않는다. 두 번 눌러도 하나다', async () => {
    const s = await setup(), card = await open(s, { refs: ['code/run.py'] })
    await open(s, { title: '다른 작업' })
    const before = (await s.chats()).length
    const both = await Promise.all([s.answer({ card, answer: 'create' }), s.answer({ card, answer: 'create' })])
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409])
    expect((await s.chats()).length).toBe(before)
    const [task, ...rest] = await s.tasks()
    expect(rest).toEqual([])
    // 완료 조건이 없어도 사용자가 1절을 보고 만들었다: 계획 확인을 다시 기다리지 않는다
    expect(task).toMatchObject({ title: DRAFT.title, v2: { planBy: 'user', status: { top: 'agent', note: 'first-report' } } })
    expect(task!.v2!.chat).toBeUndefined()
    expect(task!.id).toContain('initial-state')
    const doc = s.doc()
    for (const x of ['- 무작위 상태에서 시작', '$n = 3$', '### 이유', DRAFT.why, 'code/run.py']) expect(doc).toContain(x)
    for (const x of ['완료 조건', '하지 않을 것', '지금까지 한 것', '남길 결과', '아직 모르는 것']) expect(doc).not.toContain(`### ${x}`)
    const made = (await s.cards()).find((c) => c.id === card)!
    expect(made).toMatchObject({ answer: 'created', task: task!.id })
    expect(made.edited).toBeUndefined()
  })

  it('답하지 않은 물음은 문서에 「아직 모르는 것」으로 남고, 「수정」에서 답한 물음은 남지 않는다', async () => {
    const s = await setup(), asks = [ASK, { field: 'limits', q: '시간 한도가 있나요?' }]
    const card = await open(s, {}, { asks })
    const r = await s.answer({ card, answer: 'create', draft: { ...DRAFT, title: '초기 상태 비교', end: '둘 다 안 되면 그만둔다', sofar: '크기 셋을 돌렸다' } })
    expect(r.statusCode, r.body).toBe(200)
    const doc = s.doc()
    expect(doc).toContain('### 아직 모르는 것\n\n- 시간 한도가 있나요?')
    expect(doc).not.toContain(ASK.q)
    for (const x of ['title: 초기 상태 비교', '### 완료 조건\n\n둘 다 안 되면 그만둔다', '### 지금까지 한 것\n\n크기 셋을 돌렸다']) expect(doc).toContain(x)
    expect((await s.cards())[0]).toMatchObject({ answer: 'created', edited: true, title: '초기 상태 비교' })
  })

  it('task-format: 2를 켜지 않은 저장소에는 옛 형식으로 만든다', async () => {
    const s = await setup(false), card = await open(s, { end: '표가 나온다', limits: '하루' }, { asks: [{ field: 'output', q: '그림도 남길까요?' }] })
    expect((await s.answer({ card, answer: 'create' })).statusCode).toBe(200)
    const doc = s.doc()
    for (const x of ['state: working', 'end-condition: 표가 나온다', 'avoid: 하루', '이유', '그림도 남길까요?']) expect(doc).toContain(x)
    expect((await s.tasks())[0]!.v2).toBeUndefined()
  })

  it('만들지 못하면 카드가 남고, 다시 누를 수 있다', async () => {
    const s = await setup(), card = await open(s)
    const kept = `${s.dir}-kept`, had = fs.existsSync(s.dir)
    if (had) fs.renameSync(s.dir, kept)
    fs.writeFileSync(s.dir, '폴더가 아님')
    expect((await s.answer({ card, answer: 'create' })).statusCode).toBeGreaterThanOrEqual(400)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    fs.rmSync(s.dir)
    if (had) fs.renameSync(kept, s.dir)
    expect((await s.answer({ card, answer: 'create' })).statusCode).toBe(200)
    expect(s.files()).toHaveLength(1)
  })

  it('답은 다음 말과 함께 한 번만 에이전트에게 간다', async () => {
    const s = await setup(), a = await open(s), b = await open(s, { title: '그림 3 다시 그리기' })
    const ran = seen.length
    await s.answer({ card: a, answer: 'create' })
    await s.answer({ card: b, answer: 'drop' })
    expect(seen).toHaveLength(ran)
    expect(s.files()).toHaveLength(1)
    const first = await s.say('다음은?')
    expect(first).toContain(`the user created task ${(await s.tasks())[0]!.id}`)
    expect(first).toContain('chose not to create it')
    expect(first).toContain('다음은?')
    expect(await s.say('또?')).not.toContain('Task card')
  })
})

// 지침은 도구 설명에 있다 (이미 열린 주 대화에도 닿게). 여기서는 주 대화가 받는 글만 본다: 에이전트가 실제로 따르는지는 재지 않는다
describe('주 대화가 받는 작업 제안의 지침', () => {
  const guide = async (o: { main?: boolean; library?: boolean }) => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', account: '', chat: 'c-1', ...o }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const tools = (await c.listTools()).tools
    await c.close()
    return { names: tools.map((t) => t.name), text: tools.find((t) => t.name === 'task_propose')?.description }
  }

  it('주 대화에만 있다', async () => {
    expect((await guide({ main: true })).text).toBeTruthy()
    expect((await guide({})).text).toBeUndefined()
    expect((await guide({ main: true, library: true })).text).toBeUndefined()
  })

  it('카드를 내기 전에 작업 목록을 보고, 비슷한 작업은 카드 대신 링크로 알리고 묻게 한다', async () => {
    const { names, text } = await guide({ main: true })
    expect(names).toContain('task_list')
    expect(text).toMatch(/Before the first call, read task_list\. If a similar task exists, open no card for that one: name the existing task with a link and its state, and ask the user/)
  })

  it('여섯 가지를 먼저 찾아보게 하고, 모르는 것은 지어내지 않고 묻게 한다', async () => {
    const { text } = await guide({ main: true })
    const look = text!.slice(text!.indexOf('Look these up in the project'), text!.indexOf('Write only what you know'))
    for (const field of ['why', 'sofar', 'refs', 'end', 'limits', 'output']) expect(look).toContain(`(${field})`)
    expect(text).toContain('Never invent a value to fill a field.')
    expect(text).toMatch(/When something you do not know would change the work, put it in asks/)
  })
})
