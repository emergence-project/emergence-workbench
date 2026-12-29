// 설정 › 고급 › 「여러 기기로 쓰기」 (12/2): 켜짐 상태 읽기 · 바꾸기와 「전원에 연결되어 있으면 잠자지 않기」(12/29). 이 컴퓨터의 config.yaml에만 (multiDevice.ts)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/devices'
import { parseBody, replies } from '../contract.js'
import { readServerConfig } from '../deviceServer.js'
import { multiDeviceOf } from '../multiDevice.js'
import { serverName } from '../serverRelay.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

/** 지금 켜져 있는지 (서버 쪽에서 감출 것을 가를 때). phoneOn = 폰에서 보기가 켜져 있는가 */
export function multiDeviceNow(ctx: RouteContext, phoneOn: () => boolean): C.MultiDevice {
  // 예제 모드는 서버 · 기기 예제를 보이는 옛 설치처럼: 적은 값만 따른다 (화면 그림에서 켜고 끈다)
  const cfg = ctx.opts.sandbox ? null : readServerConfig([ctx.opts.backup?.dir, ctx.opts.personalDir])
  return multiDeviceOf({ saved: ctx.registry.multiDeviceSaved, newInstall: ctx.registry.newInstall, server: cfg ? serverName(cfg) : null, phone: !ctx.opts.sandbox && phoneOn() })
}

/** canStayAwake = 잠자지 않기 스위치가 듣는 앱인가 (실사용 맥, 예제 모드) */
export function registerMultiDevice(app: FastifyInstance, ctx: RouteContext, phoneOn: () => boolean, canStayAwake = false): void {
  const view = (): C.MultiDevice => { const m = multiDeviceNow(ctx, phoneOn); return { ...m, ...(m.on && canStayAwake && { awake: ctx.registry.keepAwake }) } }
  app.get('/api/multi-device', replies(C.MultiDevice), async (): Promise<C.MultiDevice> => view())
  app.put('/api/multi-device', replies(C.MultiDevice), async (req): Promise<C.MultiDevice> => {
    const { on, awake } = parseBody(C.MultiDeviceBody, req.body)
    const now = view()
    if (on === false && now.locked) throw new WorkbenchError(409, now.locked === 'server'
      ? t(`서버(${now.server})를 정해 두어 끌 수 없습니다. 대화와 기기 알림이 그 서버로 갑니다`, `A server (${now.server}) is set, so this cannot be turned off. Conversations and device check-ins go to that server`)
      : t('폰에서 보기가 켜져 있어 끌 수 없습니다. 폰에서 보기를 먼저 끄세요', 'On your phone is on, so this cannot be turned off. Turn that off first'))
    if (on !== undefined) ctx.registry.setMultiDevice(on)
    if (awake !== undefined) ctx.registry.setKeepAwake(awake)
    return view()
  })
}
