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
    const { taskId } = await good(post('/task-reports', { chat: 'c-next', title: 'Next source', summary: 's', next: [{ task: 'L=64를 잰다' }] }, AGENT))
    const from = await read(taskId)
    const { task, started } = await good(post(`/tasks/${taskId}/next`, { i: 1, action: 'start', edit: { start: START }, baseHash: from.hash }))
    expect(task.next[0]).toMatchObject({ started: started.id })
    expect(started.v2.chat).toBeTruthy()
    expect(started.references).toContain(from.file)
    expect((await post(`/tasks/${taskId}/next`, { i: 1, action: 'start', edit: { start: START }, baseHash: task.hash })).statusCode).toBe(409)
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
  it('맡은 대화가 없는 작업을 새 대화에 맡기고, 전달하지 못한 의견을 함께 보낸다', async () => {
    const { taskId } = await good(post('/task-reports', { title: 'Outside', summary: 's', claims: { add: [{ statement: '지수는 0.23', evidence: [] }] } }, AGENT))
    const seen = (await app.inject({ method: 'GET', url: `${R}/tasks/${taskId}/marks` })).json().claims[0].seen
    await good(post(`/tasks/${taskId}/claims/C-01/verdict`, { verdict: 'send-back', reason: '오차를 적어 줘', seen }))
    expect((await post(`/tasks/${taskId}/hand-over`, { start: START }, AGENT)).statusCode).toBe(403)
    const { task } = await good(post(`/tasks/${taskId}/hand-over`, { start: START }))
    expect(task.v2.chat).toBeTruthy()
    expect(task.v2.claims[0].sentAt).toBeTruthy()
    await idle(task.v2.chat)
    expect(prompts.at(-1)).toContain('오차를 적어 줘')
    // 맡은 대화가 살아 있으면 넘기지 않는다
    expect((await post(`/tasks/${taskId}/hand-over`, { start: START })).statusCode).toBe(409)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${task.v2.chat}/archive`, payload: { archived: true } })
    const again = await good(post(`/tasks/${taskId}/hand-over`, { start: START }))
    expect(again.task.v2.chat).not.toBe(task.v2.chat)
  })
  it('카드에서 고친 할 말 · 1절 · 참고 자료가 새 대화의 첫 말과 작업 문서에 같이 들어간다', async () => {
    const { taskId } = await good(post('/task-reports', { title: 'Card', summary: 's', plan: { goal: '옛 목표', endCondition: ['옛 조건'], plan: '옛 계획' } }, AGENT))
    const was = await read(taskId), old = was.v2!.reportHash
    const plan = '### 목표\n\n새 목표\n\n### 완료 조건\n\n- 표를 낸다'
    const refs = ['workbench/notes/a/note.md', '[[평면 그래프]]', '[@heawood1890]']
    // 절을 깨는 글 · 낡은 baseHash는 대화를 열기 전에 거절한다
    const n = await chatCount()
    expect((await post(`/tasks/${taskId}/hand-over`, { start: START, plan: 'x\n## 2. 꾸민 절', baseHash: old })).statusCode).toBe(400)
    expect((await post(`/tasks/${taskId}/hand-over`, { start: START, plan, baseHash: 'a.b.c.d' })).statusCode).toBe(409)
    expect((await post(`/tasks/${taskId}/hand-over`, { start: START, plan })).statusCode).toBe(400)
    expect(await chatCount()).toBe(n)
    const { task } = await good(post(`/tasks/${taskId}/hand-over`, { start: START, say: '- 표부터 해 줘', plan, references: refs, baseHash: old }))
    expect(task).toMatchObject({ references: refs, v2: { planBy: 'user', sections: { plan, summary: 's' } } })
    await idle(task.v2.chat)
    for (const x of ['- 표부터 해 줘', plan, '- [[평면 그래프]]', 'read_concept', 'read_paper_text', 'Section 1 is locked']) expect(prompts.at(-1)).toContain(x)
    expect(prompts.at(-1)).not.toContain('옛 목표')
    const [first] = (await chatOf(task.v2.chat)).items
    expect(first).toMatchObject({ kind: 'user', text: '- 표부터 해 줘', task: { id: taskId, title: 'Card', plan, references: refs } })
  })
  it('고치지 않고 맡기면 1절의 확인 상태가 그대로이고, 완료 조건을 비운 채 목표만 고치면 에이전트가 제안할 수 있다', async () => {
    const a = (await good(post('/task-reports', { title: 'Keep', summary: 's', plan: { goal: 'g', endCondition: ['e'], plan: 'p' } }, AGENT))).taskId
    const kept = await good(post(`/tasks/${a}/hand-over`, { start: START, say: '시작해 줘' }))
    expect(kept.task.v2).toMatchObject({ planBy: 'agent' })
    const b = (await good(post('/tasks', { title: 'Open end', task: '재기' }))).task
    const open = await good(post(`/tasks/${b.id}/hand-over`, { start: START, plan: '### 목표\n\n다시 재기', baseHash: b.v2.reportHash }))
    expect(open.task.v2).toMatchObject({ planBy: 'none', sections: { plan: '### 목표\n\n다시 재기' } })
    await idle(open.task.v2.chat)
    expect(prompts.at(-1)).toContain('left the done condition open')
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
