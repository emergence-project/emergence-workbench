import { createContext, useContext, useEffect, useRef } from 'react'
import type { FeedbackItem } from './api'
import { t } from './i18n'
import { href, parseRoute, type Route } from './router'

/**
 * 피드백 한 항목을 가리키는 주소 #/feedback/<키> (11/19 "그 링크를 앱 안에서 바로 볼 수 있어야"):
 * 그 항목이 보이게 거르기를 풀고, 펼쳐서(표의 줄 · 접힌 한 줄 · 처리한 것 묶음) 처리 기록 · 답까지 보이고, 그 자리로 내린다.
 */
export const FeedbackFocus = createContext<string | undefined>(undefined)

type FeedbackAt = Extract<Route, { page: 'feedback' }>

/**
 * 펼친 항목을 주소에 적는다 (12/26). 전에는 줄을 눌러 펼쳐도 주소가 앞에 링크로 연 항목에 머물러, 에이전트에게 가는 「지금 화면」과 붙인 부위가 다른 항목을 가리켰다.
 * 방문 기록은 늘리지 않고 화면도 다시 고르지 않는다(거르기 · 스크롤은 그대로). 다른 화면으로 옮겨 간 뒤에는 적지 않는다
 */
export function showFeedbackAt(at: Omit<FeedbackAt, 'page'>): void {
  const next = href({ page: 'feedback', ...at })
  if (parseRoute(location.hash).page === 'feedback' && location.hash !== next) history.replaceState(history.state, '', next)
}

/** 펼친 것을 주소에만 적으므로, 화면이 아는 주소(focus)는 그대로인데 주소만 바뀌는 이동(레일의 피드백, 앞에 연 항목의 링크)은 여기서 듣는다 */
export function useFeedbackMoves(onMove: (at: FeedbackAt) => void): void {
  const last = useRef(onMove)
  last.current = onMove
  useEffect(() => {
    const on = () => { const r = parseRoute(location.hash); if (r.page === 'feedback') last.current(r) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
}

/** 그 항목이 보이게 하고(reveal: 거르기를 풀고 접힌 끝남을 편다) 그 자리로 내린다. 못 찾으면 true */
export function useFeedbackFocus(focus: string | undefined, entries: FeedbackItem[] | null, reveal: (item: FeedbackItem) => void): boolean {
  const item = focus && entries ? entries.find((e) => e.key === focus) : undefined
  useEffect(() => {
    if (!item) return
    reveal(item)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 주소가 바뀌거나 처음 읽었을 때만
  }, [focus, !!item])
  const scrolled = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!focus || scrolled.current === focus) return
    const el = document.querySelector(`[data-fb-key="${CSS.escape(focus)}"]`)
    if (el) { scrolled.current = focus; el.scrollIntoView({ block: 'start' }) }
  })
  return !!focus && !!entries && !item
}

/** 표 보기: 주소가 가리키는 줄을 펼친다 */
export function useFocusOpen(list: FeedbackItem[], open: (k: string) => void, keyOf: (e: FeedbackItem) => string) {
  const focus = useContext(FeedbackFocus)
  const item = focus ? list.find((e) => e.key === focus) : undefined
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 그 항목이 목록에 들어올 때 한 번
  useEffect(() => { if (item) open(keyOf(item)) }, [focus, !!item])
}

export const FocusMissing = ({ focus }: { focus: string }) => <p className="muted" data-ui="못 찾은 피드백">{t('그 피드백을 찾지 못했습니다', 'Could not find that feedback')}: <span className="mono">{focus}</span></p>
