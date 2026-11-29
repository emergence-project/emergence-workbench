// 실시간 알림(/api/events)에 붙은 연결들 (app.ts에서 나눔, 2026-11-29 0½단계).
// 연결은 두 가지다: 브라우저 창이 연 것과, 다른 컴퓨터의 앱 서버가 대화 알림을 받으려고 늘 붙여 두는 것(routes/chatPlace.ts).
// 알림은 둘 다 받지만 「열린 창」으로는 앞의 것만 센다: 뒤의 것까지 세면 서버 컴퓨터에서는 「창 0개」가 되는 때가 없다.
// 이것만으로 서버가 저절로 다시 시작하지는 않는다: 1분마다 오는 기기 알림(/api/devices/beat)이 routes/settings.ts의
// 「쓰기 없이 5분」 판정을 새로 고친다. 그 판정에서 기기 알림을 빼는 일은 다시 시작 상한과 함께 한다 (0½단계 2부).
import { DEVICE_KEY_HEADER } from './deviceServer.js'

export interface EventSocket { send(data: string): void; readyState: number }
const OPEN = 1

/** 다른 컴퓨터의 앱 서버가 붙인 연결인가: 기기 열쇠 머리가 붙어 있다 (브라우저는 웹소켓에 머리를 붙이지 못한다. 열쇠가 맞는지는 appKey.ts가 본다) */
export const fromOtherServer = (headers: Record<string, string | string[] | undefined>): boolean => headers[DEVICE_KEY_HEADER] !== undefined

export class EventSockets {
  private readonly all = new Map<EventSocket, { relay: boolean }>()
  add(socket: EventSocket, relay: boolean): void { this.all.set(socket, { relay }) }
  delete(socket: EventSocket): void { this.all.delete(socket) }
  /** 열려 있는 모든 연결에 보낸다 (다른 컴퓨터의 앱 서버도 받아 자기 창에 다시 알린다) */
  send(data: string): void { for (const s of this.all.keys()) if (s.readyState === OPEN) s.send(data) }
  /** 열린 창의 수: 브라우저가 연 연결만 */
  windows(): number { let n = 0; for (const [s, k] of this.all) if (s.readyState === OPEN && !k.relay) n++; return n }
}
