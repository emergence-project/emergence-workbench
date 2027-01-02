// 폰과 다른 기기에서 연 화면이 처음에 한 번 하는 일 (12/29): 자판이 올라올 때의 화면 높이와, 서버에 닿지 않을 때의 쪽
import { isLocalHost } from './api/http'
import { watchNoticeTaps } from './osNotify'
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

export function startPhone(): void {
  fitKeyboard(document.querySelector<HTMLMetaElement>('meta[name="viewport"]'), window.screen)
  watchKeyboard()
  watchOffline(window.location.hostname, navigator.serviceWorker)
  watchNoticeTaps(navigator.serviceWorker)
}
