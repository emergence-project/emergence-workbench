/**
 * 앱 밖 에이전트가 중앙에 전한 말과, 그 말로 시작하는 일의 허락 카드 (명세 195 PR 3).
 * 서버는 apps/server/src/outsideSay.ts · outsideCard.ts, 화면은 apps/web/src/AgentOutsideCard.tsx
 */
import { z } from 'zod'
import { OPEN_PICK } from './openPick.js'

/** 한 번에 전하는 글의 길이 한도 */
export const OUTSIDE_SAY_MAX = 8000
/** POST /outside/say: 앱 밖 에이전트가 중앙에 글 하나를 전한다 (MCP central_say) */
export const OutsideSayBody = z.object({ text: z.string().trim().min(1).max(OUTSIDE_SAY_MAX) }).strict()
/** chat = 중앙 대화의 id (답을 chat_read로 읽는다). given = 바로 넘김, waiting = 중앙의 지금 차례가 끝나면 넘김 */
export const OutsideSaid = z.object({ chat: z.string().optional(), state: z.enum(['given', 'waiting']) }).strict()

/** 여는 대화: 글(task)을 뺀 chat_open의 칸 그대로 (contract/agentChats.ts CentralOpenBody). 허락하면 이 칸과 카드의 글로 연다 */
const Open = z.object({
  role: z.enum(['app', 'project', 'feedback']), title: z.string(), project: z.string().optional(), feedback: z.string().optional(), feedbacks: z.array(z.string()).optional(),
  urgent: z.boolean().optional(), app: z.string().optional(), files: z.array(z.string()).optional(), overlapOk: z.boolean().optional(), work: z.string().optional(), request: z.string().optional(), ...OPEN_PICK,
}).strict()

/**
 * 카드 하나: open이면 새 대화 열기, send면 있는 대화에 전하기. by = 말을 전한 에이전트의 이름, to = 받을 프로젝트 · 대화 · 앱의 이름, text = 넘길 글 전문.
 * answer: allowed 허락 · refused 거절 · withdrawn 중앙을 새로 시작해 닫음. 없으면 기다리는 중.
 * kid = 열거나 보낸 대화, held = 자리를 기다리는 순서, told = 답을 중앙에 전했다
 */
export const OutsideCard = z.object({
  kind: z.literal('outside'), at: z.string(), id: z.string(), by: z.string(), to: z.string().optional(), text: z.string(),
  open: Open.optional(), send: z.object({ id: z.string(), request: z.string().optional() }).strict().optional(),
  answer: z.enum(['allowed', 'refused', 'withdrawn']).optional(), answeredAt: z.string().optional(), note: z.string().optional(),
  kid: z.string().optional(), held: z.number().optional(), told: z.literal(true).optional(),
}).strict()

/** 중앙의 chat_open · chat_send가 하지 않고 카드를 열었을 때의 답 */
export const OutsideCarded = z.object({ outsideCard: z.string() }).strict()
/** POST /agent-chats/:id/outside-card: 카드의 답 (사용자의 화면만). note = 거절하며 중앙에 할 말 */
export const OutsideAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['allow', 'refuse']), note: z.string().trim().min(1).max(4000).optional() }).strict()

export type OutsideSayBody = z.infer<typeof OutsideSayBody>
export type OutsideSaid = z.infer<typeof OutsideSaid>
export type OutsideCard = z.infer<typeof OutsideCard>
export type OutsideCarded = z.infer<typeof OutsideCarded>
export type OutsideAnswerBody = z.infer<typeof OutsideAnswerBody>
