/**
 * 주제 제안 카드 「주제를 바꿀까요?」 (12/25 피드백 18:59, 시안 topic-card-a2 사용자 승인): 프로젝트 대화가 topic_propose로 연다. 사용자만 답한다.
 * 저장은 사용자가 누른 뒤 화면이 주제 수정 창과 같은 길로 한다. 서버는 apps/server/src/agentTopicCard.ts, 화면은 apps/web/src/AgentTopicCard.tsx.
 * 답의 모양은 프로젝트 정보 카드와 같다 (InfoAnswerBody)
 */
import { z } from 'zod'

/** 에이전트가 바꾸자고 할 수 있는 칸: 이름과 설명뿐. strict라 다른 칸은 거절된다. 글자 수는 서버가 다시 본다 */
export const TopicChange = z.object({ title: z.string().max(1000).optional(), description: z.string().max(20_000).optional() }).strict()
export type TopicChange = z.infer<typeof TopicChange>

/** POST /api/agent-chats/:id/topic (topic_propose). 프로젝트는 받지 않는다: 서버가 그 대화의 프로젝트로 정한다 */
export const TopicAskBody = z.object({ topic: z.string().trim().min(1).max(200), changes: TopicChange, why: z.string().trim().min(1).max(300) }).strict()
export type TopicAskBody = z.infer<typeof TopicAskBody>
/** fields = 카드에 든 칸(지금 값과 같은 칸은 빠진다). replaced = 같은 주제의 답하지 않은 옛 카드를 거둠 */
export const TopicAsked = z.object({ card: z.string(), title: z.string(), fields: z.array(z.string()), replaced: z.boolean() }).strict()
export type TopicAsked = z.infer<typeof TopicAsked>

/**
 * 카드. answer가 없으면 기다리는 중이고 아무것도 바뀌지 않았다.
 * now = 카드를 열 때의 이름과 설명(둘 다), next = 제안한 값(바꿀 칸만). project = 그때의 프로젝트 이름
 * changed 바꿈(edited = 수정 창에서 고쳐 저장) · dropped 바꾸지 않음 · withdrawn 같은 주제의 새 카드가 대신함. told = 답을 대화에 전함
 */
export const TopicCard = z.object({
  kind: z.literal('topic'), at: z.string(), id: z.string(), rid: z.string(), project: z.string(), topic: z.string(),
  now: z.object({ title: z.string(), description: z.string() }).strict(), next: TopicChange, why: z.string(),
  answer: z.enum(['changed', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), edited: z.literal(true).optional(), told: z.literal(true).optional(),
}).strict()
export type TopicCard = z.infer<typeof TopicCard>
