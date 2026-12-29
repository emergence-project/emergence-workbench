// 폰에서 보기: Tailscale이 전해 준 요청만 받는지, serve 상태 읽기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhoneStatus } from '@rw/core/contract/phone'
import { buildApp } from './app.js'
import { enableUrlOf, phoneRequestOk, readPhoneUntilReady, samplePhone, servesApp } from './phone.js'

describe('폰에서 보기', () => {
  it('ts.net 이름은 이 맥의 계정이 보낸 것만 받는다', () => {
    const me = { host: 'mac.tail1.ts.net', login: 'me@example.com' }
    expect(phoneRequestOk('127.0.0.1:5174', undefined, me)).toBe(null)
    expect(phoneRequestOk('mac.tail1.ts.net', 'me@example.com', me)).toBe(true)
    expect(phoneRequestOk('MAC.tail1.ts.net:443', 'Me@Example.com', me)).toBe(true)
    expect(phoneRequestOk('mac.tail1.ts.net', undefined, me)).toBe(false)
    expect(phoneRequestOk('mac.tail1.ts.net', 'other@example.com', me)).toBe(false)
    expect(phoneRequestOk('mac.tail1.ts.net', 'me@example.com', { host: null, login: null })).toBe(null)
  })

  it('serve 상태에서 이 앱으로 가는지와 허락 주소를 읽는다', () => {
    const serve = { Web: { 'mac.tail1.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:5174' } } } } }
    expect(servesApp(serve, 'mac.tail1.ts.net', 5174)).toBe(true)
    expect(servesApp(serve, 'mac.tail1.ts.net', 8130)).toBe(false)
    expect(servesApp({}, 'mac.tail1.ts.net', 5174)).toBe(false)
    expect(enableUrlOf('Serve is not enabled on your tailnet.\nTo enable, visit:\n\n  https://login.tailscale.com/f/serve?node=abc\n')).toBe('https://login.tailscale.com/f/serve?node=abc')
    expect(enableUrlOf('other error')).toBe(null)
  })

  describe('Tailscale이 앱보다 늦게 켜질 때 (12/26)', () => {
    const host = 'mac.tail1.ts.net'
    const down: PhoneStatus = { installed: true, running: false, on: false, host: null, login: null, url: null }
    const up: PhoneStatus = { installed: true, running: true, on: true, host, login: 'me@example.com', url: `https://${host}` }
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
    afterEach(() => { vi.useRealTimers() })

    it('앱을 다시 켜거나 설정을 열지 않아도 이 맥의 계정에서 온 요청을 받고, 다른 계정은 거절한다', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-phone-late-'))
      let now = down
      const status = vi.fn(async () => now)
      const app = buildApp({ configDir: path.join(tmp, 'config'), port: 1, phone: { status, on: status, off: status } })
      const viaTs = async (login?: string) => (await app.inject({ method: 'GET', url: '/api/researches', headers: { host, origin: `https://${host}`, ...(login && { 'tailscale-user-login': login }) } })).statusCode
      try {
        await vi.advanceTimersByTimeAsync(10 * 60_000)
        expect(await viaTs('me@example.com')).toBe(403)
        // 이어졌지만 이 맥의 계정을 아직 모르면 누구의 요청도 받지 않는다
        now = { ...up, login: null }
        await vi.advanceTimersByTimeAsync(60_000)
        expect(await viaTs('me@example.com')).toBe(403)
        expect(await viaTs('other@example.com')).toBe(403)
        now = up
        await vi.advanceTimersByTimeAsync(60_000)
        expect(await viaTs('me@example.com')).toBe(200)
        expect(await viaTs('other@example.com')).toBe(403)
        expect(await viaTs()).toBe(403)
        // 알았으면 더 읽지 않는다
        const reads = status.mock.calls.length
        await vi.advanceTimersByTimeAsync(10 * 60_000)
        expect(status).toHaveBeenCalledTimes(reads)
      } finally { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
    })

    it('Tailscale이 없으면 한 번, 폰에서 보기가 꺼져 있으면 몇 번만 읽고, 멈추면 더 읽지 않는다', async () => {
      const reads = async (st: PhoneStatus, stopAtOnce = false) => {
        const read = vi.fn(async () => st)
        const stop = readPhoneUntilReady(read, () => {}, () => null)
        await vi.advanceTimersByTimeAsync(0)
        if (stopAtOnce) stop()
        await vi.advanceTimersByTimeAsync(10 * 60_000)
        stop()
        return read.mock.calls.length
      }
      expect(await reads({ ...down, installed: false })).toBe(1)
      expect(await reads({ ...up, on: false, url: null })).toBe(4)
      expect(await reads(down)).toBeGreaterThan(10)
      expect(await reads(down, true)).toBe(1)
    })

    it('이어졌지만 serve 설정을 한 번 읽지 못해 꺼진 것으로 보여도, 다시 읽어 켜진 것을 안다', async () => {
      const remember = vi.fn()
      const read = vi.fn(async () => up).mockResolvedValueOnce({ ...up, on: false, url: null })
      const stop = readPhoneUntilReady(read, remember, () => null)
      await vi.advanceTimersByTimeAsync(5_000)
      expect(remember).toHaveBeenLastCalledWith(up)
      stop()
    })

    it('읽는 사이에 설정 화면이 적은 새 상태를 옛 결과로 덮지 않는다', async () => {
      let seen = {}
      let finish = (_: PhoneStatus) => {}
      const read = vi.fn(() => new Promise<PhoneStatus>((r) => { finish = r }))
      const remember = vi.fn()
      const stop = readPhoneUntilReady(read, remember, () => seen)
      seen = {}
      finish(up)
      await vi.advanceTimersByTimeAsync(0)
      expect(remember).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(5_000)
      finish({ ...up, on: false, url: null })
      await vi.advanceTimersByTimeAsync(0)
      expect(remember).toHaveBeenCalledExactlyOnceWith({ ...up, on: false, url: null })
      stop()
    })
  })

  describe('서버', () => {
    let tmp: string
    let app: ReturnType<typeof buildApp>
    beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-phone-')); app = buildApp({ configDir: path.join(tmp, 'config'), phone: samplePhone() }) })
    afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
    const host = 'example-mac.tail0000.ts.net'

    it('켜기 전에는 ts.net 이름을 받지 않고, 켜면 이 맥의 계정에서 온 것만 받는다', async () => {
      const viaTs = (login?: string) => app.inject({ method: 'GET', url: '/api/researches', headers: { host, origin: `https://${host}`, ...(login && { 'tailscale-user-login': login }) } })
      expect((await viaTs('me@example.com')).statusCode).toBe(403)
      const on = await app.inject({ method: 'POST', url: '/api/phone/on' })
      expect(on.statusCode).toBe(200)
      expect(on.json()).toMatchObject({ on: true, url: `https://${host}` })
      expect((await viaTs('me@example.com')).statusCode).toBe(200)
      expect((await viaTs()).statusCode).toBe(403)
      expect((await viaTs('someone@example.com')).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: '/api/phone/off' })).json()).toMatchObject({ on: false, url: null })
      expect((await viaTs('me@example.com')).statusCode).toBe(403)
    })
  })
})
