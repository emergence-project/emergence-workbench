// 시도 기록 (명세 180)
import { z } from 'zod'

// 작업 옆 <id>.attempts.jsonl에 덧붙이는 줄 셋: 시작 · 끝 · 고침. 시작할 때의 이유와 예상은 뒤에 고치지 않는다.
// 모르는 칸은 읽을 때 버린다(같은 판 안에서 뒤 버전이 더한 선택 칸).

/** 시도의 끝: 예상을 지지함 · 반대됨 · 판정하지 못함 · 도중에 멈춤 */
export const ATTEMPT_OUTCOMES = ['support', 'against', 'unclear', 'stopped'] as const
/** 두 기기가 같은 번호로 시작했으면 뒤의 것은 글자를 붙인다 (A2 · A2b). 그 글자는 읽을 때 정하고, 시작 줄에는 적지 않는다 */
export const ATTEMPT_ID = /^A[1-9]\d*[b-z]?$/
const attemptId = z.string().regex(ATTEMPT_ID)
const attemptText = z.string().trim().min(1)
const attemptLine = { format: z.literal(1), at: z.string(), agent: z.string().optional(), chat: z.string().optional(), requestId: z.string().optional() }
export const AttemptStart = z.object({
  ...attemptLine, kind: z.literal('start'), id: attemptId, title: attemptText,
  /** 속한 방법의 이름. 이력 그림의 줄이 된다 */
  method: attemptText,
  /** 앞 시도에서 바꾼 것 */
  change: z.string().optional(),
  why: attemptText, expect: z.string().optional(),
  /** 근거로 쓴 앞 시도 */
  uses: z.array(attemptId).default([]),
})
export const AttemptEnd = z.object({
  ...attemptLine, kind: z.literal('end'), of: attemptId, outcome: z.enum(ATTEMPT_OUTCOMES), result: attemptText,
  /** 예상과 견준 것 */
  compare: z.string().optional(),
  learned: z.string().optional(),
  /** 실행 기록의 id와 작업물 */
  runs: z.array(z.string()).default([]), outputs: z.array(z.string()).default([]),
})
/** 고침: 이름 · 방법 · 바꾼 것 · 쓴 근거만. by = 고친 이 */
export const AttemptFix = z.object({
  ...attemptLine, kind: z.literal('fix'), of: attemptId, by: z.enum(['user', 'agent']),
  set: z.object({ title: attemptText.optional(), method: attemptText.optional(), change: z.string().optional(), uses: z.array(attemptId).optional() }),
})
/** 시도 기록의 한 줄 */
export const AttemptLine = z.discriminatedUnion('kind', [AttemptStart, AttemptEnd, AttemptFix])
/** 시도 하나. title · method · change · uses는 고침을 반영한 지금 값이고, start는 시작할 때 적은 줄 그대로다 */
export const Attempt = z.object({
  id: attemptId, title: z.string(), method: z.string(), change: z.string().optional(), uses: z.array(attemptId),
  start: AttemptStart, end: AttemptEnd.optional(), fixes: z.array(AttemptFix),
}).strict()
/** 한 작업의 시도 (시작한 차례). duplicates = 두 기기가 같은 id로 시작해 뒤의 것에 글자를 붙인 것 (A2 · A2b), skipped = 읽지 못했거나 모르는 줄 · 시작이 없는 끝과 고침의 수 */
export const TaskAttempts = z.object({ attempts: z.array(Attempt), duplicates: z.array(z.string()), skipped: z.number() }).strict()

// ---------- 요청 ----------
const word = (max: number) => z.string().trim().min(1).max(max)
const reqBase = {
  taskId: z.string().optional(), chat: z.string().optional(),
  /** 중복 방지 키: 같은 키 같은 내용이면 앞의 시도를 돌려주고, 내용이 다르면 거절한다 */
  requestId: word(200),
}
/** 시도의 시작 (MCP task_attempt_start). taskTitle · slug는 작업을 새로 만들 때만 읽는다 */
export const AttemptStartBody = z.object({
  ...reqBase, kind: z.literal('start'), taskTitle: z.string().optional(), slug: z.string().optional(),
  title: word(200), method: word(100), change: word(1000).optional(), why: word(2000), expect: word(2000).optional(), uses: z.array(attemptId).max(50).optional(),
}).strict()
/** 시도의 끝 (MCP task_attempt_end). correct = 이미 적은 끝을 바로잡는다 */
export const AttemptEndBody = z.object({
  ...reqBase, kind: z.literal('end'), of: attemptId, outcome: z.enum(ATTEMPT_OUTCOMES), result: word(2000), compare: word(2000).optional(), learned: word(2000).optional(),
  runs: z.array(z.string().regex(/^R[1-9]\d*$/)).max(200).optional(), outputs: z.array(word(300)).max(200).optional(), correct: z.boolean().optional(),
}).strict()
export const AttemptBody = z.discriminatedUnion('kind', [AttemptStartBody, AttemptEndBody])
export const AttemptReply = z.object({ taskId: z.string(), attemptId, existing: z.literal(true).optional() }).strict()
/** 사용자의 고침: 이름 · 방법 · 바꾼 것(빈 글이면 지움) · 쓴 근거. seen = 화면이 본 고침의 수. 그새 다른 고침이 있으면 거절한다 */
export const AttemptFixBody = z.object({
  seen: z.number().int().min(0),
  set: z.object({ title: word(200).optional(), method: word(100).optional(), change: z.string().trim().max(1000).optional(), uses: z.array(attemptId).max(50).optional() }).strict(),
}).strict()

export type AttemptBody = z.input<typeof AttemptBody>
export type AttemptReply = z.infer<typeof AttemptReply>
export type AttemptFixBody = z.input<typeof AttemptFixBody>
export type Attempt = z.infer<typeof Attempt>
export type AttemptStart = z.infer<typeof AttemptStart>
export type AttemptEnd = z.infer<typeof AttemptEnd>
export type AttemptFix = z.infer<typeof AttemptFix>
export type TaskAttempts = z.infer<typeof TaskAttempts>
