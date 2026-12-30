/**
 * 프로젝트 정보 제안 카드 「프로젝트 정보를 바꿀까요?」 (12/23 피드백 09:12, 시안 project-edit-propose 사용자 승인): 프로젝트 대화가 project_info_propose로 연다. 사용자만 답한다.
 * 저장은 사용자가 누른 뒤 화면이 프로젝트 수정 창과 같은 길로 한다. 서버는 apps/server/src/agentInfoCard.ts, 화면은 apps/web/src/AgentInfoCard.tsx
 */
import { z } from 'zod'
import { PROJECT_COLORS, PROJECT_KINDS, PROJECT_STATES } from './research.js'

/** 에이전트가 바꾸자고 할 수 있는 칸. 시작일(started)과 「레일에 보이기」(rail)는 없다: strict라 보내면 거절된다. 글자 수 · 그림은 서버가 다시 본다 */
export const InfoPatch = z.object({
  title: z.string().max(1000).optional(),
  question: z.string().max(20_000).optional(),
  /** 카드에 보이는 짧은 설명 */
  summary: z.string().max(1000).optional(),
  kind: z.enum(PROJECT_KINDS).optional(),
  fields: z.array(z.string().max(200)).max(50).optional(),
  state: z.enum(PROJECT_STATES).optional(),
  /** figure:<그림 id> 또는 저장소 기준 경로. 빈 글이면 그림을 뺀다 */
  image: z.string().max(1000).optional(),
  /** null이면 자동 */
  color: z.enum(PROJECT_COLORS).nullable().optional(),
  /** 고유 폴더 전부 (12/28): 한 줄에 "폴더 — 설명" */
  folders: z.array(z.string().max(300)).max(50).optional(),
}).strict()
export type InfoPatch = z.infer<typeof InfoPatch>

/** POST /api/agent-chats/:id/info (project_info_propose). 프로젝트는 받지 않는다: 서버가 그 대화의 프로젝트로 정한다 */
export const InfoAskBody = z.object({ changes: InfoPatch, why: z.string().trim().min(1).max(300) }).strict()
export type InfoAskBody = z.infer<typeof InfoAskBody>
/** fields = 카드에 든 칸(지금 값과 같은 칸은 빠진다). replaced = 답하지 않은 옛 카드를 거둠 */
export const InfoAsked = z.object({ card: z.string(), title: z.string(), fields: z.array(z.string()), replaced: z.boolean() }).strict()
export type InfoAsked = z.infer<typeof InfoAsked>

/**
 * 카드. answer가 없으면 기다리는 중이고 아무것도 바뀌지 않았다.
 * now = 카드를 열 때의 값, next = 제안한 값 (바꿀 칸만, 두 쪽의 칸은 같다). project = 그때의 프로젝트 이름
 * changed 바꿈(edited = 수정 창에서 고쳐 저장) · dropped 바꾸지 않음 · withdrawn 같은 대화의 새 카드가 대신함 · said 의견만 보냄. told = 답을 대화에 전함, note = 답과 함께 보낸 의견
 */
export const InfoCard = z.object({
  kind: z.literal('info'), at: z.string(), id: z.string(), rid: z.string(), project: z.string(),
  now: InfoPatch, next: InfoPatch, why: z.string(),
  answer: z.enum(['changed', 'dropped', 'withdrawn', 'said']).optional(), answeredAt: z.string().optional(), edited: z.literal(true).optional(), told: z.literal(true).optional(), note: z.string().optional(),
}).strict()
export type InfoCard = z.infer<typeof InfoCard>

/** POST /api/agent-chats/:id/info-card: 카드의 답 (사용자만). changed는 화면이 저장을 마친 뒤에 보낸다. say = 의견만 보내기(note가 있어야 한다) */
export const InfoAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['changed', 'drop', 'say']), edited: z.literal(true).optional(), note: z.string().trim().max(4000).optional() }).strict()
export type InfoAnswerBody = z.infer<typeof InfoAnswerBody>
