import type { ErrorReply } from '@rw/core/contract/error'
import { UNLINKED_HEADER } from '@rw/core/contract/phone'
import { lang, onWindows, t } from '../i18n'
import { store } from '../store'
/** 서버 호출의 공통 도우미 (api/*.ts가 함께 쓴다) */

export class ConflictError extends Error {
  constructor(readonly currentHash: string) { super(t('다른 곳에서 파일이 바뀌었음', 'The file was changed elsewhere')) }
}

/** 앱 비밀번호가 없거나 틀려 서버가 하지 않은 것 (명세 140, 서버 appPassword.ts). 화면이 까닭으로 창을 고른다 */
export class PasswordError extends Error {
  constructor(readonly why: NonNullable<ErrorReply['password']>['why'], readonly until: string | undefined, message: string) { super(message) }
}

declare global {
  interface Window {
    /** 데스크톱 창이 넣는 값 (desktop/src-tauri/src/main.rs): 앱이 묶어 온 서버를 스스로 띄웠으면 true (내려받아 설치한 앱) */
    __rwStandalone?: boolean
  }
}

/** 이 화면을 연 컴퓨터가 서버가 도는 컴퓨터인지 (맥 앱의 창은 tauri.localhost) */
export const isLocalHost = (host: string) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|.+\.localhost)$/.test(host)

/**
 * 서버에 닿지 못할 때의 안내. 서버를 다시 띄우는 길은 연 방법마다 다르다 (12/22: 설치한 앱의 사용자에게도 pnpm start를 알렸다).
 * - 설치한 앱(__rwStandalone) · 윈도우: 앱이 제 서버를 띄우므로 앱을 다시 연다
 * - 폰 · 다른 기기: 앱이 켜진 컴퓨터에서 다시 연다
 * - 저장소에서 연 화면(개발): 명령을 알린다
 */
export function serverDownMessage({ standalone = false, windows = false, host = 'localhost' }: { standalone?: boolean; windows?: boolean; host?: string }): string {
  const what = t('앱 서버에 연결할 수 없습니다.', 'Cannot reach the app server.')
  const kept = t('적던 내용은 그대로 남아 있습니다.', 'What you were writing is kept.')
  const how = host && !isLocalHost(host) ? t('네트워크 연결을 확인하고, 그래도 안 되면 앱이 켜져 있던 컴퓨터에서 앱을 다시 열어 주세요.', 'Check your network connection. If that does not help, open the app again on the computer it runs on.')
    : standalone || windows ? t('앱을 종료했다가 다시 열어 주세요.', 'Quit the app and open it again.')
    : t('서버가 꺼져 있을 수 있습니다 — scripts/연구 작업대 열기.command를 실행하거나 터미널에서 pnpm start.', 'It may be stopped: run `pnpm start` in a terminal.')
  return `${what} ${how} ${kept}`
}

/** 이 화면의 앱 열쇠. 포트마다 따로인 저장소에 있어 같은 컴퓨터의 다른 포트로는 가지 않는다 (서버 appKey.ts) */
export const KEY_ITEM = 'rw-key'
const pageKey = (): string => store.get(KEY_ITEM, '')

let lost = false
const lostWatchers = new Set<() => void>()
function setLost(v: boolean) {
  if (lost === v) return
  lost = v
  for (const f of lostWatchers) f()
}
/** 서버가 이 창의 앱 열쇠를 받지 않는가. 여러 요청이 함께 거절돼도 한 번만 바뀐다. 화면은 UnlinkedDialog.tsx가 한 곳에서 보인다 */
export const appLink = {
  lost: (): boolean => lost,
  watch: (f: () => void): (() => void) => { lostWatchers.add(f); return () => { lostWatchers.delete(f) } },
}

/** 이 창을 다시 잇는 법. commands는 앱 폴더에서 돌리는 명령이고, 이 컴퓨터에서 저장소의 앱을 연 창에만 있다 */
export interface RelinkHow { text: string; commands: string[] }
/** standalone: 데스크톱 창이 넣는 __rwStandalone (true = 설치한 앱, false = 맥 서비스를 여는 앱 창, 없음 = 브라우저) */
export function relinkHow({ standalone, windows = false, chrome = false, host = 'localhost' }: { standalone?: boolean; windows?: boolean; chrome?: boolean; host?: string }): RelinkHow {
  const here = isLocalHost(host)
  if (standalone || (here ? windows : standalone !== undefined)) return { text: t('앱을 종료했다가 다시 여세요. 종료하기 전에 적던 글을 복사해 두세요.', 'Quit the app and open it again. Copy what you were writing before you quit.'), commands: [] }
  if (!here) return { text: t('적던 글을 복사해 두고 이 화면을 새로 고치면 지문이나 앱 비밀번호로 열 수 있습니다. 앱이 도는 컴퓨터의 설정 › 여러 기기로 쓰기의 「폰에서 보기」에서 QR을 찍고 이 화면으로 돌아와도 연결됩니다.', 'Copy what you were writing and reload this screen to open it with your fingerprint or the app password. Or scan the QR code in Settings › Use on several devices › On your phone on the computer the app runs on, then come back to this screen.'), commands: [] }
  if (standalone === false) return {
    text: t('적던 글을 복사해 두고, 앱을 종료한(⌘Q) 뒤 다시 여세요. 다시 열어도 연결되지 않으면 옛 앱입니다. 터미널을 열고 앱 폴더에서 첫째 명령으로 앱을 새로 만들거나, 둘째 명령으로 크롬에서 여세요.', 'Copy what you were writing, quit the app (⌘Q) and open it again. If it still does not connect, the app is an old one. Open a terminal in the app folder and rebuild the app with the first command, or open it in Chrome with the second.'),
    commands: ['pnpm desktop:build', 'pnpm app:open:chrome'],
  }
  return {
    text: chrome ? t('터미널을 열고 앱 폴더에서 이 명령을 실행하세요. 크롬에 새 창이 열리고 이 창도 연결됩니다.', 'Open a terminal and run this command in the app folder. A new window opens in Chrome, and this window reconnects too.')
      : t('터미널을 열고 앱 폴더에서 이 명령을 실행하세요. 기본 브라우저에 새 창이 열립니다. 지금 브라우저가 기본 브라우저이면 이 창도 연결됩니다.', 'Open a terminal and run this command in the app folder. A new window opens in the default browser. If this is the default browser, this window reconnects too.'),
    commands: [chrome ? 'pnpm app:open:chrome' : 'pnpm app:open'],
  }
}

/** 크롬인가 (같은 엔진을 쓰는 엣지 · 오페라는 아니다) */
export const isChrome = (): boolean => /\bChrome\//.test(navigator.userAgent) && !/\b(Edg|OPR)\//.test(navigator.userAgent)
export const relinkHere = (): RelinkHow => relinkHow({ standalone: window.__rwStandalone, windows: onWindows, chrome: isChrome(), host: window.location.hostname })

/**
 * 맥 앱 창이 다시 열어도 이어지지 않을 수 있는가. 열쇠를 건네지 못하는 옛 창(12/22 전)은 스스로 알리지 않는다.
 * 새 창은 열쇠를 건네며 열리고 그때 서버가 표시를 남긴다(appKey.ts linkPage). 표시가 있으면 false, 없으면 옛 창이거나 아직 모르는 창이라 true. 맥 앱 창이 아니면 null
 */
export function windowMayStayOut(standalone: boolean | undefined): boolean | null {
  return standalone === false ? !store.get('rw-window-key', false) : null
}

/** 화면을 열 때, 그리고 다시 이을 때 열쇠를 받아 둔다. false = 서버가 열쇠를 요구하는데 이 브라우저에는 없다 */
export async function linkPage(): Promise<boolean> {
  const r = await req('/api/app-key/page', { method: 'POST' })
  if (r.status === 401) return false
  const body: unknown = r.ok ? await r.json().catch(() => null) : null
  if (body && typeof body === 'object' && 'key' in body && typeof body.key === 'string') store.set(KEY_ITEM, body.key)
  if (r.ok) setLost(false)
  return true
}

/** 이 서버의 웹소켓. 머리를 붙이지 못하므로 열쇠를 프로토콜 이름에 싣는다 */
export function openWs(path: string): WebSocket {
  const key = pageKey()
  return new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`, key ? [`rw-key.${key}`] : [])
}

/**
 * fetch가 응답조차 못 받으면(서버가 꺼짐) 브라우저는 "Failed to fetch"만 알려 준다.
 * 무엇을 하면 되는지 알 수 있는 말로 바꾼다.
 */
export async function req(input: string, init?: RequestInit): Promise<Response> {
  try {
    // The server answers messages in the screen language
    const headers = new Headers(init?.headers)
    headers.set('x-rw-lang', lang)
    const key = input.startsWith('/') ? pageKey() : ''
    if (key) headers.set('x-rw-key', key)
    const res = await fetch(input, { ...init, headers })
    // 보낸 뒤에 새 열쇠를 받았으면 늦게 온 옛 거절이다: 다시 끊긴 것으로 보지 않는다
    if (res.status === 401 && res.headers.has(UNLINKED_HEADER) && key === (input.startsWith('/') ? pageKey() : '')) setLost(true)
    return res
  } catch {
    throw new Error(serverDownMessage(typeof window === 'undefined' ? {} : { standalone: window.__rwStandalone, windows: onWindows, host: window.location.hostname }))
  }
}

/**
 * 응답 몸을 읽는다. 실패한 응답은 서버가 적은 까닭으로 던진다.
 * 성공한 응답인데 몸을 읽지 못하면(받는 중에 서버가 다시 시작하거나 연결이 끊김) 빈 값을 돌려주지 않고 던진다:
 * 빈 값은 화면이 없는 칸을 읽다가 죽게 한다 (11/21).
 */
export async function json<T>(res: Response): Promise<T> {
  const body: unknown = await res.json().catch(() => undefined)
  const got = typeof body === 'object' && body !== null ? body as Partial<ErrorReply> : {}
  if (res.status === 409 && got.currentHash !== undefined) throw new ConflictError(got.currentHash)
  if (!res.ok && got.password) throw new PasswordError(got.password.why, got.password.until, got.error ?? '')
  if (!res.ok) throw new Error(got.error ?? t(`요청 실패 (${res.status})`, `Request failed (${res.status})`))
  if (body === undefined) throw new Error(t('서버의 답을 끝까지 받지 못했습니다. 다시 해 보세요.', 'The server\'s answer did not arrive in full. Try again.'))
  return body as T
}

export const enc = encodeURIComponent

/** x-rw-screen = 화면에서 사용자가 한 일 (서버 routes/claudeAccounts.ts byUser). 증거가 아니라, 앱의 에이전트 도구와 가르는 표시다 */
export const BY_USER = { 'x-rw-screen': '1' }
export const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json', ...BY_USER },
  body: JSON.stringify(body),
})
