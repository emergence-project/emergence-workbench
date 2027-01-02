// 앱 밖 에이전트의 회사별 권한과 이력 (명세 195 PR 2: C14 · C15)
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeEach, expect, it } from 'vitest'
import type { OutsideLog, OutsidePerms } from '@rw/core/contract/outside'
import { createMcpServer } from './mcp.js'
import { setOutsidePerms } from './outsideAccess.js'
import { noteOutside, outsideLog } from './outsideLog.js'
import { SERVER_PLUGINS } from './plugins/index.js'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()
const P = 'sample-research'
let configDir: string
const ALL: OutsidePerms = { allowed: true, projects: true, library: true, chats: true, write: true, say: true, scope: null }
beforeEach(() => { configDir = path.join(tmp, 'config'); setOutsidePerms(configDir, 'openai', ALL) })

const injectFetch: typeof fetch = async (input, init) => {
  const u = new URL(String(input)), m = init?.method
  const res = await app.inject({ method: m === 'POST' || m === 'PATCH' || m === 'PUT' ? m : 'GET', url: u.pathname + u.search, headers: Object.fromEntries(new Headers(init?.headers)), ...(init?.body != null && { payload: String(init.body) }) })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}
async function connect(): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch, outside: true, plugins: SERVER_PLUGINS }).connect(a)
  const c = new Client({ name: 'codex-mcp-client', version: '0' })
  await c.connect(b)
  return c
}
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => JSON.stringify(await c.callTool({ name, arguments: args }))

interface Shape { type?: string; enum?: unknown[]; const?: unknown; anyOf?: Shape[]; items?: Shape; properties?: Record<string, Shape>; required?: string[] }
/** 도구의 칸을 그럴듯한 값으로 채운다 */
function fill(key: string, s: Shape): unknown {
  if (s.enum) return s.enum[0]
  if (s.const !== undefined) return s.const
  if (s.anyOf?.[0]) return fill(key, s.anyOf[0])
  if (s.type === 'array') return [fill(key, s.items ?? {})]
  if (s.type === 'object') return Object.fromEntries((s.required ?? []).map((k) => [k, fill(k, s.properties?.[k] ?? {})]))
  if (s.type === 'integer' || s.type === 'number') return 1
  return s.type === 'boolean' ? true : key === 'project' ? P : key
}
/** 칸이 모두 선택이라 채우지 않으면 서버를 부르기 전에 끝나는 도구 */
const MORE: Record<string, object> = { record_add: { target: 'project' }, task_read: { id: 't' }, note_info: { description: 'x' }, concept_edit: { title: 'x' } }
const NO = /사용자가 이 에이전트의 회사에|고른 프로젝트만 읽습니다/
async function refusedTools(c: Client): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>()
  for (const t of (await c.listTools()).tools) {
    const args = { ...Object(fill('', t.inputSchema as Shape)) as Record<string, unknown>, ...(t.inputSchema.properties && 'project' in t.inputSchema.properties && { project: P }), ...MORE[t.name] }
    const r = await call(c, t.name, args).catch((e: unknown) => String(e))
    expect(r, t.name).not.toContain('앱 밖 에이전트가 쓸 수 없는 주소') // needOf의 표에 빠진 주소
    out.set(t.name, NO.test(r))
  }
  return out
}
const LOCAL = ['rules', 'about', 'app_version', 'feedback_list', 'feedback_read', 'feedback_release', 'feedback_answer', 'feedback_report', 'feedback_report_results', /* 앱 안의 확인 대화만 적는다: 앱 밖에서는 늘 스스로 거절한다 */ 'verification_meaning']
const files = (): string => fs.readdirSync(path.join(repo, 'workbench'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(md|ya?ml)$/.test(f)).sort().map((f) => `${f}\n${fs.readFileSync(path.join(repo, 'workbench', f), 'utf8')}`).join('\n')

it('모두 켜면 앱 밖의 어느 도구도 권한으로 막히지 않고, 표에 없는 주소를 부르지 않는다', async () => {
  const r = await refusedTools(await connect())
  expect([...r].filter(([, no]) => no).map(([n]) => n)).toEqual([])
}, 60_000)

it('접속만 받고 모두 끄면 사용법과 피드백 도구만 되고, 아무것도 바뀌지 않는다 (C14)', async () => {
  setOutsidePerms(configDir, 'openai', { projects: false, library: false, chats: false, write: false })
  const c = await connect(), before = files(), r = await refusedTools(c)
  // 부르기 전에 입력을 살피다 끝난 도구는 아무것도 읽지 못한 것이다: 이름으로 확인한다
  const passed = [...r].filter(([, no]) => !no).map(([n]) => n)
  expect(passed.filter((n) => !LOCAL.includes(n))).toEqual([])
  expect(files()).toBe(before)
}, 60_000)

it('쓰기를 끄면 읽기는 되고 고치는 것은 막힌다 (C14)', async () => {
  setOutsidePerms(configDir, 'openai', { write: false })
  const c = await connect(), before = files()
  expect(await call(c, 'note_list', { project: P })).not.toContain('isError')
  expect(await call(c, 'changes_since', { project: P })).not.toMatch(NO)
  for (const [n, a] of [['journal_add', { project: P, text: 'x' }], ['task_add', { project: P, title: 'x', task: 'x' }], ['concept_new', { title: 'x' }], ['day_memo_add', { text: 'x' }],
    ['note_edit', { project: P, file: 'workbench/notes/a.md', baseHash: 'x', edits: [{ old: 'a', new: 'b', reason: 'c' }] }]] as const) expect(await call(c, n, a), n).toMatch(NO)
  expect(files()).toBe(before)
})

it('고르지 않은 프로젝트는 목록과 찾기에 없고, 읽지도 고치지도 못한다 (C14)', async () => {
  setOutsidePerms(configDir, 'openai', { scope: ['elsewhere'] })
  const c = await connect()
  expect(await call(c, 'project_list')).not.toContain(P)
  expect(await call(c, 'note_search', { query: '의' })).not.toContain(P)
  for (const [n, a] of [['project_status', { project: P }], ['note_list', { project: P }], ['edit_review_list', { project: P }], ['edit_review_list', {}], ['overview', {}], ['day_memo_list', {}], ['journal_add', { project: P, text: 'x' }],
    ['note_edit', { project: P, file: 'workbench/notes/a.md', baseHash: 'x', edits: [{ old: 'a', new: 'b', reason: 'c' }] }]] as const) expect(await call(c, n, a), n).toMatch(NO)
  setOutsidePerms(configDir, 'openai', { scope: [P] })
  expect(await call(c, 'project_list')).toContain(P)
  expect(await call(c, 'project_status', { project: P })).not.toContain('isError')
})

it('읽음 · 고침 · 막힘과 권한을 바꾼 것이 한 번에 한 줄로 남고, 글의 내용은 남지 않는다 (C15)', async () => {
  const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/setup/outside/openai', payload, headers: { 'x-rw-screen': '1' } })
  const log = async (q = ''): Promise<OutsideLog> => (await app.inject({ url: `/api/setup/outside/log?company=openai${q}`, headers: { 'x-rw-screen': '1' } })).json()
  fs.rmSync(path.join(configDir, 'outside-log.jsonl'), { force: true }) // 앞 시험이 적은 것
  const c = await connect()
  await call(c, 'project_status', { project: P })
  await call(c, 'journal_add', { project: P, text: '비밀스러운 글' })
  await put({ chats: false })
  await call(c, 'chat_list', { query: '찾은말' })
  const { rows } = await log()
  expect(rows).toHaveLength(4)
  expect(rows[0]).toMatchObject({ tool: 'chat_list', area: 'chats', result: 'refused', agent: 'codex' })
  expect(rows[1]).toMatchObject({ set: { perm: 'chats', to: false } })
  expect(rows[2]).toMatchObject({ tool: 'journal_add', area: 'projects', write: true, project: P })
  expect(rows[3]).toMatchObject({ tool: 'project_status', area: 'projects', project: P })
  expect(rows[3]).not.toHaveProperty('write')
  expect((await log('&kind=changed')).rows.map((r) => r.tool ?? 'set')).toEqual(['chat_list', 'set', 'journal_add'])
  expect((await app.inject({ url: '/api/setup/outside/log?company=google', headers: { 'x-rw-screen': '1' } })).json().rows).toEqual([])
  const raw = fs.readFileSync(path.join(configDir, 'outside-log.jsonl'), 'utf8')
  expect(raw).not.toMatch(/비밀스러운|찾은말/)
})

it('이력은 쪽으로 나누고, 커지면 앞 파일 하나만 남긴다', () => {
  const file = path.join(configDir, 'outside-log.jsonl')
  fs.writeFileSync(file, `${'x'.repeat(2_000_001)}\n`)
  for (let i = 0; i < 25; i++) noteOutside(configDir, { company: 'openai', agent: 'codex', tool: `t${i}` })
  expect(fs.existsSync(`${file}.1`)).toBe(true)
  const a = outsideLog(configDir, 'openai')
  expect([a.rows.length, a.more, a.rows[0]?.tool]).toEqual([20, true, 't24'])
  expect(outsideLog(configDir, 'openai', 'all', 20)).toMatchObject({ more: false, rows: { length: 5 } })
})
