// 폰을 지문과 앱 비밀번호로 잇기 (명세 187). 지문은 시험이 만든 열쇠로 진짜 서명을 해 라이브러리의 확인을 그대로 지난다
import { createHash, createSign, generateKeyPairSync, randomBytes, type KeyObject } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { InjectOptions } from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import { EVENTS_CUT } from '@rw/core/contract/events'
import { KEY_HEADER, keyCookie, TICKET_PATH } from './appKey.js'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { DEVICE_KEY_HEADER, writeServerConfig } from './deviceServer.js'
import { EventSockets } from './eventSockets.js'
import { contractHeader } from './sharedContract.js'
import { serveStatic } from './static.js'
import { samplePhone } from './phone.js'
import { deviceName, PhoneKeys } from './phoneKeys.js'
import { LOCK_CSP, lockPage } from './phoneLockPage.js'
import { makeAsks } from './phoneUnlock.js'
import { asUser, fastPassword, SCREEN, TEST_PASSWORD } from './testPassword.js'

const KEY = 'a'.repeat(48), PORT = 5174, HOST = 'example-mac.tail0000.ts.net', ORIGIN = `https://${HOST}`
const ME = { host: HOST, 'tailscale-user-login': 'me@example.com' }
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36'

const stops: (() => Promise<void> | void)[] = []
afterEach(async () => { for (const s of stops.splice(0).reverse()) await s() })
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-unlock-')); stops.push(() => fs.rmSync(d, { recursive: true, force: true })); return d }

async function start(o: { dir?: string; backup?: string; key?: string; now?: () => number; required?: boolean } = {}) {
  const configDir = o.dir ?? temp()
  const app = buildApp({ configDir, key: o.key ?? KEY, port: PORT, keyMode: { required: o.required ?? true, keep: true }, phone: samplePhone(), appPassword: fastPassword(configDir, o.now), ...(o.backup && { backup: { dir: o.backup, remote: null } }) })
  const dist = temp()
  fs.writeFileSync(path.join(dist, 'index.html'), '<html>앱</html>')
  serveStatic(app, dist)
  let open = true
  const stop = async () => { if (open) { open = false; await app.close() } }
  stops.push(stop)
  const pc = { [KEY_HEADER]: KEY, ...SCREEN }
  await app.inject({ method: 'POST', url: '/api/phone/on', headers: { [KEY_HEADER]: o.key ?? KEY } })
  const phone = (r: InjectOptions & { cookie?: string }) => app.inject({ ...r, headers: { ...ME, 'user-agent': ANDROID, ...SCREEN, ...(r.cookie && { cookie: r.cookie }), ...r.headers } })
  const setPassword = () => asUser(app).then(() => app.inject({ method: 'POST', url: '/api/app-password', headers: pc, payload: { password: TEST_PASSWORD } }))
  const byQr = async () => {
    const { open: url } = (await app.inject({ method: 'POST', url: TICKET_PATH, headers: pc })).json()
    return cookieOf(await phone({ method: 'GET', url }))
  }
  return { app, configDir, pc, phone, setPassword, byQr, stop }
}
type Started = Awaited<ReturnType<typeof start>>
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie'] ?? '').split(';')[0] ?? ''
const links = async (s: Started) => (await s.app.inject({ url: '/api/phone/links', headers: s.pc })).json()
const unlock = (s: Started, password: string) => s.phone({ method: 'POST', url: '/__unlock/password', payload: { password } })

// ---------- 시험의 지문 ----------
const b64 = (b: Buffer) => b.toString('base64url')
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest()
/** CBOR: 여기서 쓰는 꼴만 (짧은 수 · 글 · 바이트 · 표) */
const head = (major: number, n: number) => (n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]))
const int = (n: number) => (n >= 0 ? head(0, n) : head(1, -1 - n))
const bin = (b: Buffer) => Buffer.concat([head(2, b.length), b])
const str = (s: string) => Buffer.concat([head(3, Buffer.byteLength(s)), Buffer.from(s)])
const map = (rows: [Buffer, Buffer][]) => Buffer.concat([head(5, rows.length), ...rows.flat()])

class Finger {
  readonly id = randomBytes(16)
  private readonly pair: { publicKey: KeyObject; privateKey: KeyObject } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  private client(type: string, challenge: string, origin: string) { return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false })) }
  private data(host: string, flags: number, more = Buffer.alloc(0)) { return Buffer.concat([sha(host), Buffer.from([flags, 0, 0, 0, 0]), more]) }
  make(challenge: string, o: { origin?: string; host?: string; flags?: number } = {}) {
    const jwk = this.pair.publicKey.export({ format: 'jwk' })
    const cose = map([[int(1), int(2)], [int(3), int(-7)], [int(-1), int(1)], [int(-2), bin(Buffer.from(jwk.x ?? '', 'base64url'))], [int(-3), bin(Buffer.from(jwk.y ?? '', 'base64url'))]])
    const authData = this.data(o.host ?? HOST, o.flags ?? 0x45, Buffer.concat([Buffer.alloc(16), Buffer.from([0, this.id.length]), this.id, cose]))
    return { id: b64(this.id), rawId: b64(this.id), type: 'public-key', clientExtensionResults: {}, response: {
      clientDataJSON: b64(this.client('webauthn.create', challenge, o.origin ?? ORIGIN)),
      attestationObject: b64(map([[str('fmt'), str('none')], [str('attStmt'), map([])], [str('authData'), bin(authData)]])),
    } }
  }
  sign(challenge: string, o: { origin?: string; host?: string; flags?: number; as?: Finger } = {}) {
    const client = this.client('webauthn.get', challenge, o.origin ?? ORIGIN), data = this.data(o.host ?? HOST, o.flags ?? 0x05), id = b64((o.as ?? this).id)
    return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: {
      clientDataJSON: b64(client), authenticatorData: b64(data), signature: b64(createSign('sha256').update(Buffer.concat([data, sha(client)])).sign(this.pair.privateKey)),
    } }
  }
}
const askOpen = async (s: Started): Promise<string> => (await s.phone({ method: 'POST', url: '/__unlock/options' })).json().options.challenge
const open = (s: Started, answer: object) => s.phone({ method: 'POST', url: '/__unlock/passkey', payload: { answer } })
async function enroll(s: Started, cookie: string, finger = new Finger()): Promise<Finger> {
  const asked = await s.phone({ method: 'POST', url: '/api/phone/passkeys/options', cookie, payload: { [PASSWORD_FIELD]: TEST_PASSWORD } })
  expect(asked.statusCode).toBe(200)
  const done = await s.phone({ method: 'POST', url: '/api/phone/passkeys', cookie, payload: { answer: finger.make(asked.json().options.challenge) } })
  expect([done.statusCode, done.json().passkeys?.length]).toEqual([200, 1])
  return finger
}

describe('지문으로 열기 (C1)', () => {
  it('등록한 지문의 서명이면 열리고, 그 폰의 이름과 여는 법이 목록에 보인다', async () => {
    const s = await start()
    await s.setPassword()
    const qr = await s.byQr()
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: qr })).json()).toMatchObject({ offer: true, links: [{ name: 'Android · Chrome', how: 'link', here: true }] })
    const finger = await enroll(s, qr)
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: qr })).json().offer).toBe(false)
    const r = await open(s, finger.sign(await askOpen(s)))
    expect(r.statusCode).toBe(200)
    expect(String(r.headers['set-cookie'])).toMatch(/Path=\/; HttpOnly; SameSite=Lax; Secure; Max-Age=/)
    const mine = await s.phone({ method: 'GET', url: '/api/phone/links', cookie: cookieOf(r) })
    expect(mine.json()).toMatchObject({ offer: false, passkeys: [{ name: 'Android · Chrome', used: expect.any(String) }] })
    expect(mine.json().links.map((l: { how: string }) => l.how).sort()).toEqual(['link', 'passkey'])
  })

  it('다른 주소 · 확인하지 않은 손가락 · 쓴 물음 · 지어낸 물음 · 다른 열쇠 · 제거한 지문은 거절한다', async () => {
    const s = await start()
    await s.setPassword()
    const qr = await s.byQr(), finger = await enroll(s, qr)
    const other = new Finger()
    for (const [what, answer] of [
      ['다른 사이트에서 한 서명', finger.sign(await askOpen(s), { origin: 'https://evil.example' })],
      ['다른 이름에 묶인 서명', finger.sign(await askOpen(s), { host: 'evil.example' })],
      ['손가락을 확인하지 않음', finger.sign(await askOpen(s), { flags: 0x01 })],
      ['지어낸 물음', finger.sign(b64(Buffer.from('9999999999999.00.00')))],
      ['등록하지 않은 지문', other.sign(await askOpen(s))],
      ['남의 번호를 단 서명', other.sign(await askOpen(s), { as: finger })],
      ['꼴이 아님', { id: 'x' }],
    ] as const) {
      const r = await open(s, answer)
      expect([r.statusCode, r.headers['set-cookie']], what).toEqual([403, undefined])
    }
    // 등록에 쓰는 물음으로는 열지 못한다
    const add = (await s.phone({ method: 'POST', url: '/api/phone/passkeys/options', cookie: qr, payload: { [PASSWORD_FIELD]: TEST_PASSWORD } })).json().options.challenge
    expect((await open(s, finger.sign(add))).statusCode).toBe(403)
    const once = finger.sign(await askOpen(s))
    expect((await open(s, once)).statusCode).toBe(200)
    expect((await open(s, once)).statusCode).toBe(403)
    const id = (await links(s)).passkeys[0].id
    expect((await s.app.inject({ method: 'DELETE', url: `/api/phone/passkeys/${id}`, headers: s.pc })).json().passkeys).toEqual([])
    expect((await open(s, finger.sign(await askOpen(s)))).statusCode).toBe(403)
  })

  it('물음을 아무리 많이 받아도 먼저 받은 물음이 밀려나지 않고, 기한이 지나면 못 쓴다', () => {
    let now = 1_000_000
    const asks = makeAsks(() => now), wire = (c: string) => Buffer.from(c).toString('base64url')
    const first = wire(asks.make('open'))
    for (let i = 0; i < 5000; i++) asks.make('open')
    expect([asks.fits(first, 'open'), asks.fits(first, 'add:x')]).toEqual([true, false])
    now += 5 * 60_000
    expect(asks.fits(first, 'open')).toBe(false)
  })
})

describe('앱 비밀번호로 열기 (C2)', () => {
  it('맞으면 열리고, 다섯 번 틀리면 맞는 비밀번호도 기다린다. 앱을 다시 켜도 이어지고 설정의 횟수는 그대로다', async () => {
    let now = Date.parse('2027-01-01T00:00:00Z')
    const s = await start({ now: () => now })
    await s.setPassword()
    const ok = await unlock(s, TEST_PASSWORD)
    expect([ok.statusCode, (await s.phone({ method: 'GET', url: '/api/phone/links', cookie: cookieOf(ok) })).statusCode]).toEqual([200, 200])
    for (let i = 0; i < 4; i++) expect((await unlock(s, 'wrong-one')).json().password.why).toBe('wrong')
    expect((await unlock(s, 'wrong-one')).json().password.why).toBe('wait')
    const held = await unlock(s, TEST_PASSWORD)
    expect([held.statusCode, held.headers['set-cookie']]).toEqual([429, undefined])
    // 설정의 창은 기다리지 않는다
    expect((await s.app.inject({ url: '/api/app-password', headers: s.pc })).json().until).toBeUndefined()
    expect((await s.app.inject({ method: 'POST', url: '/api/app-password/check', headers: s.pc, payload: { [PASSWORD_FIELD]: TEST_PASSWORD } })).statusCode).toBe(200)
    await s.stop()
    const again = await start({ dir: s.configDir, now: () => now })
    expect((await unlock(again, TEST_PASSWORD)).statusCode).toBe(429)
    now += 61_000
    expect((await unlock(again, TEST_PASSWORD)).statusCode).toBe(200)
    expect((await unlock(again, 'wrong-one')).json().password.why).toBe('wrong')
  })

  it('횟수의 파일이 깨졌으면 처음부터 세지 않고, 비밀번호를 정하지 않았으면 열지 않는다', async () => {
    const s = await start()
    expect((await unlock(s, '')).json().password.why).toBe('unset')
    await s.setPassword()
    fs.writeFileSync(path.join(s.configDir, 'secrets', 'app-password-lock.json'), '{')
    expect((await unlock(s, 'wrong-one')).json().password.why).toBe('wait')
  })
})

describe('지문의 등록 (C3)', () => {
  it('비밀번호가 없거나 틀리면, 에이전트이면, 이 컴퓨터의 주소이면 등록하지 못한다', async () => {
    const s = await start()
    await s.setPassword()
    const qr = await s.byQr(), url = '/api/phone/passkeys/options', good = { [PASSWORD_FIELD]: TEST_PASSWORD }
    expect((await s.phone({ method: 'POST', url, cookie: qr, payload: {} })).json().password.why).toBe('missing')
    expect((await s.phone({ method: 'POST', url, cookie: qr, payload: { [PASSWORD_FIELD]: 'wrong-one' } })).json().password.why).toBe('wrong')
    expect((await s.phone({ method: 'POST', url, cookie: qr, payload: good, headers: { 'x-rw-agent': 'claude' } })).statusCode).toBe(403)
    expect((await s.app.inject({ method: 'POST', url, headers: s.pc, payload: good })).statusCode).toBe(404)
    expect((await s.phone({ method: 'POST', url, payload: good })).statusCode).toBe(401)
    // 앱 열쇠를 폰의 주소에서 써도 비밀번호가 있어야 한다
    expect((await s.phone({ method: 'POST', url, payload: {}, headers: s.pc })).json().password.why).toBe('missing')
  })
  it('열기에 쓰는 물음이나 다른 기기가 받은 물음으로는 등록하지 못한다', async () => {
    const s = await start()
    await s.setPassword()
    const [a, b] = [await s.byQr(), await s.byQr()], finger = new Finger()
    const put = (cookie: string, challenge: string) => s.phone({ method: 'POST', url: '/api/phone/passkeys', cookie, payload: { answer: finger.make(challenge) } })
    expect((await put(a, await askOpen(s))).statusCode).toBe(400)
    const { challenge } = (await s.phone({ method: 'POST', url: '/api/phone/passkeys/options', cookie: a, payload: { [PASSWORD_FIELD]: TEST_PASSWORD } })).json().options
    expect((await put(b, challenge)).statusCode).toBe(400)
    expect((await put(a, challenge)).statusCode).toBe(200)
    expect((await put(a, challenge)).statusCode).toBe(400)
  })
})

describe('폰마다의 열쇠 (C4 · C5)', () => {
  it('폰에는 앱의 열쇠가 가지 않고, 끊은 폰만 바로 막힌다', async () => {
    const s = await start()
    const [a, b] = [await s.byQr(), await s.byQr()]
    for (const c of [a, b]) expect(c).not.toContain(KEY)
    const files = fs.readFileSync(path.join(s.configDir, 'secrets', 'phone-keys.json'), 'utf8')
    for (const c of [a, b]) expect(files).not.toContain(c.split('=')[1])
    expect((await s.phone({ method: 'POST', url: '/api/app-key/page', cookie: a })).json()).toEqual({})
    const me = (await s.phone({ method: 'GET', url: '/api/phone/links', cookie: a })).json().links.find((l: { here?: true }) => l.here).id
    // 에이전트는 끊지 못한다
    expect((await s.app.inject({ method: 'DELETE', url: `/api/phone/links/${me}`, headers: { ...s.pc, 'x-rw-agent': 'claude' } })).statusCode).toBe(403)
    expect((await s.app.inject({ method: 'DELETE', url: `/api/phone/links/${me}`, headers: s.pc })).json().links).toHaveLength(1)
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: a })).statusCode).toBe(401)
    expect((await s.phone({ method: 'GET', url: '/', cookie: a })).statusCode).toBe(401)
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: b })).statusCode).toBe(200)
  })

  it('끊기 전에 만들어 둔 번호로 다시 들어오지 못한다', async () => {
    const s = await start(), a = await s.byQr()
    const spare = (await s.phone({ method: 'POST', url: TICKET_PATH, cookie: a })).json().open
    await s.app.inject({ method: 'DELETE', url: `/api/phone/links/${(await links(s)).links[0].id}`, headers: s.pc })
    const r = await s.phone({ method: 'GET', url: spare })
    expect([r.statusCode, r.headers['set-cookie']]).toEqual([401, undefined])
  })

  it('끊으면 그 폰이 연 실시간 연결이 서버에서 바로 닫힌다', async () => {
    const s = await start(), a = await s.byQr()
    await s.app.ready()
    const ws = await s.app.injectWS('/api/events', { headers: { ...ME, cookie: a } })
    const closed = new Promise<number>((ok) => { ws.on('close', (code: number) => ok(code)) })
    await s.app.inject({ method: 'DELETE', url: `/api/phone/links/${(await links(s)).links[0].id}`, headers: s.pc })
    expect(await closed).toBe(EVENTS_CUT)
  })

  it('끊은 폰의 실시간 연결만 닫는다', () => {
    const sockets = new EventSockets(), one = (phone?: string) => { const s = { readyState: 1, send: vi.fn(), close: vi.fn() }; sockets.add(s, false, phone); return s }
    const [a, b, pc] = [one('a'), one('b'), one()]
    sockets.closePhone('a')
    sockets.send('x')
    expect([a, b, pc].map((s) => [s.close.mock.calls.length, s.send.mock.calls.length])).toEqual([[1, 0], [0, 1], [0, 1]])
  })

  it('폰의 값은 이 컴퓨터의 주소에서 쓰지 못하고, 그것으로 만든 번호로 앱의 열쇠를 받지 못한다', async () => {
    const s = await start(), a = await s.byQr()
    expect((await s.app.inject({ url: '/api/phone/links', headers: { cookie: a } })).statusCode).toBe(401)
    expect((await s.app.inject({ url: '/api/phone/links', headers: { [KEY_HEADER]: a.split('=')[1] } })).statusCode).toBe(401)
    const ticket = async () => (await s.phone({ method: 'POST', url: TICKET_PATH, cookie: a })).json().open
    const here = await s.app.inject({ url: await ticket() })
    expect([here.statusCode, here.body.includes(KEY)]).toEqual([401, false])
    expect((await s.phone({ method: 'GET', url: await ticket() })).statusCode).toBe(303)
  })

  it('전에 앱의 열쇠로 이은 폰은 화면을 열 때 그 폰의 열쇠로 바뀐다. 다시 열어도 하나로 남는다', async () => {
    const s = await start()
    const first = await s.phone({ method: 'GET', url: '/', cookie: `${keyCookie(PORT)}=${KEY}` })
    const got = cookieOf(first)
    expect([first.statusCode, got.includes(KEY)]).toEqual([200, false])
    expect(cookieOf(await s.phone({ method: 'GET', url: '/', cookie: got }))).toBe(got)
    expect((await links(s)).links).toMatchObject([{ how: 'before' }])
  })

  it('앱 열쇠가 바뀌면 전의 폰은 모두 끊기고 지문은 남는다', async () => {
    const s = await start()
    await s.setPassword()
    const qr = await s.byQr(), finger = await enroll(s, qr)
    await s.stop()
    const next = await start({ dir: s.configDir, key: 'b'.repeat(48) })
    expect((await next.phone({ method: 'GET', url: '/api/phone/links', cookie: qr })).statusCode).toBe(401)
    expect((await open(next, finger.sign(await askOpen(next)))).statusCode).toBe(200)
  })

  it('파일이 깨졌으면 모두 잠근다. 오래 열지 않은 기기는 뺀다', () => {
    const dir = temp(), file = path.join(dir, 'secrets', 'phone-keys.json')
    let now = Date.parse('2027-01-01T00:00:00Z')
    const keys = new PhoneKeys(dir, KEY, () => now), token = keys.link('link', ANDROID)
    expect(keys.find(token)).toBeDefined()
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600)
    now += 401 * 86_400_000
    expect([keys.find(token), keys.links()]).toEqual([undefined, []])
    fs.writeFileSync(file, '{')
    expect(new PhoneKeys(dir, KEY).find(token)).toBeUndefined()
    expect(deviceName('<script>')).toBe('?')
  })
})

describe('잠김 화면', () => {
  it('폰의 주소에서만 보이고, 등록한 것에 맞는 길만 둔다. 열쇠 · 이름 · 지문의 번호는 없다', async () => {
    const s = await start()
    const bare = await s.phone({ method: 'GET', url: '/' })
    expect([bare.statusCode, bare.headers['content-security-policy'], bare.headers['cache-control']]).toEqual([401, LOCK_CSP, 'no-store'])
    expect(bare.body).not.toMatch(/id="(finger|word)"/)
    expect(bare.body).toContain('QR')
    await s.setPassword()
    const qr = await s.byQr(), finger = await enroll(s, qr)
    const page = (await s.phone({ method: 'GET', url: '/__open?t=<b>x</b>' })).body
    for (const x of ['id="finger"', 'id="word"', '지문으로 열기', '이미 썼거나']) expect(page).toContain(x)
    for (const x of ['<b>', KEY, b64(finger.id), 'me@example.com', HOST]) expect(page).not.toContain(x)
    const asked = (await s.phone({ method: 'POST', url: '/__unlock/options' })).json()
    expect(JSON.stringify(asked)).not.toContain(b64(finger.id))
    expect((await s.app.inject({ url: '/' })).body).not.toContain('id="finger"')
    expect(lockPage('en', { passkey: true, password: true }).replace(/data-ui="[^"]*"/, '')).not.toMatch(/[가-힣]/)
  })

  it('다른 계정 · 다른 사이트 · 이 컴퓨터의 주소에서는 여는 길을 쓰지 못한다', async () => {
    const s = await start()
    await s.setPassword()
    const url = '/__unlock/password', payload = { password: TEST_PASSWORD }
    expect((await s.phone({ method: 'POST', url, payload, headers: { 'tailscale-user-login': 'you@example.com' } })).statusCode).toBe(403)
    expect((await s.phone({ method: 'POST', url, payload, headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } })).statusCode).toBe(403)
    expect((await s.phone({ method: 'POST', url, payload, headers: { host: 'other.tail0000.ts.net' } })).statusCode).toBe(403)
    expect((await s.app.inject({ method: 'POST', url, payload })).statusCode).toBe(401)
    expect((await s.app.inject({ method: 'POST', url, payload, headers: s.pc })).statusCode).toBe(404)
  })

  it('열쇠를 요구하지 않는 서버에서는 목록을 비우고 권하지 않는다', async () => {
    const s = await start({ required: false })
    const r = await s.phone({ method: 'GET', url: '/' })
    expect([r.statusCode, cookieOf(r).includes(KEY)]).toEqual([200, false])
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: cookieOf(r) })).json()).toEqual({ links: [], passkeys: [], offer: false })
  })
})

describe('다른 컴퓨터에서 서버의 폰을 보고 끊기', () => {
  /** 서버(s)와, 그것을 서버로 정한 맥북(far). down이면 서버에 닿지 않는다 */
  async function pair() {
    const at = temp(), here = temp(), url = ORIGIN, net = { down: false, old: false, stale: false }
    const { secret } = writeServerConfig(at, { machine: machineName(), url })
    writeServerConfig(here, { machine: 'example-mini', label: '서버 맥', url })
    const file = path.join(here, '_settings', 'server.yaml')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/secret: .*/, `secret: ${secret}`))
    const s = await start({ backup: at })
    const toServer: typeof fetch = async (to, init) => {
      if (net.down) throw new TypeError('fetch failed')
      if (net.old) return new Response(JSON.stringify({ error: 'Not Found' }), { status: 404 })
      const r = await s.app.inject({ method: init?.method === 'DELETE' ? 'DELETE' : 'GET', url: String(to).slice(url.length), headers: { ...ME, ...Object.fromEntries(new Headers(init?.headers)), ...(net.stale && { [DEVICE_KEY_HEADER]: 'x' }) }, ...(typeof init?.body === 'string' && { payload: init.body }) })
      return new Response(r.body, { status: r.statusCode })
    }
    const configDir = temp()
    const far = buildApp({ configDir, appPassword: fastPassword(configDir), backup: { dir: here, remote: null }, chatPlace: { fetch: toServer, socket: () => ({ on: () => {}, close: () => {} }) } })
    stops.push(() => far.close())
    return { s, far, net, secret, seen: async () => (await far.inject({ url: '/api/phone/server' })).json() }
  }

  it('서버의 폰을 보고, 지문까지 한 번에 끊는다. 끊은 폰만 바로 잠긴다', async () => {
    const { s, far, seen } = await pair()
    await s.setPassword()
    const a = await s.byQr(), b = await s.byQr(), finger = await enroll(s, a)
    const { server } = await seen(), mine = server.phones.links.find((l: { passkey?: string }) => l.passkey)
    expect([server.name, server.phones.links.length, server.phones.offer, mine.passkey]).toEqual(['서버 맥', 2, false, server.phones.passkeys[0].id])
    // 사용자의 화면에서 온 것만 넘긴다
    for (const headers of [{}, { ...SCREEN, 'x-rw-agent': 'claude' }]) expect((await far.inject({ method: 'DELETE', url: `/api/phone/server/links/${mine.id}`, headers, payload: { finger: true } })).statusCode).toBe(403)
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: a })).statusCode).toBe(200)
    const cut = await far.inject({ method: 'DELETE', url: `/api/phone/server/links/${mine.id}`, headers: SCREEN, payload: { finger: true } })
    expect(cut.json().server.phones).toMatchObject({ links: [{ how: 'link' }], passkeys: [] })
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: a })).statusCode).toBe(401)
    expect((await s.phone({ method: 'GET', url: '/api/phone/links', cookie: b })).statusCode).toBe(200)
    expect((await open(s, finger.sign(await askOpen(s)))).statusCode).toBe(403)
  })

  it('연결만 끊으면 지문은 남고, 남은 지문은 따로 제거한다', async () => {
    const { s, far, seen } = await pair()
    await s.setPassword()
    await enroll(s, await s.byQr())
    const { links: [l], passkeys: [p] } = (await seen()).server.phones
    const cut = await far.inject({ method: 'DELETE', url: `/api/phone/server/links/${l.id}`, headers: SCREEN, payload: {} })
    expect(cut.json().server.phones).toMatchObject({ links: [], passkeys: [{ id: p.id }] })
    const gone = await far.inject({ method: 'DELETE', url: `/api/phone/server/passkeys/${p.id}`, headers: SCREEN, payload: {} })
    expect(gone.json().server.phones.passkeys).toEqual([])
  })

  it('닿지 않거나 서버가 옛 버전이면 까닭을 말하고, 끊기는 실패로 알린다', async () => {
    const { far, net, seen } = await pair()
    net.old = true
    expect((await seen()).server).toEqual({ name: '서버 맥', error: expect.stringContaining('옛 버전') })
    net.old = false; net.stale = true
    expect((await seen()).server).toEqual({ name: '서버 맥', error: expect.stringContaining('열쇠가 맞지 않습니다') })
    net.stale = false; net.down = true
    expect((await seen()).server).toEqual({ name: '서버 맥', error: expect.stringContaining('닿지 않습니다') })
    expect((await far.inject({ method: 'DELETE', url: '/api/phone/server/links/x', headers: SCREEN, payload: {} })).statusCode).toBe(502)
    net.down = false
    expect((await far.inject({ method: 'DELETE', url: '/api/phone/server/links/%2E%2E', headers: SCREEN, payload: {} })).statusCode).toBe(400)
  })

  it('서버를 정하지 않았거나 이 컴퓨터가 서버면 물을 곳이 없다', async () => {
    const { s } = await pair()
    expect((await s.app.inject({ url: '/api/phone/server', headers: s.pc })).json()).toEqual({ server: null })
    expect((await (await start()).app.inject({ url: '/api/phone/server', headers: { [KEY_HEADER]: KEY } })).json()).toEqual({ server: null })
  })

  it('기기 열쇠로는 끊기만 된다: 틀린 열쇠는 막히고, 지문은 등록하지 못한다', async () => {
    const { s, secret } = await pair()
    await s.setPassword()
    await s.byQr()
    const id = (await links(s)).links[0].id, by = (key: string) => ({ ...ME, ...contractHeader(), [DEVICE_KEY_HEADER]: key })
    expect((await s.app.inject({ method: 'DELETE', url: `/api/phone/links/${id}`, headers: by('0'.repeat(secret.length)), payload: {} })).statusCode).toBe(401)
    expect((await s.app.inject({ method: 'DELETE', url: `/api/phone/links/${id}`, headers: { ...by(secret), 'x-rw-agent': 'claude' }, payload: {} })).statusCode).toBe(403)
    expect((await s.app.inject({ method: 'POST', url: '/api/phone/passkeys/options', headers: by(secret), payload: { [PASSWORD_FIELD]: TEST_PASSWORD } })).statusCode).toBe(403)
    expect((await links(s)).links).toHaveLength(1)
  })

  it('지금 화면이 이어진 폰은 쓰는 중으로 보인다', async () => {
    const s = await start(), a = await s.byQr()
    await s.app.ready()
    expect((await links(s)).links[0].live).toBeUndefined()
    const ws = await s.app.injectWS('/api/events', { headers: { ...ME, cookie: a } })
    expect((await links(s)).links[0].live).toBe(true)
    ws.terminate()
    await vi.waitFor(async () => expect((await links(s)).links[0].live).toBeUndefined())
  })
})
