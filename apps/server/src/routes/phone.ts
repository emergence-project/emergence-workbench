// 폰에서 보기: Tailscale로 이 맥의 앱을 내 기기에서 연다 (설정 화면, phone.ts)
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/phone'
import { replies } from '../contract.js'
import { OPEN_PATH } from '../appKey.js'
import type { Phone } from '../phone.js'

/** 이 서버가 받는 포트 (tailscale serve가 전해 줄 곳) */
const portOf = (req: FastifyRequest) => req.socket.localPort ?? Number(process.env.RW_PORT ?? 5174)

/**
 * openOnce: 열쇠가 있는 서버(appKey.ts)면 폰이 처음 열 주소에 한 번 쓰는 표를 붙인다(QR · 복사).
 * 폰은 그 주소로 한 번 들어와 쿠키를 받고, 그 뒤로는 표 없는 주소로 열린다
 */
export function registerPhone(app: FastifyInstance, phone: Phone, remember: (s: C.PhoneStatus) => void, openOnce?: () => string): void {
  const keep = (s: C.PhoneStatus): C.PhoneStatus => {
    remember(s)
    return openOnce && s.on && s.url ? { ...s, openUrl: `${s.url.replace(/\/$/, '')}${OPEN_PATH}?t=${openOnce()}` } : s
  }
  app.get('/api/phone', replies(C.PhoneStatus), async (req): Promise<C.PhoneStatus> => keep(await phone.status(portOf(req))))
  app.post('/api/phone/on', replies(C.PhoneStatus), async (req): Promise<C.PhoneStatus> => keep(await phone.on(portOf(req))))
  app.post('/api/phone/off', replies(C.PhoneStatus), async (req): Promise<C.PhoneStatus> => keep(await phone.off(portOf(req))))
}
