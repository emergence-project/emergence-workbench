/**
 * 폴더 · 사이트를 청하는 카드 (명세 138 PR 2): 에이전트가 env_request로 연다. 사용자만 답한다.
 * 서버는 apps/server/src/agentEnvAsk.ts, 화면은 apps/web/src/AgentEnvCard.tsx
 */
import { z } from 'zod'

/** read = 폴더 읽기, write = 폴더 읽기와 수정, site = 사이트 접속 */
export const EnvWant = z.enum(['read', 'write', 'site'])
export type EnvWant = z.infer<typeof EnvWant>

/** POST /api/agent-chats/:id/env-ask (env_request). 환경은 받지 않는다: 서버가 그 대화의 환경으로 정한다 */
export const EnvAskBody = z.object({ want: EnvWant, place: z.string().trim().min(1).max(4096), why: z.string().trim().min(1).max(300) }).strict()
export type EnvAskBody = z.infer<typeof EnvAskBody>
/** card가 있으면 카드를 열었거나 열려 있다. 없으면 묻지 않았고 say에 까닭이 있다 (에이전트에게 주는 영어) */
export const EnvAsked = z.object({ card: z.string().optional(), say: z.string() }).strict()
export type EnvAsked = z.infer<typeof EnvAsked>

/** 카드. place = 링크를 푼 폴더나 호스트. answer: chat 이 대화만 · always 이 환경에 늘 · denied 거절 · withdrawn 다른 대화가 일을 이어받아 닫음. 없으면 기다리는 중 */
export const EnvCard = z.object({
  kind: z.literal('env'), at: z.string(), id: z.string(), want: EnvWant, place: z.string(), why: z.string(),
  answer: z.enum(['chat', 'always', 'denied', 'withdrawn']).optional(), answeredAt: z.string().optional(),
}).strict()
export type EnvCard = z.infer<typeof EnvCard>

/** POST /api/agent-chats/:id/env-card: 카드의 답 (사용자만) */
export const EnvAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['chat', 'always', 'denied']) }).strict()
export type EnvAnswerBody = z.infer<typeof EnvAnswerBody>
