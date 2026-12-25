// 맥 알림 한 곳 (osNotify.ts, 12/25 결정): 맥 앱 창은 Tauri 알림 플러그인으로, 플러그인이 없는 예전 판 창은 띄우지 않고 'none', 브라우저는 Notification 그대로
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askNotifyPermission, notifyPermission, probeDesktopNotify, resetDesktopNotify, showOsNotice } from './osNotify'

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
const notice = (silent = true) => ({ title: '대화 A', body: '허락을 기다립니다', tag: 'agent-a', silent, onClick: vi.fn() })

describe('맥 앱 창의 맥 알림', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetDesktopNotify() })

  it('플러그인이 있으면 확인 뒤 허락으로 보고, 알림은 플러그인의 notify로 띄운다 (WKWebView의 Notification은 쓰지 않는다)', async () => {
    const calls = macWindow({ 'plugin:notification|is_permission_granted': true, 'plugin:notification|notify': null })
    const browser = vi.fn()
    vi.stubGlobal('Notification', Object.assign(browser, { permission: 'denied' }))
    expect(notifyPermission()).toBe('default')
    expect(await probeDesktopNotify()).toBe('granted')
    expect(notifyPermission()).toBe('granted')
    expect(showOsNotice(notice(true))).toBe(true)
    expect(calls.at(-1)).toEqual({ cmd: 'plugin:notification|notify', args: { options: { title: '대화 A', body: '허락을 기다립니다' } } })
    expect(browser).not.toHaveBeenCalled()
  })

  it('소리 있는 알림은 맥 기본음 이름을 함께 보낸다', async () => {
    const calls = macWindow({ 'plugin:notification|is_permission_granted': true, 'plugin:notification|notify': null })
    await probeDesktopNotify()
    showOsNotice(notice(false))
    expect(calls.at(-1)?.args).toEqual({ options: { title: '대화 A', body: '허락을 기다립니다', sound: 'NSUserNotificationDefaultSoundName' } })
  })

  it('예전 판 창(플러그인 없음 · 명령 거절)은 none이고 아무것도 띄우지 않는다', async () => {
    const calls = macWindow({})
    expect(await probeDesktopNotify()).toBe('none')
    expect(notifyPermission()).toBe('none')
    expect(showOsNotice(notice())).toBe(false)
    expect(await askNotifyPermission()).toBe('none')
    expect(calls.map((c) => c.cmd)).toEqual(['plugin:notification|is_permission_granted'])
  })

  it('IPC가 아예 없는 창도 none', async () => {
    vi.stubGlobal('window', { __rwStandalone: true })
    expect(await probeDesktopNotify()).toBe('none')
  })

  it('확인 전에는 띄우지 않는다', () => {
    const calls = macWindow({ 'plugin:notification|is_permission_granted': true, 'plugin:notification|notify': null })
    expect(showOsNotice(notice())).toBe(false)
    expect(calls).toEqual([])
  })

  it('아직 묻지 않았으면(null) 처음 쓸 때 플러그인에 허락을 묻는다. 이미 허락이면 다시 묻지 않는다', async () => {
    const calls = macWindow({ 'plugin:notification|is_permission_granted': null, 'plugin:notification|request_permission': 'granted' })
    expect(await askNotifyPermission()).toBe('granted')
    expect(calls.map((c) => c.cmd)).toEqual(['plugin:notification|is_permission_granted', 'plugin:notification|request_permission'])
    expect(await askNotifyPermission()).toBe('granted')
    expect(calls).toHaveLength(2)
  })

  it('확인은 한 번만 (동시에 여럿이 불러도)', async () => {
    const calls = macWindow({ 'plugin:notification|is_permission_granted': true })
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
    expect(n.onClick).toHaveBeenCalled()
    expect(first?.close).toHaveBeenCalled()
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
