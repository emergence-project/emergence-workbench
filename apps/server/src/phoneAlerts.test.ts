// 앱을 닫아도 폰에 오는 알림 (명세 194): 무엇을 · 언제 · 누구에게 보내는가. 알림 서버로 보내는 길만 가짜다
import crypto from 'node:crypto'
import fs from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { Readable, Writable } from 'node:stream'
import type { ChatRow } from '@rw/core/contract/agentChats'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { KEY_HEADER, TICKET_PATH } from './appKey.js'
import { samplePhone } from './phone.js'
import { goodSub, noteOf, PhoneAlerts, WAIT_MS, webPushLine, type PushLine, type PushSub } from './phoneAlerts.js'
import type { RouteContext } from './routes/context.js'
import { registerPhoneAlerts } from './routes/phoneAlerts.js'
import { fastPassword, SCREEN } from './testPassword.js'

const sub = (n = 1): PushSub => ({ endpoint: `https://fcm.googleapis.com/fcm/send/phone${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } })
const row = (id: string, more: Partial<ChatRow> = {}) => ({ id, rid: 'secret-project', title: '비밀 제목', state: 'running', archived: false, waiting: { kind: 'ask', text: '비밀 명령' }, ...more }) as ChatRow
const ask = (id: string) => row(id, { state: 'waiting', wait: 'ask' })

const stops: (() => unknown)[] = []
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }) })
afterEach(async () => { for (const s of stops.splice(0).reverse()) await s(); vi.useRealTimers() })
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-alerts-')); stops.push(() => fs.rmSync(d, { recursive: true, force: true })); return d }

/** 앱 하나: 대화의 줄을 바꾸면(set) 서버가 아는 것과 같이 알린다 */
function make(o: { dir?: string; rows?: ChatRow[]; status?: () => number } = {}) {
  const dir = o.dir ?? temp(), rows = new Map((o.rows ?? []).map((c) => [c.id, c])), linked = new Set(['p1', 'p2'])
  const sent: { to: string; title: string; body: string; url: string; text: string; topic?: string | undefined; ttl: number }[] = []
  const line: PushLine = {
    keys: async () => ({ publicKey: 'PUB', privateKey: 'PRIV' }),
    send: async (s, text, { topic, ttl }) => {
      const status = o.status?.() ?? 201, n = JSON.parse(text)
      if (!status) throw new Error(`getaddrinfo ${s.endpoint}`)
      if (status < 300) sent.push({ to: s.endpoint.slice(-6), title: n.title, body: n.body, url: n.to, text, topic, ttl })
      return status
    },
  }
  const alerts = new PhoneAlerts({ configDir: dir, rows: () => [...rows.values()], linked: (id) => linked.has(id), line })
  alerts.start()
  stops.push(() => alerts.close())
  const set = (c: ChatRow) => { rows.set(c.id, c); alerts.changed(c) }
  const turnOn = async (id = 'p1', s = sub()) => { await alerts.key(); alerts.on(id, s) }
  return { dir, alerts, sent, set, turnOn, linked, file: path.join(dir, 'secrets', 'phone-alerts.json') }
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('폰에 보내는 알림', () => {
  it('새로 기다리는 까닭마다 1분 뒤 한 번 보낸다', async () => {
    const kinds: [Partial<ChatRow>, string][] = [
      [{ state: 'waiting', wait: 'ask' }, '허락을 기다림 1'], [{ state: 'waiting', wait: 'plan' }, '계획 승인을 기다림 1'], [{ state: 'idle', wait: 'mockup' }, '시안의 답을 기다림 1'],
      [{ state: 'idle', asks: true }, '답을 기다림 1'], [{ state: 'error', fix: 'login' }, '로그인이 필요함 1'],
    ]
    for (const [more, title] of kinds) {
      const a = make()
      await a.turnOn()
      a.set(row('c1', more))
      await pass(WAIT_MS - 1000)
      expect(a.sent).toEqual([])
      await pass(1000)
      a.set(row('c1', more)) // 기다리는 동안 줄이 다시 바뀌어도
      await pass(10 * WAIT_MS)
      expect(a.sent.map((s) => [s.title, s.url])).toEqual([[title, '#/agent/c1']])
      expect(a.sent[0]).toMatchObject({ topic: 'answer', ttl: 86_400 })
    }
  })

  it('1분 안에 답했거나, 답할 것이 아니면 보내지 않는다', async () => {
    const a = make()
    await a.turnOn()
    a.set(ask('c1'))
    await pass(30_000)
    a.set(row('c1'))
    for (const c of [row('c2', { state: 'idle' }), row('c3', { state: 'error' }), row('c4', { state: 'idle', asks: true, archived: true })]) a.set(c)
    await pass(10 * WAIT_MS)
    expect(a.sent).toEqual([])
  })

  it('켤 때 이미 기다리던 것은 보내지도 세지도 않는다', async () => {
    const a = make({ rows: [ask('old1'), ask('old2')] })
    await a.turnOn()
    a.set(ask('old1'))
    await pass(2 * WAIT_MS)
    expect(a.sent).toEqual([])
    a.set(ask('new'))
    await pass(WAIT_MS)
    expect(a.sent.map((s) => s.title)).toEqual(['허락을 기다림 1'])
  })

  it('몰린 것은 하나로 묶고, 아직 답하지 않은 것과 함께 센다', async () => {
    const a = make()
    await a.turnOn()
    a.set(ask('c1')); a.set(ask('c2'))
    await pass(2000)
    a.set(row('c3', { state: 'idle', asks: true }))
    await pass(WAIT_MS)
    expect(a.sent).toMatchObject([{ title: '답할 대화 3', body: '허락 2 · 질문 1', url: '#/turns' }])
    a.set(row('c1'))
    a.set(ask('c4'))
    await pass(WAIT_MS)
    expect(a.sent[1]).toMatchObject({ title: '답할 대화 3', body: '허락 2 · 질문 1' })
  })

  it('폰에서 앱을 열면 그때까지의 것은 본 것으로 치고, 같은 대화가 다시 물으면 다시 알린다', async () => {
    const a = make()
    await a.turnOn()
    a.set(ask('c1'))
    await pass(WAIT_MS)
    await a.turnOn() // 폰이 앱을 열 때마다 다시 등록한다
    a.set(ask('c2'))
    await pass(WAIT_MS)
    expect(a.sent.map((s) => s.url)).toEqual(['#/agent/c1', '#/agent/c2'])
    a.set(row('c1')); a.set(row('c2')); a.set(ask('c1'))
    await pass(WAIT_MS)
    expect(a.sent.map((s) => s.url)).toEqual(['#/agent/c1', '#/agent/c2', '#/agent/c1'])
  })

  it('앱을 다시 켜도 두 번 보내지 않고, 1분을 세다 꺼졌으면 켜진 뒤 보낸다', async () => {
    const a = make()
    await a.turnOn()
    a.set(ask('c1'))
    await pass(WAIT_MS)
    a.set(ask('c2'))
    await pass(20_000)
    a.alerts.close()
    const b = make({ dir: a.dir, rows: [ask('c1'), ask('c2')] })
    await pass(10 * WAIT_MS)
    expect(a.sent).toHaveLength(1)
    expect(b.sent.map((s) => s.title)).toEqual(['답할 대화 2'])
    b.alerts.close()
    const c = make({ dir: a.dir, rows: [ask('c1'), ask('c2')] })
    await pass(10 * WAIT_MS)
    expect(c.sent).toEqual([])
  })

  it('보내는 글에는 종류와 수만 있다', () => {
    const c = ask('c1'), text = JSON.stringify([noteOf([c]), noteOf([c, row('c2', { state: 'idle', asks: true })])])
    for (const secret of [c.title, c.rid, c.waiting?.text ?? '-']) expect(text).not.toContain(secret)
  })

  it('끊은 폰에는 보내지 않고 등록을 지우며, 다른 폰에는 그대로 보낸다', async () => {
    const a = make()
    await a.turnOn('p1', sub(1)); await a.turnOn('p2', sub(2))
    a.linked.delete('p1')
    a.set(ask('c1'))
    await pass(WAIT_MS)
    expect(a.sent.map((s) => s.to)).toEqual(['phone2'])
    expect([a.alerts.view('p1').on, a.alerts.view('p2').on]).toEqual([false, true])
  })

  it('사라진 등록은 지우고, 닿지 못하면 몇 번 다시 보내며 까닭을 알린다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    for (const status of [404, 410]) {
      const a = make({ status: () => status })
      await a.turnOn()
      a.set(ask('c1'))
      await pass(WAIT_MS)
      expect(a.alerts.view('p1').on).toBe(false)
    }
    let status = 0
    const a = make({ status: () => status })
    await a.turnOn()
    a.set(ask('c1'))
    await pass(WAIT_MS)
    expect(a.alerts.view('p1')).toEqual({ on: true, error: '알림 서버에 닿지 못함' })
    expect(JSON.stringify(log.mock.calls)).not.toContain('fcm.googleapis.com')
    status = 503
    await pass(60_000)
    expect(a.alerts.view('p1').error).toContain('503')
    status = 201
    await pass(5 * 60_000)
    expect(a.sent).toHaveLength(1)
    expect(a.alerts.view('p1')).toEqual({ on: true })
    await pass(60 * 60_000)
    expect(a.sent).toHaveLength(1)
    // 다시 보내기 전에 답했으면 보내지 않는다
    status = 0
    a.set(ask('c2'))
    await pass(WAIT_MS)
    a.set(row('c1')); a.set(row('c2'))
    status = 201
    await pass(60 * 60_000)
    expect(a.sent).toHaveLength(1)
    log.mockRestore()
  })

  it('열쇠와 받는 주소의 파일은 나만 읽고, 깨진 파일은 꺼진 것으로 본다', async () => {
    const a = make()
    await a.turnOn()
    if (process.platform !== 'win32') expect(fs.statSync(a.file).mode & 0o777).toBe(0o600)
    fs.writeFileSync(a.file, '{')
    expect(make({ dir: a.dir }).alerts.view('p1')).toEqual({ on: false })
  })

  it('알림 서버의 주소만 받는다', () => {
    expect(goodSub(sub())).toBe(true)
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'x']) expect(goodSub({ ...sub(), endpoint })).toBe(false)
    expect(goodSub({ ...sub(), keys: { p256dh: 'x', auth: 'y' } })).toBe(false)
  })
})

/** 폰이 하는 일: 받은 글을 자기 열쇠로 푼다 (RFC 8291, 기록 하나) */
function openAsPhone(body: Buffer, phone: crypto.ECDH, auth: Buffer): string {
  const salt = body.subarray(0, 16), size = body[20] ?? 0, from = body.subarray(21, 21 + size), locked = body.subarray(21 + size)
  const derive = (key: Buffer, by: Buffer, info: Buffer | string, n: number) => Buffer.from(crypto.hkdfSync('sha256', key, by, info, n))
  const key = derive(phone.computeSecret(from), auth, Buffer.concat([Buffer.from('WebPush: info\0'), phone.getPublicKey(), from]), 32)
  const open = crypto.createDecipheriv('aes-128-gcm', derive(key, salt, 'Content-Encoding: aes128gcm\0', 16), derive(key, salt, 'Content-Encoding: nonce\0', 12))
  open.setAuthTag(locked.subarray(-16))
  const text = Buffer.concat([open.update(locked.subarray(0, -16)), open.final()])
  return text.subarray(0, text.lastIndexOf(2)).toString()
}

describe('실제 라이브러리로 보내기 (바깥으로 나가는 요청만 막는다)', () => {
  it('글을 폰만 풀 수 있게 잠그고, 거절한 답은 상태로 돌려준다', async () => {
    vi.useRealTimers()
    const phone = crypto.createECDH('prime256v1'), auth = crypto.randomBytes(16)
    const to: PushSub = { endpoint: sub().endpoint, keys: { p256dh: phone.generateKeys().toString('base64url'), auth: auth.toString('base64url') } }
    expect(goodSub(to)).toBe(true)
    let status = 201
    const asked: { options: https.RequestOptions; body: Buffer }[] = []
    const request = vi.spyOn(https, 'request').mockImplementation(((options: https.RequestOptions, answer: (r: unknown) => void) => {
      const chunks: Buffer[] = []
      const req = new Writable({ write(c: Buffer, _e, done) { chunks.push(Buffer.from(c)); done() } })
      req.on('finish', () => { asked.push({ options, body: Buffer.concat(chunks) }); answer(Object.assign(Readable.from([]), { statusCode: status, headers: {} })) })
      return Object.assign(req, { setTimeout: () => req })
    }) as unknown as typeof https.request)
    stops.push(() => request.mockRestore())

    const keys = await webPushLine.keys(), text = JSON.stringify({ title: '허락을 기다림 1' })
    expect(await webPushLine.send(to, text, { keys, ttl: 86_400, topic: 'answer' })).toBe(201)
    const [one] = asked
    if (!one) throw new Error('보내지 않음')
    expect(one.options).toMatchObject({ method: 'POST', hostname: 'fcm.googleapis.com', headers: { TTL: 86_400, Urgency: 'high', Topic: 'answer', 'Content-Encoding': 'aes128gcm' } })
    expect(JSON.stringify(one.options.headers)).toContain(keys.publicKey)
    expect(one.body.includes('허락')).toBe(false)
    expect(openAsPhone(one.body, phone, auth)).toBe(text)
    status = 410
    expect(await webPushLine.send(to, text, { keys, ttl: 60 })).toBe(410)
  })
})

describe('켜고 끄는 길', () => {
  const KEY = 'a'.repeat(48), HOST = 'example-mac.tail0000.ts.net', URL = '/api/phone/alerts'
  it('대화가 나중에 등록되어도, 앱을 다시 켤 때 알린 것을 잊지 않는다', async () => {
    const a = make()
    await a.turnOn()
    a.set(ask('c1'))
    await pass(WAIT_MS)
    a.alerts.close()
    const told = () => JSON.parse(fs.readFileSync(a.file, 'utf8')).told
    expect(told()).toEqual({ c1: 'sent' })
    const send = vi.spyOn(webPushLine, 'send').mockResolvedValue(201)
    stops.push(() => send.mockRestore())
    const app = Fastify(), ctx = { opts: { configDir: a.dir } } as unknown as RouteContext
    stops.push(() => app.close())
    registerPhoneAlerts(app, ctx, { of: () => undefined, has: () => true })
    ctx.agentChats = { list: () => [ask('c1')] } as unknown as NonNullable<RouteContext['agentChats']>
    await app.ready()
    await pass(10 * WAIT_MS)
    expect(told()).toEqual({ c1: 'sent' })
    expect(send).not.toHaveBeenCalled()
  })

  it('이어진 폰의 화면만 자기 것을 바꾸고, 끊으면 보내지 않는다', async () => {
    vi.useRealTimers()
    const configDir = temp(), sent: string[] = []
    const keys = vi.spyOn(webPushLine, 'keys').mockResolvedValue({ publicKey: 'PUB', privateKey: 'PRIV' })
    const send = vi.spyOn(webPushLine, 'send').mockImplementation(async (_s, text) => { sent.push(JSON.parse(text).title); return 201 })
    stops.push(() => { keys.mockRestore(); send.mockRestore() })
    const app = buildApp({ configDir, key: KEY, port: 5174, keyMode: { required: true, keep: true }, phone: samplePhone(), appPassword: fastPassword(configDir) })
    stops.push(() => app.close())
    const pc = { [KEY_HEADER]: KEY, ...SCREEN }, me = { host: HOST, 'tailscale-user-login': 'me@example.com' }
    await app.inject({ method: 'POST', url: '/api/phone/on', headers: pc })
    const ticket = (await app.inject({ method: 'POST', url: TICKET_PATH, headers: pc })).json().open
    const cookie = String((await app.inject({ url: ticket, headers: me })).headers['set-cookie']).split(';')[0] ?? ''
    const phone = { ...me, ...SCREEN, cookie }
    const put = (headers: Record<string, string>, payload: object = sub()) => app.inject({ method: 'PUT', url: URL, headers, payload })

    expect((await app.inject({ url: URL, headers: pc })).json()).toEqual({ can: false, on: false })
    expect((await put(pc)).statusCode).toBe(403)
    expect((await put({ ...me, ...SCREEN })).statusCode).toBe(401)
    expect((await put({ ...me, cookie })).statusCode).toBe(403)
    expect((await put(phone, { ...sub(), endpoint: 'https://127.0.0.1/x' })).statusCode).toBe(400)
    expect((await app.inject({ url: URL, headers: phone })).json()).toEqual({ can: true, on: false })

    expect((await app.inject({ method: 'POST', url: `${URL}/key`, headers: phone })).json()).toEqual({ key: 'PUB' })
    expect((await put(phone)).json()).toEqual({ can: true, on: true })
    await app.inject({ method: 'POST', url: `${URL}/test`, headers: phone })
    expect(sent).toEqual(['시험 알림'])
    expect((await app.inject({ method: 'DELETE', url: URL, headers: phone })).json()).toEqual({ can: true, on: false })

    await put(phone)
    const id = (await app.inject({ url: '/api/phone/links', headers: pc })).json().links[0].id
    await app.inject({ method: 'DELETE', url: `/api/phone/links/${id}`, headers: pc })
    expect((await app.inject({ method: 'POST', url: `${URL}/test`, headers: phone })).statusCode).toBe(401)
    expect(sent).toHaveLength(1)
  })
})
