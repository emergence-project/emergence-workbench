import type { FeedbackItem, FeedbackState } from '@rw/core/contract/feedback'

/** 하지 않기로 한 처음 항목: 다시 받은 것은 이번에는 하자는 말일 수 있어 붙이지 않는다 */
const NOT_DONE: readonly FeedbackState[] = ['나중에', '거절', '보류']

/**
 * 같은 에이전트 제안(보고 id)으로 또 생긴 항목 → 처음 항목 (12/27: 두 번 받은 보고 13건이 항목마다 새 대화를 열게 했다). 최근 것부터 온 목록을 받는다.
 * 손대지 않은 항목만: 처리 기록 · 판정 · 코멘트가 있으면 따로 둔다. 파일에는 아무것도 적지 않는다
 */
export function sameReport(all: FeedbackItem[]): Map<FeedbackItem, FeedbackItem> {
  const firsts = new Map<string, FeedbackItem>()
  for (const e of all) if (e.report && !e.source) firsts.set(e.report, e)
  const out = new Map<FeedbackItem, FeedbackItem>()
  for (const e of all) {
    const first = e.report && !e.source ? firsts.get(e.report) : undefined
    if (!first || first === e || e.status || e.review || e.comments?.length) continue
    if (!first.status || !NOT_DONE.includes(first.status.state)) out.set(e, first)
  }
  return out
}
