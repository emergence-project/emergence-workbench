// 앱 이력 읽기 (12/27): 앱 문서 › 앱 이력의 표와 도구 history_read가 이 답 하나를 읽는다. 적는 것은 앱 코드뿐이라 쓰는 길은 없다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/appHistory'
import { appActivity } from '../appActivity.js'
import { readActivity } from '../appActivityRead.js'
import { appHistory } from '../appHistory.js'
import { gitFixes, readErrors } from '../appHistoryRead.js'
import { machineName } from '../backup.js'
import { parseBody, replies } from '../contract.js'
import type { RouteContext } from './context.js'

export function registerAppHistory(app: FastifyInstance, ctx: RouteContext): void {
  // 이 앱의 이력을 쥐어 둔다: 한 프로세스에서 앱을 여럿 만드는 시험이 서로의 것을 읽지 않게
  const history = appHistory()!, activity = appActivity()!
  app.get('/api/app-history/activity', replies(C.ActivityReply), async (req): Promise<C.ActivityReply> =>
    readActivity(activity, { root: ctx.opts.appRepo?.root, chats: ctx.agentChats?.list() }, machineName(), parseBody(C.ActivityQuery, req.query)))
  app.get('/api/app-history/errors', replies(C.ErrorsReply), async (req): Promise<C.ErrorsReply> =>
    readErrors(history, await gitFixes(ctx.opts.appRepo?.root), machineName(), parseBody(C.ErrorsQuery, req.query)))
}
