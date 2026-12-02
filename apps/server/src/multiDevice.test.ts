// 설정 › 고급 › 「여러 기기로 쓰기」 (12/2 공개 배포 준비): 새 설치는 맥 한 대 혼자 쓰기(꺼짐)로 시작하고,
// 업데이트 전부터 쓰던 맥(새 설치 표식 firstRun이 없는 config.yaml)은 지금처럼 켜져 있다.
// 서버를 정해 두었거나 폰에서 보기가 켜져 있으면 끌 수 없다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { writeServerConfig } from './deviceServer.js'
import { multiDeviceOf } from './multiDevice.js'
import { markFirstRun } from './registryConfig.js'
import type { Phone } from './phone.js'

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-multi-device-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const dir = (name: string) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); return d }
const config = (d: string) => fs.readFileSync(path.join(d, 'config.yaml'), 'utf8')
const get = async (app: ReturnType<typeof buildApp>) => (await app.inject({ method: 'GET', url: '/api/multi-device' })).json()
const put = (app: ReturnType<typeof buildApp>, on: boolean) => app.inject({ method: 'PUT', url: '/api/multi-device', payload: { on } })
/** 폰에서 보기가 켜진 맥 (Tailscale serve) */
const phoneOn: Phone = { status: async () => ({ installed: true, running: true, on: true, host: 'mac.tail0.ts.net', login: 'me@example.com', url: 'https://mac.tail0.ts.net' }), on: async () => { throw new Error('no') }, off: async () => { throw new Error('no') } }

describe('규칙 (multiDeviceOf)', () => {
  it('적은 값이 없으면 새 설치는 꺼짐, 옛 설치는 켜짐. 적은 값은 그대로 따른다', () => {
    expect(multiDeviceOf({ saved: undefined, newInstall: true, server: null, phone: false })).toEqual({ on: false })
    expect(multiDeviceOf({ saved: undefined, newInstall: false, server: null, phone: false })).toEqual({ on: true })
    expect(multiDeviceOf({ saved: false, newInstall: false, server: null, phone: false })).toEqual({ on: false })
    expect(multiDeviceOf({ saved: true, newInstall: true, server: null, phone: false })).toEqual({ on: true })
  })
  it('서버를 정해 두었거나 폰에서 보기가 켜져 있으면 적은 값과 상관없이 켜짐(끌 수 없음)', () => {
    expect(multiDeviceOf({ saved: false, newInstall: true, server: 'Mac Studio', phone: false })).toEqual({ on: true, locked: 'server', server: 'Mac Studio' })
    expect(multiDeviceOf({ saved: false, newInstall: false, server: null, phone: true })).toEqual({ on: true, locked: 'phone' })
  })
})

describe('GET · PUT /api/multi-device', () => {
  it('새 설치는 꺼진 채로 시작하고, 켜면 config.yaml에 적는다', async () => {
    const d = path.join(tmp, 'fresh')
    expect(markFirstRun(d)).toBe(true)
    const app = buildApp({ configDir: d })
    expect(await get(app)).toEqual({ on: false })
    expect((await put(app, true)).json()).toEqual({ on: true })
    expect(config(d)).toMatch(/^multiDevice: true$/m)
    await app.close()
  })

  it('옛 설정에 서버 · 기기 설정(개인 저장소의 서버 · 서버 화면으로 열기)이 있으면 켜져 있고, 서버를 정해 두었으면 끌 수 없다. 파일은 그대로', async () => {
    const d = dir('old-server')
    const backup = dir('old-server-backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    const before = 'researches: []\nopenServer: true\n'
    fs.writeFileSync(path.join(d, 'config.yaml'), before)
    expect(markFirstRun(d)).toBe(false)
    const app = buildApp({ configDir: d, backup: { dir: backup, remote: null }, chatPlace: { socket: () => ({ on() {}, close() {} }) } })
    expect(await get(app)).toEqual({ on: true, locked: 'server', server: 'Mac Studio' })
    const off = await put(app, false)
    expect(off.statusCode).toBe(409)
    expect(off.json().error).toMatch(/Mac Studio/)
    expect(config(d)).toBe(before)
    await app.close()
  })

  it('옛 설정에 폰에서 보기만 켜져 있어도 켜져 있고 끌 수 없다', async () => {
    const d = dir('old-phone')
    fs.writeFileSync(path.join(d, 'config.yaml'), 'researches: []\n')
    const app = buildApp({ configDir: d, phone: phoneOn, port: 1 })
    await new Promise((r) => setTimeout(r, 10)) // 시작할 때 한 번 읽는 Tailscale 상태
    expect(await get(app)).toEqual({ on: true, locked: 'phone' })
    expect((await put(app, false)).statusCode).toBe(409)
    await app.close()
  })

  it('옛 설정에 서버 · 기기 설정이 없어도 켜져 있다(업데이트 전과 같게). 끄면 적고, 다시 켤 수 있다', async () => {
    const d = dir('old-plain')
    fs.writeFileSync(path.join(d, 'config.yaml'), 'researches: []\n')
    const app = buildApp({ configDir: d })
    expect(await get(app)).toEqual({ on: true })
    expect((await put(app, false)).json()).toEqual({ on: false })
    expect(config(d)).toMatch(/^multiDevice: false$/m)
    expect((await put(app, true)).json()).toEqual({ on: true })
    await app.close()
  })

  it('새 설치라도 개인 저장소에 서버가 정해져 있으면(다른 맥에서 정함) 켜져 있다', async () => {
    const d = path.join(tmp, 'fresh-joins')
    markFirstRun(d)
    const backup = dir('fresh-joins-backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const app = buildApp({ configDir: d, backup: { dir: backup, remote: null }, chatPlace: { socket: () => ({ on() {}, close() {} }) } })
    expect(await get(app)).toEqual({ on: true, locked: 'server', server: 'studio' })
    await app.close()
  })
})

describe('설정 › 기능: 공개판의 「추후 배포 예정」 (12/2 Q3)', () => {
  it('공개판(피드백을 관리자 중계로 보내는 앱)은 흐름 · 에이전트 제안을 켜지 못하고, 이미 켜진 것은 끌 수 있다', async () => {
    const d = path.join(tmp, 'public')
    markFirstRun(d)
    const app = buildApp({ configDir: d, feedbackRelay: 'https://relay.example.com' })
    const view = (await app.inject({ method: 'GET', url: '/api/plugins' })).json()
    expect(view).toMatchObject({ later: true, groupRoom: false })
    const on = await app.inject({ method: 'PUT', url: '/api/plugins/flow', payload: { installed: true } })
    expect(on.statusCode).toBe(403)
    expect(config(d)).not.toMatch(/plugins:/)
    await app.close()

    const old = dir('public-old')
    fs.writeFileSync(path.join(old, 'config.yaml'), 'researches: []\n')
    const app2 = buildApp({ configDir: old, feedbackRelay: 'https://relay.example.com' })
    expect((await app2.inject({ method: 'GET', url: '/api/plugins' })).json()).toMatchObject({ later: true, groupRoom: true })
    expect((await app2.inject({ method: 'PUT', url: '/api/plugins/flow', payload: { installed: false } })).statusCode).toBe(200)
    await app2.close()
  })

  it('관리자 앱은 지금처럼 켜고 끈다', async () => {
    const d = path.join(tmp, 'admin')
    markFirstRun(d)
    const app = buildApp({ configDir: d })
    expect((await app.inject({ method: 'GET', url: '/api/plugins' })).json()).toMatchObject({ later: false })
    expect((await app.inject({ method: 'PUT', url: '/api/plugins/flow', payload: { installed: true } })).statusCode).toBe(200)
    await app.close()
  })
})
