// 앱 비밀번호 (명세 140): 정하기 · 바꾸기 · 잊었을 때. 처음 정하기와 잊었을 때는 앱이 도는 컴퓨터의 화면에서만 한다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/appPassword'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { paidUnsure } from '../agentAccounts.js'
import { readAiKeys, removeAiKey } from '../aiKey.js'
import type { AppPassword } from '../appPassword.js'
import { guardWithPassword } from '../appPasswordGuard.js'
import type { ClaudeAccounts } from '../claudeAccounts.js'
import { parseBody, replies } from '../contract.js'
import { sameComputer } from '../hostGuard.js'
import { t } from '../i18n.js'
import { fromDevice } from '../serverRelay.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

const KEY_NAMES = { claude: 'Claude', gemini: 'Gemini' } as const

/** 앱에 더한 Claude · Codex 계정도 잊었을 때 지운다. 기기 기본 로그인은 각 도구의 것이라 두고, 대화는 그 로그인으로 넘어간다 (명세 140 D4) */
export function keepAccounts(password: AppPassword, accounts: ClaudeAccounts, removed: () => void): void {
  const added = () => accounts.state().accounts.filter((a) => a.id !== DEFAULT_ACCOUNT)
  password.keeps(accounts.kind, {
    names: () => added().map((a) => (a.type === 'console' ? t('콘솔', 'Console') : a.plan ?? a.name)),
    next: () => {
      try { const why = accounts.paid(DEFAULT_ACCOUNT, Infinity); return why === undefined ? undefined : paidUnsure(why) ? 'unknown' : 'paid' } catch { return 'unknown' }
    },
    wipe: () => { try { for (const a of added()) accounts.remove(a.id) } finally { removed() } },
  })
}

export function registerAppPassword(app: FastifyInstance, ctx: Pick<RouteContext, 'password' | 'registry' | 'opts'>): void {
  const { password, registry } = ctx
  guardWithPassword(app, password, fromDevice(ctx.opts))
  const here = (req: FastifyRequest): boolean => fromScreen(req) && sameComputer({ headers: req.headers, remoteAddress: req.socket.remoteAddress })
  const hereOnly = (req: FastifyRequest): void => {
    if (!here(req)) throw new WorkbenchError(403, t('앱 비밀번호를 새로 정하는 일은 앱이 도는 컴퓨터의 화면에서만 합니다', 'A new app password can be set only on the screen of the computer the app runs on'))
  }
  const view = (req: FastifyRequest): C.AppPasswordView => ({ ...password.view(), here: here(req) })

  const keyKinds = () => (['claude', 'gemini'] as const).filter((p) => readAiKeys(registry.configDir).keys[p])
  password.keeps('key', { names: () => keyKinds().map((p) => KEY_NAMES[p]), wipe: () => { for (const p of keyKinds()) removeAiKey(registry.configDir, p) } })

  app.get('/api/app-password', replies(C.AppPasswordView), async (req): Promise<C.AppPasswordView> => view(req))
  app.post('/api/app-password', replies(C.AppPasswordView), async (req): Promise<C.AppPasswordView> => {
    hereOnly(req)
    await password.set(parseBody(C.AppPasswordSetBody, req.body).password)
    return view(req)
  })
  app.put('/api/app-password', replies(C.AppPasswordView), async (req): Promise<C.AppPasswordView> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('앱 비밀번호는 사용자가 설정 화면에서만 바꿉니다', 'Only the user changes the app password, on the settings screen'))
    const b = parseBody(C.AppPasswordChangeBody, req.body)
    await password.change(b.old, b.password)
    return view(req)
  })
  /** 서버의 라우트가 없는 일(터미널에 로그인 명령 넣기)을 화면이 하기 전에: 비밀번호는 표의 문(appPasswordGuard.ts)이 이미 확인했다 */
  app.post('/api/app-password/check', replies(C.AppPasswordView), async (req): Promise<C.AppPasswordView> => view(req))
  /** 잊었을 때 지울 것 */
  app.get('/api/app-password/saved', replies(C.SavedLogins), async (): Promise<C.SavedLogins> => ({ items: await password.saved() }))
  /** 잊었을 때: 저장한 로그인과 키를 지우고 처음 정하기로 돌아간다. 각 도구의 기기 기본 로그인과 연구 파일은 그대로다 */
  app.post('/api/app-password/forget', replies(C.AppPasswordView), async (req): Promise<C.AppPasswordView> => {
    hereOnly(req)
    await password.forget()
    return view(req)
  })
}
