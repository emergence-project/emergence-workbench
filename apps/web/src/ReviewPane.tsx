import { useEffect, useMemo, useRef } from 'react'
import type { EditReviewRow, EditSuggestion } from './api'
import { useConceptRender } from './conceptRender'
import { InlineReview } from './InlineEdits'
import { LeftDrafts } from './LeftDrafts'
import { useRightMode } from './noteScreen'
import { useAgentEdits } from './projectQueries'
import { LIBRARY_SCOPE, SuggestionCard } from './SuggestionReview'
import { inReviewTarget, useSuggestionReview } from './suggestionView'
import { t } from './i18n'
import { Empty } from './parts/Empty'

/**
 * 지금 연 문서에서 정하기를 기다리는 것: 제안(본문이 알린 차례대로, 본문이 없으면 온 차례)과 에이전트가 이미 고쳐 검토를 기다리는 곳.
 * 레일의 주황 수(count)와 수정 검토 칸이 같은 계산을 쓴다. 에이전트 고침은 한 번에 정하는 묶음마다 하나로 센다 (12/23)
 */
export function useReviewItems(): { suggestions: EditSuggestion[]; edits: EditReviewRow[]; count: number; scope: string; order: string[]; focus: string | null; nonce: number } {
  const review = useSuggestionReview()
  const target = review.target
  const scope = target?.scope ?? ''
  // 문서가 열려 있을 때만 받는다 (레일은 어느 화면에나 있다). 본문과 같은 화면 캐시
  const data = useAgentEdits(scope, !!target).data
  return useMemo(() => {
    const order = review.order
    const at = (id: string) => { const i = order.indexOf(id); return i < 0 ? order.length : i }
    const suggestions = target && data ? data.suggestions.filter((s) => inReviewTarget(target, s.target)).sort((a, b) => at(a.id) - at(b.id) || a.at.localeCompare(b.at)) : []
    const edits = target && data ? data.reviews.filter((r) => inReviewTarget(target, r.target)) : []
    return { suggestions, edits, count: suggestions.length + edits.reduce((n, r) => n + r.bundles, 0), scope, order: suggestions.map((s) => s.id), focus: review.focus, nonce: review.nonce }
  }, [target, data, review.order, review.focus, review.nonce, scope])
}

/** LaTeX 노트는 본문이 차례를 알리지 않지만 편집기가 그 줄로 간다 (Manuscript.tsx) */
const isTex = (s: EditSuggestion) => s.target.kind === 'note' && s.target.file.endsWith('.tex')

/**
 * 오른쪽 사이드바의 「수정 검토」 칸: 지금 문서의 제안을 판단 카드로 차례대로, 그 아래 에이전트가 이미 고쳐 검토를 기다리는 곳(기록 안의 것과 같은 작은 검토).
 * 누른 제안의 카드로 가서 고른 바탕으로 보인다. 기다리는 것이 없으면 그렇다고 적는다
 */
export function SuggestionReviewPane() {
  const { suggestions, edits, scope, order, focus, nonce } = useReviewItems()
  const options = useConceptRender(scope === LIBRARY_SCOPE || !scope ? undefined : scope)
  const target = useSuggestionReview().target
  const shown = useRightMode() === 'review'
  const inBody = useSuggestionReview().order
  const els = useRef(new Map<string, HTMLElement>())
  useEffect(() => { if (focus && shown) els.current.get(focus)?.scrollIntoView({ block: 'nearest' }) }, [focus, nonce, shown, suggestions.length])
  return (
    <div className="rs-scroll ns-pane" data-ui="제안 검토 칸">
      {suggestions.map((s) => <SuggestionCard key={s.id} s={s} rid={scope} options={options} n={order.indexOf(s.id) + 1} on={s.id === focus} noSpot={!inBody.includes(s.id) && !isTex(s)}
        cardRef={(el) => { if (el) els.current.set(s.id, el); else els.current.delete(s.id) }} />)}
      {target && <LeftDrafts match={(tg) => inReviewTarget(target, tg) && (tg.kind === 'concept' || tg.rid === target.scope)} open={edits.map((r) => r.key)} />}
      {edits.length > 0 && <div className="ie" data-ui="칸 안 수정 검토">{edits.map((r) => <InlineReview key={r.key} row={r} rid={scope} />)}</div>}
      {!suggestions.length && !edits.length && <Empty className="ns-empty">{t('이 문서에 기다리는 제안이나 에이전트 수정이 없습니다.', 'Nothing waits on this document: no suggestions or agent edits.')}</Empty>}
    </div>
  )
}
