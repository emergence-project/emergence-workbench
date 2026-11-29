import type { FeedbackItem } from './api'
import { answerParts } from './feedbackAnswerKind'
import { feedbackBucket } from './feedbackBuckets'
import { userTurn } from '@rw/core'

/**
 * 피드백 화면의 한 목록 (11/30 사용자 결정 「사용자에게 요청하는 상태와 피드백의 상태를 구분」, 시안 안 B):
 * 차례 고르기(확인 필요 · 대기 · 완료 · 전체)를 없애고, 기록 칸과 같은 차례로 놓는다:
 * 내 차례(결정 필요 → 확인만) → 에이전트 차례(대기) → 접힌 끝남(완료).
 * 처리 상태(표의 「상태」 칸과 같은 말)와 유형(수정 · 질문 · 제안)은 필터 메뉴(깔때기)의 체크 항목이다.
 */

/** 차례: 0 결정 필요 · 1 확인만 · 2 에이전트 차례 · 3 끝남 */
export type TurnRank = 0 | 1 | 2 | 3
export function turnRank(e: FeedbackItem, now = Date.now()): TurnRank {
  const turn = userTurn(e, now)
  if (turn === 'answer') return 0
  if (turn === 'confirm') return 1
  return feedbackBucket(e, now) === '완료' ? 3 : 2
}
export const isDone = (e: FeedbackItem, now = Date.now()) => turnRank(e, now) === 3
export const isMyTurn = (e: FeedbackItem, now = Date.now()) => turnRank(e, now) <= 1

/** 처리 상태: 표의 상태 칸과 같은 값 (대기 · 반영 · 답변 · 동의 · 확인 필요(「질의」) · 나중에 · 거절 · 끝남) */
export type StateKey = ReturnType<typeof answerParts>['state']
export const STATE_ORDER: StateKey[] = ['대기', '확인 필요', '동의', '반영', '답변', '나중에', '거절', '끝남']
export const stateKey = (e: FeedbackItem): StateKey => answerParts(e).state

/** 유형: 사용자가 고른 수정 · 질문 · 제안. 그 전(10/9 전)의 항목이나 고르지 않은 것은 「없음」 */
export const TYPE_KEYS = ['수정', '질문', '제안'] as const
export type TypeKey = typeof TYPE_KEYS[number] | '없음'
const isType = (k: string): k is typeof TYPE_KEYS[number] => TYPE_KEYS.some((x) => x === k)
export function typeKey(e: FeedbackItem): TypeKey {
  const k = e.status?.kind ?? e.kind
  return isType(k) ? k : '없음'
}

/** 숨긴 상태 · 유형을 빼고 남긴 목록 */
export function filterFeedback(list: readonly FeedbackItem[], hiddenStates: ReadonlySet<string>, hiddenTypes: ReadonlySet<string>): FeedbackItem[] {
  return list.filter((e) => !hiddenStates.has(stateKey(e)) && !hiddenTypes.has(typeKey(e)))
}

/** 차례대로, 차례 안에서는 시각 순 (newest: 최근 것 먼저) */
export function byTurn(list: readonly FeedbackItem[], newest: boolean, now = Date.now()): FeedbackItem[] {
  const rank = new Map(list.map((e) => [e, turnRank(e, now)]))
  return [...list].sort((a, b) => {
    const d = `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.n - b.n
    return (rank.get(a) ?? 0) - (rank.get(b) ?? 0) || (newest ? -d : d)
  })
}
