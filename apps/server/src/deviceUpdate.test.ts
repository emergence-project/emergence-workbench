// 버전 맞추기 (11/29 0½단계): 기기 줄의 「기다리는 중」, 다른 기기에 보내는 「지금 업데이트」, 계약 번호가 다르면 읽기만
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import type { DeviceRecord } from './devices.js'
import { DeviceHub, SERVER_FILE, UPDATE_HOLD_MS, beatFromOther, markUpdate, readServerConfig, replyFromServer, writeServerConfig } from './deviceServer.js'
import { samplePhone } from './phone.js'
import { CONTRACT_HEADER, readOnlyNote, sharedWrite } from './sharedContract.js'

let tmp = ''
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const mk = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-devupdate-')))
const rec = (name: string, extra: Partial<DeviceRecord> & Record<string, unknown> = {}) => ({ name, seen: '2026-11-29T10:00:00Z', version: 'abc1234', os: 'macOS 26.1', accounts: [{ kind: 'github' as const, name: 'researcher' }], ...extra })
const KEY = 'x-rw-device-key'
const noSocket = () => ({ on: () => {}, close: () => {} })
const T0 = Date.parse('2026-11-29T10:00:00Z')

describe('허브: 지금 업데이트', () => {
  it('걸어 두면 다음 알림의 답에 싣고, 그 컴퓨터의 버전이 바뀐 것을 보면 거둔다', () => {
    const hub = new DeviceHub()
    expect(hub.beat(rec('laptop'), T0).update).toBe(false)
    hub.requestUpdate('laptop', T0)
    expect(hub.live(T0).find((d) => d.name === 'laptop')?.update).toBe(true)
    expect(hub.beat(rec('laptop'), T0 + 60_000).update).toBe(true)
    // 아직 같은 버전: 받지 못했거나 빌드 중이다. 다시 싣는다 (여러 번 받아도 같다)
    expect(hub.beat(rec('laptop'), T0 + 120_000).update).toBe(true)
    expect(hub.beat(rec('laptop', { version: 'def5678' }), T0 + 180_000).update).toBe(false)
    expect(hub.updating('laptop', T0 + 180_000)).toBe(false)
    expect(hub.live(T0 + 180_000).find((d) => d.name === 'laptop')?.update).toBeUndefined()
  })

  it('새 버전이 없어 그대로인 컴퓨터에는 10분 뒤 그만 보낸다', () => {
    const hub = new DeviceHub()
    hub.requestUpdate('laptop', T0)
    expect(hub.beat(rec('laptop'), T0 + 60_000).update).toBe(true)
    expect(hub.updating('laptop', T0 + UPDATE_HOLD_MS - 1)).toBe(true)
    expect(hub.beat(rec('laptop'), T0 + UPDATE_HOLD_MS).update).toBe(false)
    expect(hub.updating('laptop', T0 + UPDATE_HOLD_MS)).toBe(false)
  })

  it('알림에 실린 계약 번호와 「기다리는 중」은 기기 줄에 남고, 다음 알림에 없으면 사라진다', () => {
    const hub = new DeviceHub()
    hub.beat({ ...rec('laptop'), contract: 1, waiting: { chats: 2, since: '2026-11-29T09:50:00.000Z' } }, T0)
    expect(hub.live(T0)[0]).toMatchObject({ contract: 1, waiting: { chats: 2, since: '2026-11-29T09:50:00.000Z' } })
    hub.beat({ ...rec('laptop'), contract: 1 }, T0 + 60_000)
    expect(hub.live(T0 + 60_000)[0]!.waiting).toBeUndefined()
  })

  it('서버가 아닌 컴퓨터에서 건 뒤: 받아 둔 목록에 바로 적는다', () => {
    const list = [{ ...rec('laptop'), this: false, online: true }, { ...rec('mini'), this: false, online: true }]
    expect(markUpdate(list, 'mini').map((d) => d.update)).toEqual([undefined, true])
  })

  it('옛 버전은 새 칸을 버리고 읽는다: 알림의 계약 번호 · 기다리는 중, 답의 지금 업데이트 · 계약 번호는 계약에 든 칸이라 그대로 읽힌다', () => {
    const beat = beatFromOther({ ...rec('laptop'), contract: 2, waiting: { chats: 1, since: '2026-11-29T09:50:00.000Z' }, later: 'x' })
    expect(beat).toMatchObject({ contract: 2, waiting: { chats: 1 } })
    expect(beat).not.toHaveProperty('later')
    const reply = replyFromServer({ devices: [{ ...rec('studio'), this: false, online: true, contract: 2, update: true, waiting: { chats: 1, since: 'x', later: 1 } }], logout: false, update: true, contract: 2, later: 'x' })
    expect(reply).toMatchObject({ update: true, contract: 2, devices: [{ name: 'studio', update: true, waiting: { chats: 1, since: 'x' } }] })
  })
})

describe('API: 지금 업데이트', () => {
  it('서버: 다른 기기에 걸어 두면 그 기기의 줄에 대기가 보이고 다음 알림의 답으로 간다. 답에는 서버의 계약 번호도 실린다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, phone: samplePhone() })
    await app.inject({ method: 'POST', url: '/api/devices/server' })
    const secret = readServerConfig([backup])!.secret
    const beat = (extra: Record<string, unknown> = {}) => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { [KEY]: secret }, payload: { ...rec('laptop'), contract: 1, ...extra } })
    const first = (await beat({ waiting: { chats: 2, since: '2026-11-29T09:50:00.000Z' } })).json()
    expect(first).toMatchObject({ logout: false, contract: 1 })
    expect(first.update).toBeUndefined()
    const row = (j: { devices: { name: string }[] }) => j.devices.find((d) => d.name === 'laptop')
    expect(row((await app.inject({ method: 'GET', url: '/api/devices' })).json())).toMatchObject({ contract: 1, waiting: { chats: 2 } })
    const asked = await app.inject({ method: 'POST', url: '/api/devices/laptop/update' })
    expect(asked.statusCode).toBe(200)
    expect(row(asked.json())).toMatchObject({ update: true })
    expect((await beat()).json().update).toBe(true)
    expect((await beat({ version: 'def5678' })).json().update).toBeUndefined()
    // 이 컴퓨터 자신은 설정 › 앱 기본정보에서 한다
    expect((await app.inject({ method: 'POST', url: `/api/devices/${encodeURIComponent(machineName())}/update` })).statusCode).toBe(400)
    await app.close()
  })

  it('서버: 다른 컴퓨터가 열쇠로 건 것도 받고, 대상이 서버 자신이면 서버가 스스로 업데이트한다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    let ran = 0
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, phone: samplePhone(), deviceUpdateNow: async () => { ran++ } })
    await app.inject({ method: 'POST', url: '/api/devices/server' })
    const secret = readServerConfig([backup])!.secret
    const ask = (name: string, key = secret) => app.inject({ method: 'POST', url: '/api/devices/remote-update', headers: { [KEY]: key }, payload: { name } })
    expect((await ask('mini', '틀린 열쇠')).statusCode).toBe(401)
    await app.inject({ method: 'POST', url: '/api/devices/beat', headers: { [KEY]: secret }, payload: rec('mini') })
    expect((await ask('mini')).json()).toEqual({ ok: true })
    expect((await app.inject({ method: 'POST', url: '/api/devices/beat', headers: { [KEY]: secret }, payload: rec('mini') })).json().update).toBe(true)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    expect((await ask(machineName())).json()).toEqual({ ok: true })
    expect(ran).toBe(0)
    await vi.advanceTimersByTimeAsync(600)
    expect(ran).toBe(1)
    vi.useRealTimers()
    await app.close()
  })

  it('서버가 아닌 컴퓨터: 걸면 서버에 보내고, 서버의 앱이 옛 버전이면 그렇게 알린다. 알림의 답으로 받으면 업데이트하고, 서버와 계약 번호가 다르면 읽기만 한다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(path.join(backup, '_settings'), { recursive: true })
    fs.writeFileSync(path.join(backup, SERVER_FILE), 'machine: far-server\nlabel: Far Server\nurl: https://far-server.example\nsecret: s3cret\nat: "2026-11-20T00:00:00Z"\n')
    const calls: { url: string; contract: string | null; body: Record<string, unknown> }[] = []
    let status = 200
    let serverContract = 1
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, contract: new Headers(init.headers).get(CONTRACT_HEADER), body: JSON.parse(String(init.body)) })
      if (status !== 200) return new Response(JSON.stringify({ message: 'Route not found', error: 'Not Found', statusCode: 404 }), { status })
      return new Response(JSON.stringify(url.endsWith('/beat') ? { devices: [], logout: false, update: true, contract: serverContract } : { ok: true }), { status: 200 })
    })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    let ran = 0
    const relayed: string[] = []
    const relay: typeof fetch = async (input, init) => { relayed.push(`${init?.method ?? 'GET'} ${new URL(String(input)).pathname} ${new Headers(init?.headers).get(CONTRACT_HEADER)}`); return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, phone: samplePhone(), deviceUpdateNow: async () => { ran++ }, chatPlace: { fetch: relay, socket: noSocket } })
    try {
      expect((await app.inject({ method: 'POST', url: '/api/devices/laptop/update' })).statusCode).toBe(200)
      expect(calls).toEqual([{ url: 'https://far-server.example/api/devices/remote-update', contract: '1', body: { name: 'laptop' } }])
      status = 404
      const old = await app.inject({ method: 'POST', url: '/api/devices/laptop/update' })
      expect(old.statusCode).toBe(502)
      expect(old.json().error).toContain('옛 버전')
      status = 200
      // 1분 알림: 계약 번호를 싣고, 답의 「지금 업데이트」를 받아 업데이트한다
      calls.length = 0
      await vi.advanceTimersByTimeAsync(10_500)
      expect(calls[0]).toMatchObject({ url: 'https://far-server.example/api/devices/beat', contract: '1', body: { contract: 1 } })
      expect(ran).toBe(1)
      // 계약 번호가 같으면 넘기고, 넘기는 요청에 번호를 붙인다
      expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().readOnly).toBeUndefined()
      expect((await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).statusCode).toBe(200)
      expect(relayed).toEqual(['POST /api/agent-central/messages 1'])
      // 서버가 새 계약이 되면: 읽는 요청은 넘기고, 고치는 요청은 보내지 않고 이 컴퓨터를 업데이트하라고 알린다
      serverContract = 2
      await vi.advanceTimersByTimeAsync(60_000)
      expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().readOnly).toEqual({ here: 1, server: 2, older: 'here' })
      relayed.length = 0
      expect((await app.inject({ method: 'GET', url: '/api/agent-central' })).statusCode).toBe(200)
      const refused = await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })
      expect(refused.statusCode).toBe(409)
      expect(refused.json().error).toContain('이 컴퓨터의 앱을 업데이트')
      expect(refused.json().error).toContain('Far Server')
      expect(relayed).toEqual(['GET /api/agent-central 1'])
    } finally { await app.close() }
  })

  it('예제 모드: 맥북이 대화를 기다리는 중이고, 「지금 업데이트」를 눌러 볼 수 있다', async () => {
    const sb = buildApp({ configDir: path.join(mk(), 'config'), sandbox: true })
    const laptop = (j: { devices: { name: string }[] }) => j.devices.find((d) => d.name === 'laptop')
    expect(laptop((await sb.inject({ method: 'GET', url: '/api/devices' })).json())).toMatchObject({ contract: 1, waiting: { chats: 2 }, build: { behind: 3 } })
    expect(laptop((await sb.inject({ method: 'POST', url: '/api/devices/laptop/update' })).json())).toMatchObject({ update: true })
    await sb.close()
  })
})

describe('계약 번호가 다르면 읽기만 (서버 쪽 문지기)', () => {
  it('함께 쓰는 상태를 고치는 요청: 기기 열쇠가 붙은 고치는 요청 가운데 기기 알림이 아닌 것', () => {
    const h = { [KEY]: 'k' }
    expect(sharedWrite('POST', '/api/agent-chats/c1/messages', h)).toBe(true)
    expect(sharedWrite('PUT', '/api/settings/agents?x=1', h)).toBe(true)
    expect(sharedWrite('GET', '/api/agent-chats', h)).toBe(false)
    expect(sharedWrite('POST', '/api/devices/beat', h)).toBe(false)
    expect(sharedWrite('POST', '/api/devices/remote-update', h)).toBe(false)
    // 이 컴퓨터의 창이 보낸 요청은 보지 않는다
    expect(sharedWrite('POST', '/api/agent-chats/c1/messages', {})).toBe(false)
  })

  it('안내는 번호가 낮은 쪽을 업데이트하라고 한다', () => {
    expect(readOnlyNote({ here: 1, server: 2, older: 'here' }, 'here', 'Mac Studio')).toContain('이 컴퓨터의 앱을 업데이트')
    expect(readOnlyNote({ here: 2, server: 1, older: 'server' }, 'here', 'Mac Studio')).toContain('서버에 「지금 업데이트」')
    expect(readOnlyNote({ here: 1, server: 2, older: 'here' }, 'server')).toContain('그 컴퓨터의 앱을 업데이트')
    expect(readOnlyNote({ here: 2, server: 1, older: 'server' }, 'server')).toContain('서버에 「지금 업데이트」')
  })

  it('서버: 번호가 다른 컴퓨터의 고치는 요청은 409, 읽기와 기기 알림은 받는다. 번호가 없는 옛 앱은 지금 번호와 같다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: machineName(), url: 'https://me.example.ts.net' })
    const secret = readServerConfig([backup])!.secret
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    const put = (contract?: string) => app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { [KEY]: secret, ...(contract && { [CONTRACT_HEADER]: contract }) }, payload: { minutes: 30 } })
    expect((await put('1')).statusCode).toBe(200)
    expect((await put()).statusCode).toBe(200)
    const newer = await put('2')
    expect(newer.statusCode).toBe(409)
    expect(newer.json().error).toContain('서버에 「지금 업데이트」')
    expect((await app.inject({ method: 'GET', url: '/api/settings/agents', headers: { [KEY]: secret, [CONTRACT_HEADER]: '2' } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/api/devices/beat', headers: { [KEY]: secret, [CONTRACT_HEADER]: '2' }, payload: { ...rec('laptop'), contract: 2 } })).json()).toMatchObject({ logout: false, contract: 1 })
    // 이 컴퓨터의 창은 그대로 고친다
    expect((await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { minutes: 20 } })).statusCode).toBe(200)
    await app.close()
  })
})
