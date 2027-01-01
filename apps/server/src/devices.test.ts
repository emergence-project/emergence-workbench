// 서버 › 기기 (11/20 시안 1단계): 컴퓨터마다 개인 저장소에 올리는 기기 정보와 그 목록
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Device } from '@rw/core/contract/devices'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { devicePath, otherDevices, thisDevice, writeDevice, type DeviceRecord } from './devices.js'
import { DeviceHub, LIVE_MS, SERVER_FILE, markLogout, mergeDevices, readServerConfig, replyFromServer, writeServerConfig } from './deviceServer.js'
import { samplePhone } from './phone.js'
import { SCREEN, passedPassword, withPassword } from './testPassword.js'

let tmp = ''
afterEach(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const mk = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-dev-')))
const rec = (name: string, seen: string, extra: Partial<DeviceRecord> = {}): DeviceRecord => ({ name, seen, version: 'abc1234', os: 'macOS 26.1', accounts: [{ kind: 'github', name: 'researcher' }, { kind: 'claude', plan: 'Max' }], ...extra })
/** 로그아웃한 뒤에 남는 계정: 그 컴퓨터의 기본 Claude Code 로그인 */
const out: DeviceRecord['accounts'] = [{ kind: 'claude', plan: 'Max' }]

describe('기기 정보', () => {
  it('시각만 바뀌었으면 50분이 지나야 다시 쓰고, 계정이 바뀌면 바로 쓴다', () => {
    const dir = mk()
    const t0 = new Date('2026-11-20T10:00:00Z')
    expect(writeDevice(dir, rec('studio', t0.toISOString()), t0)).toBe(true)
    const t1 = new Date('2026-11-20T10:30:00Z')
    expect(writeDevice(dir, rec('studio', t1.toISOString()), t1)).toBe(false)
    expect(writeDevice(dir, rec('studio', t1.toISOString(), { accounts: [] }), t1)).toBe(true)
    const t2 = new Date('2026-11-20T11:30:00Z')
    expect(writeDevice(dir, rec('studio', t2.toISOString(), { accounts: [] }), t2)).toBe(true)
    expect(fs.readFileSync(path.join(dir, devicePath('studio')), 'utf8')).toContain('2026-11-20T11:30:00')
  })

  it('다른 컴퓨터들의 기기: 나는 빼고, 최근 것부터, 2시간 안이면 켜짐, 깨진 파일은 건너뛴다', () => {
    const dir = mk()
    const now = new Date('2026-11-20T12:00:00Z')
    writeDevice(dir, rec('studio', '2026-11-20T11:50:00Z'))
    writeDevice(dir, rec('laptop', '2026-11-20T11:40:00Z'))
    writeDevice(dir, rec('mini', '2026-11-19T20:00:00Z', { accounts: [{ kind: 'codex', plan: 'Plus' }] }))
    fs.mkdirSync(path.join(dir, '_settings', 'broken'), { recursive: true })
    fs.writeFileSync(path.join(dir, '_settings', 'broken', 'device.yaml'), 'seen: 어제\n')
    const list = otherDevices(dir, 'studio', now)
    expect(list.map((d) => [d.name, d.online])).toEqual([['laptop', true], ['mini', false]])
    expect(list[1]!.accounts).toEqual([{ kind: 'codex', plan: 'Plus' }])
  })

  it('컴퓨터의 계정 이름을 올리고 다른 컴퓨터가 읽는다 (다른 기기의 터미널이 ssh로 들어갈 이름)', () => {
    const dir = mk()
    const now = new Date('2026-11-20T12:00:00Z')
    const mine = thisDevice('laptop', 'abc1234', now)
    expect(mine.login).toBe(os.userInfo().username)
    expect(writeDevice(dir, mine, now)).toBe(true)
    expect(writeDevice(dir, mine, now)).toBe(false) // 칸의 차례가 달라 매번 새로 쓰지 않는다
    expect(otherDevices(dir, 'studio', now)[0]!.login).toBe(mine.login)
  })

  it('API: 이 컴퓨터가 맨 위, 예제 모드는 지어낸 기기', async () => {
    const dir = mk()
    const real = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')) })
    const r = (await real.inject({ method: 'GET', url: '/api/devices' })).json()
    expect(r.shared).toBe(false)
    expect(r.devices).toHaveLength(1)
    expect(r.devices[0]).toMatchObject({ this: true, online: true })
    await real.close()
    const sb = buildApp({ configDir: path.join(dir, 'config2'), appPassword: passedPassword(path.join(dir, 'config2')), sandbox: true })
    const s = (await sb.inject({ method: 'GET', url: '/api/devices' })).json()
    expect(s.devices.map((d: { this: boolean }) => d.this)).toEqual([true, false, false])
    await sb.close()
  })
})

describe('서버 (2단계)', () => {
  it('server.yaml: 사본 둘 중 늦게 정한 것, 주소가 https가 아니면 버린다', () => {
    const a = mk(), b = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-dev-b-'))
    try {
      writeServerConfig(a, { machine: 'studio', url: 'https://studio.example.ts.net/' }, new Date('2026-11-20T10:00:00Z'))
      writeServerConfig(b, { machine: 'mini', url: 'https://mini.example.ts.net' }, new Date('2026-11-20T11:00:00Z'))
      expect(readServerConfig([a, b])).toMatchObject({ machine: 'mini', url: 'https://mini.example.ts.net' })
      expect(readServerConfig([a])?.url).toBe('https://studio.example.ts.net')
      fs.writeFileSync(path.join(b, SERVER_FILE), 'machine: x\nurl: http://x\nsecret: s\nat: "2026-11-21"\n')
      expect(readServerConfig([a, b])?.machine).toBe('studio')
    } finally { fs.rmSync(b, { recursive: true, force: true }) }
  })

  it('허브: 3분 안에 알린 기기만 켜짐, 걸어 둔 로그아웃은 다음 알림에 전하고 계정이 빠진 것을 보면 푼다', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-20T10:00:00Z')
    expect(hub.beat(rec('laptop', ''), t0)).toMatchObject({ logout: false })
    hub.requestLogout('laptop')
    expect(hub.live(t0 + 1000)[0]).toMatchObject({ name: 'laptop', online: true, live: true, logout: true })
    expect(hub.beat(rec('laptop', ''), t0 + 60_000)).toMatchObject({ logout: true })
    expect(hub.beat(rec('laptop', '', { accounts: out }), t0 + 120_000)).toMatchObject({ logout: false })
    expect(hub.pending('laptop')).toBe(false)
    expect(hub.live(t0 + 120_000 + LIVE_MS)[0]!.online).toBe(false)
  })

  // 전에는 답을 보내는 순간 지워, 답이 가는 길에 사라지면(연결 끊김 · 시간 초과 · 그 컴퓨터가 답을 읽지 못함) 로그아웃이 없던 일이 됐다
  it('허브: 답이 전해지지 않아 계정이 그대로면 다음 알림에 다시 전한다', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-20T10:00:00Z')
    hub.requestLogout('laptop')
    expect(hub.beat(rec('laptop', ''), t0)).toMatchObject({ logout: true })
    expect(hub.beat(rec('laptop', ''), t0 + 60_000)).toMatchObject({ logout: true })
    expect(hub.live(t0 + 61_000)[0]).toMatchObject({ logout: true })
    expect(hub.beat(rec('laptop', '', { accounts: out }), t0 + 120_000)).toMatchObject({ logout: false })
    // 그 뒤에 다시 로그인한 것은 건드리지 않는다
    expect(hub.beat(rec('laptop', ''), t0 + 180_000)).toMatchObject({ logout: false })
  })

  it('허브: 이미 계정이 없는 컴퓨터에도 한 번은 전한다 (계정을 읽지 못해 빈 것일 수 있다)', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-20T10:00:00Z')
    hub.requestLogout('laptop')
    expect(hub.beat(rec('laptop', '', { accounts: out }), t0)).toMatchObject({ logout: true })
    expect(hub.beat(rec('laptop', '', { accounts: out }), t0 + 60_000)).toMatchObject({ logout: false })
  })

  it('허브: 걸어 둔 로그아웃은 파일에 남아 서버를 다시 켜도 전한다', () => {
    const file = path.join(mk(), 'config', 'device-logouts.json')
    const t0 = Date.parse('2026-11-20T10:00:00Z')
    new DeviceHub(file).requestLogout('laptop', t0)
    const again = new DeviceHub(file)
    expect(again.pending('laptop')).toBe(true)
    expect(again.beat(rec('laptop', ''), t0 + 60_000)).toMatchObject({ logout: true })
    // 보낸 뒤에 다시 켜도 그대로 걸려 있고, 계정이 빠진 것을 보면 파일에서도 지운다
    expect(new DeviceHub(file).pending('laptop')).toBe(true)
    expect(new DeviceHub(file).beat(rec('laptop', '', { accounts: out }), t0 + 120_000)).toMatchObject({ logout: false })
    expect(new DeviceHub(file).pending('laptop')).toBe(false)
  })

  // 걸어 둔 로그아웃이 서버를 다시 켜도 남게 된 뒤로(#696), 잘못 건 것을 거둘 길이 있어야 한다
  it('허브: 걸어 둔 로그아웃을 취소하면 전하지 않고 파일에서도 지운다', () => {
    const file = path.join(mk(), 'device-logouts.json')
    const hub = new DeviceHub(file)
    const t0 = Date.parse('2026-11-20T10:00:00Z')
    hub.requestLogout('laptop', t0)
    expect(hub.cancelLogout('laptop')).toBe(true)
    expect(hub.pending('laptop')).toBe(false)
    expect(new DeviceHub(file).pending('laptop')).toBe(false)
    expect(hub.beat(rec('laptop', ''), t0 + 60_000)).toMatchObject({ logout: false })
    expect(hub.live(t0 + 61_000)[0]!.logout).toBeUndefined()
    // 한 번 보낸 뒤에 취소해도 더 보내지 않는다. 걸려 있지 않은 것을 취소하면 false
    hub.requestLogout('laptop', t0)
    expect(hub.beat(rec('laptop', ''), t0 + 120_000)).toMatchObject({ logout: true })
    expect(hub.cancelLogout('laptop')).toBe(true)
    expect(hub.beat(rec('laptop', ''), t0 + 180_000)).toMatchObject({ logout: false })
    expect(hub.cancelLogout('laptop')).toBe(false)
  })

  it('이 컴퓨터가 서버가 아닐 때: 서버에 걸거나 취소한 것을 다음 알림 전에도 목록에 보인다', () => {
    const seen: Device[] = [{ ...rec('studio', '2026-11-20T09:59:00Z'), this: false, online: true, live: true }, { ...rec('mini', '2026-11-20T09:58:00Z'), this: false, online: true, live: true, logout: true }]
    expect(markLogout(seen, 'studio', true).map((d) => [d.name, d.logout])).toEqual([['studio', true], ['mini', true]])
    expect(markLogout(seen, 'mini', false).map((d) => [d.name, 'logout' in d])).toEqual([['studio', false], ['mini', false]])
    expect(seen[1]!.logout).toBe(true)
  })

  it('허브: 깨진 로그아웃 파일은 빈 것으로 읽고, 다음에 걸 때 새로 쓴다', () => {
    const file = path.join(mk(), 'device-logouts.json')
    fs.writeFileSync(file, '{ "laptop": ')
    const hub = new DeviceHub(file)
    expect(hub.pending('laptop')).toBe(false)
    hub.requestLogout('mini')
    expect(new DeviceHub(file).pending('mini')).toBe(true)
  })

  it('피드백 돕기: 자리가 남은 맥에 맡기면 다음 알림 답으로 가고, 늦으면 돌려받아 그 맥에 멈추라고 보낸다', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-23T10:00:00Z')
    const help = (busy: number, keys: string[] = []) => ({ ...rec('laptop', ''), helper: { slots: 2, busy, keys } })
    expect(hub.free(t0)).toBeUndefined()
    hub.beat(help(0), t0)
    expect(hub.live(t0)[0]!.helper).toEqual({ slots: 2, busy: 0 })
    expect(hub.free(t0)).toBe('laptop')
    hub.assign('laptop', ['a'])
    hub.assign('laptop', ['b'])
    // 자리 둘이 맡긴 것으로 찼다
    expect(hub.free(t0)).toBeUndefined()
    // 따로 맡긴 것은 따로 간다: 한 알림에 한 대화의 몫만 (받는 쪽은 받은 항목을 한 대화로 시작한다)
    expect(hub.beat(help(0), t0 + 60_000)).toMatchObject({ feedback: ['a'], drop: [] })
    // 보낸 것이 아직 busy에 없어도 자리는 찬 것으로 본다
    expect(hub.free(t0 + 60_000)).toBeUndefined()
    expect(hub.beat(help(1, ['a']), t0 + 120_000)).toMatchObject({ feedback: ['b'] })
    expect(hub.beat(help(2, ['a', 'b']), t0 + 180_000)).toMatchObject({ feedback: [] })
    expect(hub.lapsed(t0 + 180_000)).toEqual([])
    // 3분 동안 알리지 않으면 맡은 항목을 한 번 돌려주고, 다시 알리면 멈추라고 한다
    expect(hub.lapsed(t0 + 180_000 + LIVE_MS)).toEqual([{ name: 'laptop', keys: ['a', 'b'] }])
    expect(hub.lapsed(t0 + 180_000 + LIVE_MS)).toEqual([])
    expect(hub.free(t0 + 180_000 + LIVE_MS)).toBeUndefined()
    expect(hub.beat(help(2, ['a', 'b']), t0 + 190_000 + LIVE_MS)).toMatchObject({ drop: ['a', 'b'] })
  })

  // 전에는 맡긴 항목을 한 줄로 이어 붙여 보내, 따로 묶은 묶음 둘이 돕는 맥에서 한 대화가 됐고, 자리를 대화 수가 아니라 항목 수로 세었다
  it('피드백 돕기: 묶음은 묶음대로 한 대화씩 가고, 자리는 대화 수로 센다', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-23T10:00:00Z')
    const help = (busy: number, keys: string[] = []) => ({ ...rec('laptop', ''), helper: { slots: 2, busy, keys } })
    hub.beat(help(0), t0)
    hub.assign('laptop', ['a', 'b', 'c'])
    // 항목 셋짜리 묶음 하나는 대화 하나: 자리 둘 가운데 하나가 남는다
    expect(hub.free(t0)).toBe('laptop')
    hub.assign('laptop', ['d'])
    expect(hub.free(t0)).toBeUndefined()
    expect(hub.beat(help(0), t0 + 60_000).feedback).toEqual(['a', 'b', 'c'])
    expect(hub.beat(help(1, ['a', 'b', 'c']), t0 + 120_000).feedback).toEqual(['d'])
    // 한 대화가 항목 셋을 맡아 도는 중이어도 자리는 하나만 쓴다
    hub.beat(help(1, ['a', 'b', 'c']), t0 + 180_000)
    expect(hub.free(t0 + 180_000)).toBe('laptop')
    // 보내기 전에 늦어지면 묶음에 남아 있던 것도 함께 돌려준다
    hub.assign('laptop', ['e', 'f'])
    expect(hub.lapsed(t0 + 180_000 + LIVE_MS)).toEqual([{ name: 'laptop', keys: ['a', 'b', 'c', 'e', 'f'] }])
  })

  // 전에는 돕는 맥이 받은 항목을 시작하지 못해도(그 맥은 맡음을 풀어 올린다) 서버는 맡긴 것으로만 기억해 다시 맡기지 않았다
  it('피드백 돕기: 보낸 항목이 다음 알림에 돌고 있지 않으면 한 번 알려 준다 (서버가 다시 맡길 수 있게)', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-23T10:00:00Z')
    const help = (busy: number, keys: string[] = []) => ({ ...rec('laptop', ''), helper: { slots: 2, busy, keys } })
    hub.beat(help(0), t0)
    hub.assign('laptop', ['a', 'b'])
    hub.assign('laptop', ['c'])
    expect(hub.beat(help(0), t0 + 60_000).feedback).toEqual(['a', 'b'])
    expect(hub.unstarted()).toEqual([])
    // 시작하지 못했다: 다음 알림에 그 항목을 맡아 도는 대화가 없다
    expect(hub.beat(help(0), t0 + 120_000).feedback).toEqual(['c'])
    expect(hub.unstarted()).toEqual(['a', 'b'])
    expect(hub.unstarted()).toEqual([])
    // 돌고 있으면 알리지 않는다
    hub.beat(help(1, ['c']), t0 + 180_000)
    expect(hub.unstarted()).toEqual([])
  })

  it('피드백 돕기: 맡긴 뒤 보내기 전에 돕기를 끄면 그 항목을 돌려준다', () => {
    const hub = new DeviceHub()
    const t0 = Date.parse('2026-11-23T10:00:00Z')
    hub.beat({ ...rec('mini', ''), helper: { slots: 1, busy: 0, keys: [] } }, t0)
    hub.assign('mini', ['c'])
    expect(hub.beat(rec('mini', ''), t0 + 60_000)).toMatchObject({ feedback: [] })
    expect(hub.free(t0 + 60_000)).toBeUndefined()
    expect(hub.lapsed(t0 + 60_000)).toEqual([{ name: 'mini', keys: ['c'] }])
  })

  it('목록 합치기: 서버가 본 값이 저장소 값보다 앞서고, 서버 표시가 붙는다', () => {
    const me = { ...rec('laptop', '2026-11-20T10:00:00Z'), this: true, online: true }
    const repo = [{ ...rec('studio', '2026-11-20T08:00:00Z'), this: false, online: false }, { ...rec('mini', '2026-11-19T08:00:00Z'), this: false, online: false }]
    const seen = [{ ...rec('studio', '2026-11-20T09:59:00Z'), this: false, online: true, live: true }]
    const list = mergeDevices(me, seen, repo, 'studio')
    expect(list.map((d) => [d.name, d.online, !!d.server])).toEqual([['laptop', true, false], ['studio', true, true], ['mini', false, false]])
  })

  it('API: 이 컴퓨터를 서버로 정하면 열쇠를 가진 알림만 받고, 로그아웃을 걸어 두었다 전한다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone() })
    const set = (await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })).json()
    expect(set.server).toMatchObject({ machine: machineName(), this: true })
    expect(set.devices[0]).toMatchObject({ this: true, server: true })
    const secret = readServerConfig([backup])!.secret
    const beat = (key: string) => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': key }, payload: rec('laptop', '2026-11-20T10:00:00Z') })
    expect((await beat('틀린 열쇠')).statusCode).toBe(401)
    expect((await beat('é'.repeat(secret.length))).statusCode).toBe(401) // 글자 수는 같고 바이트 길이는 다르다
    expect((await beat(secret)).json()).toMatchObject({ logout: false })
    const list = (await app.inject({ method: 'GET', url: '/api/devices' })).json()
    expect(list.devices.find((d: { name: string }) => d.name === 'laptop')).toMatchObject({ online: true, live: true })
    const asked = (await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/logout' })).json()
    expect(asked.devices.find((d: { name: string }) => d.name === 'laptop').logout).toBe(true)
    expect((await beat(secret)).json().logout).toBe(true)
    await app.close()
  })

  it('API: 걸어 둔 로그아웃을 취소하면 대기가 사라지고 그 컴퓨터에 전하지 않는다 (다른 컴퓨터는 열쇠로)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone() })
    await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
    const secret = readServerConfig([backup])!.secret
    const beat = () => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: rec('laptop', '2026-11-20T10:00:00Z') })
    const laptop = (v: { devices: { name: string; logout?: boolean }[] }) => v.devices.find((d) => d.name === 'laptop')!
    await beat()
    expect(laptop((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/logout' })).json()).logout).toBe(true)
    const cancelled = await app.inject({ method: 'DELETE', url: '/api/devices/laptop/logout' })
    expect(cancelled.statusCode).toBe(200)
    expect(laptop(cancelled.json()).logout).toBeUndefined()
    expect((await beat()).json().logout).toBe(false)
    // 걸려 있지 않은 것을 취소해도 오류가 아니다 (두 창에서 함께 누름)
    expect((await app.inject({ method: 'DELETE', url: '/api/devices/laptop/logout' })).statusCode).toBe(200)

    // 다른 컴퓨터의 화면에서 취소하면 그 컴퓨터가 열쇠를 붙여 서버에 알린다
    await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/logout' })
    const remote = (key: string) => app.inject({ method: 'POST', url: '/api/devices/remote-logout-cancel', headers: { 'x-rw-device-key': key }, payload: { name: 'laptop' } })
    expect((await remote('틀린 열쇠')).statusCode).toBe(401)
    expect((await beat()).json().logout).toBe(true)
    expect((await remote(secret)).json()).toEqual({ ok: true })
    expect((await beat()).json().logout).toBe(false)
    await app.close()
  })

  it('API: 서버가 다른 컴퓨터면 취소를 열쇠와 함께 서버에 보내고, 서버의 앱이 옛 버전이면 그렇게 알린다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(path.join(backup, '_settings'), { recursive: true })
    fs.writeFileSync(path.join(backup, SERVER_FILE), 'machine: far-server\nurl: https://far-server.example\nsecret: s3cret\nat: "2026-11-20T00:00:00Z"\n')
    const calls: { url: string; key: string | null; body: unknown }[] = []
    let status = 200
    const server: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), key: new Headers(init?.headers).get('x-rw-device-key'), body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify(status === 200 ? { ok: true } : { message: 'Route not found', error: 'Not Found', statusCode: 404 }), { status })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone(), chatPlace: { fetch: server } })
    try {
      expect((await app.inject({ method: 'DELETE', url: '/api/devices/laptop/logout' })).statusCode).toBe(200)
      expect(calls).toEqual([{ url: 'https://far-server.example/api/devices/remote-logout-cancel', key: 's3cret', body: { name: 'laptop' } }])
      status = 404
      const old = await app.inject({ method: 'DELETE', url: '/api/devices/laptop/logout' })
      expect(old.statusCode).toBe(502)
      expect(old.json().error).toContain('옛 버전')
    } finally { await app.close() }
  })

  it('API: 걸어 둔 로그아웃은 서버를 다시 켜도 남아, 그 컴퓨터가 알릴 때 전한다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const start = () => buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone() })
    const first = start()
    await first.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
    writeDevice(backup, rec('laptop', new Date().toISOString()))
    await first.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/laptop/logout' })
    await first.close()

    const app = start()
    const secret = readServerConfig([backup])!.secret
    const list = (await app.inject({ method: 'GET', url: '/api/devices' })).json()
    expect(list.devices.find((d: { name: string }) => d.name === 'laptop')).toMatchObject({ logout: true })
    const beat = (accounts: DeviceRecord['accounts']) => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: rec('laptop', '2026-11-20T10:00:00Z', { accounts }) })
    expect((await beat(rec('laptop', '').accounts)).json().logout).toBe(true)
    expect((await beat(out)).json().logout).toBe(false)
    const after = (await app.inject({ method: 'GET', url: '/api/devices' })).json()
    expect(after.devices.find((d: { name: string }) => d.name === 'laptop').logout).toBeUndefined()
    await app.close()
  })

  // 컴퓨터마다 앱 버전이 다를 수 있다: 새 버전이 더한 칸 때문에 알림이 통째로 거절되면 그 컴퓨터가 꺼진 것으로 보이고 로그아웃 · 피드백 돕기도 전해지지 않는다
  it('API: 새 버전의 컴퓨터가 모르는 칸을 담아 알려도 받는다 (모르는 칸 · 모르는 계정 종류만 버림)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone: samplePhone() })
    await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
    const secret = readServerConfig([backup])!.secret
    const newer = {
      ...rec('laptop', '2026-11-26T10:00:00Z'), uptime: 3600,
      accounts: [{ kind: 'github', name: 'researcher', scopes: ['repo'] }, { kind: 'gemini', name: 'later' }],
      helper: { slots: 2, busy: 0, keys: [], paused: false },
    }
    const got = await app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: newer })
    expect(got.statusCode).toBe(200)
    const laptop = (await app.inject({ method: 'GET', url: '/api/devices' })).json().devices.find((d: { name: string }) => d.name === 'laptop')
    expect(laptop).toMatchObject({ online: true, live: true, helper: { slots: 2, busy: 0 }, accounts: [{ kind: 'github', name: 'researcher' }] })
    expect(laptop.uptime).toBeUndefined()
    // 아는 칸의 모양이 틀린 것은 전처럼 거절한다
    const bad = await app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: { ...rec('laptop', '2026-11-26T10:00:00Z'), name: '' } })
    expect(bad.statusCode).toBe(400)
    await app.close()
  })

  it('새 버전 서버의 답도 읽는다: 모르는 칸은 버리고, 읽지 못하는 기기 줄은 그 줄만 뺀다', () => {
    const dev = (name: string, more: object = {}) => ({ ...rec(name, '2026-11-26T10:00:00Z'), this: false, online: true, live: true, ...more })
    const got = replyFromServer({
      devices: [
        dev('studio', { server: true, load: 0.4, build: { at: '2026-11-26T09:00:00Z', behind: 0, ahead: 2, tag: 'v2' }, helper: { slots: 1, busy: 0, paused: true } }),
        dev('mini', { accounts: [{ kind: 'github', name: 'researcher', scopes: ['repo'] }, { kind: 'gemini', name: 'later' }] }),
        dev('later', { seen: 20261126 }),
      ],
      logout: true, feedback: ['a/1'], drop: [], notice: '새 버전의 알림',
    })
    expect(got).toEqual({
      devices: [
        dev('studio', { server: true, build: { at: '2026-11-26T09:00:00Z', behind: 0, ahead: 2 }, helper: { slots: 1, busy: 0 } }),
        dev('mini', { accounts: [{ kind: 'github', name: 'researcher' }] }),
      ],
      logout: true, feedback: ['a/1'], drop: [],
    })
    // 꼭 있어야 하는 칸이 없거나 틀리면 전처럼 실패한다 (로그아웃할지를 짐작하지 않는다)
    expect(() => replyFromServer({ devices: [], logout: 'yes' })).toThrow()
    expect(() => replyFromServer(null)).toThrow()
  })

  it('API: Tailscale에서 HTTPS를 아직 허락하지 않았으면 허락 주소를 오류 글에 담아 돌려준다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    fs.mkdirSync(backup)
    const st = { installed: true, running: true, on: false, host: 'studio.tail0000.ts.net', login: 'me@example.com', url: null }
    const phone = { status: async () => st, on: async () => ({ ...st, enableUrl: 'https://login.tailscale.com/f/serve?node=abc', error: 'Serve is not enabled on your tailnet.' }), off: async () => st }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, phone })
    const r = await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
    expect(r.statusCode).toBe(409)
    expect(r.json().error).toContain('https://login.tailscale.com/f/serve?node=abc')
    expect(readServerConfig([backup])).toBeNull()
    await app.close()
  })

  it('예제 모드: 맥 스튜디오가 서버이고, 로그아웃과 취소를 눌러 볼 수 있다', async () => {
    const sb = buildApp({ ...withPassword(path.join(mk(), 'config')), sandbox: true })
    const s = (await sb.inject({ method: 'GET', url: '/api/devices' })).json()
    expect(s.server).toMatchObject({ machine: 'studio', label: 'Mac Studio', this: true })
    const l = (await sb.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/devices/mini/logout' })).json()
    expect(l.devices.find((d: { name: string }) => d.name === 'mini').logout).toBe(true)
    const c = (await sb.inject({ method: 'DELETE', url: '/api/devices/mini/logout' })).json()
    expect(c.devices.find((d: { name: string }) => d.name === 'mini').logout).toBeUndefined()
    await sb.close()
  })
})
