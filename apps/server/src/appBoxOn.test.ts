// 앱 개발 대화의 격리를 앱에서 켜기 (명세 134 C10 · C11). 다시 시작하는 일은 가짜 함수로 바꾼다: 실제 서비스는 건드리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp, type AppOptions } from './app.js'
import { appBoxAsked, freshKeyForBox, serviceServer, setAppBox } from './appBox.js'
import { ensureServerKey } from './appKey.js'
import { AgentChatsView } from './agentChatsView.js'
import { contractHeader } from './sharedContract.js'

const PORT = 51235
const ORIGIN = `http://127.0.0.1:${PORT}`
const PHONE = 'example-mac.tail0000.ts.net'

let dir: string, key: string
let calls: { root: string; configDir: string; chrome: boolean; asked: boolean; failed: () => void }[]
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-boxon-')); key = ensureServerKey(dir); calls = [] })
afterEach(() => { vi.restoreAllMocks(); setAppBox(false); fs.rmSync(dir, { recursive: true, force: true }) })

const steps = (service: boolean) => ({ install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => service })
const start = (o: Partial<AppOptions> = {}) => buildApp({
  configDir: dir, key, port: PORT, keyMode: { required: false, keep: true }, appRepo: { root: dir, running: 'x', steps: steps(true) },
  appBox: { platform: 'darwin', service: () => true, ready: () => ({ ready: true }), start: (root, configDir, chrome, failed) => { calls.push({ root, configDir, chrome, asked: appBoxAsked(configDir), failed }) } }, ...o,
})
const press = (app: ReturnType<typeof buildApp>, headers: Record<string, string> = {}, payload: Record<string, unknown> = { chrome: true }) =>
  app.inject({ method: 'POST', url: '/api/app-box/on', headers: { host: `127.0.0.1:${PORT}`, origin: ORIGIN, 'x-rw-key': key, ...headers }, payload })
const view = async (app: ReturnType<typeof buildApp>, headers: Record<string, string> = {}) => (await app.inject({ url: '/api/app-box', headers })).json()

describe('격리 켜기', () => {
  it('스위치 파일을 적은 뒤 다시 시작을 건다. 답에 열쇠가 없고, 다시 켜질 때 새 열쇠가 된다', async () => {
    const app = start()
    try {
      expect(await view(app)).toEqual({ state: 'off', chats: 0 })
      const r = await press(app)
      expect([r.statusCode, r.json()]).toEqual([200, { state: 'restarting', chats: 0 }])
      expect(calls).toMatchObject([{ root: dir, configDir: dir, chrome: true, asked: true }])
      if (process.platform !== 'win32') expect(fs.statSync(path.join(dir, 'app-box')).mode & 0o777).toBe(0o600)
      // 두 번 누를 수 없다
      expect((await press(app)).statusCode).toBe(409)
      expect(calls).toHaveLength(1)
      // 다시 켜진 서버: 나눠 주던 열쇠는 못 쓴다
      expect(freshKeyForBox(dir)).toBe(true)
      expect(ensureServerKey(dir)).not.toBe(key)
    } finally { await app.close() }
  })

  it('요청한 쪽이 열쇠를 정하지 못한다', async () => {
    const app = start()
    try {
      expect((await press(app, {}, { chrome: false, key: 'a'.repeat(48) })).statusCode).toBe(400)
      expect(appBoxAsked(dir)).toBe(false)
      expect(fs.readFileSync(path.join(dir, 'app-key'), 'utf8').trim()).toBe(key)
    } finally { await app.close() }
  })

  it('다시 시작하지 못하면 스위치를 지우고 이유를 알린다. 나중에 실패해도 되돌린다', async () => {
    const broken = start({ appBox: { platform: 'darwin', service: () => true, ready: () => ({ ready: true }), start: () => { throw new Error('no zsh') } } })
    try {
      const r = await press(broken)
      expect(r.statusCode).toBe(500)
      expect(r.json().error).toContain('no zsh')
      expect(appBoxAsked(dir)).toBe(false)
    } finally { await broken.close() }
    const app = start()
    try {
      await press(app)
      calls[0]!.failed()
      expect(await view(app)).toEqual({ state: 'off', chats: 0 })
      expect(fs.readFileSync(path.join(dir, 'app-key'), 'utf8').trim()).toBe(key)
    } finally { await app.close() }
  })

  it('사용자의 화면만 켠다: 에이전트 도구 · 다른 컴퓨터 · 화면이 아닌 프로그램 · 열쇠 없는 요청은 거절한다', async () => {
    const app = start()
    try {
      expect((await press(app, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
      expect((await press(app, { 'x-rw-device-key': 'k', ...contractHeader() })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: '/api/app-box/on', headers: { host: `127.0.0.1:${PORT}`, 'x-rw-key': key }, payload: { chrome: true } })).statusCode).toBe(403)
      expect((await press(app, { 'x-rw-key': 'b'.repeat(48) })).statusCode).toBe(401)
      expect([appBoxAsked(dir), calls]).toEqual([false, []])
    } finally { await app.close() }
  })

  it('폰에서는 켜지 못하고 이유를 본다', async () => {
    const app = start()
    try {
      expect((await press(app, { 'tailscale-user-login': 'me@example.com' })).statusCode).toBe(409)
      expect((await press(app, { host: PHONE, origin: `https://${PHONE}` })).statusCode).toBeGreaterThanOrEqual(400)
      expect(await view(app, { 'tailscale-user-login': 'me@example.com' })).toMatchObject({ state: 'cannot', why: expect.stringContaining('QR') })
      expect([appBoxAsked(dir), calls]).toEqual([false, []])
    } finally { await app.close() }
  })

  it('켤 수 없는 앱은 이유를 답하고 켜지 않는다', async () => {
    const ok = { service: () => true, ready: () => ({ ready: true }), start: () => { throw new Error('부르면 안 됨') } }
    const cases: [Partial<AppOptions>, string][] = [
      [{ appBox: { ...ok, platform: 'linux' } }, '맥에서만'],
      [{ bundled: { commit: 'x', builtAt: '' } }, '설치 파일'],
      [{ appRepo: { root: dir, running: 'x', steps: steps(false) } }, '등록된 서비스'],
      [{ appRepo: undefined }, '등록된 서비스'],
      [{ keyMode: undefined }, '등록된 서비스'],
      // 서비스의 환경 변수를 물려받은 시험용 앱: 다시 시작할 수 있다고 답해도 그 서비스가 아니면 켜지 못한다
      [{ appBox: { ...ok, platform: 'darwin', service: undefined } }, '등록된 서비스'],
      [{ appBox: { ...ok, platform: 'darwin', ready: () => ({ ready: false, why: 'sandbox-exec이 없음' }) } }, 'sandbox-exec이 없음'],
    ]
    for (const [o, why] of cases) {
      const app = start(o)
      try {
        const headers = { 'x-rw-key': key, 'x-rw-lang': 'ko' }
        expect(await view(app, headers), why).toMatchObject({ state: 'cannot', why: expect.stringContaining(why) })
        const r = await press(app, headers)
        expect([r.statusCode, r.json().error], why).toEqual([409, expect.stringContaining(why)])
        expect(appBoxAsked(dir)).toBe(false)
      } finally { await app.close() }
    }
  })

  it('켜져 있으면 폰에서도 켜짐으로 보이고 다시 켜지 못한다', async () => {
    const app = start({ keyMode: { required: true, keep: true } })
    try {
      setAppBox(true)
      expect(await view(app, { 'x-rw-key': key, 'tailscale-user-login': 'me@example.com' })).toEqual({ state: 'on', chats: 0 })
      expect((await press(app)).statusCode).toBe(409)
    } finally { await app.close() }
  })

  it('일하는 대화나 뒤에서 도는 명령이 있으면 거절하고 스위치를 만들지 않는다', async () => {
    const app = start()
    try {
      const holds = vi.spyOn(AgentChatsView.prototype, 'restartHolds')
      for (const h of [{ running: 1, background: 0, command: 0, tools: 0 }, { running: 1, background: 0, command: 1, tools: 0 }, { running: 0, background: 1, command: 0, tools: 0 }]) {
        holds.mockReturnValue(h)
        expect(await view(app)).toEqual({ state: 'off', chats: 1 })
        const r = await press(app)
        expect([r.statusCode, r.json().error]).toEqual([409, expect.stringContaining('1개가 일하는 중')])
        expect([appBoxAsked(dir), calls]).toEqual([false, []])
      }
      holds.mockReturnValue({ running: 0, background: 0, command: 0, tools: 0 })
      expect((await press(app)).statusCode).toBe(200)
    } finally { await app.close() }
  })

  it('다른 쪽이 만든 스위치는 지우지 않는다', async () => {
    const file = path.join(dir, 'app-box')
    // 켜는 사이 다른 쪽이 먼저 만들었다
    const late = start({ appBox: { platform: 'darwin', service: () => true, start: () => { throw new Error('부르면 안 됨') }, ready: () => ({ ready: true }) } })
    try {
      const write = fs.writeFileSync
      vi.spyOn(fs, 'writeFileSync').mockImplementation((p, data, o) => { if (p === file) write(file, 'new\n'); write(p, data, o) })
      expect((await press(late)).statusCode).toBe(409)
      expect(appBoxAsked(dir)).toBe(true)
    } finally { vi.restoreAllMocks(); await late.close() }
    fs.rmSync(file)
    // 이 요청의 스위치가 지워지고 다른 쪽이 새로 만든 뒤에 실패를 알게 됐다
    const app = start()
    try {
      await press(app)
      fs.renameSync(file, `${file}.old`)
      fs.writeFileSync(file, 'new\n')
      calls[0]!.failed()
      expect(appBoxAsked(dir)).toBe(true)
    } finally { await app.close() }
  })

  it('2분이 넘도록 다시 켜지지 않으면 늦었다고 알린다', async () => {
    const app = start()
    try {
      await press(app)
      expect(await view(app)).toEqual({ state: 'restarting', chats: 0 })
      const old = new Date(Date.now() - 121_000)
      fs.utimesSync(path.join(dir, 'app-box'), old, old)
      expect(await view(app)).toEqual({ state: 'restarting', chats: 0, late: true })
    } finally { await app.close() }
  })

  it('다시 켠 뒤 스크립트가 죽어 브라우저를 열지 못해도, 앱이 여는 법을 알리고 그 길로 이어진다', async () => {
    const before = start()
    try { await press(before) } finally { await before.close() }
    freshKeyForBox(dir)
    const fresh = ensureServerKey(dir)
    const app = start({ key: fresh, keyMode: { required: true, keep: true } })
    try {
      const host = `127.0.0.1:${PORT}`
      for (const headers of [{ host }, { host, 'x-rw-key': key }]) {
        for (const url of ['/', '/api/app-box']) {
          const r = await app.inject({ url, headers })
          expect(r.statusCode, url).toBe(401)
          expect(r.body).toContain('앱 아이콘')
          expect(r.body).toContain('pnpm app:open')
          expect(r.body).toContain('QR')
        }
      }
      // 앱 아이콘 · pnpm app:open이 하는 일 (scripts/open-app.sh)
      const ticket = await app.inject({ method: 'POST', url: '/api/app-key/ticket', headers: { host, 'x-rw-key': fs.readFileSync(path.join(dir, 'app-key'), 'utf8').trim() } })
      expect((await app.inject({ url: ticket.json().open, headers: { host } })).statusCode).toBe(200)
    } finally { await app.close() }
  })
})

describe('이 서버가 등록된 서비스인가', () => {
  const mine = { port: 5174, configDir: '/home/u/.config/research-workspace', home: '/home/u', ppid: 41, servicePid: () => 41 }
  it('포트 · 설정 폴더 · launchd가 아는 프로세스가 모두 맞을 때만 그렇다', () => {
    expect(serviceServer(mine)).toBe(true)
    expect(serviceServer({ ...mine, port: 5404 })).toBe(false)
    expect(serviceServer({ ...mine, configDir: '/tmp/rw' })).toBe(false)
    expect(serviceServer({ ...mine, ppid: 42 })).toBe(false)
    expect(serviceServer({ ...mine, servicePid: () => undefined })).toBe(false)
    expect(serviceServer({ ...mine, servicePid: () => { throw new Error('launchctl 없음') } })).toBe(false)
  })
})
