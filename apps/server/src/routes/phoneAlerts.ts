// 앱을 닫아도 폰에 오는 알림을 켜고 끄기 (명세 194, phoneAlerts.ts). 이어진 폰이 자기 것만 바꾼다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/phone'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { goodSub, PhoneAlerts } from '../phoneAlerts.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

/** 이어진 기기를 아는 문 (phoneUnlock.ts) */
export interface PhoneDoor { of(headers: FastifyRequest['headers']): { id: string } | undefined; has(id: string): boolean }

export function registerPhoneAlerts(app: FastifyInstance, ctx: RouteContext, door: PhoneDoor): void {
  const alerts = new PhoneAlerts({ configDir: ctx.opts.configDir, rows: () => ctx.agentChats?.list() ?? [], linked: (id) => door.has(id) })
  ctx.chatRow = (c) => alerts.changed(c)
  app.addHook('onReady', async () => alerts.start()) // 대화(registerAgentChats)는 이 뒤에 등록된다
  app.addHook('onClose', async () => alerts.close())
  const phoneOf = (headers: FastifyRequest['headers']) => door.of(headers)?.id
  const mine = (req: FastifyRequest): string => {
    const id = phoneOf(req.headers)
    if (!id || !fromScreen(req)) throw new WorkbenchError(403, t('이어진 폰의 설정 화면에서만 됩니다', 'This works only on the settings screen of a connected phone'))
    return id
  }
  const view = (id: string | undefined): C.PhoneAlertState => (id ? { can: true, ...alerts.view(id) } : { can: false, on: false })
  app.get('/api/phone/alerts', replies(C.PhoneAlertState), async (req): Promise<C.PhoneAlertState> => view(phoneOf(req.headers)))
  app.post('/api/phone/alerts/key', replies(C.PhoneAlertKey), async (req): Promise<C.PhoneAlertKey> => { mine(req); return { key: await alerts.key() } })
  app.put('/api/phone/alerts', replies(C.PhoneAlertState), async (req): Promise<C.PhoneAlertState> => {
    const id = mine(req), sub = parseBody(C.PhoneAlertSub, req.body)
    if (!goodSub(sub)) throw new WorkbenchError(400, t('이 브라우저의 알림 서버로는 보낼 수 없습니다. 안드로이드의 크롬이나 삼성 인터넷에서 켜 주세요', 'Cannot send to this browser\'s notification server. Turn it on in Chrome or Samsung Internet on Android'))
    await alerts.key()
    alerts.on(id, sub)
    return view(id)
  })
  app.delete('/api/phone/alerts', replies(C.PhoneAlertState), async (req): Promise<C.PhoneAlertState> => { const id = mine(req); alerts.off(id); return view(id) })
  app.post('/api/phone/alerts/test', replies(C.PhoneAlertState), async (req): Promise<C.PhoneAlertState> => { const id = mine(req); await alerts.test(id); return view(id) })
}
