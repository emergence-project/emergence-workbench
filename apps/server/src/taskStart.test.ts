// 명세 108 PR 2 (C5 · C6 · C7 · C8의 서버 쪽): 사용자가 만드는 작업을 새 대화에 맡기기, 담당 넘기기, 주장으로 남기기, 기록을 작업으로 전환.
// 에이전트는 가짜 실행기다: 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sourceRecord } from '@rw/core'
import type { Task } from '@rw/core/contract/tasks'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { addComment, isUserTurnRecord, readComments } from './comments.js'
import { appendAnswer } from './ask.js'
import { pendingQuestions } from './commentsRead.js'
import { fixture } from './testkit.js'

const RID = 'sample-research'; const R = `/api/researches/${RID}`
const AGENT = { 'x-rw-agent': 'claude-code' }
let tmp: string; let repo: string; let app: ReturnType<typeof buildApp>
const prompts: string[] = []
const runner: AgentRunner = async function* (input) {
  const it = input.inbox![Symbol.asyncIterator]()
  for (let prompt: string | undefined = input.prompt; prompt !== undefined;) {
    prompts.push(prompt)
    yield { type: 'text' as const, text: '지수는 0.23이다. 오차는 2%다.' }
    yield { type: 'result' as const, ok: true }
    const x = await it.next()
    prompt = x.done ? undefined : x.value.prompt
  }
}
const at = (p: string) => path.join(repo, p)
const root = () => at('workbench')
const text = (id: string) => fs.readFileSync(at(`workbench/tasks/${id}.md`), 'utf8')
const files = () => (fs.existsSync(at('workbench/tasks')) ? fs.readdirSync(at('workbench/tasks')).filter((f) => f.endsWith('.md')) : [])
const post = (url: string, payload: Record<string, unknown>, headers = {}) => app.inject({ method: 'POST', url: `${R}${url}`, headers, payload })
const good = async (p: ReturnType<typeof post>) => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() }
const read = async (id: string) => (await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task as Task
interface Row { state: string; title: string; agent: string; model: string; archived?: boolean; items: { kind: string; text?: string; at: string }[] }
const chatOf = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat as Row
const chatCount = async () => (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.length as number
const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
const openChat = async (first = '지수를 구해 줘') => {
  const r = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text: first, title: '지수 대화' } })
  const id = r.json().chat.id as string
  await idle(id)
  return id
}
const START = { agent: 'claude-code', model: 'sonnet', effort: 'low' }

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-start-'))
  repo = path.join(tmp, RID)
  fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
  fs.writeFileSync(at('workbench/research.yaml'), `${fs.readFileSync(at('workbench/research.yaml'), 'utf8').trimEnd()}\ntask-format: 2\n`)
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
})
afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
beforeEach(() => { fs.rmSync(at('workbench/tasks'), { recursive: true, force: true }); prompts.length = 0 })

describe('C5 · 작업을 만들고 새 대화에 맡긴다', () => {
  it('작업 추가: 고른 에이전트 · 모델로 대화를 열어 chat에 적고 1절을 첫 말로 보낸다', async () => {
    const { task } = await good(post('/tasks', { title: '지수 재기', task: 'L=48을 잰다', endCondition: '문헌과 같다', references: ['notes/a.md'], start: START }))
    expect(task.v2).toMatchObject({ planBy: 'user', chat: expect.any(String) })
    const chat = await chatOf(task.v2.chat)
    expect(chat).toMatchObject({ title: '지수 재기', agent: 'claude-code', model: 'sonnet' })
    expect(chat.items[0]).toMatchObject({ kind: 'user' })
    expect(chat.items[0]!.text).toContain('L=48을 잰다')
    await idle(task.v2.chat)
    expect(prompts[0]).toContain(task.id)
    expect(prompts[0]).toContain('문헌과 같다')
    expect(prompts[0]).toContain('notes/a.md')
    expect(prompts[0]).not.toContain('an earlier task')
  })
  it('완료 조건을 비우면 plan-by는 none이고, 에이전트의 제안은 사용자가 적은 목표를 덮거나 되풀이하지 않는다', async () => {
    const { task } = await good(post('/tasks', { title: 'Open end', task: 'L=48을 잰다', start: START }))
    expect(task.v2.planBy).toBe('none')
    await good(post('/task-reports', { chat: task.v2.chat, plan: { goal: '에이전트의 목표', endCondition: ['문헌과 같다'], plan: '1. 돌린다' } }, AGENT))
    const { v2 } = await read(task.id)
    expect(v2!.planBy).toBe('agent')
    expect(v2!.sections!.plan.startsWith('### 목표\n\nL=48을 잰다')).toBe(true)
    expect(v2!.sections!.plan).not.toContain('에이전트의 목표')
    expect(v2!.sections!.plan).toContain('- 문헌과 같다')
    expect(v2!.sections!.plan).toContain('1. 돌린다')
  })
  it('4절 「새 작업으로」: 새 작업과 대화를 만들고 started에 새 id를 적는다', async () => {
    const { taskId } = await good(post('/task-reports', { chat: 'c-next', title: 'Next source', summary: 's', next: [{ task: 'L=64를 잰다' }, { task: 'L=96을 잰다' }] }, AGENT))
    const from = await read(taskId)
    const { task, started } = await good(post(`/tasks/${taskId}/next`, { i: 1, action: 'start', edit: { start: START }, baseHash: from.hash }))
    expect(task.next[0]).toMatchObject({ started: started.id })
    expect(started.v2.chat).toBeTruthy()
    expect(started.references).toContain(from.file)
    // the new conversation is told that this reference is a task whose failed ways it reads first
    await idle(started.v2.chat)
    expect(prompts.find((x) => x.includes(started.id))).toMatch(new RegExp(`References to read first:\\n- ${from.file}\\n…/tasks/<id>\\.md = an earlier task \\(task_read with that id\\)\\. Before you choose a method, read what it already tried`))
    expect((await post(`/tasks/${taskId}/next`, { i: 1, action: 'start', edit: { start: START }, baseHash: task.hash })).statusCode).toBe(409)
    // a list that is sent stays as sent, also when empty: the dialog always sends one, so it fills in the parent itself (apps/web taskStartText.ts nextRefs)
    const emptied = await good(post(`/tasks/${taskId}/next`, { i: 2, action: 'start', edit: { start: START, references: [] }, baseHash: task.hash }))
    expect(emptied.started.references).toEqual([])
  })
  it('대화를 열지 못하면 작업 파일도 남지 않고, 에이전트는 대화를 열어 맡기지 못한다', async () => {
    const n = await chatCount()
    expect((await post('/tasks', { title: 'No account', task: 'x', start: { ...START, account: 'no-such-account' } }, { 'x-rw-screen': '1' })).statusCode).toBe(404)
    expect((await post('/tasks', { title: 'By agent', task: 'x', start: START }, AGENT)).statusCode).toBe(403)
    expect(files()).toEqual([])
    expect(await chatCount()).toBe(n)
  })
})

describe('C6 · 담당 대화', () => {
  /** 프로젝트의 주 대화 (12/26): 화면처럼 만들고, 열어서 기본 점검을 마친 뒤 돌려준다 */
  const mainChat = async () => {
    await app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: RID } })
    const chat = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { main?: boolean }) => c.main)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${chat.id}/open-main`, payload: {} })
    await idle(chat.id)
    return chat.id as string
  }
  const kid = (main: string, body: Record<string, unknown>) => app.inject({ method: 'POST', url: `/api/agent-chats/${main}/kids`, headers: AGENT, payload: body })
  const archive = (id: string) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/archive`, payload: { archived: true } })

  it('주 대화가 작업을 정해 하위 대화를 열면 그 대화가 작업을 맡고, 못 보낸 의견을 함께 받는다', async () => {
    const { taskId } = await good(post('/task-reports', { title: 'Outside', summary: 's', plan: { goal: '작업 파일의 목표', endCondition: ['e'], plan: 'p' }, claims: { add: [{ statement: '지수는 0.23', evidence: [] }] } }, AGENT))
    const seen = (await app.inject({ method: 'GET', url: `${R}/tasks/${taskId}/marks` })).json().claims[0].seen
    await good(post(`/tasks/${taskId}/claims/C-01/verdict`, { verdict: 'send-back', reason: '오차를 적어 줘', seen }))
    const main = await mainChat()
    const r = await kid(main, { taskId, task: '표부터 해 줘' })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ result: 'opened', title: 'Outside' })
    const id = r.json().id as string, { v2 } = await read(taskId)
    expect(v2).toMatchObject({ chat: id, planBy: 'agent' })
    expect(v2!.claims[0]!.sentAt).toBeTruthy()
    await idle(id)
    const said = prompts.find((p) => p.includes('표부터 해 줘'))!
    for (const x of [taskId, 'task_read', '오차를 적어 줘']) expect(said).toContain(x)
    // 1절은 옮겨 적지 않는다: 하위 대화가 작업 파일에서 읽는다
    expect(said).not.toContain('작업 파일의 목표')
    const [first] = (await chatOf(id)).items
    expect(first).toMatchObject({ kind: 'user' })
    expect(first!.text).toContain('표부터 해 줘')
    expect(first).not.toHaveProperty('task')
    // 맡은 대화가 일할 수 있으면 넘기지 않고, 주 대화도 보고하지 못한다
    const n = await chatCount()
    const no = await kid(main, { taskId })
    expect(no.statusCode).toBe(409)
    expect(no.json().error).toContain(id)
    expect(await chatCount()).toBe(n)
    expect((await post('/task-reports', { chat: main, taskId, process: 'x' }, AGENT)).statusCode).toBe(409)
    // 맡은 대화를 보관하면 덧붙일 말 없이도 넘긴다: 말풍선은 작업 제목이다
    await archive(id)
    const again = (await kid(main, { taskId })).json().id as string
    expect(again).not.toBe(id)
    expect((await read(taskId)).v2!.chat).toBe(again)
    expect((await chatOf(again)).items[0]!.text).toBe('Outside')
  })
  it('넘기지 못하는 작업이면 대화를 열지 않는다. 하위 대화는 작업을 넘기지 못한다', async () => {
    const main = await mainChat(), other = await openChat()
    const { taskId } = await good(post('/task-reports', { title: 'Closed one', summary: 's' }, AGENT))
    await good(post(`/tasks/${taskId}/close`, { kind: 'done' }))
    const n = await chatCount()
    expect((await kid(main, { taskId })).statusCode).toBe(409)
    expect((await kid(main, { taskId: '2026-01-01-none' })).statusCode).toBe(404)
    expect((await kid(main, { task: '제목 없음' })).statusCode).toBe(400)
    expect((await kid(other, { taskId })).statusCode).toBe(403)
    expect(await chatCount()).toBe(n)
  })
  it('완료 조건을 비운 작업을 넘기면 승인을 기다리지 말고 바로 시작하라고 한다', async () => {
    const main = await mainChat()
    const { task } = await good(post('/tasks', { title: 'Open end kid', task: '재기' }))
    const { id } = (await kid(main, { taskId: task.id })).json()
    await idle(id)
    expect(prompts.find((p) => p.includes('Open end kid'))).toMatch(/left the done condition open, so start right away[\s\S]*Do not ask for a plan approval first/)
  })
  it('주 대화는 맡은 대화가 없거나 보관된 작업에 taskId로 보고하고, 두 작업의 보고가 섞이지 않는다', async () => {
    const main = await mainChat(), owner = await openChat()
    const a = (await good(post('/task-reports', { title: 'Free', summary: 'a' }, AGENT))).taskId as string
    const b = (await good(post('/task-reports', { chat: owner, title: 'Held', summary: 'b' }, AGENT))).taskId as string
    const report = (taskId: string, process: string) => post('/task-reports', { chat: main, taskId, process }, AGENT)
    expect((await report(b, '이르다')).statusCode).toBe(409)
    await archive(owner)
    await good(report(a, 'A의 과정')); await good(report(b, 'B의 과정'))
    const [x, y] = [await read(a), await read(b)]
    expect([x.v2!.sections!.process, y.v2!.sections!.process]).toEqual(['A의 과정', 'B의 과정'])
    // 주 대화는 맡은 대화로 적히지 않는다
    expect([x.v2!.chat, y.v2!.chat]).toEqual([undefined, owner])
    // 주 대화가 아닌 대화는 보관된 대화의 작업에도 보고하지 못한다
    expect((await post('/task-reports', { chat: await openChat(), taskId: b, issues: 'x' }, AGENT)).statusCode).toBe(409)
  })
  it('담당이 아닌 대화의 보고는 거절하고 실행 기록은 받는다', async () => {
    const { taskId } = await good(post('/task-reports', { chat: 'c-owner', title: 'Owned', summary: 's' }, AGENT))
    const before = text(taskId)
    expect((await post('/task-reports', { chat: 'c-other', taskId, process: 'x' }, AGENT)).statusCode).toBe(409)
    expect(text(taskId)).toBe(before)
    await good(post('/task-runs', { chat: 'c-other', taskId, requestId: 'r', cmd: 'python run.py', result: '0.23' }, AGENT))
  })
})

describe('C7 · 주장으로 남기기', () => {
  it('작업이 없으면 만들고(질문 인용, plan-by none), 있으면 그 작업에 더한다. 고른 문장 그대로와 출처를 적는다', async () => {
    const chat = await openChat('지수를 구해 줘\n## 2. 꾸민 절')
    const answer = (await chatOf(chat)).items.find((i) => i.kind === 'text')!
    const one = await good(post('/claims-from-chat', { chat, at: answer.at, statement: '지수는 0.23이다.' }))
    expect(one.task).toMatchObject({ title: '지수 대화', v2: { chat, planBy: 'none', claims: [{ id: 'C-01', statement: '지수는 0.23이다.', from: { chat, turn: 2 } }] } })
    expect(one.task.v2.sections.plan).toContain('> 지수를 구해 줘\n> ## 2. 꾸민 절')
    expect(one.task.resultAt).toBeUndefined()
    const two = await good(post('/claims-from-chat', { chat, at: answer.at, statement: '오차는 2%다.' }))
    expect(two).toMatchObject({ claim: 'C-02', task: { id: one.task.id } })
    expect(files()).toHaveLength(1)
    expect((await post('/claims-from-chat', { chat, at: answer.at, statement: 'x' }, AGENT)).statusCode).toBe(403)
    expect((await post('/claims-from-chat', { chat, at: '2000-01-01', statement: 'x' })).statusCode).toBe(404)
  })
})

describe('C8 · 기록을 작업으로 전환', () => {
  it('할 일: 원문을 1절에 인용하고 링크를 붙이되 할 일은 열린 채로 둔다. 다시 전환하면 있는 작업을 연다', async () => {
    const { entry } = addComment(root(), 'project', { kind: '할 일', title: '프로젝트', text: '6×4 결과를 표로 정리' })
    const body = { title: '표 정리', task: '6×4 결과를 표로 정리', record: { target: 'project', id: entry.id }, start: START }
    const a = await good(post('/tasks', body))
    expect(a.task.v2.sections.plan).toContain('> 6×4 결과를 표로 정리')
    const rec = readComments(root(), 'project').comments.find((c) => c.id === entry.id)!
    expect(rec).toMatchObject({ kind: '할 일', state: '대기', body: '6×4 결과를 표로 정리' })
    expect(rec.answers.at(-1)!.body).toContain(`workbench/tasks/${a.task.id}.md`)
    expect(await good(post('/tasks', body))).toMatchObject({ already: true, task: { id: a.task.id } })
  })
  it('메모는 전환하지 않는다', async () => {
    const { entry } = addComment(root(), 'project', { kind: '메모', title: '프로젝트', text: '적어 둔 것' })
    expect((await post('/tasks', { title: 'x', task: 'x', record: { target: 'project', id: entry.id }, start: START })).statusCode).toBe(404)
  })
  for (const kind of ['지시', '질문'] as const) it(`${kind}: 원문을 1절에 인용하고, 기록에 링크를 붙이고, 에이전트가 할 목록에서 뺀다. 다시 전환하면 있는 작업을 연다`, async () => {
    const { entry } = addComment(root(), 'project', { kind, title: '프로젝트', text: '6×4 결과를 표로 정리해 줘' })
    appendAnswer(root(), 'project', entry.id, 'claude', '무엇을 기준으로 할까요?')
    appendAnswer(root(), 'project', entry.id, '사용자', 'Δ 기준', new Date(), '대기')
    expect(pendingQuestions(root(), kind).some((q) => q.id === entry.id)).toBe(true)
    const body = { title: '표 정리', task: '6×4 결과를 표로 정리해 줘', record: { target: 'project', id: entry.id }, start: START }
    const a = await good(post('/tasks', body))
    expect(a.task.v2).toMatchObject({ planBy: 'none' })
    expect(a.task.v2.sections.plan).toContain('> 6×4 결과를 표로 정리해 줘')
    expect(sourceRecord(a.task.v2.sections.plan)).toMatchObject({ target: 'project', id: entry.id })
    const rec = readComments(root(), 'project').comments.find((c) => c.id === entry.id)!
    expect(rec).toMatchObject({ kind, state: '답함', body: '6×4 결과를 표로 정리해 줘' })
    expect(rec.answers.at(-1)!.body).toContain(`workbench/tasks/${a.task.id}.md`)
    expect(isUserTurnRecord(rec)).toBe(false)
    expect(pendingQuestions(root(), kind).some((q) => q.id === entry.id)).toBe(false)
    const n = await chatCount()
    expect(await good(post('/tasks', body))).toMatchObject({ already: true, task: { id: a.task.id } })
    expect(files()).toHaveLength(1)
    expect(await chatCount()).toBe(n)
    expect((await post('/tasks', body, AGENT)).statusCode).toBe(403)
  })
})
