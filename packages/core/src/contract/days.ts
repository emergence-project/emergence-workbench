/**
 * 홈 「한 일 달력」의 날짜별 모아 보기 계약 (12/1 사용자 결정 「홈 한 일 달력에 모아 보기」). 서버 dayDigest.ts · routes/days.ts, 화면 api/days.ts · DayDigest.tsx.
 * 보이는 기간(한 주나 한 달)의 날마다 한 일 · 피드백 · 기록 · 메모 · 다시 볼 것을 한 목록으로. 읽기만 하고, 항목을 누르면 원래 자리로 간다(저장은 원래 자리).
 */
import { z } from 'zod'
import { RecordHit } from './search.js'

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** 한 일: 프로젝트 일지의 완료 · 메모 · 상태 기록 (홈 달력 칸이 세는 것과 같다) */
const WorkItem = z.object({
  type: z.literal('work'),
  time: z.string(),
  rid: z.string(),
  project: z.string(),
  kind: z.enum(['done', 'memo', 'status']),
  text: z.string(),
}).strict()

/** 한 일: 그날 합쳐진 앱 업데이트 (설정 › 업데이트 이력의 한 줄) */
const UpdateItem = z.object({
  type: z.literal('update'),
  time: z.string(),
  commit: z.string(),
  pr: z.number().optional(),
  title: z.string(),
}).strict()

/** 피드백: 그날 남긴 것 (피드백 화면의 그 항목 키) */
const FeedbackItem = z.object({
  type: z.literal('feedback'),
  time: z.string(),
  key: z.string(),
  /** 수정 · 질문 · 제안 */
  kind: z.string(),
  /** 화면 부위 */
  target: z.string(),
  text: z.string(),
}).strict()

/** 기록: 그날 쓴 메모 · 할 일 · 질문 · 지시 (찾기 결과와 같은 모양이라 같은 길로 연다) */
const RecordItem = z.object({
  type: z.literal('record'),
  time: z.string(),
  hit: RecordHit,
}).strict()

/** 메모: 그날 쓴 어디에도 속하지 않는 메모 (홈 달력 아래 메모 목록의 그 줄, contract/memos.ts). 옮긴 것은 빼고, 끝낸 것은 넣는다 */
const MemoItem = z.object({
  type: z.literal('memo'),
  time: z.string(),
  id: z.string(),
  text: z.string(),
  done: z.boolean(),
}).strict()

/** 다시 볼 것: 그날이 다시 볼 날인 규칙 · 실험 줄 (소개 › 실험) */
const ReviewItem = z.object({
  type: z.literal('review'),
  time: z.string(),
  id: z.string(),
  rule: z.string(),
  kind: z.string(),
}).strict()

export const DayItem = z.discriminatedUnion('type', [WorkItem, UpdateItem, FeedbackItem, RecordItem, MemoItem, ReviewItem])

/** 종류별 수. 한 일 = 일지 기록 + 업데이트 */
export const DayCounts = z.object({ work: z.number(), feedback: z.number(), records: z.number(), memos: z.number(), review: z.number() }).strict()

export const DayDigest = z.object({
  date: Day,
  counts: DayCounts,
  /** 시각 차례 (시각이 없는 다시 볼 것은 맨 앞) */
  items: z.array(DayItem),
}).strict()

/** GET /api/days?from=&to=&rids= : from부터 to까지 (많아야 42일: 한 달 달력의 여섯 주) */
export const DayDigests = z.object({ days: z.array(DayDigest) }).strict()

export type DayItem = z.infer<typeof DayItem>
export type DayCounts = z.infer<typeof DayCounts>
export type DayDigest = z.infer<typeof DayDigest>
export type DayDigests = z.infer<typeof DayDigests>
