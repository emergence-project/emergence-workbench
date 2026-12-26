// 앱 비밀번호 (명세 140): 저장 · 확인 · 기다림(C6), 처음 정하기와 잊었을 때의 길(C4), 비밀번호가 남지 않는 것(C5)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { AppPassword, FREE_TRIES, MAX_WAIT_MS, PasswordRefused } from './appPassword.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { keepAccounts } from './routes/appPassword.js'
import { readAiKeys, saveAiKey } from './aiKey.js'
import { asUser, fastPassword, SCREEN, TEST_PASSWORD } from './testPassword.js'

const tmps: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-apppw-')); tmps.push(d); return d }
afterEach(() => { for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

const why = async (p: Promise<unknown>): Promise<string> => {
  try { await p; return 'ok' } catch (e) { if (e instanceof PasswordRefused) return e.password.why; throw e }
}
const hashFile = (dir: string) => path.join(dir, 'secrets', 'app-password.json')
/** 폴더 아래 모든 파일의 글 */
const allText = (dir: string): string => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n')

describe('앱 비밀번호의 저장과 확인', () => {
  it('소금을 친 해시만 내 사용자만 읽는 파일에 두고, 맞는 비밀번호만 받는다', async () => {
    const dir = tmp(), p = fastPassword(dir)
    expect(p.view()).toEqual({ state: 'none' })
    expect(await why(p.check(TEST_PASSWORD))).toBe('unset')
    await p.set(TEST_PASSWORD)
    expect(p.view()).toEqual({ state: 'set' })
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
    expect(await why(p.check('something-else'))).toBe('wrong')
    expect(await why(p.check(undefined))).toBe('missing')
    expect(allText(dir)).not.toContain(TEST_PASSWORD)
    if (process.platform !== 'win32') expect(fs.statSync(hashFile(dir)).mode & 0o777).toBe(0o600)
    // 같은 비밀번호도 소금이 달라 해시가 다르다
    const other = tmp()
    await fastPassword(other).set(TEST_PASSWORD)
    expect(JSON.parse(fs.readFileSync(hashFile(other), 'utf8')).hash).not.toBe(JSON.parse(fs.readFileSync(hashFile(dir), 'utf8')).hash)
  })

  it('기본 세기는 scrypt N = 2^17이다', async () => {
    const dir = tmp(), p = new AppPassword(dir)
    await p.set(TEST_PASSWORD)
    expect(JSON.parse(fs.readFileSync(hashFile(dir), 'utf8')).n).toBe(2 ** 17)
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
  })

  it('짧은 비밀번호는 받지 않고, 한 번 정하면 처음 정하기로 다시 정하지 못한다', async () => {
    const p = fastPassword(tmp())
    await expect(p.set('short')).rejects.toMatchObject({ status: 400 })
    expect(p.view().state).toBe('none')
    await p.set(TEST_PASSWORD)
    await expect(p.set('another-password')).rejects.toMatchObject({ status: 409 })
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
  })

  it('바꾸기는 지금 비밀번호가 맞을 때만 되고, 조합형 한글도 같은 비밀번호로 본다', async () => {
    const p = fastPassword(tmp()), next = '새비밀번호여덟자'
    await p.set(TEST_PASSWORD)
    expect(await why(p.change('wrong-password', next))).toBe('wrong')
    await p.change(TEST_PASSWORD, next)
    expect(await why(p.check(TEST_PASSWORD))).toBe('wrong')
    expect(await why(p.check(next.normalize('NFD')))).toBe('ok')
  })

  it('해시 파일이 없어지거나 깨지면 처음으로 보지 않는다', async () => {
    const dir = tmp(), p = fastPassword(dir)
    await p.set(TEST_PASSWORD)
    const good = fs.readFileSync(hashFile(dir), 'utf8')
    for (const bad of ['', '{}', 'not json', good.replace(/"hash":"[^"]*"/, '"hash":""'), good.replace(/"n":\d+/, '"n":3')]) {
      fs.writeFileSync(hashFile(dir), bad)
      expect(p.view().state, bad).toBe('lost')
      expect(await why(p.check(TEST_PASSWORD)), bad).toBe('lost')
      await expect(p.set('another-password')).rejects.toMatchObject({ status: 409, message: expect.stringContaining('「잊었을 때」') })
    }
    fs.rmSync(hashFile(dir))
    expect(fastPassword(dir).view().state).toBe('lost')
    await expect(p.set('another-password')).rejects.toMatchObject({ status: 409 })
    // 표시만 없어진 것은 그대로 쓰고, 다음에 맞으면 표시를 되살린다
    fs.writeFileSync(hashFile(dir), good)
    fs.rmSync(path.join(dir, 'app-password-set'))
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
    expect(fs.existsSync(path.join(dir, 'app-password-set'))).toBe(true)
  })
})

describe('여러 번 틀리면 기다린다 (C6)', () => {
  it('기다리는 동안에는 맞는 비밀번호도 받지 않고, 앱을 다시 켜도 이어지며, 10분을 넘지 않는다', async () => {
    const dir = tmp()
    let now = Date.parse('2026-12-26T00:00:00Z')
    const clock = () => now
    let p = fastPassword(dir, clock)
    await p.set(TEST_PASSWORD)
    for (let i = 1; i < FREE_TRIES; i++) expect(await why(p.check('wrong-password'))).toBe('wrong')
    const waits: number[] = []
    for (let i = 0; i < 7; i++) {
      expect(await why(p.check('wrong-password'))).toBe('wait')
      // 앱을 다시 켠 것처럼 새로 읽는다
      p = fastPassword(dir, clock)
      const until = Date.parse(p.view().until ?? '')
      waits.push(until - now)
      expect(await why(p.check(TEST_PASSWORD))).toBe('wait')
      now = until
      expect(p.view().until).toBeUndefined()
    }
    expect(waits.map((w) => w / 60_000)).toEqual([1, 2, 4, 8, 10, 10, 10])
    expect(Math.max(...waits)).toBe(MAX_WAIT_MS)
    // 맞으면 처음부터 다시 센다
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
    expect(await why(p.check('wrong-password'))).toBe('wrong')
  })

  it('한꺼번에 온 요청도 하나씩 세고, 견주기 전에 먼저 적는다', async () => {
    const dir = tmp(), p = fastPassword(dir)
    await p.set(TEST_PASSWORD)
    const got = await Promise.all(Array.from({ length: 20 }, () => why(p.check('wrong-password'))))
    expect(got.filter((x) => x === 'wrong')).toHaveLength(FREE_TRIES - 1)
    expect(got.filter((x) => x === 'wait')).toHaveLength(20 - FREE_TRIES + 1)
    expect(JSON.parse(fs.readFileSync(hashFile(dir), 'utf8')).failed).toBe(FREE_TRIES)
  })

  it('컴퓨터의 시계가 뒤로 가도 10분을 넘게 기다리지 않는다', async () => {
    const dir = tmp()
    let now = Date.parse('2026-12-26T00:00:00Z')
    const p = fastPassword(dir, () => now)
    await p.set(TEST_PASSWORD)
    for (let i = 0; i < FREE_TRIES; i++) await why(p.check('wrong-password'))
    now -= 365 * 24 * 3600_000
    expect(await why(p.check(TEST_PASSWORD))).toBe('wait')
    now += MAX_WAIT_MS
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
  })
})

describe('정하기와 잊었을 때의 라우트', () => {
  const from: [string, Record<string, string>][] = [
    ['화면이 아닌 곳', {}],
    ['에이전트', { ...SCREEN, 'x-rw-agent': 'chat' }],
    ['프록시로 이어 온 다른 기기', { ...SCREEN, 'x-forwarded-for': '100.64.0.2' }],
  ]

  it('처음 정하기와 잊었을 때는 앱이 도는 컴퓨터의 화면에서만 한다 (C4)', async () => {
    const configDir = tmp()
    const app = buildApp({ configDir, appPassword: fastPassword(configDir) })
    try {
      saveAiKey(configDir, 'gemini', 'AIzaSyEXAMPLE1234')
      for (const [who, headers] of from) {
        expect((await app.inject({ method: 'POST', url: '/api/app-password', headers, payload: { password: TEST_PASSWORD } })).statusCode, who).toBe(403)
        expect((await app.inject({ url: '/api/app-password', headers })).json(), who).toEqual({ state: 'none', here: false })
      }
      expect((await app.inject({ url: '/api/app-password', headers: SCREEN })).json()).toEqual({ state: 'none', here: true })
      expect((await app.inject({ method: 'POST', url: '/api/app-password', headers: SCREEN, payload: { password: TEST_PASSWORD } })).json()).toEqual({ state: 'set', here: true })
      for (const [who, headers] of from) expect((await app.inject({ method: 'POST', url: '/api/app-password/forget', headers, payload: {} })).statusCode, who).toBe(403)
      expect(readAiKeys(configDir).keys.gemini).toBe('AIzaSyEXAMPLE1234')
      // 에이전트는 맞는 비밀번호를 알아도 바꾸지 못한다
      expect((await app.inject({ method: 'PUT', url: '/api/app-password', headers: { ...SCREEN, 'x-rw-agent': 'chat' }, payload: { old: TEST_PASSWORD, password: 'another-password' } })).statusCode).toBe(403)
    } finally { await app.close() }
  })

  it('잊었을 때는 저장한 키를 지우고 처음으로 돌아가며, 다른 설정은 그대로다', async () => {
    const configDir = tmp()
    const app = buildApp({ configDir, appPassword: fastPassword(configDir) })
    try {
      await asUser(app)
      saveAiKey(configDir, 'claude', 'sk-ant-test-5678')
      fs.writeFileSync(path.join(configDir, 'other.yaml'), 'a: 1\n')
      expect((await app.inject({ url: '/api/app-password/saved' })).json()).toEqual({ items: [{ kind: 'key', count: 1, names: ['Claude'] }] })
      // 해시가 없어졌을 때도 이 길로 새로 정한다
      fs.rmSync(hashFile(configDir))
      expect((await app.inject({ url: '/api/app-password', headers: SCREEN })).json()).toMatchObject({ state: 'lost' })
      expect((await app.inject({ method: 'POST', url: '/api/app-password/forget', headers: SCREEN, payload: {} })).json()).toEqual({ state: 'none', here: true })
      expect(readAiKeys(configDir).keys).toEqual({})
      expect(fs.readFileSync(path.join(configDir, 'other.yaml'), 'utf8')).toBe('a: 1\n')
      expect((await app.inject({ method: 'POST', url: '/api/app-password', headers: SCREEN, payload: { password: 'another-password' } })).json()).toMatchObject({ state: 'set' })
    } finally { await app.close() }
  })

  it('GitHub 로그인은 지울 것에 넣지 않는다 (D4)', async () => {
    const configDir = tmp()
    fs.mkdirSync(path.join(configDir, 'secrets'), { recursive: true })
    const before = path.join(configDir, 'secrets', 'github-test.json')
    fs.writeFileSync(before, '{}')
    const password = fastPassword(configDir)
    const keeps = vi.spyOn(password, 'keeps')
    const app = buildApp({ configDir, appPassword: password })
    try {
      expect(new Set(keeps.mock.calls.map(([kind]) => kind))).toEqual(new Set(['claude', 'codex', 'key', 'google']))
      await asUser(app)
      await password.forget()
      expect(fs.existsSync(before)).toBe(true)
    } finally { await app.close() }
  })

  it('더한 계정을 지우면 넘어갈 기기 기본 로그인에 돈이 들 수 있는지, 확인하지 못했는지 알리고 지우기는 막지 않는다', async () => {
    const configDir = tmp(), home = tmp(), p = fastPassword(configDir)
    fs.writeFileSync(path.join(configDir, 'claude-accounts.json'), JSON.stringify({ accounts: [{ id: 'a111111', name: 'Pro' }], roles: {}, base: 'a111111' }))
    const accounts = new ClaudeAccounts(configDir, { home, cli: () => undefined }), removed = vi.fn()
    const login = (more: object) => fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription', ...more } }))
    keepAccounts(p, accounts, removed)
    await p.set(TEST_PASSWORD)
    const next = async () => (await p.saved()).map((s) => s.next)
    expect(await next()).toEqual(['unknown'])
    login({})
    expect(await next()).toEqual(['unknown'])
    login({ hasExtraUsageEnabled: true })
    expect(await next()).toEqual(['paid'])
    const paid = vi.spyOn(accounts, 'paid').mockReturnValue(undefined)
    expect(await next()).toEqual([undefined])
    paid.mockImplementation((_id, within) => { if (within === Infinity) throw new Error('unreadable'); return undefined })
    expect(await next()).toEqual(['unknown'])
    paid.mockRestore()
    await p.forget()
    expect(accounts.state().accounts.filter((a) => a.id === 'a111111')).toEqual([])
    expect(removed).toHaveBeenCalled()
  })

  it('하나라도 지우지 못하면 비밀번호를 지우지 않는다', async () => {
    const p = fastPassword(tmp())
    await p.set(TEST_PASSWORD)
    let fail = true
    let left = ['x']
    p.keeps('google', { names: () => left, wipe: () => { if (fail) throw new Error('locked'); left = [] } })
    await expect(p.forget()).rejects.toMatchObject({ status: 500 })
    expect(await why(p.check(TEST_PASSWORD))).toBe('ok')
    fail = false
    await p.forget()
    expect(p.view().state).toBe('none')
  })
})

describe('비밀번호는 남지 않는다 (C5)', () => {
  it('답 · 로그 · 설정 폴더 어디에도 비밀번호가 없다', async () => {
    const configDir = tmp()
    const logs: string[] = []
    const spies = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')) }))
    const app = buildApp({ configDir, appPassword: fastPassword(configDir) })
    const wrong = 'typed-by-mistake-140'
    try {
      const user = await asUser(app)
      const out = [
        await user({ method: 'PUT', url: '/api/settings/ai-key', payload: { provider: 'gemini', key: 'AIzaSyEXAMPLE1234' } }),
        await user({ method: 'PUT', url: '/api/settings/ai-key', payload: { provider: 'nope' } }),
        // 비밀번호를 묻지 않는 라우트에 실려 와도 라우트가 보기 전에 뺀다
        await user({ method: 'PUT', url: '/api/settings/sync', payload: { nope: 1 } }),
        await app.inject({ method: 'PUT', url: '/api/settings/ai-key', headers: SCREEN, payload: { appPassword: wrong, provider: 'gemini', key: 'AIzaSyEXAMPLE1234' } }),
        await app.inject({ method: 'PUT', url: '/api/settings/ai-key', headers: SCREEN, payload: { appPassword: { a: wrong }, provider: 'gemini', key: 'AIzaSyEXAMPLE1234' } }),
        await app.inject({ method: 'PUT', url: '/api/settings/ai-key', headers: { ...SCREEN, 'content-type': 'application/json' }, payload: `{"appPassword":"${wrong}",` }),
        await app.inject({ method: 'PUT', url: '/api/app-password', headers: SCREEN, payload: { old: wrong, password: TEST_PASSWORD } }),
        await app.inject({ method: 'PUT', url: '/api/app-password', headers: SCREEN, payload: { old: [wrong], password: { a: TEST_PASSWORD } } }),
      ]
      // 확인하다 난 오류(500)를 적는 로그에도
      vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => { throw new Error('disk full') })
      const broken = await user({ method: 'PUT', url: '/api/settings/ai-key', payload: { provider: 'gemini', key: 'AIzaSyEXAMPLE1234' } })
      expect(broken.statusCode).toBe(500)
      expect(out.map((r) => r.statusCode)).toEqual([200, 400, 200, 403, 403, 400, 403, 400])
      const seen = [...out, broken].map((r) => r.body + JSON.stringify(r.headers)).join('\n') + logs.join('\n') + allText(configDir)
      expect(logs.join('\n')).toContain('disk full')
      for (const s of [TEST_PASSWORD, wrong]) expect(seen).not.toContain(s)
    } finally { for (const s of spies) s.mockRestore(); await app.close() }
  })
})
