/**
 * 검토나 토론을 해 보자는 카드 (명세 168): 에이전트가 review_propose로 연다. 사용자만 답한다. 누르기 전에는 아무도 부르지 않는다.
 * 서버는 apps/server/src/agentProposeCard.ts, 화면은 apps/web/src/AgentProposeCard.tsx
 */
import { z } from 'zod'
import type { ChatItem } from './agentChatsItems.js'

/** 카드에 보이는 까닭의 최대 글자. 넘으면 서버가 자른다 */
export const PROPOSE_WHY_MAX = 300
export const PROPOSE_Q_MAX = 1000

/** POST /api/agent-chats/:id/review-ask · /api/agent-central/review-ask. by = 검토자나 참가자 (없으면 서버가 정한다), q = 토론의 물음 */
export const ProposeAskBody = z.object({ what: z.enum(['review', 'debate']), why: z.string().trim().min(1).max(4000), by: z.array(z.string().trim().min(1).max(60)).max(8).optional(), question: z.string().trim().min(1).max(4000).optional() }).strict()
export type ProposeAskBody = z.infer<typeof ProposeAskBody>
/** card가 있으면 카드를 열었다. 없으면 say에 까닭이 있다 (에이전트에게 주는 영어) */
export const ProposeAsked = z.object({ card: z.string().optional(), say: z.string() }).strict()
export type ProposeAsked = z.infer<typeof ProposeAsked>

/** 카드의 꼴은 agentChatsItems.ts의 propose 줄 (에이전트 이름의 꼴 AgentId가 거기 있다) */
export type ProposeCard = Extract<ChatItem, { kind: 'propose' }>

/** POST /api/agent-chats/:id/review-card: 카드의 답 (사용자의 화면만) */
export const ProposeAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['start', 'refuse']) }).strict()
export type ProposeAnswerBody = z.infer<typeof ProposeAnswerBody>
