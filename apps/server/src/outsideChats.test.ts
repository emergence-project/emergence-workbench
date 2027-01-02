// 앱 밖 에이전트의 대화 읽기 (명세 195 PR 2: C1 · C2 · C3의 읽기)
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentRun.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { permsOf, setOutsidePerms } from './outsideAccess.js'
import { outsideLog } from './outsideLog.js'
import { tmp, useSampleApp } from './testkit.js'

const KEY = `sk-ant-${'a1'.repeat(20)}`
const runner: AgentRunner = async function* () { yield { type: 'text', text: `답입니다. someone@example.com 과 ${KEY}` }; yield { type: 'result', ok: true } }
useSampleApp()
let configDir: string, sent: string[]
let app: ReturnType<typeof buildApp>
beforeEach(() => {
  configDir = path.join(tmp, 'config')
  sent = []
  app = buildApp({ configDir, agentRunner: runner, agentCommits: false })
})
afterEach(async () => { await app.close() })

const injectFetch: typeof fetch = async (input, init) => {
  const u = new URL(String(input))
  const res = await app.inject({ method: 'GET', url: u.pathname + u.search, headers: Object.fromEntries(new Headers(init?.headers)) })
  sent.push(res.body)
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}
async function connect(): Promise<(name: string, args?: Record<string, unknown>) => Promise<string>> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch, outside: true }).connect(a)
  const c = new Client({ name: 'grok-shell-emergence-workbench', version: '0' })
  await c.connect(b)
  return async (name, args = {}) => JSON.stringify(await c.callTool({ name, arguments: args }))
}
const turn = (on: boolean, headers: Record<string, string> = { 'x-rw-screen': '1' }) => app.inject({ method: 'PUT', url: '/api/setup/outside/xai', payload: { chats: on }, headers })
async function newChat(): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '무지개 물음' } })
  expect(r.statusCode, r.body).toBe(200)
  const id: string = r.json().chat.id
  await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).body).toContain(KEY))
  return id
}

it('처음에는 꺼져 있다: 두 도구가 아무 내용도 주지 않고 켜는 자리를 알린다 (C1)', async () => {
  const id = await newChat(), call = await connect()
  expect((await app.inject({ method: 'GET', url: '/api/setup' })).json().outside.companies.map((c: { chats: boolean }) => c.chats)).toEqual(Array(5).fill(false))
  for (const out of [await call('chat_list'), await call('chat_read', { id })]) {
    expect(out).toMatch(/대화 읽기|Read conversations/)
    expect(out).not.toContain('무지개')
  }
})

it('켜면 목록과 대화를 읽고, 이메일과 열쇠는 서버를 떠나기 전에 가려진다. 끄면 바로 막힌다 (C3)', async () => {
  const id = await newChat(), call = await connect()
  expect((await turn(true)).statusCode).toBe(200)
  expect(await call('chat_list')).toContain(id)
  expect(await call('chat_list', { query: '없는말', archived: true })).toContain('0 conversations')
  const out = await call('chat_read', { id, last: 5 })
  expect(out).toContain('무지개 물음')
  expect(out).toContain('<email>')
  for (const body of sent) { expect(body).not.toContain(KEY); expect(body).not.toContain('someone@example.com') }
  expect(await call('chat_read', { id: 'no-such' })).toContain('isError')
  await turn(false)
  expect(await call('chat_read', { id })).not.toContain('무지개')
})

it('화면의 사용자만 켠다. 에이전트 도구로는 켜지 못한다 (C2)', async () => {
  const tries: Record<string, string>[] = [{}, { 'x-rw-agent': 'claude-code' }, { 'x-rw-agent': 'claude-code', 'x-rw-screen': '1' }]
  for (const h of tries) expect((await turn(true, h)).statusCode).toBe(403)
  expect(permsOf(configDir, 'xai')?.chats).toBe(false)
})

it('고른 프로젝트의 대화만 목록에 나오고 읽힌다 (C14)', async () => {
  const id = await newChat(), call = await connect()
  setOutsidePerms(configDir, 'xai', { chats: true, scope: ['elsewhere'] })
  expect(await call('chat_list')).toContain('0 conversations')
  const out = await call('chat_read', { id })
  expect(out).toContain('isError')
  expect(out).not.toContain('무지개')
  expect(outsideLog(configDir, 'xai').rows[0]).toMatchObject({ tool: 'chat_read', result: 'refused' })
  await call('chat_read', { id: 'none' })
  expect(outsideLog(configDir, 'xai').rows[0]).toMatchObject({ tool: 'chat_read', result: 'failed' })
  setOutsidePerms(configDir, 'xai', { scope: ['sample-research'] })
  expect(await call('chat_read', { id })).toContain('무지개 물음')
})

it('앱 밖이라는 표시가 없는 요청에는 주지 않는다', async () => {
  setOutsidePerms(configDir, 'xai', { chats: true })
  expect((await app.inject({ method: 'GET', url: '/api/outside/chats' })).statusCode).toBe(403)
})
