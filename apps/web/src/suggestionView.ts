import { useSyncExternalStore } from 'react'
import { openRight } from './noteScreen'

/**
 * 「수정 검토」 보기 (12/1 사용자 결정 「카드 통일」 › 제안: 본문에는 하이라이트, 자세히는 오른쪽 칸의 판단 카드).
 * 본문의 칠한 곳 · 「제안 n」 태그를 누르면 오른쪽 사이드바의 정보 칸 자리에 그 문서의 제안이 판단 카드로 차례대로 보인다
 * (문서 편집 이력의 시계처럼 정보 칸의 보기 하나. 레일에 칸을 더하지 않는다).
 * 본문(NoteSuggestions.tsx)과 오른쪽 칸(SuggestionReview.tsx · RightSidebar.tsx)이 함께 읽는 작은 상태
 */
export interface ReviewDoc {
  /** 제안 목록의 범위: 프로젝트 id 또는 library (GET /api/agent-edits?scope=) */
  scope: string
  /** 그 문서의 제안 id, 본문에 놓인 차례대로 (「제안 n」의 n) */
  order: string[]
}
interface State { doc: ReviewDoc | null; on: boolean; focus: string | null; nonce: number }

let state: State = { doc: null, on: false, focus: null, nonce: 0 }
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

export const useSuggestionReview = () => useSyncExternalStore(subscribe, () => state)
const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** 본문이 자기 제안의 차례를 알린다. 보기가 열려 있고 그 문서의 것이면 카드 차례도 따라 바뀐다 */
export function publishReviewDoc(doc: ReviewDoc) {
  const mine = state.doc && state.doc.scope === doc.scope && state.doc.order.some((id) => doc.order.includes(id))
  if (state.on && !mine) return
  if (state.doc && state.doc.scope === doc.scope && sameOrder(state.doc.order, doc.order)) return
  set({ doc })
}

/** 본문이 내려갈 때(다른 문서로 · 고치기 시작): 그 문서의 보기였으면 끈다 */
export function retractReviewDoc(doc: ReviewDoc) {
  if (state.doc && state.doc.scope === doc.scope && sameOrder(state.doc.order, doc.order)) set({ doc: null, on: false, focus: null })
}

/** 칠한 곳 · 태그를 눌렀다: 보기를 켜고 오른쪽 사이드바를 열어 그 카드로 간다 */
export function openSuggestionReview(doc: ReviewDoc, focus: string) {
  set({ doc, on: true, focus, nonce: state.nonce + 1 })
  openRight('info')
}

export function closeSuggestionReview() { set({ on: false, focus: null }) }
