// 중앙의 설정 읽기 (12/27, app_version settings: true · GET /api/settings/now): 읽기만 하고, 계정 · 열쇠 · 주소는 나오지 않고, 읽지 못한 값은 그렇다고 적는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, describe, expect, it } from 'vitest'
import { SettingsNow } from '@rw/core/contract/settingsNow'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'
import { createMcpServer } from './mcp.js'
import { settingsText } from './mcpSettingsNow.js'
import { plainReason } from './routes/settingsNow.js'

const URL_ = 'https://studio.example.ts.net'
const open: ReturnType<typeof buildApp>[] = []
const dirs: string[] = []
afterEach(async () => {
  for (const a of open.splice(0)) await a.close()
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

/** server = 서버로 정한 컴퓨터 (없으면 정하지 않음), fake = 서버의 답 */
function start(server?: string, fake?: typeof fetch) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-settings-now-'))
  dirs.push(dir)
  const backup = path.join(dir, 'backup')
  const configDir = path.join(dir, 'config')
  // 다른 기기가 올린 정보: 계정 이름이 들어 있다
  fs.mkdirSync(path.join(backup, '_settings', 'laptop'), { recursive: true })
  fs.writeFileSync(path.join(backup, '_settings', 'laptop', 'device.yaml'), `name: laptop\nlabel: My Laptop\nseen: ${new Date().toISOString()}\nversion: b7e04c2\naccounts:\n  - { kind: github, name: secret-login }\n  - { kind: claude, name: secret-account, plan: Max }\n`)
  if (server) writeServerConfig(backup, { machine: server, label: 'Studio', url: URL_ })
  const app = buildApp({ configDir, backup: { dir: backup, remote: null }, chatPlace: { fetch: fake ?? (() => Promise.reject(new Error('no server'))), socket: () => ({ on: () => {}, close: () => {} }) } })
  open.push(app)
  const files = () => Object.fromEntries(fs.readdirSync(configDir).filter((f) => f.endsWith('.yaml')).map((f) => [f, fs.readFileSync(path.join(configDir, f), 'utf8')]))
  return { app, files, secret: readServerConfig([backup])?.secret, read: async () => SettingsNow.parse((await app.inject({ method: 'GET', url: '/api/settings/now' })).json()) }
}
const answer = (v: unknown): typeof fetch => async () => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } })

async function client(app: ReturnType<typeof buildApp>, central: boolean): Promise<Client> {
  const f = (async (input: string | URL) => {
    const u = new URL(String(input))
    const r = await app.inject({ method: 'GET', url: u.pathname + u.search })
    return new Response(r.body, { status: r.statusCode, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:5174', chat: 'c0', central, fetch: f }).connect(a)
  const c = new Client({ name: 'test', version: '0' })
  await c.connect(b)
  return c
}
const textOf = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { text: string }[])[0]!.text

describe('지금 켜진 설정 읽기', () => {
  it('서버를 정하지 않았으면 이 컴퓨터의 값이고, 바꾼 설정이 그대로 보인다', async () => {
    const { app, read } = start()
    await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { feedback: 'instant', merge: 'approved', minutes: 60, questions: 'daily', at: '07:00', limits: { chats: 2, compactCentralPct: 20 } } })
    const s = await read()
    expect(s.server).toBeNull()
    expect(s.feedback).toMatchObject({ pick: 'instant', merge: 'approved', minutes: 60 })
    expect(s.chats).toMatchObject({ picked: 2, running: 0, queued: 0 })
    expect(s.compact).toEqual({ central: 20, other: 40 })
    const out = settingsText(s)
    expect(out).toContain('Server computer: none set')
    expect(out).toContain('hand off automatic · merge after the user approves · limit per turn 60 min')
    expect(out).toContain('answers questions once a day at 07:00, instructions on request')
    expect(out).toContain('picked 2, computer maximum')
    expect(out).toMatch(/My Laptop: on · app b7e04c2/)
    expect(out).toContain('Feedback in the cloud: not read (this app has no feedback folder)')
  })

  it('「클라우드에서 처리」는 설정 화면에서 켠 값이다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-settings-now-'))
    dirs.push(dir)
    const app = buildApp({ configDir: path.join(dir, 'config'), feedbackDir: path.join(dir, 'feedback') })
    open.push(app)
    const cloud = async () => settingsText(SettingsNow.parse((await app.inject({ method: 'GET', url: '/api/settings/now' })).json()))
    expect(await cloud()).toContain('Feedback in the cloud: off')
    await app.inject({ method: 'PUT', url: '/api/feedback/cloud', payload: { enabled: true } })
    expect(await cloud()).toContain('Feedback in the cloud: on')
  })

  it('이 컴퓨터가 서버면 그렇게 보인다', async () => {
    const s = await start(machineName()).read()
    expect(s.server).toMatchObject({ name: 'Studio', this: true })
    expect(s.feedback?.place).toBeUndefined()
    expect(settingsText(s)).toContain('Server computer: Studio (this computer)')
  })

  it('다른 컴퓨터가 서버면 피드백 값은 서버의 것이고, 서버와 맞춘 맥에서도 이 맥의 설정을 바꾸지 않는다. 옛 서버가 보내지 않은 칸은 이 맥 값으로 채우지 않는다', async () => {
    const methods: string[] = []
    const reply = answer({ instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'instant', merge: 'never', minutes: 10, per: { 'claude-code': { trust: 'read', role: 'write' } }, review: 'edits', kinds: { base: { trust: 'read' } }, limits: { chats: 1 } })
    const { app, files, read } = start('studio', (u, init) => { methods.push(init?.method ?? 'GET'); return reply(u, init) })
    // 화면을 열지 않고 맞춤만 켠 상태로 만든다 (설정 화면의 읽기는 서버 값을 이 맥에 적는다)
    await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { sync: 'on' } })
    const file = path.join(dirs[0]!, 'config', 'config.yaml')
    const was = files()
    expect(fs.existsSync(file)).toBe(true)
    methods.length = 0
    const other = answer({ feedback: 'manual', merge: 'green', minutes: 30, per: { 'claude-code': { trust: 'auto', role: 'write' } }, review: 'off', kinds: { base: { trust: 'auto' } }, limits: { chats: 5 } })
    const again = buildApp({ configDir: path.join(dirs[0]!, 'config'), backup: { dir: path.join(dirs[0]!, 'backup'), remote: null }, chatPlace: { fetch: (u, init) => { methods.push(init?.method ?? 'GET'); return other(u, init) }, socket: () => ({ on: () => {}, close: () => {} }) } })
    open.push(again)
    const s = SettingsNow.parse((await again.inject({ method: 'GET', url: '/api/settings/now' })).json())
    expect(s.feedback).toEqual({ place: 'Studio', pick: 'manual', merge: 'green', minutes: 30 })
    expect(settingsText(s)).toContain('proposal screening not read (the server app is older)')
    expect(files()).toEqual(was)
    expect(new Set(methods)).toEqual(new Set(['GET']))
    expect((await read()).feedback?.merge).toBe('never')
  })

  it('서버에 닿지 않으면 이 맥 값으로 대신하지 않고 「not read」와 까닭을 적고, 주소와 열쇠는 뺀다', async () => {
    const { read } = start('studio', () => Promise.reject(new Error(`getaddrinfo ENOTFOUND studio.example.ts.net (${URL_}/api, 100.64.0.7:443)`)))
    const s = await read()
    expect(s.feedback).toBeUndefined()
    const out = settingsText(s)
    expect(out).toMatch(/App feedback: not read \(could not read them from the server: getaddrinfo ENOTFOUND <address>/)
    expect(out).not.toMatch(/ts\.net|100\.64|https?:/)
  })

  it('계정 이름 · 메일 · 열쇠 · 서버 주소는 응답에도 글에도 없다', async () => {
    const { app, read, secret } = start(machineName())
    // 기기 목록에는 계정이 있다 (이 시험이 헛돌지 않게)
    expect((await app.inject({ method: 'GET', url: '/api/devices' })).body).toContain('secret-account')
    const s = await read()
    expect(secret).toBeTruthy()
    for (const out of [JSON.stringify(s), settingsText(s)]) {
      expect(out).toContain('My Laptop')
      for (const bad of ['secret-login', 'secret-account', 'accounts', secret!, URL_, 'ts.net']) expect(out).not.toContain(bad)
    }
    // 새 칸이 몰래 늘지 않게: 계약이 모르는 칸을 거절한다
    expect(SettingsNow.safeParse({ ...s, accounts: [] }).success).toBe(false)
    expect(SettingsNow.safeParse({ ...s, devices: s.devices!.map((d) => ({ ...d, accounts: [] })) }).success).toBe(false)
    expect(plainReason(new Error('bad a@b.com at fd7a:115c:a1e0::1 http://x/y'))).toBe('bad <email> at <address> <address>')
  })

  it('줄 선 까닭 · 돕는 수 · 꺼진 기기를 짧게 적는다', async () => {
    const s = await start().read()
    const now = new Date('2026-12-27T10:00:00Z')
    const out = settingsText({ ...s, chats: { cap: 10, running: 4, queued: 2, why: 'memory' }, devices: [{ name: 'Mini', this: false, online: false, seen: '2026-12-27T07:00:00Z', version: 'dc65a0e', pr: 610, behind: 12, ahead: 0, helper: { slots: 2, busy: 1 } }] }, now)
    expect(out).toContain('automatic, up to 10 · 4 running · 2 queued (not enough free memory)')
    expect(out).toContain('- Mini: off, last seen 3h 0m ago · app dc65a0e (#610), 12 behind this computer · helps with feedback 1/2')
    expect(out.length).toBeLessThan(1500)
  })

  it('중앙에만 settings 칸이 있고, 중앙이 부르면 설정을 답한다', async () => {
    const { app } = start(machineName())
    const schema = async (c: Client) => (await c.listTools()).tools.find((t) => t.name === 'app_version')!
    const central = await client(app, true)
    expect(Object.keys((await schema(central)).inputSchema.properties ?? {})).toEqual(['settings'])
    expect(textOf(await central.callTool({ name: 'app_version', arguments: { settings: true } }))).toContain('Server computer: Studio (this computer)')
    expect(textOf(await central.callTool({ name: 'app_version', arguments: {} }))).not.toContain('Server computer')
    const other = await client(app, false)
    expect(Object.keys((await schema(other)).inputSchema.properties ?? {})).toEqual([])
    expect(textOf(await other.callTool({ name: 'app_version', arguments: { settings: true } }))).not.toContain('Server computer')
  })
})
