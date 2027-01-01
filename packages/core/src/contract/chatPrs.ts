/** GET /agent-chats/:id/prs: 대화 하나가 만들었거나(made) 말한 PR (서버 chatPrs.ts). 만든 것 먼저, 저마다 번호가 큰 것부터 */
import { z } from 'zod'

export const ChatPr = z.object({
  number: z.number().int(), url: z.string(), made: z.boolean(),
  /** 제목 · 상태가 없으면 알 수 없는 것이다 */
  title: z.string().optional(), state: z.enum(['open', 'merged', 'closed']).optional(),
  /** 이 PR이 맡은 명세. unit = 명세의 단위 (「PR 1」) */
  spec: z.object({ path: z.string(), unit: z.string().optional() }).strict().optional(),
}).strict()
export type ChatPr = z.infer<typeof ChatPr>
export const ChatPrs = z.object({ prs: z.array(ChatPr) }).strict()
export type ChatPrs = z.infer<typeof ChatPrs>
