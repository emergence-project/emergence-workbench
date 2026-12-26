// 앱 비밀번호를 묻는 일의 표와 그 문 (명세 140 D1). 묻는 일은 이 표 하나로 정한다.
// 문은 라우트보다 먼저 서고, 라우트에 있던 확인(사용자의 화면인가 등)은 그대로 뒤에 남는다.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import type { AppPassword } from './appPassword.js'
import { t } from './i18n.js'
import { fromScreen } from './routes/claudeAccounts.js'
import { WorkbenchError } from './workbench.js'

/** 에이전트에게 알리는 설정 화면 */
export const ACCOUNTS_PAGE = '#/settings/agents/accounts'

type Body = Record<string, unknown>
const isBody = (v: unknown): v is Body => typeof v === 'object' && v !== null && !Array.isArray(v) && !Buffer.isBuffer(v)

interface Guarded {
  /** 요청에 따라 묻는 일 (없으면 늘). 몸에서 비밀번호는 이미 뺐다 */
  when?: (body: Body) => boolean
}

/** 앱 비밀번호를 묻는 일. 로그인 · 키 · 돈이 드는 계정을 바꾸는 라우트를 더하면 여기에 적는다 */
export const PASSWORD_ROUTES: Readonly<Record<string, Guarded>> = {
  'PUT /api/settings/ai-key': {},
  'DELETE /api/settings/ai-key/:provider': {},
  // 쓴 만큼 돈을 내는 키를 고를 때만. 요금제 안에서 답하는 것(ChatGPT · 이 컴퓨터의 Claude)으로 바꾸는 데는 묻지 않는다
  'PUT /api/settings/ai-key/use': { when: (b) => b.provider === 'claude' || b.provider === 'gemini' },
}

/** 요청 몸에서 비밀번호를 꺼내고 지운다: 라우트 · 넘기는 요청 · 오류 글이 비밀번호를 보지 못한다 */
function takePassword(req: FastifyRequest): string | undefined {
  const b = req.body
  if (!isBody(b) || !(PASSWORD_FIELD in b)) return undefined
  const v = b[PASSWORD_FIELD]
  delete b[PASSWORD_FIELD]
  return typeof v === 'string' ? v : undefined
}

export function guardWithPassword(app: FastifyInstance, password: AppPassword): void {
  app.addHook('preHandler', async (req) => {
    const given = takePassword(req)
    const rule = PASSWORD_ROUTES[`${req.method} ${req.routeOptions.url ?? ''}`]
    if (!rule || (rule.when && !rule.when(isBody(req.body) ? req.body : {}))) return
    if (!fromScreen(req)) throw new WorkbenchError(403, t(`로그인 · 키 · 돈이 드는 계정은 사용자가 설정 화면에서 앱 비밀번호를 넣어 바꿉니다: ${ACCOUNTS_PAGE} 사용자에게 이 링크를 알리고, 이 일만 남긴 채 나머지 일을 계속하세요`, `The user changes sign-ins, keys and accounts that cost money on the settings screen, with the app password: ${ACCOUNTS_PAGE} Give the user this link, leave only this step, and continue with the rest`))
    await password.check(given)
  })
}
