// 에이전트가 안을 내고 사용자가 답하는 카드의 길: 지침(명세 126) · 작업 제안(12/26) · 공부 주제(명세 181)
import type { FastifyInstance } from 'fastify'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import { registerAgentGuideCard } from './agentGuideCard.js'
import { registerAgentStudyCard } from './agentStudyCard.js'
import { registerAgentTaskCard } from './agentTaskCard.js'
import type { RouteContext } from './context.js'

export function registerAgentCards(app: FastifyInstance, chats: FeedbackCardChats, ctx: RouteContext): void {
  registerAgentGuideCard(app, chats, ctx)
  registerAgentTaskCard(app, chats, ctx)
  registerAgentStudyCard(app, chats, ctx)
}
