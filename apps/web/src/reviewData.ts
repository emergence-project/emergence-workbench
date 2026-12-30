// 수정 검토 칸(ReviewPane.tsx) · 본문의 표시(NoteSuggestions.tsx) · 왼쪽 「수정 검토」 화면(ReviewNote.tsx)이 함께 쓰는 자료: 문서의 제안 목록과, 하나나 묶음을 정하는 일 (12/27)
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef } from 'react'
import { agentEditsApi, ConflictError, type EditReview, type EditSuggestion } from './api'
import { t } from './i18n'
import { useAgentEdits } from './projectQueries'
import { qk } from './queries'
import { countOf, itemsOf, type ReviewGroup, type ReviewItem } from './reviewItems'
import { inReviewTarget, useSuggestionReview } from './suggestionView'

/** 지금 연 문서에서 정하기를 기다리는 것의 수: 레일의 주황 수와 칸의 머리줄이 같은 수를 쓴다. 문서가 열려 있을 때만 목록을 받는다 (본문과 같은 화면 캐시) */
export function useReviewCount(): { count: number; scope: string; /** 이미 고친 것이 있으면 그 검토 (「넓게 보기」가 연다) */ key?: string } {
  const { target } = useSuggestionReview(), scope = target?.scope ?? ''
  const data = useAgentEdits(scope, !!target).data
  return useMemo(() => {
    if (!target || !data) return { count: 0, scope }
    const rows = data.reviews.filter((r) => inReviewTarget(target, r.target))
    return { count: countOf(data.suggestions.filter((s) => inReviewTarget(target, s.target)), rows), scope, ...(rows[0] && { key: rows[0].key }) }
  }, [target, data, scope])
}

/** 다시 그릴 때마다 새로 생기는 목록을, 든 것이 같으면 앞의 것으로 */
function useSame<T>(list: readonly T[]): readonly T[] {
  const kept = useRef(list)
  if (kept.current.length !== list.length || kept.current.some((x, i) => x !== list[i])) kept.current = list
  return kept.current
}

/** 목록의 줄(rows)과 기다리는 제안(held)의 내용. on: 보일 때만 고침의 내용을 받는다 */
export function useReviewItems(scope: string, rows: readonly { key: string }[], held: readonly EditSuggestion[], on = true): { items: ReviewItem[]; reviews: readonly EditReview[]; loading: boolean } {
  const got = useQueries({ queries: on ? rows.map((r) => ({ queryKey: qk.agentEditReview(scope, r.key), queryFn: () => agentEditsApi.review(r.key).then((x) => x.review) })) : [] })
  const reviews = useSame(got.flatMap((q) => (q.data ? [q.data] : [])))
  const items = useMemo(() => itemsOf(held, reviews), [held, reviews])
  return { items, reviews, loading: got.some((q) => q.isPending) }
}

/** 지금 연 문서의 제안들. on: 칸이 보일 때만 고침의 내용을 받는다 */
export function useDocItems(on: boolean): ReturnType<typeof useReviewItems> {
  const { target } = useSuggestionReview(), scope = target?.scope ?? ''
  const data = useAgentEdits(scope, !!target).data
  const rows = useMemo(() => (target && data ? data.reviews.filter((r) => inReviewTarget(target, r.target)) : []), [target, data])
  const held = useMemo(() => (target && data ? data.suggestions.filter((s) => inReviewTarget(target, s.target)) : []), [target, data])
  const got = useReviewItems(scope, rows, held, on)
  return { ...got, loading: !!target && (!data || got.loading) }
}

const changed = () => t('그사이 노트가 바뀌었습니다. 다시 읽었습니다.', 'The note changed in the meantime. Read it again.')
const why = (e: unknown) => (e instanceof ConflictError || (e instanceof Error && /409|바뀌었|changed/.test(e.message)) ? changed() : e instanceof Error ? e.message : String(e))

/** 제안을 정한다. 아직 넣지 않은 제안의 승인은 파일에 쓰고, 이미 들어간 고침의 승인은 파일을 그대로 둔다. 거절은 버리기와 되돌리기다 */
export function useReviewActions(scope: string) {
  const client = useQueryClient()
  // 작업의 글을 정하면 그 작업도 다시 읽는다 (명세 156 PR 5)
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: qk.agentEdits(scope) }), client.invalidateQueries({ queryKey: qk.tasks(scope) })])
  /** 앞의 것을 정한 뒤의 검토: 자리 번호와 hash가 바뀌므로 늘 가장 새 것을 쓴다 */
  const fresh = (rv: EditReview) => client.getQueryData<EditReview | null>(qk.agentEditReview(scope, rv.key)) ?? rv
  const keep = (key: string, rv: EditReview | null) => client.setQueryData(qk.agentEditReview(scope, key), rv)
  const one = async (x: ReviewItem, take: boolean, text?: string) => {
    if (x.s) { await agentEditsApi.decideSuggestion(x.s.id, take, text === undefined ? undefined : { text, seen: x.s.after }); return }
    const { rv: seen, h: was } = x.edit!, rv = fresh(seen)
    const h = rv.hunks.find((y) => y.id === was.id && y.current === was.current && y.base === was.base) ?? rv.hunks.find((y) => y.current === was.current && y.base === was.base)
    if (!h) throw new Error(changed())
    keep(rv.key, (await agentEditsApi.decide(rv.key, rv.hash, h.id, text !== undefined ? 'edit' : take ? 'accept' : 'revert', text)).review)
  }
  const run = async <T,>(work: () => Promise<T>): Promise<T> => {
    try { return await work() } catch (e) { throw new Error(why(e)) } finally { void refresh() }
  }
  return {
    refresh,
    decide: (x: ReviewItem, take: boolean, text?: string) => run(() => one(x, take, text)),
    /** 화면에 보인 제안을 하나씩 승인한다 (명세 156 PR 4). 그사이 바뀐 것은 두고, 돌려주는 수 = 승인하지 못한 제안 */
    acceptSeen: (items: readonly ReviewItem[]) => run(async () => {
      let left = 0
      for (const x of items) try { await one(x, true, x.s?.after) } catch { left++ }
      return left
    }),
    /** 묶음을 모두 승인하거나 거절한다. 돌려주는 수 = 사용자가 다시 고친 글이라 되돌리지 않고 남긴 곳 */
    decideAll: (g: ReviewGroup, take: boolean) => run(async () => {
      let kept = 0
      for (const { rv: seen, b } of g.bundles) {
        const rv = fresh(seen), r = await agentEditsApi.decideBundle(rv.key, rv.hash, b.id, take ? 'accept' : 'revert')
        keep(rv.key, r.review)
        kept += r.kept
      }
      for (const x of g.items) if (x.s) await one(x, take)
      return kept
    }),
  }
}
