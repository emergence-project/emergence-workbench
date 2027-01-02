// 앱 밖 에이전트의 접속 막기 (명세 195 PR 1: C9 · C11)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { agentRegistered } from './agentSeen.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { blockedOutside, outsideKeyOf, outsideName, setOutsideAccess } from './outsideAccess.js'

let tmp: string, configDir: string
let app: ReturnType<typeof buildApp>
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-outside-'))
  configDir = path.join(tmp, 'config')
  app = buildApp({ configDir })
})
afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

const injectFetch: typeof fetch = async (input, init) => {
  const u = new URL(String(input))
  const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, headers: Object.fromEntries(new Headers(init?.headers)), ...(init?.body != null && { payload: String(init.body) }) })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}
async function connect(name: string, outside = true): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch, ...(outside ? { outside } : { chat: 'c-1' }) }).connect(a)
  const client = new Client({ name, version: '0' })
  await client.connect(b)
  return client
}
const call = async (c: Client, name: string) => JSON.stringify(await c.callTool({ name, arguments: {} }))
const allow = (key: string, allowed: boolean, headers: Record<string, string> = { 'x-rw-screen': '1' }) =>
  app.inject({ method: 'PUT', url: `/api/setup/agents/${key}/access`, payload: { allowed }, headers })

describe('앱 밖 에이전트의 접속 막기', () => {
  it('밝힌 이름으로 줄을 가른다', () => {
    const of = (n: string | undefined) => outsideKeyOf(outsideName(n))
    expect(['claude-code', 'claude-ai', 'Claude Desktop', 'codex-mcp-client', 'antigravity-client', 'grok-shell-emergence-workbench', 'grok-shell-claude-code', 'gemini-cli-mcp-client', '한글 이름', '', undefined].map(of))
      .toEqual(['claude-code', 'claude-desktop', 'claude-desktop', 'codex', 'antigravity', 'grok', 'grok', 'other', 'other', 'other', 'other'])
    expect(outsideKeyOf('%E0%A4%A')).toBe('other')
  })

  it('막으면 열려 있던 접속도 어느 도구든 못 쓰고, 다시 켜면 바로 쓴다. 다른 에이전트와 앱 안 대화는 그대로다 (C9)', async () => {
    const codex = await connect('codex-mcp-client'), claude = await connect('claude-code'), inApp = await connect('codex-mcp-client', false)
    expect(await call(codex, 'project_list')).not.toContain('isError')
    const r = await allow('codex', false)
    expect(r.statusCode).toBe(200)
    expect(r.json().agents.find((a: { key: string }) => a.key === 'codex').blocked).toBe(true)
    // rules의 안전 규칙은 서버를 부르지 않고도 답하던 도구다
    for (const { name } of (await codex.listTools()).tools) {
      const out = await codex.callTool({ name, arguments: {} }).then((x) => JSON.stringify(x), (e: unknown) => String(e))
      expect(out, name).toMatch(/접속을 막았습니다|blocked this agent|Invalid arguments|validation/i)
    }
    expect(await call(codex, 'rules')).toMatch(/접속을 막았습니다|blocked this agent/)
    for (const c of [claude, inApp]) expect(await call(c, 'rules')).not.toContain('isError')
    await allow('codex', true)
    expect(await call(codex, 'rules')).not.toContain('isError')
  })

  it('목록에 없는 이름은 「그 밖의 에이전트」로 막는다 (C11)', async () => {
    const cursor = await connect('cursor')
    expect(await call(cursor, 'project_list')).not.toContain('isError')
    const v = (await allow('other', false)).json()
    expect(v.otherAgents).toMatchObject({ blocked: true, at: expect.any(String) })
    expect(await call(cursor, 'project_list')).toContain('isError')
  })

  it('화면의 사용자만 바꾼다. 막힌 에이전트도 다른 에이전트도 풀지 못한다 (C11)', async () => {
    await allow('codex', false)
    const tries: Record<string, string>[] = [{}, { 'x-rw-agent': 'claude-code' }, { 'x-rw-agent': 'claude-code', 'x-rw-screen': '1' }, { 'x-rw-screen': '1', 'x-rw-outside': 'codex' }]
    for (const h of tries) expect((await allow('codex', true, h)).statusCode).toBe(403)
    expect([...blockedOutside(configDir)]).toEqual(['codex'])
    expect((await allow('nobody', false)).statusCode).toBe(404)
  })

  it('막은 것은 앱을 다시 켜도 남고, 파일이 깨지면 모두 막은 것으로 본다', () => {
    expect(blockedOutside(configDir).size).toBe(0)
    setOutsideAccess(configDir, 'grok', false)
    expect([...blockedOutside(configDir)]).toEqual(['grok'])
    fs.writeFileSync(path.join(configDir, 'outside-access.json'), '{ broken')
    expect(blockedOutside(configDir).size).toBe(6)
  })

  it('Antigravity와 Grok의 등록을 그 설정 파일에서 읽는다. 빈 파일은 등록 안 된 것 (C10)', () => {
    const agy = path.join(tmp, '.gemini', 'config'), grok = path.join(tmp, '.grok')
    fs.mkdirSync(agy, { recursive: true }); fs.mkdirSync(grok)
    fs.writeFileSync(path.join(agy, 'mcp_config.json'), '')
    expect(agentRegistered(tmp)).toEqual([])
    fs.writeFileSync(path.join(agy, 'mcp_config.json'), JSON.stringify({ mcpServers: { 'emergence-workbench': { command: 'node', args: ['x'], disabled: false } } }))
    fs.writeFileSync(path.join(grok, 'config.toml'), '[mcp_servers.emergence-workbench]\ncommand = "node"\n')
    expect(agentRegistered(tmp)).toEqual(['Grok', 'Antigravity'])
  })
})
