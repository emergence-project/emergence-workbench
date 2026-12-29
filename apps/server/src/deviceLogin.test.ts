// 다른 기기에 로그인하기 (12/2): 계정 일(더하기 · 로그인 · 코드)을 서버에 걸어 두고, 그 기기가 다음 알림 답으로 받아 하고, 로그인 주소 · 코드를 알림에 실어 보낸다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeviceAccountJob } from '@rw/core/contract/devices'
import { buildApp } from './app.js'
import { deviceAuthOf } from './loginOutput.js'
import { devicePath, otherDevices, setDeviceJobs, writeDevice, type DeviceRecord } from './devices.js'
import { DeviceHub, JOB_HOLD_MS, SERVER_FILE, markJob, readServerConfig, replyFromServer } from './deviceServer.js'
import { samplePhone } from './phone.js'
import { SCREEN, passedPassword, withPassword } from './testPassword.js'

let tmp = ''
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const mk = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-devlogin-')))
const T0 = Date.parse('2026-12-02T10:00:00Z')
const rec = (extra: Partial<DeviceRecord> = {}): DeviceRecord => ({ name: 'laptop', seen: '2026-12-02T10:00:00Z', version: 'abc1234', os: 'macOS 26.1', accounts: [{ kind: 'claude', plan: 'Max' }], ...extra })
const ADD: DeviceAccountJob = { op: 'add', kind: 'codex', name: '연구실' }
const LOGIN: DeviceAccountJob = { op: 'login', kind: 'claude', id: 'lab' }

describe('허브: 계정 일', () => {
  it('걸어 두면 기기 줄에 받는 중 수, 다음 알림 답으로 한 번만 가고, 10분 지난 것은 거둔다. 한 기기에 10개까지', () => {
    const hub = new DeviceHub()
    hub.beat(rec(), T0)
    hub.queueJob('laptop', ADD, T0)
    hub.queueJob('laptop', LOGIN, T0)
    expect(hub.live(T0)[0]!.jobs).toBe(2)
    expect(hub.beat(rec(), T0 + 5000).jobs).toEqual([ADD, LOGIN])
    expect(hub.beat(rec(), T0 + 10_000).jobs).toEqual([])
    expect(hub.live(T0 + 10_000)[0]!.jobs).toBeUndefined()
    hub.queueJob('laptop', ADD, T0)
    expect(hub.beat(rec(), T0 + JOB_HOLD_MS).jobs).toEqual([])
    // 서버에 알린 적 없는 이름(보일 이름을 잘못 넘김 등)에는 걸지 않는다
    expect(() => hub.queueJob('MacBook Pro', ADD, T0)).toThrow('아직 서버에 알리지 않았습니다')
    hub.beat(rec({ name: 'mini' }), T0)
    for (let i = 0; i < 10; i++) hub.queueJob('mini', ADD, T0)
    expect(() => hub.queueJob('mini', ADD, T0)).toThrow('너무 많습니다')
  })

  it('알림에 실린 로그인 상태 · 실패 까닭은 기기 줄에 보이고, 받는 중 표시는 서버가 아닌 맥에도 바로 적는다', () => {
    const hub = new DeviceHub()
    hub.beat({ ...rec({ accounts: [{ kind: 'codex', name: '연구실', id: 'a1', off: true, signing: { url: 'https://auth.openai.com/codex/device', userCode: 'ABCD-1234' } }] }), jobError: '없음' }, T0)
    expect(hub.live(T0)[0]).toMatchObject({ jobError: '없음', accounts: [{ off: true, signing: { userCode: 'ABCD-1234' } }] })
    expect(markJob([{ ...rec(), this: false, online: true }], 'laptop')[0]!.jobs).toBe(1)
    // 옛 버전은 모르는 칸을 버리고 읽는다
    expect(replyFromServer({ devices: [], logout: false, jobs: [ADD] }).jobs).toEqual([ADD])
  })

  it('Codex 기기 코드 로그인의 출력에서 주소와 코드를 읽는다 (색 글자 빼고)', () => {
    const out = 'Follow these steps\n1. Open this link\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m\n   \x1b[94mWXYZ-98765\x1b[0m\n'
    expect(deviceAuthOf(out)).toEqual({ url: 'https://auth.openai.com/codex/device', userCode: 'WXYZ-98765' })
    expect(deviceAuthOf('Follow these steps')).toEqual({})
    // 조각으로 온 출력: 뒤가 끝나지 않은 주소 · 코드는 아직 잡지 않는다
    expect(deviceAuthOf('   https://auth.openai.com/codex/dev')).toEqual({})
    expect(deviceAuthOf('   https://auth.openai.com/codex/device\n   WXYZ-98')).toEqual({ url: 'https://auth.openai.com/codex/device' })
  })

  it('로그인 주소 · 코드는 개인 저장소의 device.yaml에 적지 않는다', () => {
    const dir = mk()
    writeDevice(dir, rec({ accounts: [{ kind: 'claude', name: '연구실', id: 'a1', off: true, signing: { url: 'https://claude.ai/oauth/authorize?x' } }] }))
    const saved = YAML.parse(fs.readFileSync(path.join(dir, devicePath('laptop')), 'utf8'))
    expect(saved.accounts[0]).toEqual({ kind: 'claude', name: '연구실', id: 'a1', off: true })
    // 다시 읽어도 로그인 안 됨은 남는다 (서버가 본 값이 없는 기기)
    expect(otherDevices(dir, 'studio')[0]!.accounts[0]).toMatchObject({ id: 'a1', off: true })
  })
})

describe('API: 계정 일', () => {
  it('서버: 다른 기기에 걸면 받는 중이 보이고 다음 알림 답으로 간다. 에이전트 · 틀린 일은 막고, 다른 맥은 열쇠로 건다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone() })
    try {
      await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
      const secret = readServerConfig([backup])!.secret
      const beat = () => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: rec() })
      await beat()
      const url = '/api/devices/laptop/account-jobs'
      expect((await app.inject({ method: 'POST', url, headers: { 'x-rw-agent': 'claude' }, payload: ADD })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url, payload: ADD })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url, headers: { 'x-rw-screen': '1' }, payload: { op: 'code', kind: 'claude', id: 'lab' } })).statusCode).toBe(400)
      const asked = await app.inject({ method: 'POST', url, headers: { 'x-rw-screen': '1' }, payload: ADD })
      expect(asked.statusCode).toBe(200)
      expect(asked.json().devices.find((d: { name: string }) => d.name === 'laptop').jobs).toBe(1)
      expect((await beat()).json().jobs).toEqual([ADD])
      expect((await beat()).json().jobs).toBeUndefined()
      const remote = (key: string) => app.inject({ method: 'POST', url: '/api/devices/remote-account', headers: { 'x-rw-device-key': key }, payload: { name: 'laptop', job: LOGIN } })
      expect((await remote('틀린 열쇠')).statusCode).toBe(401)
      expect((await remote(secret)).json()).toEqual({ ok: true })
      expect((await beat()).json().jobs).toEqual([LOGIN])
    } finally { await app.close() }
  })

  it('서버가 아닌 맥: 열쇠로 서버에 걸고 바로 한 번, 그 뒤 5초마다 알린다. 받은 일을 하고, 실패하면 까닭을 다음 알림에 싣는다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(path.join(backup, '_settings'), { recursive: true })
    fs.writeFileSync(path.join(backup, SERVER_FILE), 'machine: far-server\nurl: https://far-server.example\nsecret: s3cret\nat: "2026-11-20T00:00:00Z"\n')
    const calls: { url: string; key: string | null; body: Record<string, unknown> }[] = []
    let reply: Record<string, unknown> = { devices: [], logout: false, jobs: [ADD, LOGIN] }
    const server: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), key: new Headers(init?.headers).get('x-rw-device-key'), body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify(String(url).endsWith('/beat') ? reply : { ok: true }), { status: 200 })
    }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone(), chatPlace: { fetch: server, socket: () => ({ on: () => {}, close: () => {} }) } })
    const ran: string[] = []
    setDeviceJobs('codex', { busy: () => false, run: (j) => { ran.push(j.op) } })
    setDeviceJobs('claude', { busy: () => false, run: () => { throw new Error('그 기기에 그 계정이 없습니다') } })
    try {
      expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/account-jobs', payload: ADD })).statusCode).toBe(200)
      await vi.advanceTimersByTimeAsync(0)
      expect(calls[0]).toEqual({ url: 'https://far-server.example/api/devices/remote-account', key: 's3cret', body: { name: 'laptop', job: ADD } })
      // 걸린 60초(처음 10초) 타이머를 기다리지 않고 바로 알린다
      expect(calls.map((c) => c.url)).toEqual(['https://far-server.example/api/devices/remote-account', 'https://far-server.example/api/devices/beat'])
      expect(ran).toEqual(['add'])
      reply = { devices: [], logout: false }
      await vi.advanceTimersByTimeAsync(5_100)
      expect(calls).toHaveLength(3)
      expect(calls[2]!.body.jobError).toBe('그 기기에 그 계정이 없습니다')
    } finally { await app.close() }
  })

  it('예제 모드: 맥북의 로그인이 풀린 Codex 계정에 로그인을 걸면 주소와 코드가 보이고, 코드를 넣으면 로그인된다', async () => {
    const app = buildApp({ sandbox: true, ...withPassword(path.join(mk(), 'config')) })
    try {
      const lab2 = (v: { devices: { name: string; accounts: { id?: string }[] }[] }) => v.devices.find((d) => d.name === 'laptop')!.accounts.find((a) => a.id === 'lab2')
      expect(lab2((await app.inject({ method: 'GET', url: '/api/devices' })).json())).toMatchObject({ off: true })
      const signing = (await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/account-jobs', payload: { op: 'login', kind: 'codex', id: 'lab2' } })).json()
      expect(lab2(signing)).toMatchObject({ off: true, signing: { url: 'https://auth.openai.com/codex/device', userCode: 'ABCD-1234' } })
      const done = (await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/account-jobs', payload: { op: 'code', kind: 'codex', id: 'lab2', code: 'x' } })).json()
      expect(lab2(done)).not.toHaveProperty('signing')
      expect(lab2(done)).not.toHaveProperty('off')
    } finally { await app.close() }
  })
})
