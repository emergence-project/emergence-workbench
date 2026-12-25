import fs from 'node:fs'
import net, { type AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { UNLINKED_HEADER } from '@rw/core/contract/phone'
import { describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { ensureServerKey, hasKey, keyCookie, makeTickets, openTarget, PAGE_PATH, readServerInfo, serverTarget, TICKET_MS, TICKET_PATH, viewable, viewValue, writeServerInfo, WS_PREFIX } from './appKey.js'
import { PAGE_CSP } from './appKeyPage.js'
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
    // 브라우저는 주소의 탭 · 줄바꿈을 지우고 읽는다
    expect(openTarget('/\t/evil.example/')).toBe('/')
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
  const view = `${keyCookie(PORT)}=${viewValue(KEY)}`
  const phoneHost = 'example-mac.tail0000.ts.net'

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
      expect(String(page.headers['set-cookie'])).toContain(`${view}; Path=/; HttpOnly; SameSite=Lax; Max-Age=`)
      expect(String(page.headers['set-cookie'])).not.toContain(KEY)
      expect((await app.inject({ method: 'POST', url: PAGE_PATH })).json()).toEqual({ key: KEY })
      expect((await app.inject({ method: 'GET', url: '/api' })).headers['set-cookie']).toBeUndefined()
      // DNS를 이 컴퓨터로 돌린 사이트에는 쿠키가 가지 않는다
      const evil = await app.inject({ method: 'GET', url: '/', headers: { host: 'evil.example' } })
      expect(evil.statusCode).toBe(403)
      expect(evil.headers['set-cookie']).toBeUndefined()
      expect((await app.inject({ method: 'POST', url: TICKET_PATH })).statusCode).toBe(401)
      expect((await app.inject({ method: 'POST', url: TICKET_PATH, headers: { cookie: view } })).statusCode).toBe(401)
      expect((await app.inject({ method: 'POST', url: TICKET_PATH, headers: { 'x-rw-key': KEY } })).statusCode).toBe(200)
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
      expect((await app.inject({ method: 'POST', url: PAGE_PATH })).statusCode).toBe(401)
    } finally { await stop() }
  })

  it('요구할 때: 열쇠 없는 답은 다른 401과 가를 머리를 달고, 부른 화면의 말 하나로만 적는다', async () => {
    const { app, stop } = start(true)
    try {
      const get = (url: string, headers: Record<string, string>) => app.inject({ method: 'GET', url, headers })
      const ko = await get('/api/settings', { 'x-rw-lang': 'ko' })
      expect([ko.statusCode, ko.headers[UNLINKED_HEADER]]).toEqual([401, '1'])
      expect(ko.json().error).toContain('이 창은 앱과 연결되지 않았습니다')
      expect(ko.json().error).not.toContain('This window')
      const en = await get('/api/settings', { 'x-rw-lang': 'en', 'accept-language': 'ko' })
      expect(en.json().error).toContain('This window is not connected')
      expect(en.json().error).not.toMatch(/[가-힣]/)
      // 열쇠가 맞으면 머리가 없다
      expect((await get('/api', { 'x-rw-key': KEY })).headers[UNLINKED_HEADER]).toBeUndefined()
    } finally { await stop() }
  })

  it('열쇠 없이 연 쪽: 다시 잇는 법만 적고, 열쇠 · 보기 값 · 경로 · 버전 · 요청의 글 · 스크립트가 없다', async () => {
    const { app, stop } = start(true)
    try {
      for (const url of ['/', '/r/<b>x</b>', '/__open?k=<b>', '/__open?t=<b>x</b>&to=/secret']) {
        const r = await app.inject({ method: 'GET', url, headers: { 'accept-language': 'ko-KR,ko;q=0.9,en;q=0.8', 'x-rw-key': 'b'.repeat(48) } })
        expect([r.statusCode, r.headers['content-type'], r.headers['set-cookie'], r.headers['cache-control']], url).toEqual([401, 'text/html; charset=utf-8', undefined, 'no-store'])
        expect(r.headers['content-security-policy'], url).toBe(PAGE_CSP)
        for (const x of ['pnpm app:open</code>', 'pnpm app:open:chrome', 'pnpm desktop:build', '맥 앱 창', 'QR']) expect(r.body, url).toContain(x)
        expect(r.body, url).not.toMatch(/<script|<b>|secret|__open|127\.0\.0\.1|\/Users|\.config|\d+\.\d+\.\d+|[0-9a-f]{20}/)
        for (const x of [KEY, viewValue(KEY), String(PORT), os.homedir()]) expect(r.body, url).not.toContain(x)
      }
      const en = await app.inject({ method: 'GET', url: '/', headers: { 'accept-language': 'en-US,en' } })
      expect(en.body.replace(/data-ui="[^"]*"/, '')).not.toMatch(/[가-힣]/)
    } finally { await stop() }
  })

  it('설치한 앱의 쪽과 답에는 명령을 적지 않는다', async () => {
    const configDir = temp()
    const app = buildApp({ configDir, key: KEY, port: PORT })
    try {
      for (const url of ['/', '/api/settings', '/__open?t=x']) for (const lang of ['ko', 'en']) {
        const r = await app.inject({ method: 'GET', url, headers: { 'accept-language': lang } })
        expect(r.statusCode).toBe(401)
        expect(r.body).toContain(lang === 'ko' ? '다시 여세요' : 'open it again')
        expect(r.body).not.toMatch(/pnpm|터미널|[Tt]erminal|QR/)
      }
    } finally { await app.close(); fs.rmSync(configDir, { recursive: true, force: true }) }
  })

  it('창이 열쇠를 건네며 열면(k) 다시 이어지는 창이라는 표시를 남긴다. 번호로 연 브라우저에는 남기지 않는다', async () => {
    const { app, stop } = start(true)
    try {
      expect((await app.inject({ method: 'GET', url: `/__open?k=${KEY}` })).body).toContain("localStorage.setItem('rw-window-key','true')")
      const { open } = (await app.inject({ method: 'POST', url: TICKET_PATH, headers: { 'x-rw-key': KEY } })).json()
      expect((await app.inject({ method: 'GET', url: open })).body).not.toContain('rw-window-key')
    } finally { await stop() }
  })

  it('쿠키의 보기 값은 다른 포트로 새어도 화면 파일과 그림만 연다. 폰인 척해도 열쇠로 바꾸지 못한다', async () => {
    const { app, stop } = start(true)
    try {
      const page = await app.inject({ method: 'GET', url: '/', headers: { cookie: view } })
      expect(page.statusCode).toBe(200)
      expect(String(page.headers['set-cookie'])).toContain(view)
      // 이름을 폰의 주소로 꾸며도(문지기가 받는 이름이어도) 열쇠가 든 쿠키는 나가지 않는다
      const posed = await app.inject({ method: 'GET', url: '/', headers: { cookie: view, host: phoneHost } })
      expect(String(posed.headers['set-cookie'] ?? '')).not.toContain(KEY)
      for (const url of ['/api', '/api/settings', '/api/researches', '/api/events', '/api/terminal/ws', '/api/chat-place', '/API/settings']) expect((await app.inject({ method: 'GET', url, headers: { cookie: view } })).statusCode, url).toBe(401)
      for (const url of [TICKET_PATH, PAGE_PATH, '/api/chat-place/go', '/api/figures/file']) expect((await app.inject({ method: 'POST', url, headers: { cookie: view } })).statusCode, url).toBe(401)
      // 그림 주소는 열쇠 문을 지난다 (그런 그림이 없으니 401이 아닌 답)
      expect((await app.inject({ method: 'GET', url: '/api/figures/file?id=x', headers: { cookie: view } })).statusCode).not.toBe(401)
      // 보기 값을 머리나 웹소켓에 실어도 열쇠가 아니다
      expect(hasKey({ 'x-rw-key': viewValue(KEY) }, KEY, PORT)).toBe(false)
      expect(hasKey({ 'sec-websocket-protocol': `${WS_PREFIX}${viewValue(KEY)}` }, KEY, PORT)).toBe(false)
      expect(hasKey({ 'sec-websocket-protocol': `${WS_PREFIX}${KEY}` }, KEY, PORT)).toBe(true)
    } finally { await stop() }
  })

  it('보기 값으로 여는 주소는 그림 · PDF · 받기뿐이다', () => {
    for (const p of ['/', '/assets/a.js', '/api/papers/k%2F1/pdf', '/api/researches/r/materials/a.pdf', '/api/researches/r/export', '/api/agent-mockups/d/f.html']) expect(viewable(p), p).toBe(true)
    for (const p of ['/api', '/api/', '/api/researches/r/export/options', '/api/researches/r/materials', '/api/researches/r/file', '/api/agent-mockups/d', '/api/papers', '/api/chat-place/go', '/api/app-key/page']) expect(viewable(p), p).toBe(false)
  })

  it('요구할 때: 번호로 한 번 들어온 브라우저는 그 뒤로 열린다. 쓴 번호는 다른 브라우저에서 못 쓴다', async () => {
    const { app, stop } = start(true)
    try {
      const { open } = (await app.inject({ method: 'POST', url: TICKET_PATH, headers: { 'x-rw-key': KEY } })).json()
      expect(open).not.toContain(KEY)
      const first = await app.inject({ method: 'GET', url: open })
      // 이 컴퓨터의 브라우저: 열쇠는 저장소에 넣는 쪽으로, 쿠키에는 보기 값만
      expect(first.statusCode).toBe(200)
      expect(first.body).toContain(`localStorage.setItem('rw-key',JSON.stringify("${KEY}"))`)
      expect(String(first.headers['set-cookie'])).not.toContain(KEY)
      const cookie = String(first.headers['set-cookie']).split(';')[0]!
      expect((await app.inject({ method: 'GET', url: '/', headers: { cookie } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'GET', url: open })).statusCode).toBe(401)
      const again = await app.inject({ method: 'GET', url: open, headers: { cookie } })
      expect(again.statusCode).toBe(303)
      expect(again.headers['set-cookie']).toBeUndefined()
      // 넘길 곳에 태그를 넣어도 스크립트를 벗어나지 못한다
      const second = (await app.inject({ method: 'POST', url: TICKET_PATH, headers: { 'x-rw-key': KEY } })).json().open
      expect((await app.inject({ method: 'GET', url: `${second}&to=${encodeURIComponent('/</script><b>')}` })).body.match(/<\/script>/g)).toHaveLength(1)
    } finally { await stop() }
  })

  it('열쇠를 쓰지 않는 서버는 화면 열쇠와 QR 번호를 오류 없이 비워 답한다', async () => {
    const app = buildApp({ configDir: fs.mkdtempSync(path.join(os.tmpdir(), 'rw-nokey-')) })
    for (const url of [PAGE_PATH, TICKET_PATH]) { const r = await app.inject({ method: 'POST', url }); expect([r.statusCode, r.json()]).toEqual([200, {}]) }
    await app.close()
  })

  it('주소를 다르게 적어 문을 지나지 못한다: 라우터는 /%61pi를 /api로, 통째로 적은 주소를 경로로 읽는다', async () => {
    const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-key-'))
    const app = buildApp({ configDir, key: KEY, port: PORT, keyMode: { required: true, keep: true } })
    try {
      const cookie = `${keyCookie(PORT)}=${viewValue(KEY)}`
      for (const url of ['/%61pi/researches', '/a%70i/researches', '/%61pi', '/api/rese%61rches', '/%61pi/researches?x=1']) {
        for (const method of ['GET', 'HEAD', 'POST'] as const) expect([url, method, (await app.inject({ method, url, headers: { cookie } })).statusCode]).toEqual([url, method, 400])
      }
      // 통째로 적은 주소와 # 뒤는 inject가 풀어 보내므로 소켓으로 보낸다
      await app.listen({ port: 0, host: '127.0.0.1' })
      const at = app.server.address() as AddressInfo
      const raw = (url: string) => new Promise<string>((done, fail) => {
        const c = net.connect(at.port, '127.0.0.1', () => c.write(`GET ${url} HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ${cookie}\r\nConnection: close\r\n\r\n`))
        let got = ''
        c.on('data', (d) => { got += String(d) }).on('end', () => done(got)).on('error', fail)
      })
      for (const url of ['http://127.0.0.1/api/researches', '/api/papers/peek#/pdf', '/%61pi/researches']) expect([url, (await raw(url)).split('\r\n')[0]]).toEqual([url, expect.stringContaining('400')])
      expect((await raw('/api/researches')).split('\r\n')[0]).toContain('401')
      // 보통 주소는 그대로: 한글 · 빗금을 퍼센트로 적은 id
      expect((await app.inject({ url: `/api/papers/${encodeURIComponent('가/나 다')}/pdf`, headers: { cookie } })).statusCode).not.toBe(400)
      // 구글 로그인은 열쇠로만 시작한다
      expect((await app.inject({ method: 'POST', url: '/api/google/connect', headers: { cookie }, payload: {} })).statusCode).toBe(401)
    } finally { await app.close(); fs.rmSync(configDir, { recursive: true, force: true }) }
  })
})
