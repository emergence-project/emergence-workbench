// 지침 제안 카드의 계약 (명세 126 2단계, 서버 agentGuideCard.ts): 에이전트는 지침 파일을 고치지 않고 바꿀 글을 카드로 낸다. 사용자만 답한다
import { z } from 'zod'

/** 공통 규칙: 프로젝트의 파일 경로 대신 쓰는 이름 */
export const COMMON_GUIDE = 'common'

/** 고침 하나. old가 비면 파일 끝에 new를 더한다 */
const GuideEdit = z.object({ old: z.string(), new: z.string() }).strict()

/**
 * file = 저장소 기준 경로 또는 COMMON_GUIDE 또는 앱 지침의 이름(core guide.ts myGuideFile, app:research), hash = 제안할 때의 파일(다르면 넣지 않는다),
 * edits = 넣을 고침, parts = 화면에 보일 바뀐 줄, locked = 잠긴 지침,
 * safety = 승인한 글에 그대로 없는 안전 규칙의 줄, over = 되돌려 둔 내 글이 있어 승인하면 그 글을 바꿈 (둘 다 명세 157의 앱 지침만),
 * fresh = 아직 없는 파일(새 결정 · 새 규칙 · 라이브러리의 글), replaces = 새 결정이 대신할 옛 결정 (승인하면 그 상태만 superseded로)
 */
export const GuideCardText = z.object({
  file: z.string(), hash: z.string(), edits: z.array(GuideEdit), parts: z.array(GuideEdit), locked: z.literal(true).optional(), why: z.string().optional(),
  safety: z.array(z.string()).optional(), over: z.literal(true).optional(),
  fresh: z.enum(['decision', 'rule', 'library']).optional(), replaces: z.object({ file: z.string(), title: z.string(), hash: z.string() }).strict().optional(),
}).strict()
export type GuideCardText = z.infer<typeof GuideCardText>

/**
 * 대화의 카드 한 장. 승인 전에는 파일이 그대로다.
 * applied = 승인해 넣음(unpushed = 저장했지만 GitHub에는 아직), rejected = 반려, stale = 승인했지만 그새 파일이 바뀌어 넣지 않음, said = 의견만 보냄(파일은 그대로), withdrawn = 같은 대화가 같은 글에 낸 새 카드가 대신함. told = 답을 에이전트에게 알림
 * texts = 사용자가 카드에서 고쳐 넣은 글 (parts와 같은 차례), note = 답과 함께 보낸 의견
 */
export const GuideCard = z.object({
  kind: z.literal('guide'), at: z.string(), id: z.string(), guide: GuideCardText,
  answer: z.enum(['applied', 'rejected', 'stale', 'said', 'withdrawn']).optional(), answeredAt: z.string().optional(),
  unpushed: z.literal(true).optional(), told: z.boolean().optional(), texts: z.array(z.string()).optional(), note: z.string().optional(),
}).strict()
export type GuideCard = z.infer<typeof GuideCard>

/** POST /agent-central/guide/add (guide_propose): 카드를 열 뿐 파일은 그대로다. chat = 카드를 열 프로젝트 대화, 없으면 중앙. replaces = 새 결정이 대신할 옛 결정의 경로 */
export const GuideCardAskBody = z.object({
  file: z.string().trim().min(1).max(200), chat: z.string().min(1).optional(), why: z.string().trim().max(200).optional(), replaces: z.string().trim().min(1).max(200).optional(),
  edits: z.array(z.object({ old: z.string().max(20_000), new: z.string().max(20_000) }).strict()).min(1).max(20),
}).strict()
export type GuideCardAskBody = z.infer<typeof GuideCardAskBody>

/** POST /agent-chats/:id/guide-card (화면만): approve = 넣기(그새 파일이 바뀌었으면 넣지 않는다), reject = 반려, say = 의견만 보내기(note가 있어야 한다). texts = 고친 글 (parts와 같은 수), note = 의견: 어느 답과도 함께 간다 */
export const GuideCardAnswerBody = z.object({
  card: z.string().min(1), answer: z.enum(['approve', 'reject', 'say']),
  texts: z.array(z.string().max(20_000)).max(20).optional(), note: z.string().trim().max(4000).optional(),
}).strict()
export type GuideCardAnswerBody = z.infer<typeof GuideCardAnswerBody>
