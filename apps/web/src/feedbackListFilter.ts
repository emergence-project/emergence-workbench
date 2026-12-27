import type { FeedbackItem } from './api'
import { feedbackBucket } from './feedbackBuckets'
import { userTurn } from '@rw/core'

/**
 * 피드백 화면의 한 목록 (11/30 사용자 결정 「사용자에게 요청하는 상태와 피드백의 상태를 구분」 → 12/2 「이대로 만들기」):
 * 머리줄의 차례 칩(모두 · 내 차례 · 에이전트 차례 · 기다림 · 끝남)이 하나를 고르고, 깔때기는 유형(수정 · 질문 · 제안) 체크다.
 * 정렬하지 않았으면 차례(내 차례 → 에이전트 차례 → 기다림 → 끝남), 그 안에서 최근 것부터. 표 머리를 누르면 그 열로 정렬한다.
 */

/** 차례: 0 결정 필요 · 1 확인만 · 2 에이전트 차례 · 3 기다림(다른 PR을 기다려 누구의 차례도 아님, 12/27) · 4 끝남 */
export type TurnRank = 0 | 1 | 2 | 3 | 4
export function turnRank(e: FeedbackItem, now = Date.now()): TurnRank {
  const turn = userTurn(e, now)
  if (turn === 'answer') return 0
  if (turn === 'confirm') return 1
  const bucket = feedbackBucket(e, now)
  return bucket === '완료' ? 4 : bucket === '기다림' ? 3 : 2
}
export const isMyTurn = (e: FeedbackItem, now = Date.now()) => turnRank(e, now) <= 1

/** 차례 칩의 값: 모두(끝남 빼고) · 내 차례 · 에이전트 차례 · 기다림 · 끝남. 메뉴에 이 순서로 보인다 */
export const TURN_PICKS = ['all', 'mine', 'agent', 'wait', 'done'] as const
export type TurnPick = typeof TURN_PICKS[number]
export function inTurn(e: FeedbackItem, pick: TurnPick, now = Date.now()): boolean {
  const r = turnRank(e, now)
  if (pick === 'all') return r < 4
  if (pick === 'mine') return r <= 1
  return r === { agent: 2, wait: 3, done: 4 }[pick]
}
/** 차례 메뉴에 보일 줄: 「기다림」은 기다리는 항목이 있거나 지금 고른 때만 */
export const shownPicks = (counts: Record<TurnPick, number>, pick: TurnPick): TurnPick[] => TURN_PICKS.filter((p) => p !== 'wait' || counts.wait > 0 || pick === 'wait')
/** 처음 고른 차례: 내 차례가 있으면 내 차례, 없으면 모두 (시안처럼 답할 것부터 보인다) */
export const firstPick = (list: readonly FeedbackItem[], now = Date.now()): TurnPick => (list.some((e) => isMyTurn(e, now)) ? 'mine' : 'all')

/**
 * 「내 차례」만 보일 때 거기 없는 에이전트 차례의 수와 그 가운데 가장 최근 것. 없으면 null.
 * 방금 남긴 피드백은 에이전트 차례라, 처음 고른 「내 차례」에서는 남긴 글이 어디에도 없는 것처럼 보였다 (12/26)
 */
export function hiddenAgentTurn(list: readonly FeedbackItem[], pick: TurnPick, now = Date.now()): { n: number; latest: FeedbackItem } | null {
  if (pick !== 'mine') return null
  const rest = byTurn(list.filter((e) => inTurn(e, 'agent', now)), true, now)
  return rest[0] ? { n: rest.length, latest: rest[0] } : null
}

/** 유형: 사용자가 고른 수정 · 질문 · 제안. 그 전(10/9 전)의 항목이나 고르지 않은 것은 「없음」 */
export const TYPE_KEYS = ['수정', '질문', '제안'] as const
export type TypeKey = typeof TYPE_KEYS[number] | '없음'
const isType = (k: string): k is typeof TYPE_KEYS[number] => TYPE_KEYS.some((x) => x === k)
export function typeKey(e: FeedbackItem): TypeKey {
  const k = e.status?.kind ?? e.kind
  return isType(k) ? k : '없음'
}

/** 고른 차례에 들고 숨긴 유형이 아닌 것 */
export function filterFeedback(list: readonly FeedbackItem[], pick: TurnPick, hiddenTypes: ReadonlySet<string>, now = Date.now()): FeedbackItem[] {
  return list.filter((e) => inTurn(e, pick, now) && !hiddenTypes.has(typeKey(e)))
}

const when = (e: FeedbackItem) => `${e.date} ${e.time}`
const byTime = (a: FeedbackItem, b: FeedbackItem) => when(a).localeCompare(when(b)) || a.n - b.n

/** 차례대로, 차례 안에서는 시각 순 (newest: 최근 것 먼저) */
export function byTurn(list: readonly FeedbackItem[], newest: boolean, now = Date.now()): FeedbackItem[] {
  const rank = new Map(list.map((e) => [e, turnRank(e, now)]))
  return [...list].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0) || (newest ? -byTime(a, b) : byTime(a, b)))
}

/** 정렬하지 않은 목록이 시각 순이기도 한가: 차례가 하나뿐일 때만. 섞여 있으면 차례가 먼저라 「시각 ↓」라고 보이면 틀린다 */
export const oneTurn = (list: readonly FeedbackItem[], now = Date.now()): boolean => new Set(list.map((e) => turnRank(e, now))).size <= 1

/** 표 머리로 고르는 정렬 열. 값은 그 열에 보이는 글(남긴 이 · 상태 · 유형 · 부위)이다 */
export type SortCol = 'when' | 'who' | 'state' | 'type' | 'spot'
export interface Sort { col: SortCol; desc: boolean }
/**
 * 정렬: sort가 없으면 차례 순서(최근 것부터). 있으면 그 열로만, 같으면 최근 것부터.
 * value(e, col)가 그 열의 글을 준다 (상태는 차례 순서 번호처럼 정한 차례가 있으면 그 번호를 문자로 준다)
 */
export function sortFeedback(list: readonly FeedbackItem[], sort: Sort | null, value: (e: FeedbackItem, col: SortCol) => string, now = Date.now()): FeedbackItem[] {
  if (!sort) return byTurn(list, true, now)
  const dir = sort.desc ? -1 : 1
  return [...list].sort((a, b) => {
    const d = sort.col === 'when' ? byTime(a, b) : value(a, sort.col).localeCompare(value(b, sort.col))
    return dir * d || -byTime(a, b)
  })
}
