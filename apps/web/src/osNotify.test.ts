// 맥 알림 한 곳 (osNotify.ts, 12/25 결정): 맥 앱 창은 앱의 명령 둘(notify_permission · notify_waiting, 창이 Rust에서 알림 플러그인을 부른다)로,
// 명령이 없는 예전 판 창은 띄우지 않고 'none', 브라우저는 Notification 그대로
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askNotifyPermission, notifyPermission, probeDesktopNotify, resetDesktopNotify, showOsNotice, watchNoticeTaps } from './osNotify'
import { go } from './router'

vi.mock('./router', async (load) => ({ ...await load<typeof import('./router')>(), go: vi.fn() }))

type Call = { cmd: string; args?: Record<string, unknown> }
/** 맥 앱 창: answers = 명령마다 답 (없으면 거절: 예전 판 창 · 허락하지 않은 명령) */
function macWindow(answers: Record<string, unknown>) {
  const calls: Call[] = []
  vi.stubGlobal('window', {
    __rwStandalone: false,
    focus: () => undefined,
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        calls.push({ cmd, args })
        if (!(cmd in answers)) throw new Error(`Command ${cmd} not allowed`)
        return answers[cmd]
      },
    },
  })
  return calls
}
const notice = (silent = true) => ({ title: '대화 A', body: '허락을 기다립니다', tag: 'agent-a', silent, to: { page: 'agent', id: 'a' } as const })

describe('맥 앱 창의 맥 알림', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetDesktopNotify() })

  it('명령이 있으면 확인 뒤 허락으로 보고, 알림은 notify_waiting으로 띄운다 (WKWebView의 Notification · 플러그인 명령은 쓰지 않는다)', async () => {
    const calls = macWindow({ 'notify_permission': 'granted', 'notify_waiting': true })
    const browser = vi.fn()
    vi.stubGlobal('Notification', Object.assign(browser, { permission: 'denied' }))
    expect(notifyPermission()).toBe('default')
    expect(await probeDesktopNotify()).toBe('granted')
    expect(notifyPermission()).toBe('granted')
    expect(showOsNotice(notice(true))).toBe(true)
    expect(calls.at(-1)).toEqual({ cmd: 'notify_waiting', args: { title: '대화 A', body: '허락을 기다립니다', sound: false } })
    expect(calls.some((c) => c.cmd.startsWith('plugin:'))).toBe(false)
    expect(browser).not.toHaveBeenCalled()
  })

  it('소리 있는 알림은 sound를 켜서 보낸다 (기본음 이름은 창이 고른다)', async () => {
    const calls = macWindow({ 'notify_permission': 'granted', 'notify_waiting': true })
    await probeDesktopNotify()
    showOsNotice(notice(false))
    expect(calls.at(-1)?.args).toEqual({ title: '대화 A', body: '허락을 기다립니다', sound: true })
  })

  it('예전 판 창 · 다른 컴퓨터의 서버 화면(명령 거절)은 none이고 아무것도 띄우지 않는다', async () => {
    const calls = macWindow({})
    expect(await probeDesktopNotify()).toBe('none')
    expect(notifyPermission()).toBe('none')
    expect(showOsNotice(notice())).toBe(false)
    expect(await askNotifyPermission()).toBe('none')
    expect(calls.map((c) => c.cmd)).toEqual(['notify_permission'])
  })

  it('IPC가 아예 없는 창도 none', async () => {
    vi.stubGlobal('window', { __rwStandalone: true })
    expect(await probeDesktopNotify()).toBe('none')
  })

  it('확인 전에는 띄우지 않는다', () => {
    const calls = macWindow({ 'notify_permission': 'granted', 'notify_waiting': true })
    expect(showOsNotice(notice())).toBe(false)
    expect(calls).toEqual([])
  })

  it('아직 묻지 않았으면(default) 처음 쓸 때 창에 허락을 묻는다(ask). 이미 허락이면 다시 묻지 않는다', async () => {
    const answers = ['default', 'granted']
    const calls = macWindow({})
    vi.stubGlobal('window', { __rwStandalone: false, __TAURI_INTERNALS__: { invoke: async (cmd: string, args?: Record<string, unknown>) => { calls.push({ cmd, args }); return answers.shift() } } })
    expect(await askNotifyPermission()).toBe('granted')
    expect(calls).toEqual([{ cmd: 'notify_permission', args: { ask: false } }, { cmd: 'notify_permission', args: { ask: true } }])
    expect(await askNotifyPermission()).toBe('granted')
    expect(calls).toHaveLength(2)
  })

  it('확인은 한 번만 (동시에 여럿이 불러도)', async () => {
    const calls = macWindow({ 'notify_permission': 'granted' })
    await Promise.all([probeDesktopNotify(), probeDesktopNotify()])
    await probeDesktopNotify()
    expect(calls).toHaveLength(1)
  })
})

describe('브라우저의 맥 알림', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetDesktopNotify() })

  it('Notification으로 띄우고, 누르면 창을 앞으로 · 그 자리로 · 알림을 닫는다', () => {
    const shown: { onclick?: () => void; close: () => void; args: unknown[] }[] = []
    const focus = vi.fn()
    vi.stubGlobal('window', { focus })
    vi.stubGlobal('Notification', Object.assign(function (this: unknown, ...args: unknown[]) {
      const n = { args, close: vi.fn() }
      shown.push(n)
      return n
    }, { permission: 'granted' }))
    const n = notice()
    expect(showOsNotice(n)).toBe(true)
    const [first] = shown
    expect(first?.args).toEqual(['대화 A', { body: '허락을 기다립니다', tag: 'agent-a', silent: true }])
    first?.onclick?.()
    expect(focus).toHaveBeenCalled()
    expect(go).toHaveBeenCalledWith({ page: 'agent', id: 'a' })
    expect(first?.close).toHaveBeenCalled()
  })

  /** 안드로이드 크롬: 쪽에서 만들면 오류 */
  const android = (serviceWorker: unknown) => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('Notification', Object.assign(function () { throw new TypeError('Illegal constructor') }, { permission: 'granted' }))
    vi.stubGlobal('navigator', { serviceWorker })
  }

  it('안드로이드에서는 서비스 워커로 띄운다', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined)
    android({ getRegistration: async () => ({ showNotification }) })
    expect(showOsNotice(notice())).toBe(true)
    await vi.waitFor(() => expect(showNotification).toHaveBeenCalledWith('대화 A', { body: '허락을 기다립니다', tag: 'agent-a', silent: true, data: '#/agent/a' }))
  })

  it('워커가 없거나 띄우지 못해도 오류를 내지 않는다', async () => {
    android(undefined)
    expect(showOsNotice(notice())).toBe(false)
    const showNotification = vi.fn().mockRejectedValue(new TypeError('no active worker'))
    for (const r of [undefined, { showNotification }]) { android({ getRegistration: async () => r }); showOsNotice(notice()) }
    await vi.waitFor(() => expect(showNotification).toHaveBeenCalled())
  })

  it('알림을 누르면 열린 앱 창이 그 화면을 열고, 창이 없으면 새로 연다', async () => {
    const on: Record<string, (e: unknown) => void> = {}
    const openWindow = vi.fn()
    let windows: unknown[] = []
    const self = { addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f }, clients: { matchAll: async () => windows, openWindow } }
    vm.runInNewContext(fs.readFileSync(path.join(import.meta.dirname, '../public/offline-worker.js'), 'utf8'), { self, URL })
    const tap = async (data: unknown) => { let done: unknown; const close = vi.fn(); on.notificationclick?.({ notification: { data, close }, waitUntil: (p: unknown) => { done = p } }); await done; expect(close).toHaveBeenCalled() }
    await tap('#/agent/a')
    expect(openWindow).toHaveBeenCalledWith('/#/agent/a')
    await tap('https://example.com')
    expect(openWindow).toHaveBeenCalledTimes(1)
    const listen = vi.fn()
    watchNoticeTaps({ addEventListener: listen })
    const focus = vi.fn(), picture = { url: 'https://phone.test/api/x.png', postMessage: vi.fn(), focus: vi.fn() }
    windows = [picture, { url: 'https://phone.test/#/projects', postMessage: (data: unknown) => listen.mock.calls[0]?.[1]({ data }), focus }]
    vi.mocked(go).mockClear()
    await tap('#/agent/a')
    expect(go).toHaveBeenCalledWith({ page: 'agent', id: 'a' })
    expect(focus).toHaveBeenCalled()
    expect(picture.focus).not.toHaveBeenCalled()
    expect(openWindow).toHaveBeenCalledTimes(1)
  })

  it('허락하지 않았으면 띄우지 않고, 묻기는 아직 묻지 않았을 때만', async () => {
    const requestPermission = vi.fn(async () => 'granted')
    vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission: 'default', requestPermission }))
    expect(showOsNotice(notice())).toBe(false)
    expect(await askNotifyPermission()).toBe('granted')
    expect(requestPermission).toHaveBeenCalledTimes(1)
  })

  it('Notification이 없는 브라우저는 none', async () => {
    vi.stubGlobal('Notification', undefined)
    expect(notifyPermission()).toBe('none')
    expect(await askNotifyPermission()).toBe('none')
  })
})
