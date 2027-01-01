import { EVENTS_CUT, EVENTS_PING, EVENTS_PONG } from '@rw/core/contract/events'
import { linkPage, openWs } from './http'
import type { WorkbenchEvent } from './research'

const RETRY_MS = 1500
/** 화면이 보이는 동안 연결이 살아 있는지 묻는 간격 */
const PING_MS = 30_000
/** 물은 뒤 이만큼 답이 없으면 죽은 연결로 보고 새로 잇는다 */
const ANSWER_MS = 5_000
/** 붙는 데는 더 기다린다: 느린 길에서 붙기 전에 끊고 다시 붙기를 되풀이하지 않게 */
const CONNECT_MS = 15_000
/** 이만큼 이어지지 않으면 끊겼다고 알린다. 앱이 다시 켜지는 짧은 끊김은 알리지 않는다 */
const DOWN_MS = 4_000

let down = false
const watchers = new Set<() => void>()
const setDown = (v: boolean) => { if (down !== v) { down = v; for (const f of watchers) f() } }
/** 지금 서버와 끊겨 있는가. 폰의 머리줄(phone/PhoneBar.tsx)이 보인다 */
export const eventLink = {
  down: (): boolean => down,
  watch: (f: () => void): (() => void) => { watchers.add(f); return () => { watchers.delete(f) } },
}

/**
 * 파일 변경 알림을 받는다. 연결이 끊기면 다시 붙는다. 반환값을 부르면 그만 받는다.
 * 다시 붙었을 때(서버 재시작·잠자기 뒤) 끊긴 동안 바뀐 것은 알림이 없으므로 onReconnect로 한 번 다시 읽게 한다.
 *
 * 폰은 잠기거나 와이파이에서 LTE로 옮길 때 끊겼다는 알림(close) 없이 연결만 죽는 일이 있다 (12/29). 그러면 화면은 옛 내용에 머문다.
 * 그래서 화면으로 돌아올 때 · 네트워크가 돌아올 때 · 보이는 동안 30초마다 서버에 묻고, 답이 없으면 새로 잇는다.
 */
export function subscribeEvents(onEvent: (e: WorkbenchEvent) => void, onReconnect?: () => void): () => void {
  let ws: WebSocket | null = null
  let retry: number | undefined
  let waiting: number | undefined
  let telling: number | undefined
  // 한 번이라도 끊겼으면(처음 연결부터 실패한 것도: 서버가 다시 시작하는 중에 연 화면) 붙을 때 다시 읽는다
  let lost = false

  const drop = () => {
    window.clearTimeout(retry); window.clearTimeout(waiting)
    waiting = undefined
    const old = ws
    ws = null
    if (old) { old.onopen = old.onmessage = old.onclose = null; old.close() }
  }
  const tellLater = () => { telling ??= window.setTimeout(() => setDown(true), DOWN_MS) }
  const missed = () => { lost = true; drop(); tellLater() }
  const found = () => { window.clearTimeout(telling); telling = undefined; setDown(false) }
  const again = () => { missed(); connect() }
  const expect = (ms: number) => { waiting ??= window.setTimeout(again, ms) }
  const heard = () => { window.clearTimeout(waiting); waiting = undefined }
  const connect = () => {
    const s = openWs('/api/events')
    ws = s
    let opened = false
    s.onopen = () => { opened = true; heard(); found(); if (lost) onReconnect?.(); lost = false }
    s.onmessage = (m) => {
      heard()
      if (m.data === EVENTS_PONG) return
      try { onEvent(JSON.parse(String(m.data))) } catch { /* 무시 */ }
    }
    s.onclose = (e?: { code: number }) => {
      // 사용자가 이 기기의 연결을 끊었다: 보던 내용을 거두고 잠김 화면을 받는다
      if (e?.code === EVENTS_CUT) { window.location.reload(); return }
      // 붙지도 못했으면 잠든 사이 끊긴 기기일 수 있다: 서버가 열쇠를 거절하면 UnlinkedDialog가 알린다
      if (!opened) void linkPage().catch(() => undefined)
      missed()
      retry = window.setTimeout(connect, RETRY_MS)
    }
  }
  /** 살아 있는지 본다: 붙어 있으면 묻고, 다시 붙기를 기다리는 중이면 바로 붙는다 */
  const check = () => {
    if (document.visibilityState !== 'visible') return
    if (!ws) { again(); return }
    if (ws.readyState === WebSocket.OPEN) { ws.send(EVENTS_PING); expect(ANSWER_MS) } else expect(CONNECT_MS)
  }
  // 첫 연결은 끊겼다는 알림도 없이 붙는 중에 멈출 수 있다: 처음부터 센다
  tellLater()
  connect()
  const timer = window.setInterval(check, PING_MS)
  document.addEventListener('visibilitychange', check)
  window.addEventListener('pageshow', check)
  window.addEventListener('online', check)
  return () => {
    drop()
    found()
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', check)
    window.removeEventListener('pageshow', check)
    window.removeEventListener('online', check)
  }
}
