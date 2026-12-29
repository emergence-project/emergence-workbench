// 앱 비밀번호를 묻는 일의 표 (명세 140): 표의 일은 비밀번호 없이 하지 않고(C1 · C3), 표 밖의 일에는 묻지 않는다(C7)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { InjectOptions } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import type { AgentRunner } from './agentRun.js'
import { buildApp } from './app.js'
import type { AppPassword } from './appPassword.js'
import { ACCOUNTS_PAGE, NOT_ASKED, PASSWORD_ROUTES } from './appPasswordGuard.js'
import { machineName } from './backup.js'
import { DEVICE_KEY_HEADER, readServerConfig, writeServerConfig } from './deviceServer.js'
import { contractHeader } from './sharedContract.js'
import { asUser, fastPassword, SCREEN, TEST_PASSWORD } from './testPassword.js'

const CONSOLE = 'a3c0e5f'
/** 요청에 따라 묻는 일: 묻는 몸(ask)과 묻지 않는 몸(free) */
const BODIES: Record<string, { ask: object; free: object }> = {
  'PUT /api/settings/ai-key/use': { ask: { provider: 'claude' }, free: { provider: null } },
  'POST /api/claude-accounts/roles': { ask: { role: 'base', id: CONSOLE }, free: { role: 'base', id: 'default' } },
  'POST /api/codex-accounts/roles': { ask: { role: 'base', id: 'no-such-account' }, free: { role: 'base', id: 'default' } },
  'POST /api/devices/:name/account-jobs': { ask: { op: 'login', kind: 'claude', id: 'x' }, free: { op: 'code', kind: 'claude', id: 'x', code: 'c' } },
}

/** 대화를 띄우지 않는 실행기: 이 컴퓨터의 실제 계정을 읽지 않는다 */
const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }

let dir = ''
let app: ReturnType<typeof buildApp>
let password: AppPassword
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pwguard-'))
  password = fastPassword(dir)
  fs.writeFileSync(path.join(dir, 'claude-accounts.json'), JSON.stringify({ accounts: [{ id: CONSOLE, name: '콘솔', type: 'console' }], roles: {} }))
  app = buildApp({ configDir: dir, appPassword: password, sandbox: true, agentRunner: runner })
})
afterEach(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const rows = Object.keys(PASSWORD_ROUTES)
const call = (route: string, headers: Record<string, string>, extra: object = {}) => {
  const [method, url] = route.split(' ')
  return app.inject({ method: method as NonNullable<InjectOptions['method']>, url: (url ?? '').replace(/:\w+/g, 'x'), headers, payload: { ...BODIES[route]?.ask, ...extra } })
}
const why = (r: { json(): { password?: { why: string } } }) => r.json().password?.why

/** 계정 · 키 · 로그인 · 돈 · 접속의 라우트로 볼 낱말. 이 낱말이 든 고치는 라우트는 표나 NOT_ASKED에 있어야 한다 */
const ACCOUNT_WORDS = /account|password|login|logout|sign-?(in|out)|oauth|auth\b|credential|secret|token|\bkeys?\b|billing|payment|\bpay\b|limit|spend|credit|google|codex|claude|gemini|openai|anthropic|devices?\b|calendar|phone|chat-place|mcp|acp|\/setup\/(agents|personal)|agent-chats(\/+settings)?$|agent-central\/(messages|move)$|specs\/take$|\/tasks$|hand-over|tasks\/+next$|runs\/+check$|task-converts$|tasks\/+review$|verification\/promote|meaning\/start|agent-edits\/(discuss|suggestions\/opinion)$/i
/** 주소의 이름 붙은 자리(:key 등)는 낱말로 보지 않는다 */
const about = (route: string) => ACCOUNT_WORDS.test(route.replace(/:\w+/g, ''))

describe('앱 비밀번호를 묻는 일의 표', () => {
  it('계정 · 키 · 로그인의 라우트는 표나 묻지 않는 목록에 있다 (C2)', async () => {
    const all: string[] = (await app.inject({ url: '/api?all=1' })).json().routes.map((r: { method: string; url: string }) => `${r.method} ${r.url}`)
    const changing = all.filter((r) => !/^(GET|HEAD|OPTIONS) /.test(r))
    expect(changing.length).toBeGreaterThan(200)
    const known = new Set([...rows, ...Object.keys(NOT_ASKED)])
    expect(changing.filter((r) => about(r) && !known.has(r))).toEqual([])
    // 이름이 바뀌거나 없어진 라우트가 표에 남아 있지 않다
    expect([...known].filter((r) => !changing.includes(r))).toEqual([])
    expect(rows.filter((r) => r in NOT_ASKED)).toEqual([])
    // 표의 라우트는 모두 이 낱말로 잡힌다: 비슷한 라우트를 더하면 여기서 떨어진다
    expect(rows.filter((r) => !about(r))).toEqual([])
  })

  it('대화에서 계정을 고르는 라우트는 코드에서 찾아 모두 목록에 있고, 사용자의 화면에 비밀번호를 묻지 않는다 (C2)', async () => {
    const files = ['routes', 'plugins'].flatMap((d) => fs.readdirSync(path.join(import.meta.dirname, d), { recursive: true, encoding: 'utf8' }).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f)).map((f) => path.join(import.meta.dirname, d, f)))
    // claudeAccounts.ts는 pickOk · startOk를 만드는 곳이다
    const found = files.filter((f) => path.basename(f) !== 'claudeAccounts.ts').flatMap((f) => {
      let last = ''
      return fs.readFileSync(f, 'utf8').split('\n').flatMap((line) => {
        const m = /\bapp\.(post|put|patch|delete)\b[^(]*\(\s*['`]([^'`]+)/.exec(line)
        if (m) last = `${m[1]!.toUpperCase()} ${m[2]}`
        return /\b(pickOk|startOk)\(/.test(line) && !/export function/.test(line) ? [last] : []
      })
    })
    expect(found.length).toBeGreaterThanOrEqual(12)
    expect(found.filter((r) => !(NOT_ASKED[r] ?? '').startsWith('2026-12-26 사용자'))).toEqual([])
    expect(found.filter((r) => !about(r))).toEqual([])
    await asUser(app)
    for (const r of found) expect(why(await call(r, SCREEN)), r).toBeUndefined()
  })

  it.each(rows)('%s: 비밀번호가 없거나 틀리면 하지 않는다 (C1 · C3)', async (route) => {
    // 정하지 않았으면 먼저 정하게 한다
    const unset = await call(route, SCREEN, { [PASSWORD_FIELD]: TEST_PASSWORD })
    expect([unset.statusCode, why(unset)]).toEqual([403, 'unset'])
    await asUser(app)
    const missing = await call(route, SCREEN)
    expect([missing.statusCode, why(missing)]).toEqual([403, 'missing'])
    const wrong = await call(route, SCREEN, { [PASSWORD_FIELD]: 'wrong-password' })
    expect([wrong.statusCode, why(wrong)]).toEqual([403, 'wrong'])
  })

  it.each(rows)('%s: 에이전트가 부르면 설정 화면의 링크를 돌려주고, 맞는 비밀번호도 보지 않는다', async (route) => {
    await asUser(app)
    for (const headers of [{}, { ...SCREEN, 'x-rw-agent': 'chat' }]) {
      const r = await call(route, headers, { [PASSWORD_FIELD]: TEST_PASSWORD })
      expect(r.statusCode).toBe(403)
      expect(r.json().error).toContain(ACCOUNTS_PAGE)
      expect(r.json().error).toContain('나머지 일을 계속')
      expect(r.body).not.toContain(TEST_PASSWORD)
    }
  })

  it('돈이 들지 않는다고 아는 쪽이 아니면 모르는 제공자에도 묻는다', async () => {
    await asUser(app)
    for (const provider of ['claude', 'gemini', 'later-provider', undefined]) {
      const r = await app.inject({ method: 'PUT', url: '/api/settings/ai-key/use', headers: SCREEN, payload: { provider } })
      expect(why(r), provider).toBe('missing')
    }
  })

  it('서버를 쓰는 컴퓨터가 넘긴 기본 계정과 이어서 할 계정에는 다시 묻지 않는다: 누른 컴퓨터가 확인했다 (D2)', async () => {
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    writeServerConfig(backup, { machine: machineName(), url: 'http://127.0.0.1:1' })
    const relayed = Object.entries(PASSWORD_ROUTES).filter(([, g]) => g.relayed).map(([r]) => r)
    expect(relayed.sort()).toEqual(['POST /api/claude-accounts/roles', 'POST /api/codex-accounts/roles', 'PUT /api/next-accounts'])
    await app.close()
    app = buildApp({ configDir: dir, appPassword: password, agentRunner: runner, backup: { dir: backup, remote: null } })
    await asUser(app)
    const device = { [DEVICE_KEY_HEADER]: readServerConfig([backup])?.secret ?? '', ...contractHeader() }
    for (const route of rows) {
      const r = await call(route, device)
      if (relayed.includes(route)) expect(why(r), route).toBeUndefined()
      // 나머지는 기기 열쇠로도 비밀번호 없이 하지 않는다
      else expect([r.statusCode, r.json().error.includes(ACCOUNTS_PAGE)], route).toEqual([403, true])
    }
    // 열쇠가 틀리거나 에이전트의 표시가 있으면 넘긴 것으로 보지 않는다
    for (const headers of [{ ...device, [DEVICE_KEY_HEADER]: 'x'.repeat(43) }, { ...device, 'x-rw-agent': 'chat' }]) expect((await call('PUT /api/next-accounts', headers, { list: [] })).statusCode).toBeGreaterThanOrEqual(401)
  })

  it('서버를 쓰는 컴퓨터는 제 비밀번호로 확인한 뒤에만 넘기고, 비밀번호는 넘기지 않는다 (D2)', async () => {
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const sent: string[] = []
    const list = { kind: 'claude', accounts: [{ id: CONSOLE, name: '콘솔', login: true, cost: '콘솔' }], base: 'default', roles: {}, cli: true }
    const server: typeof fetch = async (input, init) => {
      if (init?.method && init.method !== 'GET') sent.push(`${new URL(String(input)).pathname} ${String(init.body)}`)
      return new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json' } })
    }
    await app.close()
    app = buildApp({ configDir: dir, appPassword: password, agentRunner: runner, backup: { dir: backup, remote: null }, chatPlace: { fetch: server, socket: () => ({ on: () => {}, close: () => {} }) } })
    const user = await asUser(app), route = 'POST /api/claude-accounts/roles', pick = { role: 'central', id: CONSOLE }
    expect(why(await call(route, SCREEN, pick))).toBe('missing')
    expect(why(await call(route, SCREEN, { ...pick, [PASSWORD_FIELD]: 'wrong-password' }))).toBe('wrong')
    expect(sent).toEqual([])
    expect((await user({ method: 'POST', url: '/api/claude-accounts/roles', payload: pick })).statusCode).toBe(200)
    expect(sent).toEqual([`/api/claude-accounts/roles ${JSON.stringify(pick)}`])
  })

  it('잊었을 때는 앱에 더한 계정을 지우고, 기기 기본 로그인은 그대로 둔다 (D4)', async () => {
    const user = await asUser(app)
    const ids = async () => (await app.inject({ url: '/api/claude-accounts' })).json().accounts.map((a: { id: string }) => a.id)
    expect(await ids()).toEqual(['default', CONSOLE])
    // 비밀번호가 맞으면 표의 일이 된다
    expect((await user({ method: 'POST', url: `/api/claude-accounts/${CONSOLE}/limit`, payload: { limit: 80 } })).statusCode).toBe(200)
    expect((await app.inject({ url: '/api/app-password/saved' })).json().items).toContainEqual(expect.objectContaining({ kind: 'claude', count: 1, names: ['콘솔'] }))
    expect((await app.inject({ method: 'POST', url: '/api/app-password/forget', headers: SCREEN, payload: {} })).json()).toEqual({ state: 'none', here: true })
    expect(await ids()).toEqual(['default'])
  })

  it('돈이 들지 않는 쪽으로 고르는 데는 묻지 않는다 (C7)', async () => {
    for (const [route, b] of Object.entries(BODIES)) {
      const [method, url] = route.split(' ')
      const r = await app.inject({ method: method as NonNullable<InjectOptions['method']>, url: (url ?? '').replace(/:\w+/g, 'x'), headers: SCREEN, payload: b.free })
      expect(why(r), route).toBeUndefined()
      expect(r.statusCode, route).toBeLessThan(400)
    }
    // 중앙이 기본을 따르게 두는 것은 기본 계정이 돈이 들 때만 묻는다
    const follow = { role: 'central', id: 'kind' }, user = await asUser(app), route = 'POST /api/claude-accounts/roles'
    expect(why(await call(route, SCREEN, follow))).toBeUndefined()
    await user({ method: 'POST', url: '/api/claude-accounts/roles', payload: { role: 'base', id: CONSOLE } })
    expect(why(await call(route, SCREEN, follow))).toBe('missing')
  })
})
