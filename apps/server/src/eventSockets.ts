// 실시간 알림(/api/events)에 붙은 연결들 (app.ts에서 나눔, 2026-11-29 0½단계).
// 연결은 두 가지다: 브라우저 창이 연 것과, 다른 컴퓨터의 앱 서버가 대화 알림을 받으려고 늘 붙여 두는 것(routes/chatPlace.ts).
// 알림은 둘 다 받지만 「열린 창」으로는 앞의 것만 센다: 뒤의 것까지 세면 서버 컴퓨터에서는 「창 0개」가 되는 때가 없다.
// 1분마다 오는 기기 알림(/api/devices/beat)도 routes/settings.ts의 「쓰기 없이 5분」 판정에서 뺐다 (counted).
// 둘이 함께여야 다른 기기가 켜져 있는 서버가 쉴 때 저절로 다시 시작한다.
import { EVENTS_CUT, EVENTS_PING, EVENTS_PONG } from '@rw/core/contract/events'
import { DEVICE_KEY_HEADER } from './deviceServer.js'

export interface EventSocket { send(data: string): void; close?(code?: number): void; readyState: number; on?(event: 'message', hear: (data: unknown) => void): void }
const OPEN = 1

/** 다른 컴퓨터의 앱 서버가 붙인 연결인가: 기기 열쇠 머리가 붙어 있다 (브라우저는 웹소켓에 머리를 붙이지 못한다. 열쇠가 맞는지는 appKey.ts가 본다) */
export const fromOtherServer = (headers: Record<string, string | string[] | undefined>): boolean => headers[DEVICE_KEY_HEADER] !== undefined

export class EventSockets {
  private readonly all = new Map<EventSocket, { relay: boolean; phone?: string }>()
  /** phone: 폰마다의 열쇠로 연 연결이면 그 기기의 번호 (phoneKeys.ts) */
  add(socket: EventSocket, relay: boolean, phone?: string): void {
    this.all.set(socket, { relay, ...(phone && { phone }) })
    // 화면이 연결이 살아 있는지 물으면 답한다 (화면의 api/events.ts). 폰은 끊겼다는 알림 없이 연결만 죽는 일이 있다
    socket.on?.('message', (data) => { if (String(data) === EVENTS_PING && socket.readyState === OPEN) socket.send(EVENTS_PONG) })
  }
  delete(socket: EventSocket): void {
    const phone = this.all.get(socket)?.phone
    this.all.delete(socket)
    if (phone) this.left(phone)
  }
  /** 기기의 화면이 닫혔다: 그때가 「마지막 사용」이다 (phoneUnlock.ts가 건다) */
  left: (phone: string) => void = () => {}
  /** 연결을 끊은 기기의 것을 닫는다 */
  closePhone(id: string): void { for (const [s, k] of [...this.all]) if (k.phone === id) { this.all.delete(s); s.close?.(EVENTS_CUT) } }
  /** 지금 화면이 이어진 기기들 */
  phones(): ReadonlySet<string> { return new Set([...this.all].flatMap(([s, k]) => (k.phone && s.readyState === OPEN ? [k.phone] : []))) }
  /** 열려 있는 모든 연결에 보낸다 (다른 컴퓨터의 앱 서버도 받아 자기 창에 다시 알린다) */
  send(data: string): void { this.sendTo(data, false) }
  /** 다른 컴퓨터의 앱 서버에만 보내고, 보낸 수를 돌려준다 (터미널 읽기, terminalFar.ts) */
  sendRelays(data: string): number { return this.sendTo(data, true) }
  private sendTo(data: string, onlyRelays: boolean): number {
    let n = 0
    for (const [s, k] of [...this.all]) {
      if (s.readyState !== OPEN || (onlyRelays && !k.relay)) continue
      // 끊기는 중인 연결 하나가 던지면 나머지 연결과 알림을 부른 쪽까지 멈춘다: 그 연결만 뺀다 (안정성 검토 #20)
      try { s.send(data); n++ } catch { this.all.delete(s) }
    }
    return n
  }
  /** 열린 창의 수: 브라우저가 연 연결만 */
  windows(): number { let n = 0; for (const [s, k] of this.all) if (s.readyState === OPEN && !k.relay) n++; return n }
}
