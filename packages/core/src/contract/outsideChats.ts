// 앱 밖 에이전트의 대화 읽기 (명세 195 PR 2, 서버 routes/outsideChats.ts)
import { z } from 'zod'

/** 주소에 실은 수 */
const n = z.coerce.number().int()
/** GET /outside/chats?…: 대화 목록 (MCP chat_list) */
export const OutsideFind = z.object({ archived: z.enum(['true', 'false']).transform((v) => v === 'true').optional(), query: z.string().max(200).optional(), offset: n.min(0).optional() }).strict()
/** GET /outside/chats/:id?…: 대화 하나 (MCP chat_read) */
export const OutsidePart = z.object({ last: n.min(0).max(40).optional(), before: n.positive().optional(), item: n.positive().optional() }).strict()
/** 줄이고 가린 글 */
export const OutsideText = z.object({ text: z.string() }).strict()

export type OutsideFind = z.infer<typeof OutsideFind>
export type OutsidePart = z.infer<typeof OutsidePart>
export type OutsideText = z.infer<typeof OutsideText>
