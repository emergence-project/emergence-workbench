import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { ensureServerKey, hasKey, keyCookie, makeTickets, openTarget, readServerInfo, serverTarget, TICKET_MS, TICKET_PATH, writeServerInfo } from './appKey.js'
import { serveStatic } from './static.js'

const KEY = 'a'.repeat(48)
const PORT = 51234

describe('설치 파일로 깐 앱의 서버 열쇠', () => {
  it('머리나 이 포트의 쿠키에 같은 열쇠가 있어야 한다', () => {
    expect(hasKey({ 'x-rw-key': KEY }, KEY, PORT)).toBe(true)
    expect(hasKey({ cookie: `x=1; ${keyCookie(PORT)}=${KEY}` }, KEY, PORT)).toBe(true)
    expect(hasKey({ cookie: `${keyCookie(PORT + 1)}=${KEY}` }, KEY, PORT)).toBe(false)
    expect(hasKey({ 'x-rw-key': 'b'.repeat(48) }, KEY, PORT)).toBe(false)
    expect(hasKey({}, KEY, PORT)).toBe(false)
  })

  it('/__open은 이 서버 안의 경로로만 넘긴다', () => {
    expect(openTarget('/#/r/x')).toBe('/#/r/x')
    expect(openTarget('//evil.example')).toBe('/')
    expect(openTarget('/\\evil.example')).toBe('/')
    expect(openTarget('https://evil.example')).toBe('/')
    expect(openTarget(undefined)).toBe('/')
  })

  it('열쇠 없는 요청은 401, /__open으로 받은 쿠키로는 열린다', async () => {
    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))
    const app = buildApp({ configDir, key: KEY, port: PORT })
    try {
      expect((await app.inject({ method: 'GET', url: '/api' })).statusCode).toBe(401)
      expect((await app.inject({ method: 'GET', url: `/__open?k=${'b'.repeat(48)}` })).statusCode).toBe(401)
      const open = await app.inject({ method: 'GET', url: `/__open?k=${KEY}&to=${encodeURIComponent('/#/settings')}` })
      expect(open.statusCode).toBe(303)
      expect(open.headers.location).toBe('/#/settings')
      const cookie = String(open.headers['set-cookie']).split(';')[0]!
      expect(cookie).toBe(`${keyCookie(PORT)}=${KEY}`)
      expect(String(open.headers['set-cookie'])).toContain('HttpOnly')
      expect((await app.inject({ method: 'GET', url: '/api', headers: { cookie } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: '/api', headers: { 'x-rw-key': KEY } })).statusCode).toBe(200)
      // 다른 사이트에서 온 요청은 열쇠가 있어도 hostGuard가 막는다
      expect((await app.inject({ method: 'GET', url: '/api', headers: { cookie, origin: 'https://evil.example' } })).statusCode).toBe(403)
    } finally { await app.close(); fs.rmSync(configDir, { recursive: true, force: true }) }
  })

  it('열쇠가 없으면(맥 서비스 · 예제 모드) 예전대로 받는다', async () => {
    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))
    const app = buildApp({ configDir })
    try {
      expect((await app.inject({ method: 'GET', url: '/api' })).statusCode).toBe(200)
    } finally { await app.close(); fs.rmSync(configDir, { recursive: true, force: true }) }
  })

  it('MCP 입구는 환경 변수 → server.json → 5174 차례로 서버를 찾는다', () => {
    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))
    try {
      expect(serverTarget({}, configDir)).toEqual({ url: 'http://127.0.0.1:5174' })
      writeServerInfo(configDir, { url: 'http://127.0.0.1:50999', key: KEY, pid: 1 })
      expect(readServerInfo(configDir)).toEqual({ url: 'http://127.0.0.1:50999', key: KEY, pid: 1 })
      expect(serverTarget({}, configDir)).toEqual({ url: 'http://127.0.0.1:50999', key: KEY })
      expect(serverTarget({ RW_PORT: '8130' }, configDir)).toEqual({ url: 'http://127.0.0.1:8130' })
      expect(serverTarget({ RW_PORT: '50998', RW_KEY: 'k' }, configDir)).toEqual({ url: 'http://127.0.0.1:50998', key: 'k' })
      if (process.platform !== 'win32') expect(fs.statSync(path.join(configDir, 'server.json')).mode & 0o777).toBe(0o600)
    } finally { fs.rmSync(configDir, { recursive: true, force: true }) }
  })
})

describe('저장소에서 돌리는 서버의 열쇠 (명세 58)', () => {
  const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))
  const start = (required: boolean) => {
    const dir = temp()
    const dist = path.join(dir, 'dist')
    fs.mkdirSync(dist)
    fs.writeFileSync(path.join(dist, 'index.html'), '<html>앱</html>')
    const app = buildApp({ configDir: path.join(dir, 'config'), key: KEY, port: PORT, keyMode: { required, keep: true } })
    serveStatic(app, dist)
    return { app, stop: async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) } }
  }
  const mine = `${keyCookie(PORT)}=${KEY}`

  it('열쇠를 한 번 만들어 그대로 쓰고, 이 사용자만 읽는다. 깨진 열쇠는 새로 만든다', () => {
    const dir = temp()
    try {
      const key = ensureServerKey(path.join(dir, 'config'))
      const file = path.join(dir, 'config', 'app-key')
      expect(key).toMatch(/^[0-9a-f]{48}$/)
      expect(ensureServerKey(path.join(dir, 'config'))).toBe(key)
      if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600)
      fs.writeFileSync(file, '')
      expect(ensureServerKey(path.join(dir, 'config'))).toMatch(/^[0-9a-f]{48}$/)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('번호는 한 번만, 10분 안에만 쓸 수 있다', () => {
    let now = 0
    const t = makeTickets(() => now)
    const a = t.issue()
    expect(t.use('모르는 번호')).toBe(false)
    expect(t.use(a)).toBe(true)
    expect(t.use(a)).toBe(false)
    const b = t.issue()
    now = TICKET_MS
    expect(t.use(b)).toBe(false)
  })

  it('나눠 주는 동안: 열쇠 없는 요청도 받고, 화면을 연 브라우저에 쿠키를 준다. 번호는 열쇠가 있어야 만든다', async () => {
    const { app, stop } = start(false)
    try {
      expect((await app.inject({ method: 'GET', url: '/api' })).statusCode).toBe(200)
      const page = await app.inject({ method: 'GET', url: '/' })
      expect(String(page.headers['set-cookie'])).toContain(`${mine}; Path=/; HttpOnly; SameSite=Lax; Max-Age=`)
      expect((await app.inject({ method: 'GET', url: '/api' })).headers['set-cookie']).toBeUndefined()
      // DNS를 이 컴퓨터로 돌린 사이트에는 쿠키가 가지 않는다
      const evil = await app.inject({ method: 'GET', url: '/', headers: { host: 'evil.example' } })
      expect(evil.statusCode).toBe(403)
      expect(evil.headers['set-cookie']).toBeUndefined()
      expect((await app.inject({ method: 'POST', url: TICKET_PATH })).statusCode).toBe(401)
      expect((await app.inject({ method: 'POST', url: TICKET_PATH, headers: { cookie: mine } })).statusCode).toBe(200)
    } finally { await stop() }
  })

  it('요구할 때: 화면도 API도 열쇠 없이는 401이고 열쇠를 내주지 않는다. 폰인 척한 머리도 막는다', async () => {
    const { app, stop } = start(true)
    try {
      const phone = { host: 'example-mac.tail0000.ts.net', 'tailscale-user-login': 'me@example.com' }
      for (const url of ['/', '/index.html', '/api', '/api/settings', '/__open', '/__open?t=x']) for (const headers of [{}, phone]) {
        const r = await app.inject({ method: 'GET', url, headers })
        expect([401, 403], url).toContain(r.statusCode)
        expect(r.headers['set-cookie'], url).toBeUndefined()
        expect(r.body).not.toContain(KEY)
      }
      expect((await app.inject({ method: 'POST', url: TICKET_PATH })).statusCode).toBe(401)
      expect((await app.inject({ method: 'GET', url: '/', headers: { cookie: mine } })).statusCode).toBe(200)
    } finally { await stop() }
  })

  it('요구할 때: 번호로 한 번 들어온 브라우저는 그 뒤로 열린다. 쓴 번호는 다른 브라우저에서 못 쓴다', async () => {
    const { app, stop } = start(true)
    try {
      const { open } = (await app.inject({ method: 'POST', url: TICKET_PATH, headers: { 'x-rw-key': KEY } })).json()
      expect(open).not.toContain(KEY)
      const first = await app.inject({ method: 'GET', url: open })
      expect(first.statusCode).toBe(303)
      expect(first.headers.location).toBe('/')
      const cookie = String(first.headers['set-cookie']).split(';')[0]!
      expect((await app.inject({ method: 'GET', url: '/', headers: { cookie } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: open })).statusCode).toBe(401)
      expect((await app.inject({ method: 'GET', url: open, headers: { cookie } })).statusCode).toBe(303)
    } finally { await stop() }
  })
})
