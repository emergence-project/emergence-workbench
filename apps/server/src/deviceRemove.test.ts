// 다른 기기 계정 빼기 (12/2 「다른 기기 계정 빼기」): 서버에 걸어 두고, 그 기기가 다음 알림의 답으로 받아 뺀다. 빠진 것을 볼 때까지 다시 보낸다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { deviceAdded, removeDeviceAccountNow, removeDeviceAccounts, setDeviceRemove, type DeviceRecord } from './devices.js'
import { DeviceHub, SERVER_FILE, markRemove, readServerConfig, replyFromServer } from './deviceServer.js'
import { samplePhone } from './phone.js'
import { SCREEN, passedPassword, withPassword } from './testPassword.js'

let tmp = ''
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const mk = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-devremove-')))
const T0 = Date.parse('2026-12-02T10:00:00Z')
const LAB = { kind: 'claude' as const, name: '연구실', id: 'lab', plan: 'Pro' }
const REF = { kind: 'claude' as const, id: 'lab' }
/** 알림: accounts = 로그인한 계정, added = 더한 계정 전부 (기본은 LAB이 로그인해 있음) */
const rec = (accounts: DeviceRecord['accounts'] = [{ kind: 'claude', plan: 'Max' }, LAB], added: typeof REF[] | null = accounts.flatMap((a) => (a.kind === 'claude' && a.id ? [{ kind: a.kind, id: a.id }] : []))): DeviceRecord & { added?: typeof REF[] } => ({ name: 'laptop', seen: '2026-12-02T10:00:00Z', version: 'abc1234', os: 'macOS 26.1', accounts, ...(added && { added }) })
const gone = rec([{ kind: 'claude', plan: 'Max' }])

describe('허브: 계정 빼기', () => {
  it('걸어 두면 기기 줄에 「빼는 중」, 다음 알림의 답으로 가고, 계정이 그대로면 다시 보내며, 빠진 것을 보면 푼다', () => {
    const hub = new DeviceHub()
    expect(hub.beat(rec(), T0).remove).toEqual([])
    hub.requestRemove('laptop', REF, T0)
    hub.requestRemove('laptop', REF, T0)
    expect(hub.live(T0)[0]!.removing).toEqual([REF])
    expect(hub.beat(rec(), T0 + 60_000).remove).toEqual([REF])
    // 답이 닿지 않았다: 계정이 그대로라 다시 보낸다
    expect(hub.beat(rec(), T0 + 120_000).remove).toEqual([REF])
    expect(hub.beat(gone, T0 + 180_000).remove).toEqual([])
    expect(hub.removing('laptop')).toEqual([])
    expect(hub.live(T0 + 180_000)[0]!.removing).toBeUndefined()
    // 그 뒤에 같은 이름으로 다시 더한 것은 건드리지 않는다
    expect(hub.beat(rec(), T0 + 240_000).remove).toEqual([])
  })

  // 12/2 검토: accounts에는 로그인한 계정만 실려, 로그인이 풀린 계정을 빠진 것으로 보면 폴더가 남은 채 풀렸다
  it('빠졌는지는 더한 계정 전부(added)로 본다: 로그인이 풀려도, added가 없는 알림(옛 버전 · 읽지 못함)이어도 다시 보낸다', () => {
    const hub = new DeviceHub()
    hub.requestRemove('laptop', REF, T0)
    expect(hub.beat(rec(), T0 + 60_000).remove).toEqual([REF])
    expect(hub.beat(rec([{ kind: 'claude', plan: 'Max' }], [REF]), T0 + 120_000).remove).toEqual([REF])
    expect(hub.beat(rec([{ kind: 'claude', plan: 'Max' }], null), T0 + 180_000).remove).toEqual([REF])
    expect(hub.beat(rec([{ kind: 'claude', plan: 'Max' }], []), T0 + 240_000).remove).toEqual([])
  })

  it('한 기기에 30개까지만 걸어 둔다 (답의 계약 상한)', () => {
    const hub = new DeviceHub()
    for (let i = 0; i < 30; i++) hub.requestRemove('laptop', { kind: 'claude', id: `a${i}` }, T0)
    expect(() => hub.requestRemove('laptop', { kind: 'claude', id: 'more' }, T0)).toThrow('너무 많습니다')
    // 이미 건 것을 다시 거는 것은 된다
    hub.requestRemove('laptop', { kind: 'claude', id: 'a3' }, T0)
  })

  it('걸어 둔 것은 파일에 남아 서버를 다시 켜도 전하고, 깨진 파일은 빈 것으로 읽는다', () => {
    const dir = mk()
    const file = path.join(dir, 'device-removals.json')
    new DeviceHub(undefined, file).requestRemove('laptop', REF, T0)
    expect(new DeviceHub(undefined, file).beat(rec(), T0 + 60_000).remove).toEqual([REF])
    expect(new DeviceHub(undefined, file).beat(gone, T0 + 120_000).remove).toEqual([])
    expect(new DeviceHub(undefined, file).removing('laptop')).toEqual([])
    fs.writeFileSync(file, '{ 깨짐')
    expect(new DeviceHub(undefined, file).removing('laptop')).toEqual([])
    fs.writeFileSync(file, JSON.stringify({ laptop: [{ kind: 'github', id: 'x', at: 'y' }, { ...REF, at: 'y' }] }))
    expect(new DeviceHub(undefined, file).removing('laptop')).toEqual([REF])
  })

  it('서버가 아닌 컴퓨터에서 건 뒤: 받아 둔 목록에 바로 적는다. 옛 버전의 답 · 알림은 모르는 칸을 버리고 읽는다', () => {
    const list = [{ ...rec(), this: false, online: true }]
    expect(markRemove(list, 'laptop', REF)[0]!.removing).toEqual([REF])
    expect(markRemove(markRemove(list, 'laptop', REF), 'laptop', REF)[0]!.removing).toEqual([REF])
    const reply = replyFromServer({ devices: [{ ...rec(), this: false, online: true, removing: [REF] }], logout: false, remove: [REF] })
    expect(reply).toMatchObject({ remove: [REF], devices: [{ removing: [REF], accounts: [{ kind: 'claude' }, { id: 'lab' }] }] })
  })

  it('받은 컴퓨터: 있는 계정만 빼고, 하나가 실패해도 나머지는 뺀다. 바로 빼기는 실패를 던지고 없는 계정은 false', () => {
    const done: string[] = []
    setDeviceRemove('claude', { ids: () => ['bad', 'lab'], remove: (id) => { if (id === 'bad') throw new Error('x'); done.push(`claude:${id}`) } })
    setDeviceRemove('codex', { ids: () => ['work'], remove: (id) => done.push(`codex:${id}`) })
    removeDeviceAccounts([{ kind: 'claude', id: 'bad' }, REF, { kind: 'codex', id: 'work' }, { kind: 'codex', id: 'nope' }])
    expect(done).toEqual(['claude:lab', 'codex:work'])
    expect(deviceAdded()).toEqual([{ kind: 'claude', id: 'bad' }, REF, { kind: 'codex', id: 'work' }])
    expect(() => removeDeviceAccountNow({ kind: 'claude', id: 'bad' })).toThrow('x')
    expect(removeDeviceAccountNow({ kind: 'codex', id: 'nope' })).toBe(false)
    setDeviceRemove('codex', { ids: () => { throw new Error('읽지 못함') }, remove: () => {} })
    expect(deviceAdded()).toBeUndefined()
  })
})

describe('API: 계정 빼기', () => {
  it('서버: 다른 기기에 걸면 그 줄에 「빼는 중」이 보이고 다음 알림의 답으로 간다. 에이전트 · 모르는 종류는 막는다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone() })
    try {
      await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
      const secret = readServerConfig([backup])!.secret
      const beat = (r = rec()) => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: r })
      expect((await beat()).json().remove).toBeUndefined()
      const url = '/api/devices/laptop/accounts/claude/lab'
      expect((await app.inject({ method: 'DELETE', url, headers: { 'x-rw-agent': 'claude' } })).statusCode).toBe(403)
      expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'DELETE', url: '/api/devices/laptop/accounts/github/me' })).statusCode).toBe(400)
      expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(403)
      const asked = await app.inject({ method: 'DELETE', url, headers: { 'x-rw-screen': '1' } })
      expect(asked.statusCode).toBe(200)
      expect(asked.json().devices.find((d: { name: string }) => d.name === 'laptop').removing).toEqual([REF])
      expect((await beat()).json().remove).toEqual([REF])
      expect((await beat(gone)).json().remove).toBeUndefined()
      // 서버가 아닌 맥이 열쇠를 붙여 전한다
      const remote = (key: string) => app.inject({ method: 'POST', url: '/api/devices/remote-remove', headers: { 'x-rw-device-key': key }, payload: { name: 'laptop', ...REF } })
      expect((await remote('틀린 열쇠')).statusCode).toBe(401)
      expect((await remote(secret)).json()).toEqual({ ok: true })
      expect((await beat()).json().remove).toEqual([REF])
    } finally { await app.close() }
  })

  it('서버가 아닌 맥: 서버에 열쇠와 함께 전하고(옛 버전이면 알림), 알림의 답으로 받은 계정을 뺀다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(path.join(backup, '_settings'), { recursive: true })
    fs.writeFileSync(path.join(backup, SERVER_FILE), 'machine: far-server\nurl: https://far-server.example\nsecret: s3cret\nat: "2026-11-20T00:00:00Z"\n')
    const calls: { url: string; key: string | null; body: unknown }[] = []
    let status = 200
    const server: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), key: new Headers(init?.headers).get('x-rw-device-key'), body: JSON.parse(String(init?.body)) })
      if (status !== 200) return new Response(JSON.stringify({ message: 'Route not found', error: 'Not Found', statusCode: 404 }), { status })
      return new Response(JSON.stringify(String(url).endsWith('/beat') ? { devices: [], logout: false, remove: [REF] } : { ok: true }), { status: 200 })
    }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone(), chatPlace: { fetch: server, socket: () => ({ on: () => {}, close: () => {} }) } })
    const removed: string[] = []
    setDeviceRemove('claude', { ids: () => ['lab'], remove: (id) => removed.push(id) })
    setDeviceRemove('codex', { ids: () => [], remove: () => {} })
    try {
      expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'DELETE', url: '/api/devices/laptop/accounts/claude/lab' })).statusCode).toBe(200)
      expect(calls).toEqual([{ url: 'https://far-server.example/api/devices/remote-remove', key: 's3cret', body: { name: 'laptop', ...REF } }])
      status = 404
      const old = await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'DELETE', url: '/api/devices/laptop/accounts/claude/lab' })
      expect(old.statusCode).toBe(502)
      expect(old.json().error).toContain('옛 버전')
      status = 200
      calls.length = 0
      await vi.advanceTimersByTimeAsync(10_500)
      expect(calls[0]).toMatchObject({ url: 'https://far-server.example/api/devices/beat', body: { added: [REF] } })
      expect(removed).toEqual(['lab'])
    } finally { await app.close() }
  })

  it('예제 모드: 맥북의 더한 계정을 빼 볼 수 있고, 기본 로그인에는 번호가 없다', async () => {
    const app = buildApp({ sandbox: true, ...withPassword(path.join(mk(), 'config')) })
    try {
      const before = (await app.inject({ method: 'GET', url: '/api/devices' })).json()
      const laptop = before.devices.find((d: { name: string }) => d.name === 'laptop')
      expect(laptop.accounts.filter((a: { kind: string }) => a.kind === 'claude')).toEqual([expect.not.objectContaining({ id: expect.anything() }), expect.objectContaining({ id: 'lab' })])
      const after = (await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'DELETE', url: '/api/devices/laptop/accounts/claude/lab' })).json()
      expect(after.devices.find((d: { name: string }) => d.name === 'laptop').removing).toEqual([REF])
    } finally { await app.close() }
  })
})
