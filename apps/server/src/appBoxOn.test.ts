// 앱 개발 대화의 격리를 앱에서 켜기 (명세 134 C10 · C11). 다시 시작하는 일은 가짜 함수로 바꾼다: 실제 서비스는 건드리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp, type AppOptions } from './app.js'
import { appBoxAsked, freshKeyForBox, setAppBox } from './appBox.js'
import { ensureServerKey } from './appKey.js'
import { contractHeader } from './sharedContract.js'

const PORT = 51235
const ORIGIN = `http://127.0.0.1:${PORT}`
const PHONE = 'example-mac.tail0000.ts.net'

let dir: string, key: string
let calls: { root: string; configDir: string; chrome: boolean; asked: boolean; failed: () => void }[]
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-boxon-')); key = ensureServerKey(dir); calls = [] })
afterEach(() => { setAppBox(false); fs.rmSync(dir, { recursive: true, force: true }) })

const steps = (service: boolean) => ({ install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => service })
const start = (o: Partial<AppOptions> = {}) => buildApp({
  configDir: dir, key, port: PORT, keyMode: { required: false, keep: true }, appRepo: { root: dir, running: 'x', steps: steps(true) },
  appBox: { platform: 'darwin', ready: () => ({ ready: true }), start: (root, configDir, chrome, failed) => { calls.push({ root, configDir, chrome, asked: appBoxAsked(configDir), failed }) } }, ...o,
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
    const broken = start({ appBox: { platform: 'darwin', ready: () => ({ ready: true }), start: () => { throw new Error('no zsh') } } })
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

  it('폰에서는 켜지 못하고 까닭을 본다', async () => {
    const app = start()
    try {
      expect((await press(app, { 'tailscale-user-login': 'me@example.com' })).statusCode).toBe(409)
      expect((await press(app, { host: PHONE, origin: `https://${PHONE}` })).statusCode).toBeGreaterThanOrEqual(400)
      expect(await view(app, { 'tailscale-user-login': 'me@example.com' })).toMatchObject({ state: 'cannot', why: expect.stringContaining('QR') })
      expect([appBoxAsked(dir), calls]).toEqual([false, []])
    } finally { await app.close() }
  })

  it('켤 수 없는 앱은 까닭을 답하고 켜지 않는다', async () => {
    const ok = { ready: () => ({ ready: true }), start: () => { throw new Error('부르면 안 됨') } }
    const cases: [Partial<AppOptions>, string][] = [
      [{ appBox: { ...ok, platform: 'linux' } }, '맥에서만'],
      [{ bundled: { commit: 'x', builtAt: '' } }, '설치 파일'],
      [{ appRepo: { root: dir, running: 'x', steps: steps(false) } }, '등록된 서비스'],
      [{ appRepo: undefined }, '등록된 서비스'],
      [{ keyMode: undefined }, '등록된 서비스'],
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
})
