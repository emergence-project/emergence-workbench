// 맥 알림 (OS 알림) 한 곳: 브라우저는 Notification, 맥 앱 창은 Tauri 알림 플러그인 (12/25 결정 「대화가 나를 기다리는데 창을 보고 있지 않으면 맥 알림」).
// 맥 앱 창(WKWebView)에는 브라우저 알림이 없어 늘 막힘으로 보였다. 새 판 창은 앱의 명령 둘(notify_permission · notify_waiting, desktop/src-tauri/src/notify.rs)을
// 이 컴퓨터 앱 서버(127.0.0.1의 그 포트)의 앱 화면에서만 받고, 창이 Rust에서 알림 플러그인을 부른다(12/25 검토: 플러그인 명령은 화면에 열지 않는다).
// 예전 판 창(명령 없음) · 다른 컴퓨터의 서버 화면(https)에서는 명령이 거절되어 'none': 알림 종 · 레일의 수 · 소리로 알리고 설정 › 알림이 그렇다고 알린다.
import { go, href, parseRoute, type Route } from './router'
import { store } from './store'

/** granted · denied · default(아직 묻지 않음 · 맥 앱 창은 아직 확인 전) · none(알림을 띄울 수 없는 곳) */
export type NotifyPermission = NotificationPermission | 'none'

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
declare global {
  interface Window {
    /** Tauri 창이 모든 쪽에 넣는 IPC (허락하지 않은 명령은 거절된다) */
    __TAURI_INTERNALS__?: { invoke?: Invoke }
  }
}

/**
 * 맥 앱 창(Tauri) 안인가: 창이 모든 쪽에 넣는 값(window.__rwStandalone, desktop/src-tauri/src/main.rs)이 있으면.
 * 창 안에서는 브라우저 알림 대신 알림 플러그인을 쓴다
 */
export const inDesktopWindow = (): boolean => typeof window !== 'undefined' && typeof window.__rwStandalone === 'boolean'

/** 다른 컴퓨터의 서버 화면인가 (설정 › 기기 관리에서 서버로 정한 곳, https): 창이 맥 알림 명령을 받지 않는다 */
export const onOtherServer = (): boolean => {
  const host = typeof window === 'undefined' ? undefined : window.location?.hostname
  return !!host && host !== '127.0.0.1'
}

const tauriInvoke = (): Invoke | undefined => {
  const f = typeof window === 'undefined' ? undefined : window.__TAURI_INTERNALS__?.invoke
  return typeof f === 'function' ? f : undefined
}

/** 맥 앱 창의 알림 상태: 확인 전 undefined. 한 번 확인하면 이 화면을 다시 열 때까지 그대로 (창의 판은 그 사이 바뀌지 않는다) */
let desktop: NotifyPermission | undefined
let probing: Promise<NotifyPermission> | undefined

/** notify_permission 의 답: granted · denied · default. 그 밖은 띄울 수 없음 */
const fromState = (v: unknown): NotifyPermission => (v === 'granted' || v === 'denied' || v === 'default' ? v : 'none')

/** 맥 앱 창이 맥 알림을 띄울 수 있는지 확인한다. IPC가 없거나 명령이 거절되면(예전 판 창 · 다른 컴퓨터의 서버 화면) 'none' */
export function probeDesktopNotify(): Promise<NotifyPermission> {
  if (desktop) return Promise.resolve(desktop)
  const invoke = tauriInvoke()
  if (!invoke) return Promise.resolve(desktop = 'none')
  probing ??= invoke('notify_permission', { ask: false }).then(fromState, () => 'none' as const).then((p) => (desktop = p))
  return probing
}

/** 지금 알림을 띄울 수 있는가 (기다리지 않는다). 맥 앱 창은 확인 전이면 'default' */
export function notifyPermission(): NotifyPermission {
  if (inDesktopWindow()) return desktop ?? 'default'
  return typeof Notification === 'undefined' ? 'none' : Notification.permission
}

/** 알림 상태를 새로 읽는다: 맥 앱 창이면 플러그인을 확인하고, 브라우저면 지금 값 */
export const refreshNotifyPermission = (): Promise<NotifyPermission> => (inDesktopWindow() ? probeDesktopNotify() : Promise.resolve(notifyPermission()))

/** 알림 허락을 묻는다 (처음 쓸 때: 보내기 · 설정의 스위치). 이미 정해졌으면 묻지 않고 그 값 */
export async function askNotifyPermission(): Promise<NotifyPermission> {
  if (inDesktopWindow()) {
    const now = await probeDesktopNotify()
    const invoke = tauriInvoke()
    if (now !== 'default' || !invoke) return now
    // 맥은 앱이 처음 알림을 띄울 때 스스로 허락을 묻는다: 플러그인은 데스크톱에서 늘 granted를 돌려준다
    desktop = await invoke('notify_permission', { ask: true }).then(fromState, () => now)
    return desktop
  }
  if (typeof Notification === 'undefined') return 'none'
  if (Notification.permission === 'default') return Notification.requestPermission()
  return Notification.permission
}

export interface OsNotice {
  title: string
  body: string
  /** 같은 표의 알림은 하나로 (브라우저만) */
  tag: string
  /** 소리 없이 */
  silent: boolean
  /** 누르면 여는 화면 (브라우저만: 맥 앱 창은 창을 앞으로 가져오기만 한다, main.rs focus_main) */
  to: Route
}

/**
 * 안드로이드 크롬은 쪽에서 new Notification을 부르면 오류를 낸다(Illegal constructor). 폰에 이미 등록한 서비스 워커로 띄운다
 * (public/offline-worker.js, 등록은 phoneStart.ts). 워커가 없거나 띄우지 못하면 조용히 넘어간다
 */
function showByWorker(n: OsNotice, workers: ServiceWorkerContainer | undefined): boolean {
  if (!workers) return false
  void workers.getRegistration().then((r) => r?.showNotification(n.title, { body: n.body, tag: n.tag, silent: n.silent, data: href(n.to) })).catch(() => undefined)
  return true
}

/** 워커가 띄운 알림을 누르면 열린 창에 그 화면의 주소를 보낸다 */
export function watchNoticeTaps(workers: Pick<ServiceWorkerContainer, 'addEventListener'> | undefined): void {
  workers?.addEventListener('message', (e: MessageEvent<{ openNotice?: unknown } | undefined>) => {
    const hash = e.data?.openNotice
    if (typeof hash === 'string' && hash.startsWith('#/')) go(parseRoute(hash))
  })
}

const PHONE_KEY = 'rw-phone-alerts'
/** 앱을 닫아도 이 폰에 오는 알림(명세 194, phoneStart.ts)을 켰는가. 그 알림을 쓸 수 없는 화면이면 undefined */
export const phoneAlertsOn = (): boolean | undefined => store.get<boolean | undefined>(PHONE_KEY, undefined, (v) => (typeof v === 'boolean' ? v : undefined))
export const setPhoneAlertsOn = (v: boolean | undefined): void => { if (v === undefined) store.remove(PHONE_KEY); else store.set(PHONE_KEY, v) }

/** 맥 알림 하나를 띄운다. 띄울 수 없으면(허락 없음 · 예전 판 창) 아무것도 하지 않는다. 띄웠으면 true.
 *  서버가 폰에 대화 알림을 보내는 화면에서는 대화의 알림을 띄우지 않는다: 같은 것이 두 번 오고, 끈 뒤에도 오게 된다.
 *  맥 앱 창은 창이 글을 자르고(제목 80자 · 본문 200자) 1초에 하나까지만 띄우며, 소리는 기본음 */
export function showOsNotice(n: OsNotice): boolean {
  if (notifyPermission() !== 'granted') return false
  if (n.to.page === 'agent' && phoneAlertsOn() !== undefined) return false
  if (inDesktopWindow()) {
    const invoke = tauriInvoke()
    if (!invoke) return false
    void invoke('notify_waiting', { title: n.title, body: n.body, sound: !n.silent }).catch(() => undefined)
    return true
  }
  try {
    const shown = new Notification(n.title, { body: n.body, tag: n.tag, silent: n.silent })
    shown.onclick = () => { window.focus(); go(n.to); shown.close() }
    return true
  } catch { return showByWorker(n, navigator.serviceWorker) }
}

/** 시험용: 확인한 상태를 지운다 */
export function resetDesktopNotify(): void {
  desktop = undefined
  probing = undefined
}
