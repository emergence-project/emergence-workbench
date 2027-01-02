// 기기 목록에서 제거 (2027-01-01): 꺼진 기기의 줄만 숨기고, 그 기기가 다시 알리면 돌아온다. 그 기기의 파일은 지우지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { AsyncLocalStorage } from 'node:async_hooks'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Device } from '@rw/core/contract/devices'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { devicePath, otherDevices, writeDevice, type DeviceRecord } from './devices.js'
import { SERVER_FILE, readServerConfig, replyFromServer } from './deviceServer.js'
import { samplePhone } from './phone.js'
import { REMOVED_FILE, REMOVED_MAX, readRemoved, setRemoved, withoutRemoved } from './removedDevices.js'
import { SCREEN, passedPassword, withPassword } from './testPassword.js'

let tmp = ''
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const mk = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-devgone-')))
const OLD = '2026-12-01T00:00:00.000Z', LATER = '2026-12-20T00:00:00.000Z'
const rec = (name: string, seen = OLD, more: Partial<DeviceRecord> = {}): DeviceRecord => ({ name, seen, accounts: [], ...more })
const dev = (name: string, more: Partial<Device> = {}): Device => ({ ...rec(name), this: false, online: false, ...more })
const names = (v: { devices: { name: string }[] }) => v.devices.map((d) => d.name)

describe('제거 표시', () => {
  it('어느 컴퓨터가 적었든 그 뒤로 알리지 않은 꺼진 기기를 숨기고, 다시 알렸거나 켜졌거나 서버면 보인다', () => {
    const mark = { removed: [{ name: 'old', at: LATER }] }
    const list = (old: Partial<Device>) => withoutRemoved([dev('me', { this: true, online: true }), dev('other', mark), dev('old', old)]).map((d) => d.name)
    expect(list({})).toEqual(['me', 'other'])
    expect(list({ seen: '2026-12-21T00:00:00.000Z' })).toEqual(['me', 'other', 'old'])
    expect(list({ online: true })).toEqual(['me', 'other', 'old'])
    expect(list({ server: true })).toEqual(['me', 'other', 'old'])
    expect(withoutRemoved([dev('other', mark)])[0]).not.toHaveProperty('removed')
  })

  it('마지막으로 본 때를 읽지 못해도 제거 표시가 없으면 보이고, 있으면 숨긴다', () => {
    const broken = dev('broken', { seen: '깨진 시각' })
    expect(withoutRemoved([broken]).map((d) => d.name)).toEqual(['broken'])
    expect(withoutRemoved([dev('other', { removed: [{ name: 'broken', at: LATER }] }), broken]).map((d) => d.name)).toEqual(['other'])
  })

  it('파일: 같은 기기는 하나로, 상한까지만 두고, 깨진 파일은 빈 것으로 읽는다', () => {
    const dir = mk()
    for (let i = 0; i < REMOVED_MAX + 5; i++) setRemoved(dir, `m${i}`, OLD)
    setRemoved(dir, 'm54', LATER)
    expect(readRemoved(dir)).toHaveLength(REMOVED_MAX)
    expect(readRemoved(dir)[0]).toEqual({ name: 'm54', at: LATER })
    setRemoved(dir, 'm54', null)
    expect(readRemoved(dir).some((g) => g.name === 'm54')).toBe(false)
    fs.writeFileSync(path.join(dir, REMOVED_FILE), '{ 깨짐')
    expect(readRemoved(dir)).toEqual([])
  })

  it('표시는 개인 저장소의 기기 정보와 서버의 답으로 다른 컴퓨터에 간다', () => {
    const dir = mk(), removed = [{ name: 'old', at: LATER }]
    writeDevice(dir, rec('studio', OLD, { removed }))
    expect(otherDevices(dir, 'laptop')[0]!.removed).toEqual(removed)
    expect(replyFromServer({ devices: [dev('studio', { removed })], logout: false }).devices[0]!.removed).toEqual(removed)
  })
})

describe('API', () => {
  it('꺼진 기기를 제거 · 되돌리고, 그 기기의 파일은 남으며, 다시 알리면 줄이 돌아온다. 에이전트 · 켜진 기기 · 이 기기는 막는다', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    fs.mkdirSync(backup)
    writeDevice(backup, rec('old'))
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, phone: samplePhone() })
    try {
      await app.inject({ method: 'POST', headers: SCREEN, url: '/api/devices/server' })
      const secret = readServerConfig([backup])!.secret
      const beat = (name: string) => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: rec(name, new Date().toISOString()) })
      const del = (name: string, headers: Record<string, string> = { 'x-rw-screen': '1' }) => app.inject({ method: 'DELETE', url: `/api/devices/${name}`, headers })
      expect((await del('old', { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
      expect((await del('nope')).statusCode).toBe(404)
      await beat('laptop')
      expect((await del('laptop')).statusCode).toBe(409)
      expect((await del(encodeURIComponent(machineName()))).statusCode).toBe(409)

      const gone = await del('old')
      expect(gone.statusCode).toBe(200)
      expect(names(gone.json())).not.toContain('old')
      expect(fs.existsSync(path.join(backup, devicePath('old')))).toBe(true)
      // 서버가 다른 컴퓨터에 보내는 답에 표시가 실린다
      expect((await beat('laptop')).json().devices.flatMap((d: DeviceRecord) => d.removed ?? [])).toEqual([expect.objectContaining({ name: 'old' })])

      const restore = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/api/devices/old/restore', headers, payload: {} })
      expect((await restore({ 'x-rw-agent': 'claude' })).statusCode).toBe(403)
      expect(names((await app.inject({ url: '/api/devices' })).json())).not.toContain('old')
      const back = await restore({ 'x-rw-screen': '1' })
      expect(back.statusCode).toBe(200)
      expect(names(back.json())).toContain('old')

      await del('old')
      await beat('old')
      expect(names((await app.inject({ url: '/api/devices' })).json())).toContain('old')
    } finally { await app.close() }
  })

  // 컴퓨터마다 설정 폴더 · 개인 저장소 사본 · 이름이 따로인 앱 셋을 1분마다의 알림으로 잇는다. 이름은 부른 쪽을 따라가는 저장소(who)에서 읽고, 타이머도 만든 앱의 이름으로 돈다
  it('컴퓨터 셋: 한 곳에서 제거하거나 되돌리면 2분 안에 서버와 다른 컴퓨터의 목록도 같아진다', async () => {
    const dir = mk(), who = new AsyncLocalStorage<string>(), apps = new Map<string, ReturnType<typeof buildApp>>()
    vi.spyOn(os, 'hostname').mockImplementation(() => who.getStore() ?? 'nobody')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const later = globalThis.setTimeout
    vi.stubGlobal('setTimeout', (f: () => void, ms?: number) => later(AsyncLocalStorage.bind(f), ms))
    const call = (at: string, method: 'GET' | 'POST' | 'DELETE', url: string, headers: Record<string, string> = { 'x-rw-screen': '1' }, payload: object = {}) =>
      who.run(at, async () => apps.get(at)!.inject({ method, url, headers, ...(method === 'POST' && { payload }) }))
    const toServer: typeof fetch = async (url, init) => {
      const r = await call('studio', 'POST', new URL(String(url)).pathname, Object.fromEntries(new Headers(init?.headers)), JSON.parse(String(init?.body)))
      return new Response(r.body, { status: r.statusCode })
    }
    for (const name of ['studio', 'laptop', 'air']) {
      const backup = path.join(dir, name, 'backup'), configDir = path.join(dir, name, 'config')
      writeDevice(backup, rec('old'))
      fs.writeFileSync(path.join(backup, SERVER_FILE), 'machine: studio\nurl: https://studio.example\nsecret: s3cret\nat: "2026-11-20T00:00:00Z"\n')
      apps.set(name, who.run(name, () => buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, phone: samplePhone(), chatPlace: { fetch: toServer, socket: () => ({ on: () => {}, close: () => {} }) } })))
    }
    const seesOld = async () => Promise.all([...apps.keys()].map(async (at) => names((await call(at, 'GET', '/api/devices')).json()).includes('old')))
    try {
      for (const at of apps.keys()) await who.run(at, async () => apps.get(at)!.ready())
      // 첫 알림(10초)과 그다음 알림까지. 이어졌다: 맥북에서 다른 맥이 켜진 것으로 보인다
      await vi.advanceTimersByTimeAsync(75_000)
      expect((await call('laptop', 'GET', '/api/devices')).json().devices).toContainEqual(expect.objectContaining({ name: 'air', online: true }))
      expect(await seesOld()).toEqual([true, true, true])

      expect((await call('laptop', 'DELETE', '/api/devices/old')).statusCode).toBe(200)
      expect(await seesOld()).toEqual([true, false, true])
      await vi.advanceTimersByTimeAsync(120_000)
      expect(await seesOld()).toEqual([false, false, false])

      await call('laptop', 'POST', '/api/devices/old/restore')
      await vi.advanceTimersByTimeAsync(120_000)
      expect(await seesOld()).toEqual([true, true, true])

      await call('studio', 'DELETE', '/api/devices/old')
      await vi.advanceTimersByTimeAsync(120_000)
      expect(await seesOld()).toEqual([false, false, false])
    } finally { for (const [at, app] of apps) await who.run(at, () => app.close()) }
  })

  it('예제 모드: 꺼진 맥 미니를 제거 · 되돌려 볼 수 있고, 켜진 맥북은 막으며, 설정 폴더에는 적지 않는다', async () => {
    const configDir = path.join(mk(), 'config')
    const app = buildApp({ sandbox: true, ...withPassword(configDir) })
    try {
      const send = (method: 'DELETE' | 'POST', url: string) => app.inject({ method, url, headers: { 'x-rw-screen': '1' }, ...(method === 'POST' && { payload: {} }) })
      expect((await send('DELETE', '/api/devices/laptop')).statusCode).toBe(409)
      const gone = await send('DELETE', '/api/devices/mini')
      expect(gone.statusCode).toBe(200)
      expect(names(gone.json())).toEqual(['studio', 'laptop'])
      const back = await send('POST', '/api/devices/mini/restore')
      expect(back.statusCode).toBe(200)
      expect(names(back.json())).toEqual(['studio', 'laptop', 'mini'])
      expect(fs.existsSync(path.join(configDir, REMOVED_FILE))).toBe(false)
    } finally { await app.close() }
  })
})
