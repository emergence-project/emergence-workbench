// 앱 화면 보기: 보기 전용 입구가 쓰기 · 비밀 · 표식 없는 요청을 막는가, 크롬이 그 입구로 찍는가
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { AppLookSteps, type AppLookStep } from '@rw/core/contract/appView'
import { describeStep } from '../../agentPolicy.js'
import { buildApp } from '../../app.js'
import { createMcpServer, instructionsFor } from '../../mcp.js'
import { installedPlugins, SERVER_PLUGINS } from '../index.js'
import { Chrome, findChrome } from './chrome.js'
import { openDoor, VIEW_COOKIE, type Door } from './door.js'
import { agentSeen } from '../../agentSeen.js'
import { hiddenFromView, hiddenScreen, READ_OK, SENSITIVE, viewUrl } from './hidden.js'
import { AppEyes } from './look.js'
import { testChrome } from './testChrome.js'

const KEY = 'a'.repeat(48), PORT = 5174
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-appview-test-'))
// 크롬의 프로필도 여기에 만든다: 함께 도는 다른 시험 파일(example.test.ts)의 프로필을 세지 않게
process.env.TMPDIR = tmp
const ends: (() => Promise<unknown>)[] = []
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end() })
// 크롬은 end 뒤에도 잠시 프로필에 쓰고, 끝난 뒤에 앱이 프로필을 지운다. 그것을 기다린 뒤에 지운다 (동기로 지우며 기다리면 크롬을 끝내는 타이머도 멈춘다)
afterAll(async () => {
  await vi.waitFor(() => expect(fs.readdirSync(tmp).filter((f) => f.startsWith('rw-app-view-'))).toEqual([]), { timeout: 12_000, interval: 100 }).catch(() => { /* 프로필이 지워지는지는 「진짜 크롬으로 찍는다」가 본다 */ })
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
}, 20_000)

/** fetch는 cookie · host를 마음대로 적지 못해 http로 부른다 */
const call = (door: Door, method: string, url: string, headers: Record<string, string> = { cookie: `${VIEW_COOKIE}=${door.token}` }) => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((ok, no) => {
  const at = new URL(door.url)
  const req = http.request({ host: at.hostname, port: at.port, method, path: url, headers: { ...headers, ...(method !== 'GET' && method !== 'HEAD' && { 'content-length': '2' }) } }, (res) => { let body = ''; res.setEncoding('utf8'); res.on('data', (d) => { body += d }); res.on('end', () => ok({ status: res.statusCode!, body, headers: res.headers })) })
  req.on('error', no)
  req.end(method === 'GET' || method === 'HEAD' ? undefined : '{}')
})

async function realDoor(name: string) {
  const app = buildApp({ configDir: path.join(tmp, name), key: KEY, port: PORT, keyMode: { required: true, keep: true } })
  const refused: string[] = [], reached: { method: string; url: string; headers: http.IncomingHttpHeaders }[] = []
  app.addHook('onRequest', async (req) => { reached.push({ method: req.method, url: req.url, headers: req.headers }) })
  const door = await openDoor(app, { key: KEY, port: PORT }, (m, p) => refused.push(`${m} ${p}`))
  ends.push(() => app.close(), () => door.close())
  return { app, door, refused, reached }
}

describe('보기 전용 입구', () => {
  it('쓰는 요청은 모두 거절하고 앱에 닿지 않는다', async () => {
    const { app, door, refused, reached } = await realDoor('writes')
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) expect((await call(door, m, '/api/plugins/flow')).status, m).toBe(405)
    expect(reached).toEqual([])
    expect(refused).toContain('PUT /api/plugins/flow')
    // 같은 요청이 앱에서는 되는 요청인지: 막은 것이 입구임을 확인한다
    expect((await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers: { host: `127.0.0.1:${PORT}`, 'x-rw-key': KEY, 'x-rw-screen': '1' }, payload: { installed: false } })).statusCode).toBe(200)
  })

  it('읽는 요청은 열쇠를 붙여 부르고, 열쇠와 쿠키를 크롬에 돌려주지 않는다', async () => {
    const { door, reached } = await realDoor('reads')
    const r = await call(door, 'GET', '/api/plugins', { cookie: `${VIEW_COOKIE}=${door.token}`, 'x-rw-screen': '1', 'x-rw-key': 'made-up', 'x-rw-agent': 'me' })
    expect(r.status, r.body).toBe(200)
    expect(reached[0]!.headers).toMatchObject({ 'x-rw-agent': 'app-view', 'x-rw-key': KEY })
    expect(reached[0]!.headers).not.toHaveProperty('x-rw-screen')
    expect(reached[0]!.headers).not.toHaveProperty('cookie')
    expect(JSON.stringify([r.body, r.headers])).not.toContain(KEY)
    expect(r.headers).not.toHaveProperty('set-cookie')
  })

  it('표식이 없거나 다르면, 다른 사이트에서 오면 거절한다', async () => {
    const { door, reached } = await realDoor('token')
    expect((await call(door, 'GET', '/api/plugins', {})).status).toBe(401)
    expect((await call(door, 'GET', '/api/plugins', { cookie: `${VIEW_COOKIE}=${'0'.repeat(48)}` })).status).toBe(401)
    expect((await call(door, 'GET', '/api/plugins', { cookie: `${VIEW_COOKIE}=x` })).status).toBe(401)
    expect((await call(door, 'GET', '/api/plugins', { cookie: `${VIEW_COOKIE}=${door.token}`, origin: 'https://example.org' })).status).toBe(403)
    expect((await call(door, 'GET', '/api/plugins', { cookie: `${VIEW_COOKIE}=${door.token}`, host: 'example.org' })).status).toBe(403)
    expect(reached).toEqual([])
  })

  it('비밀을 주거나 무언가를 적는 읽기, 웹소켓, 다르게 적은 주소는 막는다', async () => {
    const { door, reached } = await realDoor('hidden')
    for (const u of ['/api/terminal', '/api/terminal/ws', '/api/settings/ai-key', '/api/settings/agents', '/api/settings/now', '/api/settings/made-note', '/api/app/server', '/api/phone', '/api/account', '/api/app-view/picture?to=%23/', '/api/app-password/saved', '/API/terminal', '/api/terminal/', '/api//terminal', '/api/agent-chats/c1/terminal-read', '/__open?t=x'])
      expect((await call(door, 'GET', u)).status, u).toBe(403)
    expect((await call(door, 'GET', '/%61pi/terminal')).status).toBe(403)
    expect((await call(door, 'GET', '/api/events', { cookie: `${VIEW_COOKIE}=${door.token}`, connection: 'Upgrade', upgrade: 'websocket' })).status).toBe(403)
    expect(reached).toEqual([])
  })

  it('읽으면 바뀌는 주소와 바깥에 묻는 주소, 열쇠가 든 파일을 막고, 보통 읽기는 지나간다', () => {
    for (const u of ['/api/agent-chats/c1/mockup/a1', '/api/agent-edits/review?key=x', '/api/app-docs', '/api/researches/r/notes/trash', '/api/library/study-trash/', '/api/storage/trash', '/api/agent-chats/agents', '/api/claude-accounts', '/api/codex-accounts', '/api/setup',
      '/api/app/status?fetch=1', '/api/researches/r/sync?fetch=1', '/api/papers/search?q=x', '/api/network/people/p/new-papers', '/api/researches/r/file?path=.env&body=1', '/api/researches/r/file/raw?path=a%2F.env.local', '/api/researches/r/file/raw?path=a%252F.env', '/api/researches/r/file?path=.git/config', '/api/researches/r/materials/id_ed25519']) expect(hiddenFromView(u), u).toBe(true)
    for (const u of ['/', '/assets/vendor-a.js', '/api/researches', '/api/agent-chats', '/api/agent-chats/c1', '/api/agent-edits', '/api/app/status', '/api/app-docs/file?path=a.md', '/api/researches/r/file?path=docs/secret-sharing.md', '/api/researches/r/outputs', '/api/papers', '/api/feedback/all']) expect(hiddenFromView(u), u).toBe(false)
    // 대화의 읽기 주소: PR 목록과 PR 검사는 GitHub에 묻는다. 대화를 보이는 나머지는 열린다
    for (const u of ['/api/agent-chats/c1/prs', '/api/agent-chats/c1/prs/', '/api/agent-chats/c1/prs?x=1', '/api/agent-chats/c1/app/checks']) expect(hiddenFromView(u), u).toBe(true)
    for (const u of ['/api/agent-chats/c1/older', '/api/agent-chats/c1/board', '/api/agent-chats/c1/main-fresh', '/api/agent-chats/prs']) expect(hiddenFromView(u), u).toBe(false)
    expect(viewUrl('/api/papers/k%2F1/pdf')).toBe('/api/papers/k%2F1/pdf?peek=1')
    expect(viewUrl('/api/papers/k/pdf?peek=0&a=b')).toBe('/api/papers/k/pdf?peek=1&a=b')
    expect(viewUrl('/api/papers/k/text?from=1')).toBe('/api/papers/k/text?from=1')
  })

  it('보기 전용으로 부른 것은 연결된 에이전트로 적지 않는다', async () => {
    const { door } = await realDoor('seen')
    expect((await call(door, 'GET', '/api/plugins')).status).toBe(200)
    expect(agentSeen(path.join(tmp, 'seen'))).toEqual({})
  })

  it('예민해 보이는 읽기 주소는 모두 막았거나, 보아도 된다고 적어 두었다', () => {
    const src = path.resolve(import.meta.dirname, '../..')
    const urls = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .flatMap((f) => [...fs.readFileSync(path.join(src, f), 'utf8').matchAll(/\.get(?:<[^(]*>)?\(\s*['`](\/api\/[^'`]+)/g)].map((m) => m[1]!))
    expect(urls.length).toBeGreaterThan(200)
    const open = urls.filter((u) => SENSITIVE.test(u.replace(/:\w+/g, '')) && !hiddenFromView(u.replace(/:\w+/g, 'x')))
    // 새 주소가 여기에 걸리면: 비밀 · 계정 · 쓰기면 hidden.ts의 HIDDEN에, 보아도 되면 READ_OK에 까닭과 함께 적는다
    expect(open.filter((u) => !READ_OK.includes(u))).toEqual([])
    expect(READ_OK.filter((u) => !urls.includes(u))).toEqual([])
  })
})

it('계정 · 기기 화면은 열기 전에 거절하고, 열고 보니 그 화면이면 찍지 않는다', async () => {
  for (const u of ['#/account', '#/account/calendar', '#/%61ccount', '#/settings/agents', '#/settings/agents/', '#/settings/agents/accounts', '#/settings/agents/nope', '#/settings/agents?x=1', '#/settings/devices', '#/settings/google', '#/server', '#/%zz']) expect(hiddenScreen(u), u).toBe(true)
  for (const u of ['#/', '#/settings', '#/settings/features', '#/settings/agents/environments', '#/agent/c-1', '#/r/account/tasks']) expect(hiddenScreen(u), u).toBe(false)
  const started: string[] = []
  await expect(new AppEyes({ inject: (() => { throw new Error('no') }) as never }, {}, () => { started.push('x'); return undefined }).look({ to: '#/account', width: 800, height: 600 })).rejects.toMatchObject({ status: 403 })
  expect(started).toEqual([])
})

describe('도구 app_look', () => {
  const connect = async (opts: Parameters<typeof createMcpServer>[0]) => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: SERVER_PLUGINS, ...opts }).connect(a)
    const c = new Client({ name: 'claude-code', version: '0' })
    await c.connect(b)
    return c
  }
  it('앱 안의 대화와 중앙만 받는다', async () => {
    const has = async (opts: Parameters<typeof createMcpServer>[0]) => (await (await connect(opts)).listTools()).tools.some((x) => x.name === 'app_look')
    for (const o of [{ central: true }, { chat: 'c' }, { appChat: 'c', chat: 'c' }]) expect(await has(o), JSON.stringify(o)).toBe(true)
    for (const o of [{}, { outside: true }, { appChat: 'c', screen: true }, { chat: 'c', asked: 'review' as const }, { chat: 'c', asked: 'run-check' as const }, { chat: 'c', asked: 'meaning' as const }, { chat: 'c', asked: 'proposals' as const }, { central: true, plugins: [] }]) expect(await has(o), JSON.stringify(o)).toBe(false)
  })

  it('쓰던 설치에서도 처음에는 꺼져 있다: 도구가 보이지 않고 입구도 크롬도 뜨지 않는다. 켜면 도구가 보인다', async () => {
    const profiles = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('rw-app-view-'))
    const before = profiles()
    const dir = path.join(tmp, 'old-install')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'config.yaml'), 'researches: []\n')
    const app = buildApp({ configDir: dir })
    ends.push(() => app.close())
    const seen = async () => Promise.all([{ central: true }, { chat: 'c' }, { appChat: 'c', chat: 'c' }].map(async (o) => (await (await connect({ ...o, plugins: installedPlugins() })).listTools()).tools.some((x) => x.name === 'app_look')))
    expect(await seen()).toEqual([false, false, false])
    expect(instructionsFor(installedPlugins(), { chat: true })).not.toContain('app_look')
    const listen = vi.spyOn(net.Server.prototype, 'listen')
    ends.push(async () => listen.mockRestore())
    expect((await app.inject({ method: 'GET', url: '/api/app-view/picture?to=%23%2F' })).statusCode).toBe(404)
    expect(listen).not.toHaveBeenCalled()
    expect(profiles().filter((f) => !before.includes(f))).toEqual([])
    await app.inject({ method: 'PUT', url: '/api/plugins/app-view', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
    expect(await seen()).toEqual([true, true, true])
  })

  it('그림과 함께 연 주소와 보이지 않은 것을 알린다', async () => {
    const asked: string[] = []
    const c = await connect({ central: true, fetch: async (u) => { asked.push(String(u)); return new Response(JSON.stringify({ jpeg: '/9j/', title: '설정', at: '#/settings', hidden: ['GET /api/account'], unfinished: false }), { headers: { 'content-type': 'application/json' } }) } })
    const r = await c.callTool({ name: 'app_look', arguments: { screen: '#/settings', width: 390 } }) as { content: { type: string; data?: string; text?: string }[] }
    expect(asked[0]).toContain('/api/app-view/picture?to=%23%2Fsettings&width=390')
    expect(r.content[0]).toMatchObject({ type: 'image', data: '/9j/', mimeType: 'image/jpeg' })
    expect(r.content[1]!.text).toContain('GET /api/account')
  })

  it('누른 걸음과 거절된 것, 멈춘 까닭을 알린다', async () => {
    const asked: string[] = []
    const c = await connect({ central: true, fetch: async (u) => { asked.push(String(u)); return new Response(JSON.stringify({ jpeg: '/9j/', title: '설정', at: '#/settings', hidden: [], unfinished: false, steps: [{ name: '저장', refused: ['PUT /api/x'], kept: ['the clipboard'] }], stopped: 'Nothing on this screen is named "닫기"' }), { headers: { 'content-type': 'application/json' } }) } })
    const steps = [{ click: '저장' }, { click: '닫기' }]
    const r = await c.callTool({ name: 'app_look', arguments: { screen: '#/settings', steps } }) as { content: { text?: string }[] }
    expect(JSON.parse(new URL(asked[0]!).searchParams.get('steps')!)).toEqual(steps)
    expect(r.content[1]!.text).toMatch(/1\. 「저장」 · refused, nothing was saved or sent \(view-only\): PUT \/api\/x\..*clipboard/)
    expect(r.content[1]!.text).toContain('Step 2 was not done')
    expect((await c.callTool({ name: 'app_look', arguments: { screen: '#/', steps: [{ key: 'Enter' }] } })).isError).toBe(true)
  })

  it('예시 앱은 그렇게 적고, 보낸 쓰기와 답을 알린다', async () => {
    const asked: string[] = []
    const c = await connect({ central: true, fetch: async (u) => { asked.push(String(u)); return new Response(JSON.stringify({ jpeg: '/9j/', title: '홈', at: '#/', hidden: [], unfinished: false, steps: [{ name: '', refused: [], kept: [] }, { name: '저장', refused: [], sent: ['POST /api/memos → 200'], kept: [] }] }), { headers: { 'content-type': 'application/json' } }) } })
    const r = await c.callTool({ name: 'app_look', arguments: { screen: '#/', example: true, steps: [{ type: '메모' }, { click: '저장' }] } }) as { content: { text?: string }[] }
    expect(new URL(asked[0]!).searchParams.get('example')).toBe('1')
    expect(r.content[1]!.text).toMatch(/^Example app, made-up data/)
    expect(r.content[1]!.text).toContain('sent to the example app: POST /api/memos → 200')
    await c.callTool({ name: 'app_look', arguments: { screen: '#/' } })
    expect(new URL(asked[1]!).searchParams.has('example')).toBe(false)
  })

  it('확인 창: 예시 앱에서 「확인」으로 받은 것은 된 일로, 진짜 앱에서 「취소」로 닫은 것은 하지 않은 일로 알린다', async () => {
    const said = async (example: boolean, step: object) => {
      const c = await connect({ central: true, fetch: async () => new Response(JSON.stringify({ jpeg: '/9j/', title: '홈', at: '#/', hidden: [], unfinished: false, steps: [{ name: '지우기', refused: [], kept: [], ...step }] }), { headers: { 'content-type': 'application/json' } }) })
      const r = await c.callTool({ name: 'app_look', arguments: { screen: '#/', example, steps: [{ click: '지우기' }] } }) as { content: { text?: string }[] }
      return r.content[1]!.text
    }
    const ok = await said(true, { answered: '"정말 지울까요?"', sent: ['DELETE /api/records/r1 → 200'] })
    expect(ok).toContain('a browser dialog was answered with OK and the step went on: "정말 지울까요?" · sent to the example app: DELETE /api/records/r1 → 200')
    expect(ok).not.toContain('not done')
    expect(await said(false, { kept: ['a browser dialog, answered with Cancel: "정말 지울까요?"'] })).toContain('not done in this window: a browser dialog, answered with Cancel: "정말 지울까요?"')
  })
})

it('깔린 크롬을 찾고, 없으면 까닭을 말한다', async () => {
  expect(findChrome('darwin', {}, (p) => p === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')).toContain('Google Chrome')
  expect(findChrome('linux', {}, () => false)).toBeUndefined()
  await expect(new AppEyes({ inject: (() => { throw new Error('no') }) as never }, {}, () => undefined).look({ to: '#/', width: 800, height: 600 })).rejects.toMatchObject({ status: 503 })
})

it('크롬이 뜨지 못하면 연 입구를 닫고 임시 프로필을 지운다', async () => {
  const profiles = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('rw-app-view-'))
  const before = profiles()
  const listen = vi.spyOn(net.Server.prototype, 'listen')
  ends.push(async () => listen.mockRestore())
  // 이름에 \0이 있으면 spawn이 그 자리에서 던진다
  const eyes = new AppEyes({ inject: (() => { throw new Error('no') }) as never }, {}, () => ({ file: 'chrome\0' }))
  await expect(eyes.look({ to: '#/', width: 800, height: 600 })).rejects.toMatchObject({ status: 503 })
  expect(listen.mock.contexts.map((s) => s instanceof net.Server && s.listening)).toEqual([false])
  expect(profiles().filter((f) => !before.includes(f))).toEqual([])
})

const chrome = testChrome()

it.skipIf(!chrome)('진짜 크롬으로 찍는다: 화면이 보낸 쓰기는 앱에 닿지 않고, 프로필은 지워진다', async () => {
  const reached: string[] = []
  // 앱처럼 파일을 다 받고 한참 뒤에야 그린다: 그 전에 찍으면 빈 화면이고 제목도 바뀌지 않았다
  const page = `<title>여는 중</title><body style="background:#0a0"><div id="root"></div><script>setTimeout(() => fetch('/api/records', { method: 'POST', body: '{}' }).then((r) => { document.getElementById('root').innerHTML = '<p>그림</p>'; document.title = '시험 화면 ' + r.status }), 1500)</script>`
  const inject = (async (o: { method: string; url: string }) => { reached.push(`${o.method} ${o.url}`); return { statusCode: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, rawPayload: Buffer.from(moved ? `<div id="root"><p>계정</p></div><script>location.hash = '#/account'</script>` : page) } }) as never
  let moved = false
  const profiles = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('rw-app-view-'))
  const before = profiles()
  const eyes = new AppEyes({ inject }, { key: KEY, port: PORT }, () => chrome)
  ends.push(() => eyes.end())
  const p = await eyes.look({ to: '#/settings', width: 640, height: 480 })
  expect(p).toMatchObject({ title: '시험 화면 405', at: '#/settings', hidden: ['POST /api/records'], unfinished: false })
  expect(Buffer.from(p.jpeg, 'base64').subarray(0, 2).toString('hex')).toBe('ffd8')
  moved = true
  await expect(eyes.look({ to: '#/settings', width: 640, height: 480 })).rejects.toMatchObject({ status: 403 })
  expect(reached.length).toBeGreaterThan(0)
  expect(reached.filter((x) => !x.startsWith('GET '))).toEqual([])
  await eyes.end()
  await expect.poll(() => profiles().filter((f) => !before.includes(f)), { timeout: 8000 }).toEqual([])
}, 40_000)

describe('찍지 못하면 503과 함께 원래 오류를 cause에 남긴다', () => {
  const inject = (() => Promise.resolve({ statusCode: 200, headers: {}, rawPayload: Buffer.from('') })) as never
  const failed = (script: string) => {
    const eyes = new AppEyes({ inject }, { key: KEY, port: PORT }, () => ({ file: path.join(tmp, script) }))
    ends.push(() => eyes.end())
    return eyes.look({ to: '#/settings', width: 640, height: 480 }).then(() => undefined, (e: Error) => e)
  }
  const write = (name: string, body: string) => fs.writeFileSync(path.join(tmp, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })

  it('크롬이 꺼졌다: 종료 코드', async () => {
    write('dies', 'sleep 0.3; exit 7')
    expect(await failed('dies')).toMatchObject({ status: 503, cause: { message: 'Chrome closed (exit 7) during Target.createTarget' } })
    // 바로 꺼져 파이프 오류가 먼저 와도 종료 코드를 남긴다
    write('dies-now', 'exit 7')
    expect(await failed('dies-now')).toMatchObject({ status: 503, cause: { message: expect.stringContaining('Chrome closed (exit 7)') } })
  })

  it('크롬을 띄우지 못했다: 띄우기의 오류', async () => {
    expect(await failed('missing')).toMatchObject({ status: 503, cause: { message: expect.stringContaining('ENOENT') } })
  })

  it('크롬이 답하지 않는다: 시간 초과와 기다리던 명령', async () => {
    write('silent', 'exec sleep 60')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const got = failed('silent')
      await vi.advanceTimersByTimeAsync(20_000)
      expect(await got).toMatchObject({ status: 503, cause: { message: 'timeout after 20s, no answer from Chrome to: Target.createTarget' } })
    } finally { vi.useRealTimers() }
  })
})

describe.skipIf(!chrome)('누르기 · 스크롤', () => {
  /** API는 진짜 앱이 답하고, 화면만 시험의 쪽이다. reached = 앱에 닿은 요청 */
  async function open(name: string, body: string, script = '') {
    const app = buildApp({ configDir: path.join(tmp, name), key: KEY, port: PORT, keyMode: { required: true, keep: true } })
    const reached: string[] = []
    app.addHook('onRequest', async (req) => { reached.push(`${req.method} ${req.url}`) })
    const page = `<!doctype html><title>누르는 화면</title><style>body{margin:0}button,a{display:block;height:24px}</style><div id="root"><p id="said">처음</p>${body}</div><script>const say = (s) => { document.title = s }; const send = (method, url, body = '{}') => fetch(url, { method, body, headers: { 'content-type': 'application/json' } }).then((r) => say('답 ' + r.status)); ${script}</script>`
    const inject = ((o: { method: 'GET'; url: string; headers: Record<string, string> }) => (o.url === '/' ? Promise.resolve({ statusCode: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, rawPayload: Buffer.from(page) }) : app.inject(o))) as never
    const eyes = new AppEyes({ inject }, { key: KEY, port: PORT }, () => chrome)
    ends.push(() => app.close(), () => eyes.end())
    return { app, reached, look: (steps: AppLookStep[], to = '#/settings') => eyes.look({ to, width: 640, height: 480, steps }) }
  }

  it('저장 · 승인 · 삭제 · 보내기를 눌러도 앱에 닿지 않고, 설정이 그대로다', async () => {
    const { app, reached, look } = await open('press', `
      <button onclick="send('PUT', '/api/plugins/flow', '{&quot;installed&quot;:false}')">저장</button>
      <button onclick="send('POST', '/api/agent-chats/c1/asks/a1', '{&quot;allow&quot;:true}')">승인</button>
      <button onclick="send('DELETE', '/api/records/r1')">삭제</button>
      <button onclick="navigator.sendBeacon('/api/agent-chats/c1/messages', '{}')">보내기</button>
      <form method="post" action="/api/feedback"><button>올리기</button></form>`)
    const headers = { host: `127.0.0.1:${PORT}`, 'x-rw-key': KEY, 'x-rw-screen': '1' }
    const flow = async () => (await app.inject({ url: '/api/plugins', headers })).json().plugins[0].installed
    expect(await flow()).toBe(true)
    const p = await look([{ click: '저장' }, { click: '승인' }, { click: '삭제' }, { click: '보내기' }])
    expect(p.steps).toEqual([
      { name: '저장', refused: ['PUT /api/plugins/flow'], kept: [] },
      { name: '승인', refused: ['POST /api/agent-chats/c1/asks/a1'], kept: [] },
      { name: '삭제', refused: ['DELETE /api/records/r1'], kept: [] },
      { name: '보내기', refused: ['POST /api/agent-chats/c1/messages'], kept: [] },
    ])
    expect(p).toMatchObject({ title: '답 405', hidden: [] })
    // 양식을 보내면 화면이 거절의 답으로 바뀐다: 앱 화면이 아니므로 찍지 않는다
    await expect(look([{ click: '올리기' }])).rejects.toThrow()
    expect(reached.filter((x) => !/^(GET|HEAD) /.test(x))).toEqual([])
    expect(await flow()).toBe(true)
    // 같은 요청이 앱에서는 되는 요청인지: 막은 것이 입구임을 확인한다
    expect((await app.inject({ method: 'PUT', url: '/api/plugins/flow', headers, payload: { installed: false } })).statusCode).toBe(200)
    expect(await flow()).toBe(false)
  }, 60_000)

  it('창 밖에 닿는 일은 하지 않고 알린다: 클립보드 · 다른 프로그램 · 새 창 · 내려받기 · 확인 창 · 이 컴퓨터의 다른 포트', async () => {
    const asked: string[] = []
    const other = http.createServer((req, res) => { asked.push(req.url ?? ''); res.end('other') })
    await new Promise<void>((ok) => other.listen(0, '127.0.0.1', ok))
    ends.push(() => new Promise((ok) => { other.close(ok); other.closeAllConnections() }))
    const at = other.address(), port = typeof at === 'object' ? at?.port : 0
    const { look } = await open('outside', `
      <button onclick="navigator.clipboard.writeText('x').then(() => say('복사됨'), () => say('복사 안 됨'))">복사</button>
      <a href="mailto:someone@example.org">메일</a>
      <a href="https://example.org/" target="_blank">밖의 쪽</a>
      <button onclick="window.open('/')">새 창</button>
      <button onclick="const a = document.createElement('a'); a.href = 'data:text/plain,x'; a.download = 'x.txt'; a.click()">내려받기</button>
      <button onclick="if (confirm('정말 지울까요?')) send('DELETE', '/api/records/r1')">지우기</button>
      <button onclick="fetch('http://127.0.0.1:${port}/direct', { mode: 'no-cors', method: 'POST', body: 'x' }).catch(() => {})">옆 포트</button>
      <button onclick="location.href = 'http://127.0.0.1:${port}/go'">옆 포트로 가기</button>`)
    const p = await look([{ click: '복사' }, { click: '메일' }, { click: '밖의 쪽' }, { click: '새 창' }, { click: '내려받기' }, { click: '지우기' }, { click: '옆 포트' }])
    expect(p.steps.map((s) => s.kept)).toEqual([['the clipboard'], ['a link to another program'], ['a link outside the app'], ['a new window'], ['a download'], ['a browser dialog, answered with Cancel: "정말 지울까요?"'], []])
    expect(p.steps[5]!.refused).toEqual([])
    expect(p.title).toBe('복사 안 됨')
    await expect(look([{ click: '옆 포트로 가기' }])).rejects.toThrow()
    expect(asked).toEqual([])
  }, 60_000)

  it('예시 앱에서는 확인 창을 「확인」으로 받아 진행하고, 하지 않은 일이 아니라 답한 물음으로 알린다', async () => {
    const reached: string[] = []
    const app = http.createServer((req, res) => {
      if (req.method !== 'GET') reached.push(`${req.method} ${req.url}`)
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>예시</title><div id="root"><button onclick="if (confirm('정말 지울까요?')) fetch('/api/records/r1', { method: 'DELETE' }).then((r) => { document.title = '지움 ' + r.status })">지우기</button><button onclick="document.title = '다음'">다음</button></div>`)
    })
    await new Promise<void>((ok) => app.listen(0, '127.0.0.1', ok))
    const at = app.address(), url = `http://127.0.0.1:${typeof at === 'object' ? at?.port : 0}`
    const close = () => new Promise<void>((ok) => { app.close(() => ok()); app.closeAllConnections() })
    const eyes = new AppEyes({ inject: (() => { throw new Error('진짜 앱을 불렀다') }) as never }, {}, () => chrome, 60_000, async () => ({ url, token: '', close }))
    ends.push(() => eyes.end())
    const p = await eyes.look({ to: '#/', width: 640, height: 480, steps: [{ click: '지우기' }, { click: '다음' }] })
    expect(p.steps).toEqual([{ name: '지우기', refused: [], sent: ['DELETE /api/records/r1 → 200'], answered: '"정말 지울까요?"', kept: [] }, { name: '다음', refused: [], kept: [] }])
    expect(reached).toEqual(['DELETE /api/records/r1'])
  }, 60_000)

  it('창 밖에 닿는 일은 하지 않고 알린다: 인쇄· 마이크 · 화면 찍기. 파일 고르기는 창을 열지 않고 걸음을 마친다', async () => {
    const tab = Chrome.prototype.tab, events: string[] = []
    const spy = vi.spyOn(Chrome.prototype, 'tab').mockImplementation(function (this: Chrome, on) { return tab.call(this, (e) => { events.push(e.method); on(e) }) })
    ends.push(async () => spy.mockRestore())
    const { look } = await open('outside2', `
      <button onclick="window.print()">인쇄</button>
      <button onclick="navigator.mediaDevices.getUserMedia({ audio: true }).then(() => say('들음'), (e) => say('마이크 ' + e.message))">받아쓰기</button>
      <button onclick="navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => say('찍음'), (e) => say('화면 ' + e.message))">화면 녹화</button>
      <input type="file" id="file" hidden><button onclick="document.getElementById('file').click()">파일 올리기</button>
      <button onclick="say('다음 걸음')">다음</button>`)
    const media = 'the microphone, camera or screen'
    const p = await look([{ click: '인쇄' }, { click: '받아쓰기' }])
    expect(p.steps.map((s) => s.kept)).toEqual([['printing'], [media]])
    expect(p.title).toBe('마이크 View only')
    expect(await look([{ click: '화면 녹화' }])).toMatchObject({ title: '화면 View only', steps: [{ kept: [media] }] })
    // 크롬은 고르는 창을 가로챘을 때만 이 알림을 보낸다
    expect(events).not.toContain('Page.fileChooserOpened')
    expect(await look([{ click: '파일 올리기' }, { click: '다음' }])).toMatchObject({ title: '다음 걸음', steps: [{ name: '파일 올리기', refused: [], kept: [] }, { name: '다음' }] })
    expect(events.filter((e) => e === 'Page.fileChooserOpened')).toHaveLength(1)
  }, 60_000)

  it('메뉴를 펼치고 스크롤하며, 누른 것이 계정 화면을 열면 찍지 않는다. 앞에서 누른 것은 다음 창에 남지 않는다', async () => {
    const { look } = await open('menu', `
      <button aria-label="더 보기" onclick="document.getElementById('menu').hidden = false; localStorage.setItem('open', '1')">…</button>
      <div id="menu" hidden><div onclick="say('환경을 누름')">환경</div></div>
      <button onclick="location.hash = '#/account'">내 계정</button>
      <button onclick="location.hash = '#/settings/features'">확장 기능</button>
      <div style="height:3000px"></div><button onclick="say('아래 단추')">맨 아래</button>`, `if (localStorage.getItem('open')) say('남아 있음'); addEventListener('scroll', () => { document.getElementById('said').textContent = String(scrollY); say('스크롤 ' + Math.round(scrollY)) })`)
    expect(await look([{ click: '더 보기' }, { click: '환경' }])).toMatchObject({ title: '환경을 누름', steps: [{ name: '더 보기' }, {}] })
    expect((await look([])).title).toBe('누르는 화면')
    expect((await look([{ scroll: 600 }])).title).toMatch(/^스크롤 (599|600|601)$/)
    expect((await look([{ click: '맨 아래' }])).title).toBe('아래 단추')
    expect(await look([{ click: '확장 기능' }])).toMatchObject({ at: '#/settings/features' })
    await expect(look([{ click: '내 계정' }])).rejects.toMatchObject({ status: 403 })
    await expect(look([{ click: '내 계정' }, { click: '확장 기능' }])).rejects.toMatchObject({ status: 403 })
  }, 60_000)

  it('누를 것이 없거나 여럿이거나 꺼졌거나 틀 안이면 멈추고, 그때의 그림과 까닭을 준다', async () => {
    const { look } = await open('stops', `<button onclick="say('첫째')">열기</button><button onclick="say('둘째')">열기</button><button disabled>보관</button><iframe srcdoc="<button>안</button>" style="position:absolute;left:0;top:300px;width:200px;height:100px;border:0"></iframe>`)
    const why = async (s: AppLookStep) => { const p = await look([s, { click: '열기', nth: 1 }]); expect(p.steps).toEqual([]); expect(p.title).toBe('누르는 화면'); return p.stopped }
    expect(await why({ click: '없는 것' })).toContain('Nothing on this screen')
    expect(await why({ click: '열기' })).toMatch(/2 things.*1: 열기 \(\d+, \d+\); 2: 열기/)
    expect(await why({ click: '보관' })).toContain('disabled')
    expect(await why({ x: 50, y: 350 })).toContain('embedded page')
    // 진짜 앱에는 글을 넣지 않는다
    expect(await why({ type: '글' })).toContain('only in the example app')
    expect(await look([{ click: '열기', nth: 2 }])).toMatchObject({ title: '둘째', steps: [{ name: '열기' }] })
  }, 60_000)

  it('앱이 켜지며 쪽을 다시 불러와도 앞 쪽의 요청을 기다리지 않는다', async () => {
    const { app, look } = await open('reload', '', `if (!sessionStorage.getItem('again')) { sessionStorage.setItem('again', '1'); fetch('/api/plugins?first=1').catch(() => {}); setTimeout(() => location.reload(), 200) } else say('다시 불러옴')`)
    app.addHook('preHandler', async (req) => { if (req.url.includes('first')) await new Promise((ok) => setTimeout(ok, 2500)) })
    expect(await look([])).toMatchObject({ title: '다시 불러옴', unfinished: false, waiting: [] })
  }, 60_000)

  it('오래 답이 없는 요청이 하나 있어도 찍고, 그 주소를 알린다', async () => {
    const { app, look } = await open('slow', '', `fetch('/api/plugins?slow=1')`)
    app.addHook('preHandler', async (req) => { if (req.url.includes('slow')) await new Promise((ok) => setTimeout(ok, 9000)) })
    const from = Date.now(), p = await look([])
    expect(p).toMatchObject({ unfinished: true, waiting: ['GET /api/plugins'] })
    expect(Date.now() - from).toBeLessThan(8000)
  }, 60_000)
})

it('걸음은 누르기 · 자리 · 스크롤 가운데 하나이고, 과정의 한 줄에 연 주소와 누른 것이 남는다', () => {
  for (const s of [{ click: '저장' }, { click: '저장', nth: 2 }, { x: 1, y: 2 }, { scroll: -300 }, { scroll: 300, x: 1, y: 2 }, { type: '글' }]) expect(AppLookSteps.safeParse([s]).success, JSON.stringify(s)).toBe(true)
  for (const s of [{}, { x: 1 }, { nth: 1, x: 1, y: 1 }, { click: 'a', x: 1, y: 1 }, { click: 'a', scroll: 1 }, { type: '글', click: 'a' },{ click: ' ' }]) expect(AppLookSteps.safeParse([s]).success, JSON.stringify(s)).toBe(false)
  expect(AppLookSteps.safeParse(Array.from({ length: 11 }, () => ({ scroll: 1 }))).success).toBe(false)
  const line = (input: Record<string, unknown>) => describeStep({ rid: 'p', scope: { kind: 'all' }, repo: '/r' }, 'mcp__workbench__app_look', input)
  expect(line({ screen: '#/settings', steps: [{ click: '환경' }, { scroll: 600 }, { x: 10, y: 20 }] })).toEqual({ tool: 'app_look', summary: '#/settings › 「환경」 › ↓600 › (10, 20)' })
  expect(line({ screen: '#/' }).summary).toBe('#/')
  // 예시 앱의 이름은 화면 언어를 따른다
  const tried = { screen: '#/', example: true, steps: [{ type: '메모' }, { click: '저장' }] }
  expect(line(tried).summary).toBe('예시 앱 › #/ › “메모” › 「저장」')
  vi.stubEnv('RW_LANG', 'en')
  try { expect(line(tried).summary).toBe('Example app › #/ › “메모” › 「저장」') } finally { vi.unstubAllEnvs() }
})
