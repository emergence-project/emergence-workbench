// 앱 이력 읽기 (12/27): 앱 문서 › 앱 이력의 표와 도구 history_read가 이 답 하나를 읽는다. 적는 것은 앱 코드뿐이다: 쓰는 길은 화면이 제가 그리다 낸 오류를 알리는 것 하나이고, 에이전트는 부르지 못한다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/appHistory'
import { appActivity } from '../appActivity.js'
import { readActivity } from '../appActivityRead.js'
import { appHistory } from '../appHistory.js'
import { gitFixes, readErrors } from '../appHistoryRead.js'
import { machineName } from '../backup.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

export function registerAppHistory(app: FastifyInstance, ctx: RouteContext): void {
  // 이 앱의 이력을 쥐어 둔다: 한 프로세스에서 앱을 여럿 만드는 시험이 서로의 것을 읽지 않게
  const history = appHistory()!, activity = appActivity()!
  app.get('/api/app-history/activity', replies(C.ActivityReply), async (req): Promise<C.ActivityReply> =>
    readActivity(activity, { root: ctx.opts.appRepo?.root, chats: ctx.agentChats?.list() }, machineName(), parseBody(C.ActivityQuery, req.query)))
  app.get('/api/app-history/errors', replies(C.ErrorsReply), async (req): Promise<C.ErrorsReply> =>
    readErrors(history, await gitFixes(ctx.opts.appRepo?.root), machineName(), parseBody(C.ErrorsQuery, req.query)))
  app.post('/api/app-history/screen', replies(C.ScreenErrorReply), async (req): Promise<C.ScreenErrorReply> => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('화면의 오류는 화면만 적습니다', 'Only the screen records its own errors'))
    const { message, stack, at } = parseBody(C.ScreenErrorBody, req.body), title = at ? `${at}: ${message}` : message
    history.error({ kind: 'screen', title, text: stack ? `${title}\n${stack}` : title })
    return { ok: true }
  })
}
