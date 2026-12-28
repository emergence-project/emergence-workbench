// 달력 메모 도구 (12/28): 에이전트가 앱 서버를 거쳐 읽고 적고 고친다. 지우기 · 끝냄 · 옮기기 도구는 없다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Memos } from '@rw/core/contract/memos'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { isResearchWrite } from './mcpToolKinds.js'

let root: string, app: FastifyInstance
beforeEach(() => {
  root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-mcp-memos-'))
  app = buildApp({ configDir: path.join(root, 'config'), feedbackDir: path.join(root, 'feedback') })
})
afterEach(async () => { await app.close(); fs.rmSync(root, { recursive: true, force: true }) })

async function connect() {
  const f = (async (input: string | URL, init?: RequestInit) => {
    const u = new URL(String(input)), body = init?.body
    const method = init?.method === 'POST' ? 'POST' : init?.method === 'PATCH' ? 'PATCH' : 'GET'
    const res = await app.inject({ method, url: u.pathname + u.search, ...(body && { payload: String(body), headers: { 'content-type': 'application/json' } }) })
    return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f }).connect(a)
  const client = new Client({ name: 'claude-code', version: '0' })
  await client.connect(b)
  return { client, call: async (name: string, args: Record<string, unknown> = {}) => JSON.stringify((await client.callTool({ name, arguments: args })).content) }
}
const memos = async () => (await app.inject({ url: '/api/memos' })).json<Memos>().memos

describe('달력 메모 도구', () => {
  it('적고, 읽고, 고친다. 화면은 누가 고쳤는지와 고치기 전 글을 받는다', async () => {
    await app.inject({ method: 'POST', url: '/api/memos', payload: { text: '사용자의 메모' } })
    const { call } = await connect()
    const [mine] = await memos()
    expect(await call('day_memo_list')).toContain(mine!.hash)
    expect(await call('day_memo_edit', { id: mine!.id, baseHash: mine!.hash, text: '사용자의 메모\n\n- 더한 줄' })).toContain('Saved')
    expect((await memos())[0]).toMatchObject({ text: '사용자의 메모\n\n- 더한 줄', agent: { by: 'claude-code', before: '사용자의 메모' } })
    // 그새 바뀐 메모는 덮어쓰지 않는다
    await call('day_memo_edit', { id: mine!.id, baseHash: mine!.hash, text: '옛 hash로' })
    expect((await memos())[0]!.text).toContain('더한 줄')
    expect(await call('day_memo_add', { text: '에이전트의 메모 #세미나' })).toContain('Added')
    expect((await memos()).find((m) => m.text.startsWith('에이전트의'))?.agent).toMatchObject({ by: 'claude-code' })
  })

  it('끝낸 메모는 달라고 할 때만 준다', async () => {
    await app.inject({ method: 'POST', url: '/api/memos', payload: { text: '끝낸 일' } })
    const [m] = await memos()
    await app.inject({ method: 'PATCH', url: `/api/memos/${m!.id}`, payload: { baseHash: m!.hash, done: true } })
    const { call } = await connect()
    expect(await call('day_memo_list')).not.toContain('끝낸 일')
    expect(await call('day_memo_list', { done: true })).toContain('끝낸 일')
  })

  it('지우기 · 끝냄 도구는 없고, 어느 프로젝트의 쓰기도 아니다', async () => {
    const { client } = await connect()
    expect((await client.listTools()).tools.map((t) => t.name).filter((n) => n.startsWith('day_memo')).sort()).toEqual(['day_memo_add', 'day_memo_edit', 'day_memo_list'])
    for (const n of ['day_memo_add', 'day_memo_edit']) expect(isResearchWrite(n)).toBe(false)
  })
})
