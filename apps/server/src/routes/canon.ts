// 정본으로 옮기기의 길 (명세 156 PR 3): 노트 하나를 옮기기, 여럿 고르는 창이 읽는 본문의 해시, 후보 카드(열기 · 목록 · 답).
// 옮기기와 답은 사용자만 한다. 여러 노트는 화면이 노트마다 같은 길을 부른다: 하나가 막혀도 나머지는 옮긴다.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { ChatOne } from '@rw/core/contract/agentChats'
import * as C from '@rw/core/contract/canon'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import { writeStatusFor } from '../agentStatus.js'
import { canonBodies, toCanon } from '../canon.js'
import { parseBody, replies } from '../contract.js'
import { linkSource } from '../leanSource.js'
import { t } from '../i18n.js'
import { readTopics } from '../topics.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

const userOnly = (req: FastifyRequest) => {
  if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('정본으로 옮기기는 사용자만 합니다. 에이전트는 canon_propose로 후보를 냅니다', 'Only the user moves a note to the canon. Propose it with canon_propose'))
}

export function registerCanon(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'registry' | 'wbOf' | 'broadcast' | 'conceptIndex'>): void {
  const { registry, wbOf, broadcast } = ctx
  // 옮기며 「확인함」을 적으므로 기댄 글의 해시도 함께 적는다 (명세 156 C30). 링크를 개념노트 색인으로 푼다
  const { marks } = linkSource(ctx)
  const changed = async (rid: string): Promise<void> => {
    broadcast({ type: 'research', research: rid })
    try { await writeStatusFor(registry, rid) } catch (e) { app.log.error(e, '정본으로 옮긴 뒤 STATUS 갱신 실패') }
  }
  app.get<{ Params: { rid: string }; Querystring: { file?: string | string[] } }>('/api/researches/:rid/canon/bodies', replies(C.CanonBodies), async (req): Promise<C.CanonBodies> => canonBodies(wbOf(req.params.rid), [req.query.file ?? []].flat()))
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/canon/cards', replies(C.CanonCards), async (req): Promise<C.CanonCards> => chats.canonCards(req.params.rid, wbOf(req.params.rid)))
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/canon', replies(C.CanonMoved), async (req): Promise<C.CanonMoved> => {
    userOnly(req)
    const { rid } = req.params, b = parseBody(C.CanonMoveBody, req.body), wb = wbOf(rid)
    await ctx.conceptIndex()?.ready()
    const { from, moved } = toCanon(wb, rid, b, (file) => marks(rid, file))
    chats.canonDone(rid, from, readTopics(wb).find((x) => x.id === b.topic)?.title ?? b.topic)
    await changed(rid)
    return moved
  })
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/canon', replies(C.CanonAsked), async (req): Promise<C.CanonAsked> => chats.canonAsk(req.params.id, parseBody(C.CanonAskBody, req.body), registry))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/canon-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    userOnly(req)
    const b = parseBody(C.CanonAnswerBody, req.body)
    if (b.answer === 'move') await ctx.conceptIndex()?.ready()
    const chat = chats.canonAnswer(req.params.id, b, registry, marks)
    if (b.answer === 'move') await changed(chat.rid)
    return { chat }
  })
}
