/**
 * 실시간 알림(/api/events)의 연결 하나를 이어 두고, 끊겼는지 화면에 알린다.
 * 폰이 잠들거나 네트워크를 옮기면 연결이 소리 없이 죽는다: 브라우저가 onclose를 부르지 않아 다시 붙지 않고 옛 내용이 남았다 (12/29).
 * 그래서 손가락으로 쓰는 기기는 오래 떠났다 돌아올 때와 네트워크가 바뀔 때 연결을 버리고 새로 붙는다(watchDevice).
 */
/** 끊긴 뒤 다시 붙기까지 */
export const RETRY_MS = 1500
/** 붙는 시도 하나를 기다리는 한도: 죽은 네트워크에서는 실패도 오지 않는다 */
export const OPEN_MS = 10_000
/** 이만큼 이어지지 않으면 끊겼다고 알린다. 앱이 다시 켜지는 짧은 끊김은 알리지 않는다 */
export const DOWN_MS = 4000
/** 이만큼 떠났다 돌아오면 연결을 믿지 않는다 */
export const AWAY_MS = 10_000

let down = false
const watchers = new Set<() => void>()
function setDown(v: boolean) {
  if (down === v) return
  down = v
  for (const f of watchers) f()
}
/** 지금 서버와 끊겨 있는가. 폰의 머리줄(phone/PhoneBar.tsx)이 보인다 */
export const eventLink = {
  down: (): boolean => down,
  watch: (f: () => void): (() => void) => { watchers.add(f); return () => { watchers.delete(f) } },
}

/** onAgain은 끊겼다 다시 붙을 때마다 부른다: 끊긴 동안 바뀐 것은 알림이 없으므로 한 번 다시 읽는다 */
export function keepLink(open: () => WebSocket, onData: (data: string) => void, onAgain?: () => void): { renew(): void; close(): void } {
  let ws: WebSocket | null = null
  let retry: ReturnType<typeof setTimeout> | undefined, limit: ReturnType<typeof setTimeout> | undefined, tell: ReturnType<typeof setTimeout> | undefined
  // 한 번이라도 끊겼으면(처음 연결부터 실패한 것도: 서버가 다시 시작하는 중에 연 화면) 붙을 때 다시 읽는다
  let lost = false
  /** 지금 연결을 버린다. 죽은 연결은 close()에도 onclose가 늦게 오므로 먼저 귀를 뗀다 */
  const drop = () => {
    clearTimeout(retry); clearTimeout(limit)
    if (!ws) return
    ws.onopen = ws.onmessage = ws.onclose = null
    ws.close()
    ws = null
  }
  const missed = () => {
    drop()
    lost = true
    tell ??= setTimeout(() => setDown(true), DOWN_MS)
  }
  const again = () => { missed(); retry = setTimeout(connect, RETRY_MS) }
  const connect = () => {
    ws = open()
    limit = setTimeout(again, OPEN_MS)
    ws.onopen = () => {
      clearTimeout(limit); clearTimeout(tell); tell = undefined
      setDown(false)
      if (lost) onAgain?.()
      lost = false
    }
    ws.onmessage = (m) => onData(String(m.data))
    ws.onclose = again
  }
  connect()
  return {
    renew: () => { missed(); connect() },
    close: () => { drop(); clearTimeout(tell); tell = undefined; setDown(false) },
  }
}

/** 오래 떠났다 돌아올 때와 네트워크가 끊기거나 이어질 때 renew를 부른다. 돌려주는 함수를 부르면 멈춘다 */
export function watchDevice(renew: () => void, win: EventTarget = window, doc: EventTarget & { visibilityState: string } = document): () => void {
  let left: number | undefined
  const seen = () => {
    if (doc.visibilityState === 'hidden') { left ??= Date.now(); return }
    const away = left === undefined ? 0 : Date.now() - left
    left = undefined
    if (away >= AWAY_MS) renew()
  }
  doc.addEventListener('visibilitychange', seen)
  win.addEventListener('online', renew); win.addEventListener('offline', renew)
  return () => {
    doc.removeEventListener('visibilitychange', seen)
    win.removeEventListener('online', renew); win.removeEventListener('offline', renew)
  }
}
