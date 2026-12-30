// 시도 기록 (명세 180)
import { z } from 'zod'

// 작업 옆 <id>.attempts.jsonl에 덧붙이는 줄 셋: 시작 · 끝 · 고침. 시작할 때의 이유와 예상은 뒤에 고치지 않는다.
// 모르는 칸은 읽을 때 버린다(같은 판 안에서 뒤 버전이 더한 선택 칸).

/** 시도의 끝: 예상을 지지함 · 반대됨 · 판정하지 못함 · 도중에 멈춤 */
export const ATTEMPT_OUTCOMES = ['support', 'against', 'unclear', 'stopped'] as const
export const ATTEMPT_ID = /^A[1-9]\d*$/
const attemptId = z.string().regex(ATTEMPT_ID)
const attemptText = z.string().trim().min(1)
const attemptLine = { format: z.literal(1), at: z.string(), agent: z.string().optional(), chat: z.string().optional() }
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
/** 한 작업의 시도 (시작한 차례). duplicates = 두 기기가 같은 id로 시작한 것, skipped = 읽지 못했거나 모르는 줄 · 시작이 없는 끝과 고침의 수 */
export const TaskAttempts = z.object({ attempts: z.array(Attempt), duplicates: z.array(z.string()), skipped: z.number() }).strict()

export type Attempt = z.infer<typeof Attempt>
export type AttemptEnd = z.infer<typeof AttemptEnd>
export type AttemptFix = z.infer<typeof AttemptFix>
export type TaskAttempts = z.infer<typeof TaskAttempts>
