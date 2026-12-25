import { lang, onWindows, t } from '../i18n'
import { store } from '../store'
/** 서버 호출의 공통 도우미 (api/*.ts가 함께 쓴다) */

export class ConflictError extends Error {
  constructor(readonly currentHash: string) { super(t('다른 곳에서 파일이 바뀌었음', 'The file was changed elsewhere')) }
}

declare global {
  interface Window {
    /** 데스크톱 창이 넣는 값 (desktop/src-tauri/src/main.rs): 앱이 묶어 온 서버를 스스로 띄웠으면 true (내려받아 설치한 앱) */
    __rwStandalone?: boolean
  }
}

/** 이 화면을 연 컴퓨터가 서버가 도는 컴퓨터인지 (맥 앱의 창은 tauri.localhost) */
const isLocalHost = (host: string) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|.+\.localhost)$/.test(host)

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
const KEY_ITEM = 'rw-key'
const pageKey = (): string => store.get(KEY_ITEM, '')

/** 화면을 열 때 열쇠를 받아 둔다. false = 서버가 열쇠를 요구하는데 이 브라우저에는 없다 */
export async function linkPage(): Promise<boolean> {
  const r = await req('/api/app-key/page', { method: 'POST' })
  if (r.status === 401) return false
  const body: unknown = r.ok ? await r.json().catch(() => null) : null
  if (body && typeof body === 'object' && 'key' in body && typeof body.key === 'string') store.set(KEY_ITEM, body.key)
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
    return await fetch(input, { ...init, headers })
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
  const got = typeof body === 'object' && body !== null ? body as { currentHash?: string; error?: string } : {}
  if (res.status === 409 && got.currentHash !== undefined) throw new ConflictError(got.currentHash)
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
