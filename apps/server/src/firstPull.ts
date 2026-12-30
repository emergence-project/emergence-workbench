import type { FastifyInstance } from 'fastify'
import { DEVICE_KEY_HEADER } from './deviceServer.js'

type Pull = () => Promise<{ ok: boolean; error?: string }>

/**
 * 켤 때 받기를 미룬 앱에서(명세 141) 기기 열쇠를 단 요청은 첫 받기가 끝날 때까지 기다린다.
 * 기기 열쇠는 개인 저장소의 _settings/server.yaml에 있다(deviceServer.ts). 기다리지 않으면 다른 컴퓨터가 바꾼 뒤의 옛 열쇠가 다시 켠 직후에 통한다.
 * 전에는 받은 뒤에야 앱이 열렸으므로, 다른 컴퓨터가 보기에는 전과 같다. 받지 못해도 전처럼 있는 사본으로 답한다.
 * 이 기다림은 열쇠를 보는 문(appKey.ts)보다 먼저 건다. 돌려주는 것은 끝을 알리게 감싼 받기다
 */
export function holdDevicesUntil(app: FastifyInstance, pull: Pull): Pull {
  let done = false
  let open: () => void = () => undefined
  const first = new Promise<void>((r) => { open = r })
  app.addHook('onRequest', async (req) => { if (!done && req.headers[DEVICE_KEY_HEADER] !== undefined) await first })
  return () => pull().finally(() => { done = true; open() })
}
