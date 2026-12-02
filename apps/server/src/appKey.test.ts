import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { hasKey, keyCookie, LASTING_COOKIE_S, localAppKey, ONCE_FILE_MS, onceDirOf, openTarget, readServerInfo, serverTarget, writeServerInfo } from './appKey.js'
import { samplePhone } from './phone.js'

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

  it('RW_URL · RW_PORT에는 server.json이 같은 서버일 때만 그 열쇠를 붙인다', () => {
    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))
    try {
      writeServerInfo(configDir, { url: 'http://127.0.0.1:5174', key: KEY, pid: 1 })
      expect(serverTarget({ RW_URL: 'http://127.0.0.1:5174/' }, configDir)).toEqual({ url: 'http://127.0.0.1:5174/', key: KEY })
      expect(serverTarget({ RW_URL: 'http://localhost:5174' }, configDir)).toEqual({ url: 'http://localhost:5174', key: KEY })
      expect(serverTarget({ RW_PORT: '5174' }, configDir)).toEqual({ url: 'http://127.0.0.1:5174', key: KEY })
      // 다른 서버(예제 모드 8130 · 다른 컴퓨터)에는 보내지 않는다
      expect(serverTarget({ RW_URL: 'http://127.0.0.1:8130' }, configDir)).toEqual({ url: 'http://127.0.0.1:8130' })
      expect(serverTarget({ RW_URL: 'https://example-mac.tail0000.ts.net' }, configDir)).toEqual({ url: 'https://example-mac.tail0000.ts.net' })
    } finally { fs.rmSync(configDir, { recursive: true, force: true }) }
  })
})

describe('저장소에서 돌리는 앱의 서버 열쇠 (pnpm start · 맥 서비스)', () => {
  const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))

  it('열쇠는 설치마다 한 번 만들어 이 사용자만 읽는 app-key에 두고 다시 쓴다', () => {
    const configDir = temp()
    try {
      const first = localAppKey(configDir)
      expect(first.created).toBe(true)
      expect(first.key).toMatch(/^[0-9a-f]{48}$/)
      if (process.platform !== 'win32') expect(fs.statSync(path.join(configDir, 'app-key')).mode & 0o777).toBe(0o600)
      expect(localAppKey(configDir)).toEqual({ key: first.key, created: false })
      // 다른 사람이 읽을 수 있게 바뀌었으면 되돌린다
      if (process.platform !== 'win32') {
        fs.chmodSync(path.join(configDir, 'app-key'), 0o644)
        localAppKey(configDir)
        expect(fs.statSync(path.join(configDir, 'app-key')).mode & 0o777).toBe(0o600)
      }
      // 망가진 파일은 새 열쇠로 바꾼다
      fs.writeFileSync(path.join(configDir, 'app-key'), 'short\n')
      const again = localAppKey(configDir)
      expect(again.created).toBe(true)
      expect(again.key).not.toBe(first.key)
    } finally { fs.rmSync(configDir, { recursive: true, force: true }) }
  })

  it('열쇠 없는 화면 · API는 401(여는 방법을 적음), 쿠키는 오래 두고, 한 번 쓰는 표는 한 번만 열린다', async () => {
    const configDir = temp()
    const app = buildApp({ configDir, key: KEY, port: 5174, keyLasting: true })
    try {
      const page = await app.inject({ method: 'GET', url: '/' })
      expect(page.statusCode).toBe(401)
      expect(page.body).toContain('pnpm open')
      expect((await app.inject({ method: 'GET', url: '/api/terminal' })).statusCode).toBe(401)
      expect((await app.inject({ method: 'GET', url: '/api' })).statusCode).toBe(401)

      // 서버가 만든 표 (터미널에서 켬 · 처음 켬 · 폰 QR)
      const token = app.openOnce!()
      const open = await app.inject({ method: 'GET', url: `/__open?t=${token}` })
      expect(open.statusCode).toBe(303)
      expect(open.headers.location).toBe('/')
      const setCookie = String(open.headers['set-cookie'])
      expect(setCookie).toContain('HttpOnly')
      expect(setCookie).toContain(`Max-Age=${LASTING_COOKIE_S}`)
      const cookie = setCookie.split(';')[0]!
      expect(cookie).toBe(`${keyCookie(5174)}=${KEY}`)
      expect((await app.inject({ method: 'GET', url: '/api', headers: { cookie } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: `/__open?t=${token}` })).statusCode).toBe(401)

      // 앱 아이콘이 설정 폴더에 만든 표 파일: 한 번만, 2분 안에만
      const dir = onceDirOf(configDir)
      fs.mkdirSync(dir, { recursive: true })
      const fileToken = 'c'.repeat(32)
      fs.writeFileSync(path.join(dir, fileToken), '')
      expect((await app.inject({ method: 'GET', url: `/__open?t=${fileToken}&to=${encodeURIComponent('/#/settings')}` })).headers.location).toBe('/#/settings')
      expect(fs.existsSync(path.join(dir, fileToken))).toBe(false)
      expect((await app.inject({ method: 'GET', url: `/__open?t=${fileToken}` })).statusCode).toBe(401)
      const stale = 'd'.repeat(32)
      fs.writeFileSync(path.join(dir, stale), '')
      const old = new Date(Date.now() - ONCE_FILE_MS - 1000)
      fs.utimesSync(path.join(dir, stale), old, old)
      expect((await app.inject({ method: 'GET', url: `/__open?t=${stale}` })).statusCode).toBe(401)
      expect(fs.existsSync(path.join(dir, stale))).toBe(false)
      // 꼴이 다른 표(경로 · 짧은 글)는 파일을 찾지도 않는다
      for (const bad of ['../app-key', 'app-key', '']) expect((await app.inject({ method: 'GET', url: `/__open?t=${encodeURIComponent(bad)}` })).statusCode).toBe(401)
    } finally { await app.close(); fs.rmSync(configDir, { recursive: true, force: true }) }
  })

  it('폰에서 보기: 열쇠가 있으면 폰이 처음 열 주소에 한 번 쓰는 표를 붙인다', async () => {
    const configDir = temp()
    const app = buildApp({ configDir, key: KEY, port: 5174, keyLasting: true, phone: samplePhone() })
    try {
      const on = (await app.inject({ method: 'POST', url: '/api/phone/on', headers: { 'x-rw-key': KEY } })).json()
      expect(on.url).toBe('https://example-mac.tail0000.ts.net')
      expect(on.openUrl).toMatch(/^https:\/\/example-mac\.tail0000\.ts\.net\/__open\?t=[0-9a-f]{32}$/)
      const t = new URL(on.openUrl).searchParams.get('t')
      expect((await app.inject({ method: 'GET', url: `/__open?t=${t}` })).statusCode).toBe(303)
    } finally { await app.close(); fs.rmSync(configDir, { recursive: true, force: true }) }
    // 열쇠 없는 서버(예제 모드)는 표를 붙이지 않는다
    const plainDir = temp()
    const plain = buildApp({ configDir: plainDir, phone: samplePhone() })
    try {
      expect((await plain.inject({ method: 'POST', url: '/api/phone/on' })).json().openUrl).toBeUndefined()
    } finally { await plain.close(); fs.rmSync(plainDir, { recursive: true, force: true }) }
  })
})
