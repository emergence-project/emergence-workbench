/**
 * 「수정 검토」의 댓글이 어느 대화로 갔는지 (12/28 사용자 결정 「어느 대화가 답할지 고르기」, 서버 noteComments.ts).
 * 고친 대상(EditTarget)도 여기 둔다: 대화 항목(agentChatsItems.ts)이 agentEdits.ts를 읽으면 서로 물린다
 */
import { z } from 'zod'

/** 고친 대상 */
export const EditTarget = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('concept'), id: z.string() }).strict(),
  z.object({ kind: z.literal('note'), rid: z.string(), file: z.string() }).strict(),
  /** 작업의 글 (명세 156 PR 5): 사용자가 쓴 문단을 보고가 바꾸려 할 때의 제안. id = 작업 id, file = 그 작업 파일 (저장소 기준) */
  z.object({ kind: z.literal('task'), rid: z.string(), id: z.string(), file: z.string() }).strict(),
])
export type EditTarget = z.infer<typeof EditTarget>

/**
 * 대화의 내 말이 댓글이라는 표시: 말풍선 머리의 「<노트>」 제안 n의 댓글과 「수정 검토에서 보기」가 읽는다.
 * n = 보낼 때 화면의 번호(왼쪽 「수정 검토」 화면에서는 없음), quote = 댓글을 단 문단, base = 고치기 전 글의 앞부분,
 * suggestion = 아직 노트에 넣지 않은 제안의 id. 없으면 이미 들어간 고침이고 quote · base로 찾으며, record = 그 댓글의 기록 id
 */
export const CommentMark = z.object({ key: z.string(), target: EditTarget, title: z.string(), n: z.number().int().positive().optional(), quote: z.string().optional(), base: z.string().optional(), suggestion: z.string().optional(), record: z.string().optional() }).strict()
export type CommentMark = z.infer<typeof CommentMark>
