import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { EditTarget } from './api'
import { t } from './i18n'
import { openRight } from './noteScreen'
import type { Draw } from './reviewPlace'
import { go, type Route } from './router'

/**
 * 오른쪽 레일의 「수정 검토」 칸 (12/1 사용자 결정 「정보 = 지금 상태와 지난 이력, 기록 = 대화, 아직 정하지 않은 고침은 따로」, 시안 11절 나).
 * 지금 연 문서(노트 · 개념노트)의 정할 것이 「제안 n」으로 차례대로 보인다. 칸이 보이는 동안 본문에 바뀐 글과 「제안 n」 태그가 있고, 누르면 칸의 그 제안으로 간다(12/27).
 * (12/1 첫 판 #920은 정보 칸 자리를 잠시 차지하는 보기였다.)
 * 고른 칸에 열린 문서 화면(MarkdownNote.tsx · ConceptNotes.tsx, 목차를 알리는 그 탭)이 지금 문서를 알리고, 본문(NoteSuggestions.tsx)이 제안이 놓인 차례를 알리고,
 * 레일(RightRail.tsx)과 칸(SuggestionReview.tsx)이 함께 읽는 작은 상태
 */

/** 지금 연 문서: scope = 제안 목록의 범위(프로젝트 id 또는 library, GET /api/agent-edits?scope=), 노트면 file, 개념노트면 concept */
export type ReviewTarget = { scope: string; file: string } | { scope: string; concept: string }
const keyOf = (t: ReviewTarget | null) => (t ? `${t.scope}\n${'concept' in t ? `c:${t.concept}` : `f:${t.file}`}` : '')
/** 옛 배치(notes/)와 주제 폴더 경로가 섞여도 노트 폴더 이름으로 맞춘다 */
const folder = (f: string) => f.split('/').slice(-2).join('/')
export const sameReviewTarget = (a: ReviewTarget | null, b: ReviewTarget | null) => keyOf(a) === keyOf(b)
/** 그 고침 대상이 지금 문서의 것인가 */
export const inReviewTarget = (t: ReviewTarget, e: EditTarget): boolean =>
  'concept' in t ? e.kind === 'concept' && e.id === t.concept : e.kind === 'note' && (e.file === t.file || folder(e.file) === folder(t.file))

interface State {
  target: ReviewTarget | null
  /** 본문에 놓인 차례 (「제안 n」의 n). 본문이 떠 있지 않으면(고치는 중 등) 빈 목록이고 칸은 제안이 온 차례로 보인다 */
  order: string[]
  /** 누른 제안: 칸이 그 카드로 가고 본문의 칠이 진해진다 */
  focus: string | null
  nonce: number
  /** 수정 검토 칸에서 고른 제안. at = 고른 때: 본문이 뜨지 못한 채(고치는 중 등) 오래된 것은 쓰지 않는다. text = 파일에 있는 쪽 글 (LaTeX 편집기가 줄을 찾는다) */
  spot: { id: string; at: number; text?: string } | null
  /** 수정 검토 칸이 보이고 있다: 그동안만 본문에 바뀐 글과 태그를 표시한다 (12/27). 닫으면 본문은 지금 파일의 글뿐이다 */
  shown: boolean
  /** 본문이 쓰는 그리기: 칸의 바뀐 글이 본문과 같은 인용 번호 · 이름 칩으로 보인다 */
  draw: Draw | null
}

let state: State = { target: null, order: [], focus: null, nonce: 0, spot: null, shown: false, draw: null }
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

export const useSuggestionReview = () => useSyncExternalStore(subscribe, () => state, () => state)
const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** 지금 화면에 수정 검토 칸이 있는가: 제안을 받는 문서(Markdown 노트 · 개념노트)가 열려 있을 때 */
export const useReviewHere = () => useSuggestionReview().target !== null

/** 화면이 지금 연 문서를 알린다 (떠 있는 동안). null이면 알리지 않는다 */
export function useReviewTargetOwner(target: ReviewTarget | null) {
  const key = keyOf(target)
  useEffect(() => {
    if (!key || !target) return
    if (keyOf(state.target) !== key) set({ target, order: [] })
    return () => { if (keyOf(state.target) === key) set({ target: null, order: [] }) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- 같은 문서면 다시 알리지 않는다
}

/** 본문이 자기 제안의 차례를 알린다 */
export function publishReviewOrder(order: string[]) { if (!sameOrder(state.order, order)) set({ order }) }
/** 본문이 내려갈 때(다른 문서로 · 고치기 시작): 자기가 알린 차례면 지운다 */
export function retractReviewOrder(order: string[]) { if (order.length && sameOrder(state.order, order)) set({ order: [], focus: null }) }

/** 칠한 곳 · 태그를 눌렀다: 오른쪽 사이드바를 수정 검토 칸으로 열어 그 카드로 간다 */
export function openSuggestionReview(focus: string) {
  set({ focus, nonce: state.nonce + 1 })
  openRight('review')
}

export function routeOfTarget(tg: EditTarget): Route {
  if (tg.kind === 'concept') return { page: 'library', topic: tg.id }
  return tg.kind === 'task' ? { page: 'task', rid: tg.rid, task: tg.id } : { page: 'part', rid: tg.rid, file: tg.file }
}

/** 칸에서 본문으로 (12/2 할 일 38): 그 문서가 열려 있지 않으면 열고, 본문이 그 문단으로 간다. 본문의 표시는 칸이 보일 때만 있어 칸도 연다 */
export function showSuggestionSpot(id: string, e: EditTarget, text?: string) {
  set({ focus: id, nonce: state.nonce + 1, spot: { id, at: Date.now(), ...(text !== undefined && { text }) } })
  if (!state.target || !inReviewTarget(state.target, e)) go(routeOfTarget(e))
  if (!state.shown) openRight('review')
}
const SPOT_MS = 8000
/** 본문이 부른다: 이 본문의 제안을 골랐으면 한 번 받는다 */
export function takeSpot(ids: readonly string[]): { id: string; text?: string } | null {
  const s = state.spot
  if (!s || !ids.includes(s.id)) return null
  set({ spot: null })
  return Date.now() - s.at < SPOT_MS ? s : null
}

/** 본문에서 고치기를 막 시작한 제안과 커서를 둘 곳. 다른 패널에 다녀와 다시 뜬 편집기는 커서를 받지 않는다 */
type Caret = { x: number; y: number } | 'end'
let begun: { id: string; at: number; caret: Caret } | null = null
export function beginBodyEdit(id: string, caret: Caret = 'end') { begun = { id, at: Date.now(), caret } }
export const caretFor = (id: string): Caret | 'none' => (begun?.id === id && Date.now() - begun.at < 2000 ? begun.caret : 'none')

/** 본문에서 고친 글의 저장은 칸이 맡는다: 정한 뒤 다음 제안으로 가는 일이 칸의 단추와 같다. 돌려주는 글 = 저장하지 못한 까닭 */
type Save = (id: string, text: string) => Promise<string | null>
let saver: Save | null = null
export function useReviewSaveOwner(save: Save) {
  const now = useRef(save)
  now.current = save
  useEffect(() => { const mine: Save = (id, text) => now.current(id, text); saver = mine; return () => { if (saver === mine) saver = null } }, [])
}
export const saveSuggestion: Save = async (id, text) => (saver ? saver(id, text) : t('「수정 검토」 패널을 열면 저장할 수 있습니다.', 'Open the Edit review panel to save.'))

/** 수정 검토 칸이 보이는 동안 알린다 */
export function useReviewShownOwner(shown: boolean) {
  useEffect(() => { if (!shown) return; set({ shown: true }); return () => set({ shown: false }) }, [shown])
}
/** 본문이 자기 그리기를 알린다 (지금 문서의 본문만) */
export function useReviewDrawOwner(draw: Draw | null) {
  useEffect(() => { if (!draw) return; set({ draw }); return () => { if (state.draw === draw) set({ draw: null }) } }, [draw])
}
