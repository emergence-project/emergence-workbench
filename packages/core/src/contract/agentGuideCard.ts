// 지침 제안 카드의 계약 (명세 126 2단계, 서버 agentGuideCard.ts): 에이전트는 지침 파일을 고치지 않고 바꿀 글을 카드로 낸다. 사용자만 답한다
import { z } from 'zod'

/** 공통 규칙: 프로젝트의 파일 경로 대신 쓰는 이름 */
export const COMMON_GUIDE = 'common'

/** 고침 하나. old가 비면 파일 끝에 new를 더한다 */
const GuideEdit = z.object({ old: z.string(), new: z.string() }).strict()

/**
 * file = 저장소 기준 경로 또는 COMMON_GUIDE, hash = 제안할 때의 파일(다르면 넣지 않는다),
 * edits = 넣을 고침, parts = 화면에 보일 바뀐 줄, locked = 잠긴 지침
 */
export const GuideCardText = z.object({ file: z.string(), hash: z.string(), edits: z.array(GuideEdit), parts: z.array(GuideEdit), locked: z.literal(true).optional(), why: z.string().optional() }).strict()
export type GuideCardText = z.infer<typeof GuideCardText>

/**
 * 대화의 카드 한 장. 승인 전에는 파일이 그대로다.
 * applied = 승인해 넣음(unpushed = 저장했지만 GitHub에는 아직), rejected = 반려, stale = 승인했지만 그새 파일이 바뀌어 넣지 않음. told = 답을 에이전트에게 알림
 */
export const GuideCard = z.object({
  kind: z.literal('guide'), at: z.string(), id: z.string(), guide: GuideCardText,
  answer: z.enum(['applied', 'rejected', 'stale']).optional(), answeredAt: z.string().optional(),
  unpushed: z.literal(true).optional(), told: z.boolean().optional(),
}).strict()
export type GuideCard = z.infer<typeof GuideCard>

/** POST /agent-central/guide/add (guide_propose): 카드를 열 뿐 파일은 그대로다. chat = 카드를 열 프로젝트 대화, 없으면 중앙 */
export const GuideCardAskBody = z.object({
  file: z.string().trim().min(1).max(200), chat: z.string().min(1).optional(), why: z.string().trim().max(200).optional(),
  edits: z.array(z.object({ old: z.string().max(20_000), new: z.string().max(20_000) }).strict()).min(1).max(20),
}).strict()
export type GuideCardAskBody = z.infer<typeof GuideCardAskBody>

/** POST /agent-chats/:id/guide-card (화면만): approve = 넣기(그새 파일이 바뀌었으면 넣지 않는다), reject = 반려 */
export const GuideCardAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['approve', 'reject']) }).strict()
export type GuideCardAnswerBody = z.infer<typeof GuideCardAnswerBody>
