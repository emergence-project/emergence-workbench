// 대화가 앱 저장소의 PR을 닫고 댓글을 다는 길 (pr_close · pr_comment). 사용자가 그 대화의 카드에서 허락한 것만 한다 (prClose.ts · prComment.ts).
// 중앙 대화의 길은 agentCentral.ts에 있다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import { parseBody, replies } from '../contract.js'
import { ghClosePrs, type ClosePrs } from '../prClose.js'
import { ghCommentPrs, type CommentPrs } from '../prComment.js'
import type { RouteContext } from './context.js'

interface PrChats {
  closePrs?: ClosePrs
  commentPrs?: CommentPrs
  prClose(id: string, b: C.PrCloseBody): Promise<C.PrClosed>
  prComment(id: string, b: C.PrCommentBody): Promise<C.PrCommented>
}

export function registerPrActions(app: FastifyInstance, chats: PrChats, opts: RouteContext['opts']): void {
  // 예제 모드는 GitHub의 PR을 닫거나 댓글을 올리지 않는다
  const root = opts.sandbox ? undefined : opts.appRepo?.root
  chats.closePrs = root === undefined ? undefined : ghClosePrs(root)
  chats.commentPrs = root === undefined ? undefined : ghCommentPrs(root)
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/pr-close', replies(C.PrClosed), async (req): Promise<C.PrClosed> => chats.prClose(req.params.id, parseBody(C.PrCloseBody, req.body)))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/pr-comment', replies(C.PrCommented), async (req): Promise<C.PrCommented> => chats.prComment(req.params.id, parseBody(C.PrCommentBody, req.body)))
}
