/**
 * 정본으로 옮기기 (명세 156 PR 3). 정본 = 주제에 있고 사용자가 확인한 Markdown 노트. 옮기는 것은 사용자만 한다.
 * - 노트 하나를 옮기는 길은 하나다(apps/server/src/canon.ts). 노트의 ⋯, 작업의 「노트와 작업물」, 여럿 고르는 창, 후보 카드가 모두 그 길을 부른다.
 * - 후보 카드 「정본으로 옮길까요?」는 프로젝트 대화가 canon_propose로 연다. 서버는 apps/server/src/agentCanonCard.ts, 화면은 apps/web/src/AgentCanonCard.tsx
 */
import { z } from 'zod'

const file = z.string().trim().min(1).max(1000)
const reason = z.string().trim().min(1).max(300)

/** 카드의 근거 (명세 156): 잘 안 바뀜 · 빈틈 없음 · 혼자 읽힘. 넷째 근거인 같은 내용의 정본은 same */
export const CanonWhy = z.object({ stable: reason, complete: reason, alone: reason }).strict()
export type CanonWhy = z.infer<typeof CanonWhy>

/** POST /api/agent-chats/:id/canon (canon_propose). topic = 권하는 주제, same = 같은 내용의 정본 */
export const CanonAskBody = z.object({ file, topic: z.string().trim().min(1).max(200).optional(), why: CanonWhy, same: z.object({ file, why: reason }).strict().optional() }).strict()
export type CanonAskBody = z.infer<typeof CanonAskBody>
/** replaced = 같은 노트의 답하지 않은 옛 카드를 거둠 */
export const CanonAsked = z.object({ card: z.string(), title: z.string(), replaced: z.boolean() }).strict()
export type CanonAsked = z.infer<typeof CanonAsked>

/**
 * 카드. answer가 없으면 기다리는 중이고 아무것도 바뀌지 않았다. body = 카드를 열 때 본문의 해시: 그 뒤에 본문이 바뀌었으면 옮기지 않는다.
 * moved 정본으로 옮김(to = 받은 주제의 이름) · merging 같은 내용의 정본에 합치기를 맡김 · dropped 옮기지 않음 · withdrawn 같은 노트의 새 카드가 대신함. told = 답을 대화에 전함
 */
export const CanonCard = z.object({
  kind: z.literal('canon'), at: z.string(), id: z.string(), rid: z.string(), project: z.string(),
  file: z.string(), title: z.string(), body: z.string(), task: z.string(), topic: z.string().optional(), why: CanonWhy,
  same: z.object({ file: z.string(), title: z.string(), why: z.string() }).strict().optional(),
  answer: z.enum(['moved', 'merging', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), to: z.string().optional(), told: z.literal(true).optional(),
}).strict()
export type CanonCard = z.infer<typeof CanonCard>

/** POST /api/agent-chats/:id/canon-card: 카드의 답 (사용자의 화면만) */
export const CanonAnswerBody = z.discriminatedUnion('answer', [
  z.object({ card: z.string().min(1), answer: z.literal('move'), topic: z.string().min(1).max(200) }).strict(),
  z.object({ card: z.string().min(1), answer: z.enum(['merge', 'drop']) }).strict(),
])
export type CanonAnswerBody = z.infer<typeof CanonAnswerBody>

/** GET /api/researches/:rid/canon/cards: 이 프로젝트의 대화들이 연, 답을 기다리는 후보 카드 */
export const CanonCards = z.object({ cards: z.array(z.object({ chat: z.string(), card: CanonCard }).strict()) }).strict()
export type CanonCards = z.infer<typeof CanonCards>

/** GET /api/researches/:rid/canon/bodies?file=…: 창을 열 때 본문의 해시. 옮길 때 이것과 견준다. 정본으로 옮길 수 없는 노트는 까닭이 온다 */
export const CanonBodies = z.object({ notes: z.array(z.object({ file: z.string(), body: z.string(), no: z.enum(['canon', 'latex']).optional() }).strict()) }).strict()
export type CanonBodies = z.infer<typeof CanonBodies>

/** POST /api/researches/:rid/canon: 노트 하나를 정본으로 옮긴다 (사용자만) */
export const CanonMoveBody = z.object({ file, topic: z.string().min(1).max(200), body: z.string().min(1).max(200) }).strict()
export type CanonMoveBody = z.infer<typeof CanonMoveBody>
export const CanonMoved = z.object({ file: z.string(), title: z.string(), undo: z.string() }).strict()
export type CanonMoved = z.infer<typeof CanonMoved>
