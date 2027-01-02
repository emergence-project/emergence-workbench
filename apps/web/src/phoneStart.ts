// 폰과 다른 기기에서 연 화면이 처음에 한 번 하는 일 (12/29): 자판이 올라올 때의 화면 높이와, 서버에 닿지 않을 때의 쪽
import { isLocalHost } from './api/http'
import { phoneApi, type PhoneAlertState } from './api/phone'
import { askNotifyPermission, notifyPermission, phoneAlertsOn, setPhoneAlertsOn, watchNoticeTaps } from './osNotify'
import { watchKeyboard } from './phoneKeyboard'

/** 폰의 짧은 변. 태블릿은 600px보다 넓다 */
const PHONE_SIDE = 600

/**
 * 자판이 올라오면 화면이 그만큼 낮아지게 한다: 시트의 저장 단추와 대화 입력란이 자판 뒤에 숨지 않는다.
 * 크롬 · 삼성 인터넷 · 사파리 27.3부터 듣고, 모르는 브라우저는 무시한다(전과 같다).
 * 태블릿에는 쓰지 않는다: 나눈 창에서 자판을 열면 높이가 500px 아래가 되어 폰 화면으로 바뀐다 (phoneLayout.ts)
 */
export function fitKeyboard(viewport: Pick<HTMLMetaElement, 'content'> | null, screen: { width: number; height: number }): void {
  if (!viewport || viewport.content.includes('interactive-widget') || Math.min(screen.width, screen.height) >= PHONE_SIDE) return
  viewport.content += ', interactive-widget=resizes-content'
}

/**
 * 컴퓨터가 잠자거나 꺼졌을 때 브라우저의 오류 쪽 대신 다시 잇는 쪽을 보인다 (public/offline-worker.js).
 * 홈 화면에 설치한 앱에는 새로 고침 단추가 없어, 오류 쪽에 갇히면 앱을 껐다 켜야 했다. 앱이 도는 컴퓨터에서는 쓰지 않는다
 */
export function watchOffline(host: string, workers: Pick<ServiceWorkerContainer, 'register'> | undefined): void {
  if (!workers || isLocalHost(host)) return
  void workers.register('/offline-worker.js').catch(() => undefined)
}

// ---------- 앱을 닫아도 오는 알림 (명세 194, 서버 phoneAlerts.ts) ----------

/** 안드로이드에서만 쓴다: 서버는 그곳의 알림 서버로만 보낸다 */
const canPush = (): boolean => typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent) && 'serviceWorker' in navigator && typeof PushManager !== 'undefined'

/** 브라우저에 등록하고 받는 주소를 서버에 준다. fresh = 서버에 없는 등록: 죽은 것일 수 있어 새로 한다 */
async function subscribe(fresh: boolean): Promise<PhoneAlertState> {
  const { pushManager } = await navigator.serviceWorker.ready
  const { key } = await phoneApi.alertKey()
  let sub = await pushManager.getSubscription()
  const used = sub?.options.applicationServerKey
  // 서버의 열쇠가 바뀌면 전의 등록으로는 오지 않는다
  if (sub && (fresh || !used || btoa(String.fromCharCode(...new Uint8Array(used))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key)) { await sub.unsubscribe(); sub = null }
  sub ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const { endpoint, keys } = sub.toJSON()
  return phoneApi.alertsOn({ endpoint: endpoint ?? '', keys: { p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' } })
}

/** 설정의 스위치. 켤 때는 허락을 묻는다(누른 때에만 물을 수 있다). 막혀 있으면 켜지 않고 꺼진 상태를 돌려준다 */
export async function switchPhoneAlerts(on: boolean): Promise<PhoneAlertState> {
  let st: PhoneAlertState
  if (!on) {
    st = await phoneApi.alertsOff()
    await navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => s?.unsubscribe()).catch(() => undefined)
  } else st = await askNotifyPermission() === 'granted' ? await subscribe(true) : { can: true, on: false }
  setPhoneAlertsOn(st.on)
  return st
}

/** 지금 상태. 쓸 수 없는 화면이면 null */
export async function phoneAlertsNow(): Promise<PhoneAlertState | null> {
  const st = canPush() ? await phoneApi.alerts() : null
  if (st?.can) return st
  setPhoneAlertsOn(undefined)
  return null
}

/** 폰에서 앱을 열었다: 떠 있던 알림을 거두고, 켜 두었으면 등록이 살아 있는지 보고 다시 등록한다 (서버는 그때까지 기다리던 것을 본 것으로 친다) */
export async function phoneOpened(): Promise<void> {
  const st = await phoneAlertsNow()
  if (!st) return
  const reg = await navigator.serviceWorker.getRegistration()
  for (const n of await reg?.getNotifications({ tag: 'phone-alert' }) ?? []) n.close()
  const wanted = st.on || !!phoneAlertsOn()
  setPhoneAlertsOn(wanted && notifyPermission() === 'granted' ? (await subscribe(!st.on)).on : wanted && st.on ? (await phoneApi.alertsOff()).on : false)
}

function watchPhoneAlerts(): void {
  if (!canPush()) { setPhoneAlertsOn(undefined); return }
  // 닿지 않으면 다음에 열 때 다시 한다
  const look = () => { if (document.visibilityState === 'visible') void phoneOpened().catch(() => undefined) }
  look()
  document.addEventListener('visibilitychange', look)
}

export function startPhone(): void {
  watchPhoneAlerts()
  fitKeyboard(document.querySelector<HTMLMetaElement>('meta[name="viewport"]'), window.screen)
  watchKeyboard()
  watchOffline(window.location.hostname, navigator.serviceWorker)
  watchNoticeTaps(navigator.serviceWorker)
}
