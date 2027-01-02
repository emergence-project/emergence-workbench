// 앱을 닫아도 폰에 오는 알림의 화면 쪽 (명세 194): 등록 · 끄기 · 앱을 열 때(phoneStart.ts), 서비스 워커가 받은 것 띄우기(public/offline-worker.js)
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { phoneApi } from './api/phone'
import { phoneAlertsOn, setPhoneAlertsOn, showOsNotice } from './osNotify'
import { phoneAlertsNow, phoneOpened, switchPhoneAlerts } from './phoneStart'

const KEY = 'AQID' // 1, 2, 3
const made = (endpoint: string, key = [1, 2, 3]) => ({ endpoint, options: { applicationServerKey: new Uint8Array(key).buffer }, unsubscribe: vi.fn(async () => true), toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }) })

/** 안드로이드 크롬. had = 브라우저에 남아 있는 등록 */
function phone(o: { permission?: string; had?: ReturnType<typeof made>; agent?: string } = {}) {
  const box = new Map<string, string>(), shown = { close: vi.fn() }
  const pushManager = { getSubscription: vi.fn(async () => o.had ?? null), subscribe: vi.fn(async () => made('new')) }
  const reg = { pushManager, getNotifications: vi.fn(async () => [shown]) }
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) })
  vi.stubGlobal('window', {})
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission: o.permission ?? 'granted', requestPermission: async () => o.permission ?? 'granted' }))
  vi.stubGlobal('navigator', { userAgent: o.agent ?? 'Linux; Android 10; K', serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } })
  return { pushManager, shown }
}
let server = { can: true, on: false }
beforeEach(() => {
  server = { can: true, on: false }
  vi.spyOn(phoneApi, 'alerts').mockImplementation(async () => server)
  vi.spyOn(phoneApi, 'alertKey').mockResolvedValue({ key: KEY })
  vi.spyOn(phoneApi, 'alertsOn').mockImplementation(async () => (server = { can: true, on: true }))
  vi.spyOn(phoneApi, 'alertsOff').mockImplementation(async () => (server = { can: true, on: false }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('폰의 등록', () => {
  it('켜면 등록한 주소를 서버에 주고, 끄면 서버와 브라우저에서 모두 지운다', async () => {
    const had = made('old')
    phone({ had })
    expect(await switchPhoneAlerts(true)).toEqual({ can: true, on: true })
    expect(had.unsubscribe).toHaveBeenCalled()
    expect(phoneApi.alertsOn).toHaveBeenCalledWith({ endpoint: 'new', keys: { p256dh: 'p', auth: 'a' } })
    expect(phoneAlertsOn()).toBe(true)
    await switchPhoneAlerts(false)
    expect(phoneApi.alertsOff).toHaveBeenCalled()
    expect(had.unsubscribe).toHaveBeenCalledTimes(2)
    expect(phoneAlertsOn()).toBe(false)
  })

  it('알림이 막혀 있으면 켜지지 않는다', async () => {
    phone({ permission: 'denied' })
    expect(await switchPhoneAlerts(true)).toEqual({ can: true, on: false })
    expect(phoneApi.alertsOn).not.toHaveBeenCalled()
  })

  it('앱을 열면 떠 있던 알림을 거두고, 살아 있는 등록은 그대로 · 열쇠가 바뀌었거나 서버가 잊은 것은 새로 한다', async () => {
    for (const [had, on, fresh] of [[made('old'), true, false], [made('old', [9]), true, true], [made('old'), false, true]] as const) {
      const p = phone({ had })
      setPhoneAlertsOn(true); server = { can: true, on }
      await phoneOpened()
      expect(p.shown.close).toHaveBeenCalled()
      expect(phoneApi.alertsOn).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: fresh ? 'new' : 'old' }))
      expect(phoneAlertsOn()).toBe(true)
    }
  })

  it('켜지 않았으면 앱을 열어도 등록하지 않고, 허락을 거뒀으면 끈다', async () => {
    phone()
    await phoneOpened()
    expect(phoneApi.alertsOn).not.toHaveBeenCalled()
    expect(phoneAlertsOn()).toBe(false)
    phone({ permission: 'denied' })
    server = { can: true, on: true }
    await phoneOpened()
    expect(phoneApi.alertsOff).toHaveBeenCalled()
    expect(phoneAlertsOn()).toBe(false)
  })

  it('쓸 수 없는 화면에서는 전의 알림을 그대로 쓰고, 쓸 수 있으면 대화의 알림을 화면이 또 띄우지 않는다', async () => {
    phone({ agent: 'iPhone' })
    setPhoneAlertsOn(true)
    expect(await phoneAlertsNow()).toBeNull()
    expect(phoneAlertsOn()).toBeUndefined()
    const note = (to: Parameters<typeof showOsNotice>[0]['to']) => showOsNotice({ title: 'a', body: 'b', tag: 't', silent: true, to })
    expect(note({ page: 'agent', id: 'a' })).toBe(true)
    setPhoneAlertsOn(false)
    expect(note({ page: 'agent', id: 'a' })).toBe(false)
    expect(note({ page: 'feedback' })).toBe(true)
  })
})

describe('받은 알림', () => {
  it('앱을 보고 있으면 띄우지 않고, 아니면 앞의 것을 바꿔 띄운다. 시험 알림은 늘 띄운다', async () => {
    const on: Record<string, (e: unknown) => void> = {}, showNotification = vi.fn(async () => undefined)
    let windows: unknown[] = []
    const self = { addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f }, clients: { matchAll: async () => windows }, registration: { showNotification } }
    vm.runInNewContext(fs.readFileSync(path.join(import.meta.dirname, '../public/offline-worker.js'), 'utf8'), { self, URL })
    const push = async (data: object) => { let done: unknown; on.push?.({ data: { json: () => data }, waitUntil: (p: unknown) => { done = p } }); await done }
    const note = { title: '허락을 기다림 1', body: '눌러서 답하기', to: '#/agent/a', tag: 'phone-alert' }
    await push(note)
    expect(showNotification).toHaveBeenLastCalledWith(note.title, { body: note.body, tag: note.tag, renotify: true, icon: '/icon-192.png', data: note.to })
    windows = [{ url: 'https://phone.test/#/', visibilityState: 'hidden' }]
    await push(note)
    expect(showNotification).toHaveBeenCalledTimes(2)
    windows = [{ url: 'https://phone.test/#/', visibilityState: 'visible' }]
    await push(note)
    expect(showNotification).toHaveBeenCalledTimes(2)
    await push({ ...note, tag: 'phone-alert-test' })
    expect(showNotification).toHaveBeenCalledTimes(3)
  })
})
