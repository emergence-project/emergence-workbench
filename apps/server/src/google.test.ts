import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { Google, GOOGLE_SCOPES, mockGoogleFetch, publicGoogleClient, PUBLIC_CLIENT_FILE } from './google.js'
import { publicRemote } from './routes/google.js'
import { mergeGoogleAuthor } from './googleProfile.js'
import { SCREEN, passedPassword } from './testPassword.js'

// 진짜 구글 코드 경로(로그인 주소, 토큰 교환, 드라이브)를 가짜 fetch로 돈다. 달력 주소는 calendarFeeds.test.ts
let tmp: string
let app: ReturnType<typeof buildApp>
let fake: ReturnType<typeof mockGoogleFetch>
const host = { host: '127.0.0.1:8130' }

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-google-'))
  fake = mockGoogleFetch()
  const configDir = path.join(tmp, 'config')
  app = buildApp({ configDir, appPassword: passedPassword(configDir), google: new Google(configDir, fake) })
})
afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

async function connect() {
  const go = await app.inject({ method: 'POST', url: '/api/google/connect', headers: { ...SCREEN, ...host }, payload: { return: '/#/' } })
  expect(go.statusCode).toBe(200)
  const url = new URL(go.json<{ url: string }>().url)
  const state = url.searchParams.get('state')!
  const back = await app.inject({ url: `/api/google/callback?code=abc&state=${state}`, headers: host })
  expect(back.statusCode).toBe(302)
  expect(back.headers.location).toBe('/#/')
}

describe('구글 연결', () => {
  it('클라이언트 ID가 없으면 연결하지 않는다', async () => {
    expect((await app.inject({ url: '/api/google' })).json()).toMatchObject({ configured: false, builtIn: false, connected: false })
    expect((await app.inject({ method: 'POST', url: '/api/google/connect', headers: { ...SCREEN, ...host }, payload: {} })).statusCode).toBe(409)
  })

  it('클라이언트 ID 모양을 확인하고, 비밀번호는 화면에 돌려주지 않는다', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/google/client', headers: SCREEN, payload: { clientId: 'nope', clientSecret: 'x'.repeat(20) } })).statusCode).toBe(400)
    const res = await app.inject({ method: 'PUT', url: '/api/google/client', headers: SCREEN, payload: { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret-value' } })
    expect(res.statusCode).toBe(200)
    expect(JSON.stringify(res.json())).not.toContain('GOCSPX')
    expect((fs.statSync(path.join(tmp, 'config/google.yaml')).mode & 0o777)).toBe(0o600)
  })

  it('이 컴퓨터 밖의 주소로는 로그인을 시작하지 않는다 (주소 확인이 먼저 막는다)', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/google/connect', headers: { ...SCREEN, host: 'evil.example.com' }, payload: {} })).statusCode).toBe(403)
  })

  it('구글 로그인 주소에 PKCE와 민감하지 않은 권한만 담는다 (11/30: 달력은 iCal 주소로)', async () => {
    const go = await app.inject({ method: 'POST', url: '/api/google/connect', headers: { ...SCREEN, ...host }, payload: {} })
    const url = new URL(go.json<{ url: string }>().url)
    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:8130/api/google/callback')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('scope')!.split(' ').sort()).toEqual(['email', 'https://www.googleapis.com/auth/drive.appdata', 'openid', 'profile'])
    expect(GOOGLE_SCOPES.join(' ')).not.toContain('calendar')
  })

  it('모르는 state로 돌아오면 거절한다', async () => {
    const res = await app.inject({ url: '/api/google/callback?code=abc&state=zzz', headers: host })
    expect(res.statusCode).toBe(400)
    expect(res.body).toContain('다시 연결')
  })

  it('로그인 뒤 돌아갈 주소는 이 앱 안의 경로만 받는다 (/\\evil.com 같은 바깥 주소는 설정으로)', async () => {
    for (const [ret, expected] of [['/\\evil.com', '/#/settings'], ['//evil.com', '/#/settings'], ['/#/home', '/#/home']] as const) {
      const go = await app.inject({ method: 'POST', url: '/api/google/connect', headers: { ...SCREEN, ...host }, payload: { return: ret } })
      const state = new URL(go.json<{ url: string }>().url).searchParams.get('state')!
      const back = await app.inject({ url: `/api/google/callback?code=abc&state=${state}`, headers: host })
      expect(back.headers.location).toBe(expected)
    }
  })

  it('구글에 올리는 원격 주소에서 로그인 정보(토큰)를 뺀다', () => {
    expect(publicRemote('https://someone:ghp_secret@github.com/someone/alpha.git')).toBe('https://github.com/someone/alpha.git')
    expect(publicRemote('https://user:tok@gitlab.example.com/a/b.git')).toBe('https://gitlab.example.com/a/b.git')
    expect(publicRemote('git@github.com:someone/alpha.git')).toBe('https://github.com/someone/alpha.git')
    expect(publicRemote('')).toBeNull()
  })

  it('연결하면 이메일을 보여 주고, 달력은 계정 연결로 읽지 않는다 (주소가 없으면 예전 사용자에게 안내할 표시만)', async () => {
    await connect()
    expect((await app.inject({ url: '/api/google' })).json()).toMatchObject({ connected: true, email: 'researcher@example.com', synced: false })
    expect((await app.inject({ url: '/api/google/events?from=2026-10-01&to=2026-10-07' })).json()).toEqual({ feeds: 0, events: [], googleConnected: true })
  })

  it('로그인하면 구글 계정의 이름 · 이메일 · 사진으로 저자와 네트워킹 내 페이지를 채운다', async () => {
    const st = (await app.inject({ url: '/api/google' })).json()
    expect(st).toMatchObject({ name: 'Ada Researcher', filled: { items: ['name', 'email', 'photo'] } })
    const { people } = (await app.inject({ url: '/api/network' })).json() as { people: { id: string; name: string; author: boolean; email?: string; photo?: number }[] }
    expect(people.find((p) => p.id === 'ada-researcher')).toMatchObject({ author: true, email: 'researcher@example.com', photo: expect.any(Number) })
    // 다시 로그인해도 같은 사람을 또 더하지 않고, 이미 채운 것은 그대로
    await connect()
    expect(((await app.inject({ url: '/api/network' })).json() as { people: unknown[] }).people).toHaveLength(people.length)
  })

  it('구글 정보는 빈 칸만 채우고 사용자가 적은 값은 바꾸지 않는다', () => {
    const typed = [{ name: 'Ada Researcher', email: 'ada@uni.example', affiliations: ['Example University'] }, { name: 'Ben Collaborator', affiliations: [] }]
    // 이메일이 같은 저자가 있으면 아무것도 바꾸지 않는다 (이름이 달라도)
    expect(mergeGoogleAuthor(typed, { name: 'A. Researcher', email: 'ADA@uni.example' })).toMatchObject({ authors: typed, items: [] })
    // 이름이 같으면 이메일만 더한다 (적어 둔 이메일은 첫째로 남김)
    const r = mergeGoogleAuthor(typed, { name: 'Ada Researcher', email: 'ada@gmail.example' })
    expect(r.authors[0]).toEqual({ name: 'Ada Researcher', email: 'ada@uni.example', emails: ['ada@gmail.example'], affiliations: ['Example University'] })
    // 없으면 맨 앞에, 소속은 빈 채로
    const n = mergeGoogleAuthor(typed, { name: 'Cy New', email: 'cy@gmail.example' })
    expect(n.authors.map((a) => a.name)).toEqual(['Cy New', 'Ada Researcher', 'Ben Collaborator'])
    expect(n.authors[0]).toEqual({ name: 'Cy New', email: 'cy@gmail.example', affiliations: [] })
    // 다른 이름으로 적어 둔 이름이면 그 저자다: 한글 이름과 영문 이름으로 저자가 둘이 되지 않는다 (12/27)
    const k = mergeGoogleAuthor(typed, { name: '홍예시', email: 'hong@gmail.example' }, [{ name: 'Ada Researcher', aliases: ['홍예시'] }])
    expect(k.authors).toHaveLength(2)
    expect(k.me?.name).toBe('Ada Researcher')
    // 이름을 받지 못하면 (profile 권한 전에 연결한 경우) 더하지 않는다
    expect(mergeGoogleAuthor(typed, { email: 'cy@gmail.example' }).items).toEqual([])
  })

  it('처음에는 저절로 올리지 않고, 올리거나 불러온 뒤부터 올린다', async () => {
    await app.inject({ method: 'PUT', url: '/api/settings', headers: { 'x-rw-screen': '1' }, payload: { ui: { theme: 'dark' } } })
    expect(fake.files.size).toBe(0)
    const push = await app.inject({ method: 'POST', url: '/api/google/sync/push' })
    expect(push.statusCode).toBe(200)
    const saved = JSON.parse([...fake.files.values()][0]!)
    expect(saved).toMatchObject({ version: 1, ui: { theme: 'dark' }, researches: [] })
    expect((await app.inject({ url: '/api/google' })).json().synced).toBe(true)
  })

  it('다른 컴퓨터의 설정을 불러오면 화면 설정을 되살리고 없는 프로젝트를 알려 준다', async () => {
    const id = [...fake.files.keys()][0]!
    fake.files.set(id, JSON.stringify({
      version: 1, savedAt: '2026-10-03T00:00:00Z', machine: 'example-mac', ui: { theme: 'light', fontSize: 'large' },
      researches: [{ id: 'alpha', title: 'Alpha project', tags: ['연구'], remote: 'https://github.com/someone/alpha.git', folder: 'alpha' }],
    }))
    const cmp = (await app.inject({ url: '/api/google/sync' })).json()
    expect(cmp.missing.map((r: { id: string }) => r.id)).toEqual(['alpha'])
    const res = await app.inject({ method: 'POST', url: '/api/google/sync/restore' })
    expect(res.json()).toMatchObject({ ok: true, restored: 0 })
    expect((await app.inject({ url: '/api/settings' })).json().ui).toMatchObject({ theme: 'light', fontSize: 'large' })
  })

  it('연결을 끊으면 토큰을 지운다', async () => {
    await app.inject({ method: 'POST', url: '/api/google/disconnect', headers: SCREEN })
    expect(fs.existsSync(path.join(tmp, 'config/google-token.json'))).toBe(false)
    expect((await app.inject({ url: '/api/google/events?from=2026-10-01&to=2026-10-07' })).json()).toEqual({ feeds: 0, events: [] })
  })
})

describe('구글이 답하지 않을 때의 글', () => {
  const late = /구글이 제때 답하지 않았습니다/
  /** 로그인 · 갱신 · 드라이브 가운데 silent가 고른 것만 답하지 않는다. 제한 시간은 바로 넘긴다: 신호를 주지 않은 요청은 끝나지 않는다 */
  async function asked(tokens: object | null, silent: (url: string) => boolean, run: (g: Google, dir: string) => Promise<void>) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-late-'))
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')))
    try {
      fs.writeFileSync(path.join(dir, 'google.yaml'), 'clientId: 123-abc.apps.googleusercontent.com\nclientSecret: test-client-value\n')
      if (tokens) fs.writeFileSync(path.join(dir, 'google-token.json'), JSON.stringify(tokens))
      const drive = mockGoogleFetch()
      await run(new Google(dir, (i, init) => silent(String(i)) ? new Promise((_ok, fail) => { if (init?.signal?.aborted) fail(init.signal.reason) }) : drive(i, init)), dir)
    } finally { timeout.mockRestore(); fs.rmSync(dir, { recursive: true, force: true }) }
  }
  const settings = { version: 1, savedAt: '', machine: '', ui: {}, researches: [] } as unknown as Parameters<Google['writeSettings']>[0]
  const valid = { access_token: 'a', refresh_token: 'r', expires_at: Date.now() + 3_600_000 }

  it('로그인', () => asked(null, (u) => u.includes('/token'), async (g) => {
    const state = new URL(g.authUrl('http://127.0.0.1/api/google/callback', '/')).searchParams.get('state')!
    await expect(g.finish('code', state)).rejects.toThrow(late)
    expect(g.status().connected).toBe(false)
  }))
  it('토큰 갱신: 로그인이 만료된 것으로 적지 않는다', () => asked({ ...valid, expires_at: 0 }, (u) => u.includes('/token'), async (g) => {
    await expect(g.writeSettings(settings)).rejects.toThrow(late)
    expect(g.expired).toBe(false)
  }))
  it('설정 올리기: 찾을 때와 쓸 때', async () => {
    for (const part of ['/drive/v3/files?', '/upload/drive/']) await asked(valid, (u) => u.includes(part), (g) => expect(g.writeSettings(settings)).rejects.toThrow(late))
  })
  it('설정 읽기: 저장한 것이 없다고 하지 않는다', () => asked(valid, (u) => u.includes('alt=media'), async (g) => {
    await g.writeSettings(settings)
    await expect(g.readSettings()).rejects.toThrow(late)
  }))
  it('끊긴 연결도 영어 원문 대신 까닭을 적는다', () => asked(valid, () => false, async (_g, dir) => {
    const down = new Google(dir, async () => { throw new TypeError('fetch failed') })
    await expect(down.writeSettings(settings)).rejects.toThrow(/구글에 닿지 않습니다/)
  }))
})

describe('연결 끊기의 해지 요청', () => {
  it('구글이 답하지 않아도 제한 시간 뒤에 이 컴퓨터의 토큰을 지운다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-revoke-')), file = path.join(dir, 'google-token.json')
    const late = new AbortController(), timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(late.signal)
    try {
      fs.writeFileSync(file, JSON.stringify({ access_token: 'test-access', refresh_token: 'test-refresh', expires_at: 0 }))
      const silent = ((_url: string, init?: RequestInit) => new Promise((_ok, fail) => { init?.signal?.addEventListener('abort', () => fail(new Error('timeout'))) })) as typeof fetch
      const done = new Google(dir, silent).disconnect()
      expect(timeout).toHaveBeenCalledOnce()
      late.abort()
      await done
      expect(fs.existsSync(file)).toBe(false)
    } finally { timeout.mockRestore(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('만료된 구글 로그인 (10/20 점검)', () => {
  it('새로 받기를 구글이 거절하면 만료로 적고, 502 대신 401(다시 연결)을, 그 뒤로는 구글에 묻지 않는다', async () => {
    const configDir = path.join(tmp, 'expired-config')
    fs.mkdirSync(configDir, { recursive: true })
    let tokenCalls = 0
    const g = new Google(configDir, (async (url: string | URL | Request) => {
      if (String(url).includes('oauth2.googleapis.com/token')) { tokenCalls++; return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }), { status: 400 }) }
      return new Response('{}', { status: 500 })
    }) as typeof fetch)
    g.setClient('123-abc.apps.googleusercontent.com', 'secret-123456')
    fs.writeFileSync(path.join(configDir, 'google-token.json'), JSON.stringify({ access_token: 'old', refresh_token: 'r', expires_at: 1, email: 'me@example.com' }))
    const a = buildApp({ configDir, appPassword: passedPassword(configDir), google: g })
    try {
      const sync = await a.inject({ url: '/api/google/sync' })
      expect(sync.statusCode).toBe(401)
      expect((await a.inject({ url: '/api/google' })).json()).toMatchObject({ connected: true, expired: true })
      await a.inject({ url: '/api/google/sync' })
      expect(tokenCalls).toBe(1)
    } finally { await a.close() }
  })
})

// 설치판에 든 공용 클라이언트 (11/30 사용자 결정 「안 A」). 값은 모두 지어낸 시험 값
describe('공용 구글 클라이언트', () => {
  const BUILT_IN = { clientId: 'built-in-test.apps.googleusercontent.com', clientSecret: 'built-in-test-secret' }
  const OWN = { clientId: 'own-test.apps.googleusercontent.com', clientSecret: 'own-test-secret' }

  it('앱 폴더의 google-public.json을 읽고, 개발용 환경 변수가 먼저이며, 모양이 틀리거나 하나만 있으면 없음', () => {
    const appRoot = path.join(tmp, 'public-app')
    fs.mkdirSync(appRoot, { recursive: true })
    expect(publicGoogleClient(appRoot, {})).toBeNull()
    fs.writeFileSync(path.join(appRoot, PUBLIC_CLIENT_FILE), JSON.stringify(BUILT_IN))
    expect(publicGoogleClient(appRoot, {})).toEqual(BUILT_IN)
    expect(publicGoogleClient(appRoot, { RW_GOOGLE_CLIENT_ID: OWN.clientId, RW_GOOGLE_CLIENT_SECRET: OWN.clientSecret })).toEqual(OWN)
    expect(publicGoogleClient(appRoot, { RW_GOOGLE_CLIENT_ID: OWN.clientId })).toBeNull()
    expect(publicGoogleClient(appRoot, { RW_GOOGLE_CLIENT_ID: 'not-a-client-id', RW_GOOGLE_CLIENT_SECRET: OWN.clientSecret })).toBeNull()
    fs.writeFileSync(path.join(appRoot, PUBLIC_CLIENT_FILE), JSON.stringify({ clientId: 'nope', clientSecret: 'x' }))
    expect(publicGoogleClient(appRoot, {})).toBeNull()
    fs.writeFileSync(path.join(appRoot, PUBLIC_CLIENT_FILE), 'null')
    expect(publicGoogleClient(appRoot, {})).toBeNull()
  })

  it('앱 폴더에 없으면 더 준 자리(설정 폴더)에서 찾고, 앱 폴더의 것이 먼저이며, 앱 폴더의 것이 틀리면 설정 폴더의 것을 쓴다 (앱 폴더를 옮긴 맥, 12/1)', () => {
    const appRoot = path.join(tmp, 'moved-app')
    const config = path.join(tmp, 'moved-config')
    for (const d of [appRoot, config]) fs.mkdirSync(d, { recursive: true })
    expect(publicGoogleClient(appRoot, {}, [config])).toBeNull()
    fs.writeFileSync(path.join(config, PUBLIC_CLIENT_FILE), JSON.stringify(OWN))
    expect(publicGoogleClient(appRoot, {}, [config])).toEqual(OWN)
    // 더 준 자리가 없으면(설치판) 설정 폴더는 보지 않는다
    expect(publicGoogleClient(appRoot, {})).toBeNull()
    fs.writeFileSync(path.join(appRoot, PUBLIC_CLIENT_FILE), JSON.stringify(BUILT_IN))
    expect(publicGoogleClient(appRoot, {}, [config])).toEqual(BUILT_IN)
    fs.writeFileSync(path.join(appRoot, PUBLIC_CLIENT_FILE), '{ broken')
    expect(publicGoogleClient(appRoot, {}, [config])).toEqual(OWN)
    expect(publicGoogleClient(appRoot, {}, [path.join(tmp, 'no-such-folder')])).toBeNull()
  })

  /** 토큰 요청에 쓴 client_id를 적어 두는 가짜 구글 */
  const setup = (name: string) => {
    const configDir = path.join(tmp, name)
    fs.mkdirSync(configDir, { recursive: true })
    const used: string[] = []
    const base = mockGoogleFetch()
    const f = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).startsWith('https://oauth2.googleapis.com/token')) used.push(new URLSearchParams(String(init?.body)).get('client_id') ?? '')
      return base(input, init)
    }) as typeof fetch
    const a = buildApp({ configDir, appPassword: passedPassword(configDir), google: new Google(configDir, f, false, BUILT_IN) })
    const connect = async () => {
      const go = await a.inject({ method: 'POST', url: '/api/google/connect', headers: { ...SCREEN, ...host }, payload: {} })
      const url = new URL(go.json<{ url: string }>().url)
      expect((await a.inject({ url: `/api/google/callback?code=abc&state=${url.searchParams.get('state')}`, headers: host })).statusCode).toBe(302)
      return url.searchParams.get('client_id')
    }
    return { configDir, used, a, connect }
  }

  it('직접 만든 클라이언트가 없으면 공용으로 연결하고, 화면에는 builtIn만 보내고 ID · 비밀값은 보내지 않는다', async () => {
    const { configDir, used, a, connect } = setup('public-only')
    try {
      const res = await a.inject({ url: '/api/google' })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toMatchObject({ configured: true, builtIn: true, connected: false })
      expect(res.json().clientId).toBeUndefined()
      expect(res.body).not.toContain(BUILT_IN.clientId)
      expect(res.body).not.toContain(BUILT_IN.clientSecret)
      expect(await connect()).toBe(BUILT_IN.clientId)
      expect(used).toEqual([BUILT_IN.clientId])
      expect(JSON.parse(fs.readFileSync(path.join(configDir, 'google-token.json'), 'utf8')).client).toBe(BUILT_IN.clientId)
      const after = await a.inject({ url: '/api/google' })
      expect(after.json()).toMatchObject({ connected: true, builtIn: true })
      expect(after.body).not.toContain(BUILT_IN.clientSecret)
      expect(after.body).not.toContain(BUILT_IN.clientId)
    } finally { await a.close() }
  })

  it('직접 만든 클라이언트가 공용보다 먼저이고, 제거하면 공용으로 돌아간다', async () => {
    const { a, connect } = setup('public-and-own')
    try {
      const put = await a.inject({ method: 'PUT', url: '/api/google/client', headers: SCREEN, payload: OWN })
      expect(put.json()).toMatchObject({ configured: true, builtIn: true, clientId: OWN.clientId })
      expect(put.body).not.toContain(OWN.clientSecret)
      expect(put.body).not.toContain(BUILT_IN.clientId)
      expect(await connect()).toBe(OWN.clientId)
      const del = await a.inject({ method: 'DELETE', url: '/api/google/client', headers: SCREEN })
      expect(del.statusCode).toBe(200)
      expect(del.json()).toMatchObject({ configured: true, builtIn: true })
      expect(del.json().clientId).toBeUndefined()
      // 그 클라이언트로 한 연결은 새로 받을 수 없어 바로 「다시 연결」
      expect(del.json()).toMatchObject({ connected: true, expired: true })
      expect(await connect()).toBe(BUILT_IN.clientId)
      expect((await a.inject({ url: '/api/google' })).json().expired).toBeUndefined()
    } finally { await a.close() }
  })

  it('새로 받기는 로그인한 클라이언트로 한다: 공용으로 연결한 뒤 직접 만든 것을 넣어도 지금 연결은 그대로', async () => {
    const { configDir, used, a, connect } = setup('public-refresh')
    try {
      await connect()
      expect((await a.inject({ method: 'PUT', url: '/api/google/client', headers: SCREEN, payload: OWN })).statusCode).toBe(200)
      const tokenFile = path.join(configDir, 'google-token.json')
      fs.writeFileSync(tokenFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(tokenFile, 'utf8')), expires_at: 1 }))
      expect((await a.inject({ url: '/api/google/sync' })).statusCode).toBe(200)
      expect(used.at(-1)).toBe(BUILT_IN.clientId)
    } finally { await a.close() }
  })

  it('로그인한 클라이언트가 없어지면 만료로 적고 다시 연결을 알린다', async () => {
    const configDir = path.join(tmp, 'gone-client')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'google-token.json'), JSON.stringify({ access_token: 'old', refresh_token: 'r', expires_at: 1, client: 'removed-test.apps.googleusercontent.com' }))
    const a = buildApp({ configDir, appPassword: passedPassword(configDir), google: new Google(configDir, mockGoogleFetch(), false, BUILT_IN) })
    try {
      expect((await a.inject({ url: '/api/google/sync' })).statusCode).toBe(401)
      expect((await a.inject({ url: '/api/google' })).json()).toMatchObject({ connected: true, expired: true })
    } finally { await a.close() }
  })
})
