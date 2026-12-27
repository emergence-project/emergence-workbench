/**
 * 받기 카드 「피드백으로 받을까요?」 (12/27 피드백 「검수 대화 › 받기」): 검수 대화가 feedback_accept로 연다. 사용자만 답한다.
 * 서버는 apps/server/src/agentAcceptCard.ts와 plugins/proposals/routes.ts, 화면은 apps/web/src/AgentAcceptCard.tsx
 */
import { z } from 'zod'

/** 카드 하나에 싣는 보고 수 */
export const ACCEPT_MAX = 30

const id = z.string().min(1).max(60)

/** POST /api/proposals/accept-ask (feedback_accept): 카드만 연다. chat = 검수 대화 */
export const AcceptAskBody = z.object({ chat: z.string().min(1).max(80), ids: z.array(id).min(1).max(ACCEPT_MAX) }).strict()
export type AcceptAskBody = z.infer<typeof AcceptAskBody>
export const AcceptAsked = z.object({ card: z.string(), count: z.number(), replaced: z.boolean() }).strict()
export type AcceptAsked = z.infer<typeof AcceptAsked>

/** 카드의 보고 한 줄. 글은 서버가 보고에서 읽는다 (에이전트가 쓰지 않는다). type = 받으면 될 피드백의 유형. 값의 목록은 contract/proposals.ts가 정한다 (실험 기능이라 대화의 계약이 그것을 부르지 않는다) */
const AcceptRow = z.object({ id, what: z.string(), type: z.string(), kind: z.string(), importance: z.string() }).strict()
export type AcceptRow = z.infer<typeof AcceptRow>

/**
 * 카드. answer: accepted 받음 · dropped 받지 않음 · withdrawn 새 카드가 대신함. 없으면 기다리는 중.
 * done = 받아서 만든 피드백의 키, failed = 고른 것 가운데 받지 못한 것과 까닭. told = 답을 대화에 전했다
 */
export const AcceptCard = z.object({
  kind: z.literal('accept'), at: z.string(), id: z.string(), reports: z.array(AcceptRow),
  answer: z.enum(['accepted', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(),
  done: z.array(z.object({ id, key: z.string() }).strict()).optional(),
  failed: z.array(z.object({ id, why: z.string() }).strict()).optional(),
  told: z.literal(true).optional(),
}).strict()
export type AcceptCard = z.infer<typeof AcceptCard>

/** POST /api/agent-chats/:id/accept-card: 카드의 답 (사용자의 화면만). ids = 받을 보고 (카드에 있는 것만) */
export const AcceptAnswerBody = z.discriminatedUnion('answer', [
  z.object({ card: z.string().min(1), answer: z.literal('accept'), ids: z.array(id).min(1).max(ACCEPT_MAX) }).strict(),
  z.object({ card: z.string().min(1), answer: z.literal('drop') }).strict(),
])
export type AcceptAnswerBody = z.infer<typeof AcceptAnswerBody>
