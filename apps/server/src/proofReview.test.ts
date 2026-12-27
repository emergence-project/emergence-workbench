// 증명 검토 (명세 110 C2 · C8 · C9 · C11의 서버 쪽): 첫 말의 자료, 쓰기 제한, kind: review 줄, 재확인 규칙, 옛 글, 저절로 보관.
// 에이전트는 가짜 실행기다: 실제 모델은 돌리지 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Chat } from '@rw/core/contract/agentChats'
import type { ClaimMarks, TaskMarks, TaskRuns } from '@rw/core/contract/tasks'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { fixture } from './testkit.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})

const RID = 'sample-research', R = `/api/researches/${RID}`, AGENT = { 'x-rw-agent': 'codex' }
let tmp: string, repo: string, app: ReturnType<typeof buildApp>, taskId: string, n = 0
const prompts = new Map<string, string>(), holds = new Map<string, () => void>()
const runner: AgentRunner = async function* (input) {
  prompts.set(input.chat!, input.prompt)
  await new Promise<void>((r) => { holds.set(input.chat!, r); input.signal.addEventListener('abort', () => r()) })
  yield { type: 'text' as const, text: '네.' }
  yield { type: 'result' as const, ok: true }
}
const post = (url: string, payload: Record<string, unknown>, headers = {}) => app.inject({ method: 'POST', url: `${R}${url}`, headers, payload })
const ok = async (p: ReturnType<typeof post>) => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() }
const get = async (url: string) => (await app.inject({ method: 'GET', url: `${R}${url}` })).json()
const runs = async () => await get(`/tasks/${taskId}/runs`) as TaskRuns
const mark = async (id = 'C-01') => ((await get(`/tasks/${taskId}/marks`)) as TaskMarks).claims.find((c) => c.id === id) as ClaimMarks
const hash = async () => (await get(`/tasks/${taskId}`)).task.v2.reportHash as string
const edit = async (body: Record<string, unknown>) => ok(post('/task-reports', { taskId, baseHash: await hash(), ...body }, AGENT))
const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
const open = (body: Record<string, unknown> = {}, headers = {}) => post(`/tasks/${taskId}/review`, { claim: 'C-01', start: {}, ...body }, headers)
const opened = async (body: Record<string, unknown> = {}) => {
  const chat = (await ok(open(body))).chat as string
  await vi.waitFor(() => expect(prompts.has(chat)).toBe(true))
  return { chat, prompt: prompts.get(chat)! }
}
const report = (chat: string, result: string, more: Record<string, unknown> = {}) => post('/task-reviews', { chat, requestId: `v${++n}`, result, note: '둘째 줄의 부호', ...more }, AGENT)
const judge = async (verdict: string, id = 'C-01') => ok(post(`/tasks/${taskId}/claims/${id}/verdict`, { verdict, seen: (await mark(id)).seen, ...(verdict === 'send-back' ? { reason: '다시' } : {}) }))
const PROCESS = '### 1) 유도\n\nA에서 B가 나온다.\n\n### 2) 마무리\n\n따라서 C다.\n'

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-review-'))
  repo = path.join(tmp, RID)
  fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
  const yaml = path.join(repo, 'workbench/research.yaml')
  fs.writeFileSync(yaml, `${fs.readFileSync(yaml, 'utf8').trimEnd()}\ntask-format: 2\n`)
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
})
beforeEach(async () => {
  taskId = (await ok(post('/task-reports', { title: `Proof ${++n}`, slug: `proof-${n}`, summary: '비밀 결론', process: PROCESS, claims: { add: [{ statement: 'C가 성립한다', condition: 'x > 0', evidence: [{ kind: 'reason', note: '비밀 근거' }] }, { statement: '다른 주장', evidence: [] }] } }, { 'x-rw-agent': 'wrote-by-agent' }))).taskId
  await ok(post('/task-runs', { taskId, requestId: 'r1', cmd: 'x', result: '비밀 계산' }, AGENT))
})
afterEach(async () => { for (const [chat, done] of holds) { done(); await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle')) } holds.clear() })
afterAll(async () => { for (const r of holds.values()) r(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('증명 검토 (명세 110)', () => {
  it('C8 첫 말은 주장 · 조건 · 고른 증명 · 1절만 담는다. 사용자만 열고, 없는 주장 · 제목은 거절한다', async () => {
    await ok(app.inject({ method: 'PUT', url: `${R}/tasks/${taskId}/plan`, payload: { baseHash: await hash(), text: '### 가정\n\nx는 실수다.\n\n### 계획\n\n비밀 계획' } }))
    await judge('approve')
    const { chat, prompt } = await opened({ part: '1) 유도' })
    for (const x of ['C가 성립한다', 'x > 0', 'A에서 B가 나온다.', 'x는 실수다.']) expect(prompt).toContain(x)
    const items = JSON.stringify((await chatOf(chat)).items)
    for (const x of ['따라서 C다', '비밀', 'wrote-by-agent', '다른 주장', 'approve']) { expect(prompt).not.toContain(x); expect(items).not.toContain(x) }
    expect((await opened()).prompt).toContain('따라서 C다.')
    expect((await open({}, AGENT)).statusCode).toBe(403)
    expect((await open({ claim: 'C-99' })).statusCode).toBe(404)
    expect((await open({ part: '없는 제목' })).statusCode).toBe(409)
  })

  it('C2 검토 대화는 proof_review_add만 쓰고, 다른 대화는 쓰지 못한다', async () => {
    const { chat } = await opened()
    const tools = async (id: string) => {
      const [a, b] = InMemoryTransport.createLinkedPair()
      await got.make!(undefined, undefined, id).connect(a)
      const c = new Client({ name: 'codex', version: '0' })
      await c.connect(b)
      return { c, tools: (await c.listTools()).tools }
    }
    const mine = await tools(chat), names = mine.tools.map((t) => t.name)
    expect(mine.tools.filter((t) => !t.annotations?.readOnlyHint).map((t) => t.name).filter((x) => x !== 'chat_title')).toEqual(['proof_review_add'])
    for (const x of ['task_read', 'task_list']) expect(names).not.toContain(x)
    expect((await chatOf(chat)).asked).toEqual({ kind: 'review', task: taskId, claim: 'C-01' })
    const plain = (await ok(app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text: 'hi' } }))).chat.id as string
    await vi.waitFor(() => expect(prompts.has(plain)).toBe(true))
    expect((await tools(plain)).tools.map((t) => t.name)).not.toContain('proof_review_add')
    for (const x of [plain, 'nobody']) expect((await report(x, 'objection')).statusCode).toBe(403)
    expect((await post('/task-runs', { taskId, chat, requestId: 'no', cmd: 'x', result: '1' }, AGENT)).statusCode).toBe(403)
    expect((await post('/task-reports', { taskId, chat, summary: 'x' }, AGENT)).statusCode).toBe(403)
    expect((await report(chat, 'proved')).statusCode).toBe(400)
    expect((await report(chat, 'objection', { note: ' ' })).statusCode).toBe(400)
    expect((await report(chat, 'objection', { supersedes: 'R1' })).statusCode).toBe(403)
    const r = await mine.c.callTool({ name: 'proof_review_add', arguments: { project: RID, requestId: 'tool', result: 'no-objection', note: '단계마다 봄' } })
    expect(JSON.stringify(r.content)).toContain('Recorded review R2')
  })

  it('C8 kind: review 줄로 덧붙고 cmd가 없으며, 실행으로 세지 않는다. 같은 requestId는 한 번만', async () => {
    const { chat } = await opened({ part: '1) 유도' })
    const id = (await ok(report(chat, 'no-objection', { requestId: 'same' }))).runId
    expect(await ok(report(chat, 'no-objection', { requestId: 'same' }))).toMatchObject({ runId: id, existing: true })
    expect((await report(chat, 'objection', { requestId: 'same' })).statusCode).toBe(409)
    const line = JSON.parse(fs.readFileSync(path.join(repo, `workbench/tasks/${taskId}.runs.jsonl`), 'utf8').trimEnd().split('\n').at(-1)!)
    expect(line).toMatchObject({ format: 1, id: 'R2', kind: 'review', agent: 'codex', chat, claim: 'C-01', part: '1) 유도', result: 'no-objection', note: '둘째 줄의 부호' })
    for (const k of ['cmd', 'commit', 'env']) expect(line).not.toHaveProperty(k)
    const all = await runs()
    expect(all.runs.map((r) => r.id)).toEqual(['R1'])
    expect(all.skipped).toBe(0)
    expect(all.reviews).toMatchObject([{ id: 'R2' }])
    expect(all.reviews![0]).not.toHaveProperty('old')
    expect((await ok(post('/task-runs', { taskId, requestId: 'r2', cmd: 'x', result: '1' }, AGENT))).runId).toBe('R3')
  })

  it('C9 반론은 승인한 주장을 재확인으로 돌린다. 나중의 「반론 못 찾음」은 지우지 않고, 다시 판정하면 사라진다', async () => {
    await judge('approve')
    const a = await opened()
    await ok(report(a.chat, 'objection'))
    expect(await mark()).toMatchObject({ result: 'changed' })
    expect((await mark()).items.filter((i) => i.now === 'changed')).toMatchObject([{ why: 'objection', text: '증명 검토 반론 있음 · R2' }])
    await ok(report((await opened()).chat, 'no-objection'))
    expect((await mark()).result).toBe('changed')
    await judge('approve')
    expect((await mark()).result).toBe('match')
    await ok(report((await opened()).chat, 'objection'))
    expect((await mark()).items.filter((i) => i.now === 'changed').map((i) => i.text)).toEqual(['증명 검토 반론 있음 · R4'])
  })

  it('C9 정정한 반론 · 반론 못 찾음 · 판단 불가 · 다른 주장의 반론은 재확인 사유가 아니다', async () => {
    await judge('approve')
    const { chat } = await opened(), id = (await ok(report(chat, 'objection'))).runId
    await ok(report(chat, 'no-objection', { supersedes: id }))
    await ok(report((await opened()).chat, 'inconclusive'))
    await ok(report((await opened({ claim: 'C-02' })).chat, 'objection'))
    expect((await mark()).result).toBe('match')
  })

  it('C9 판정 대기 · 멈춤 · 폐기 주장은 상태가 그대로이고, 보던 화면의 판정은 거절한다', async () => {
    const before = (await mark()).seen
    await ok(report((await opened()).chat, 'objection'))
    expect((await mark()).result).toBeUndefined()
    expect((await post(`/tasks/${taskId}/claims/C-01/verdict`, { verdict: 'approve', seen: before })).statusCode).toBe(409)
    for (const v of ['pause', 'discard']) { await judge(v); expect((await mark()).result).toBeUndefined() }
  })

  it('C9 고른 증명이 바뀌면 「옛 글을 검토함」이고 재확인 사유가 아니다. 다른 제목의 글이 바뀐 것은 상관없다', async () => {
    await judge('approve')
    await ok(report((await opened({ part: '1) 유도' })).chat, 'objection'))
    await edit({ process: PROCESS.replace('따라서', '그러므로') })
    expect((await runs()).reviews![0]!.old).toBeUndefined()
    expect((await mark()).result).toBe('changed')
    await edit({ process: PROCESS.replace('B가', 'B′가') })
    expect((await runs()).reviews![0]!.old).toBe(true)
    expect((await mark()).result).toBe('match')
  })

  it('C9 검토하는 사이 글이 바뀌면 건넨 글의 해시로 적어 옛 글을 본 것이 된다', async () => {
    const { chat } = await opened()
    await edit({ claims: { update: [{ id: 'C-01', condition: 'x > 1' }] } })
    await ok(report(chat, 'objection'))
    expect((await runs()).reviews![0]!.old).toBe(true)
  })

  it('C11 반론 있음 · 못 찾음은 보관하고, 판단 불가는 두고 본다', async () => {
    const end = async (result: string) => {
      const { chat } = await opened()
      await ok(report(chat, result))
      holds.get(chat)!()
      await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
      return chat
    }
    const a = await end('objection'), b = await end('inconclusive')
    await vi.waitFor(async () => expect((await chatOf(a)).archived).toBe(true))
    expect((await chatOf(b)).archived).toBe(false)
  })
})
