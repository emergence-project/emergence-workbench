// 앱 개발 대화의 격리를 앱에서 켜기 (명세 134, 12/25 사용자 「격리 키는 거 앱에서 할 수 있어야하는거 아니야?」). 끄기는 앱에 두지 않는다: 컴퓨터의 `pnpm app:box off`.
// 켜기 전에는 앱이 열쇠를 요구하지 않아, 요청이 사용자의 화면에서 왔는지 다른 프로그램에서 왔는지 가를 수 없다. 그래서 요청한 쪽에 새 열쇠를 주지도, 그쪽이 정한 열쇠를 받지도 않는다.
// 새 열쇠는 다시 켜진 서버가 만들고, 이 컴퓨터의 브라우저를 한 번 쓰는 번호로 열어 잇는다 (scripts/open-app.sh). 폰은 이을 길이 컴퓨터의 QR뿐이라 폰에서는 켜지 못하게 한다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/appBox'
import { sandboxReady } from '../agentIsolation.js'
import { appBoxAsked, appBoxLate, appBoxOn, askAppBox, serviceServer, startAppBox } from '../appBox.js'
import { hasKey, viaTailnet } from '../appKey.js'
import { parseBody, replies } from '../contract.js'
import { DEVICE_KEY_HEADER } from '../deviceServer.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export function registerAppBox(app: FastifyInstance, ctx: RouteContext): void {
  const { opts } = ctx
  const platform = opts.appBox?.platform ?? process.platform
  const ready = opts.appBox?.ready ?? sandboxReady
  const start = opts.appBox?.start ?? startAppBox
  // 맞다는 답은 이 프로세스가 도는 동안 바뀌지 않는다: 한 번만 묻는다
  let service = false
  const isService = () => (service ||= (opts.appBox?.service ?? (() => serviceServer({ port: opts.port, configDir: opts.configDir })))())

  /** 켜지 못하는 이유. 없으면 켤 수 있다 */
  function blocked(req: FastifyRequest): string | undefined {
    if (platform !== 'darwin') return t('맥에서만 켤 수 있습니다', 'Available only on a Mac')
    if (opts.bundled) return t('설치 파일로 깐 앱에서는 켤 수 없습니다', 'Not available in the downloaded app')
    if (!opts.key || !opts.keyMode?.keep || !opts.appRepo?.steps.canRestart() || !isService()) return t('앱이 등록된 서비스로 돌 때만 켤 수 있습니다', 'Available only when the app runs as the registered service')
    const box = ready()
    if (!box.ready) return t(`이 컴퓨터가 격리를 띄우지 못합니다: ${box.why ?? ''}`, `This computer cannot start the isolation: ${box.why ?? ''}`)
    if (viaTailnet(req.headers.host) || req.headers['tailscale-user-login'] !== undefined) return t('앱이 도는 컴퓨터 앞에서 켜 주세요. 켜면 이 기기는 끊기고, 지문 · 앱 비밀번호 · 그 컴퓨터의 QR로 다시 잇습니다', 'Turn it on at the computer the app runs on. This device then disconnects, and a fingerprint, the app password or the QR code on that computer links it again')
    return undefined
  }
  function view(req: FastifyRequest): C.AppBoxView {
    const h = ctx.agentChats?.restartHolds() ?? { running: 0, background: 0 }
    const chats = h.running + h.background
    if (appBoxOn(platform)) return { state: 'on', chats }
    const why = blocked(req)
    if (why) return { state: 'cannot', why, chats }
    if (!appBoxAsked(opts.configDir)) return { state: 'off', chats }
    return { state: 'restarting', chats, ...(appBoxLate(opts.configDir) && { late: true }) }
  }

  app.get('/api/app-box', replies(C.AppBoxView), async (req): Promise<C.AppBoxView> => view(req))
  app.post('/api/app-box/on', replies(C.AppBoxView), async (req): Promise<C.AppBoxView> => {
    // 사용자가 화면에서만 켠다: 에이전트의 도구(x-rw-agent) · 다른 컴퓨터의 앱(기기 열쇠) · 화면이 아닌 프로그램(Origin 없음)은 거절한다
    if (req.headers['x-rw-agent'] !== undefined || req.headers[DEVICE_KEY_HEADER] !== undefined || !req.headers.origin) throw new WorkbenchError(403, t('격리는 사용자가 설정 화면에서 켭니다', 'The user turns on the isolation in Settings'))
    const { chrome } = parseBody(C.AppBoxOnBody, req.body)
    const now = view(req)
    if (now.state === 'on' || now.state === 'restarting') throw new WorkbenchError(409, t('격리가 이미 켜져 있습니다', 'The isolation is already on'))
    const repo = opts.appRepo
    if (now.state === 'cannot' || !opts.key || !repo) throw new WorkbenchError(409, now.why ?? t('켤 수 없습니다', 'Not available'))
    if (!hasKey(req.headers, opts.key, opts.port ?? 0)) throw new WorkbenchError(401, t('화면을 새로 고친 뒤 다시 해 보세요', 'Reload the screen and try again'))
    // 다시 시작이 일을 끊지 않게 서버가 거절한다. 화면이 아닌 쪽이 켜기를 불러도 일하는 동안에는 듣지 않는다
    if (now.chats > 0) throw new WorkbenchError(409, t(`대화 ${now.chats}개가 일하는 중입니다. 끝난 뒤에 켜 주세요`, `${now.chats} ${now.chats === 1 ? 'conversation is' : 'conversations are'} working. Turn it on after that`))
    const undo = askAppBox(opts.configDir)
    if (!undo) throw new WorkbenchError(409, t('격리가 이미 켜져 있습니다', 'The isolation is already on'))
    try {
      start(repo.root, opts.configDir, chrome, undo)
    } catch (e) {
      undo()
      throw new WorkbenchError(500, t(`격리를 켜지 못했습니다. 바뀐 것은 없습니다: ${(e as Error).message}`, `Could not turn on the isolation. Nothing was changed: ${(e as Error).message}`))
    }
    return view(req)
  })
}
