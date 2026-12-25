// 맥 알림 (OS 알림) 한 곳: 브라우저는 Notification, 맥 앱 창은 Tauri 알림 플러그인 (12/25 결정 「대화가 나를 기다리는데 창을 보고 있지 않으면 맥 알림」).
// 맥 앱 창(WKWebView)에는 브라우저 알림이 없어 늘 막힘으로 보였다. 새 판 창은 알림 플러그인(desktop/src-tauri, tauri-plugin-notification)을
// 이 컴퓨터 앱 서버의 화면에만 열어 두고(main.rs notify_capability), 이 파일이 그 명령을 부른다.
// 예전 판 창(플러그인 없음)에서는 명령이 거절되어 'none': 지금처럼 알림 종 · 레일의 수 · 소리로 알리고 설정 › 알림이 그렇다고 알린다.
import { onWindows } from './i18n'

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

const tauriInvoke = (): Invoke | undefined => {
  const f = typeof window === 'undefined' ? undefined : window.__TAURI_INTERNALS__?.invoke
  return typeof f === 'function' ? f : undefined
}

/** 맥 앱 창의 알림 상태: 확인 전 undefined. 한 번 확인하면 이 화면을 다시 열 때까지 그대로 (창의 판은 그 사이 바뀌지 않는다) */
let desktop: NotifyPermission | undefined
let probing: Promise<NotifyPermission> | undefined

/** plugin:notification|is_permission_granted 의 답 (Option<bool>): true 허락 · false 막힘 · null 아직 묻지 않음 */
const fromGranted = (v: unknown): NotifyPermission => (v === true ? 'granted' : v === false ? 'denied' : v === null ? 'default' : 'none')
/** plugin:notification|request_permission 의 답 (PermissionState) */
const fromState = (v: unknown): NotifyPermission => (v === 'granted' || v === 'denied' ? v : v === 'prompt' || v === 'prompt-with-rationale' ? 'default' : 'none')

/** 맥 앱 창에 알림 플러그인이 있는지 확인한다. IPC가 없거나 명령이 거절되면(예전 판 창) 'none' */
export function probeDesktopNotify(): Promise<NotifyPermission> {
  if (desktop) return Promise.resolve(desktop)
  const invoke = tauriInvoke()
  if (!invoke) return Promise.resolve(desktop = 'none')
  probing ??= invoke('plugin:notification|is_permission_granted').then(fromGranted, () => 'none' as const).then((p) => (desktop = p))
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
    desktop = await invoke('plugin:notification|request_permission').then(fromState, () => now)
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
  /** 누르면 (브라우저만: 맥 앱 창은 창을 앞으로 가져오기만 한다, main.rs focus_main) */
  onClick: () => void
}

/** 맥 알림이 낼 기본음의 이름: 맥은 NSUserNotificationDefaultSoundName, 윈도우는 Default (tauri-plugin-notification → notify-rust) */
const loudSound = () => (onWindows ? 'Default' : 'NSUserNotificationDefaultSoundName')

/** 맥 알림 하나를 띄운다. 띄울 수 없으면(허락 없음 · 예전 판 창) 아무것도 하지 않는다. 띄웠으면 true */
export function showOsNotice(n: OsNotice): boolean {
  if (notifyPermission() !== 'granted') return false
  if (inDesktopWindow()) {
    const invoke = tauriInvoke()
    if (!invoke) return false
    void invoke('plugin:notification|notify', { options: { title: n.title, body: n.body, ...(n.silent ? {} : { sound: loudSound() }) } }).catch(() => undefined)
    return true
  }
  const shown = new Notification(n.title, { body: n.body, tag: n.tag, silent: n.silent })
  shown.onclick = () => { window.focus(); n.onClick(); shown.close() }
  return true
}

/** 시험용: 확인한 상태를 지운다 */
export function resetDesktopNotify(): void {
  desktop = undefined
  probing = undefined
}
