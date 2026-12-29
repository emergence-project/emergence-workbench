// 제안 목록을 다루는 일: 묶음 접기, 정한 뒤 다음 제안으로 가기, 글쇠. 오른쪽 「수정 검토」 칸(ReviewPane.tsx)과 왼쪽 「수정 검토」 화면(ReviewNote.tsx)이 같다 (12/28)
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { EditReview } from './api'
import { keptLine } from './EditBundles'
import { settleHunkDrafts } from './hunkEdit'
import type { useReviewActions } from './reviewData'
import { heldReview, nextOf, type ReviewGroup, type ReviewItem } from './reviewItems'

/**
 * groups: 보이는 차례의 묶음들. focus: 보고 있는 제안(nonce가 바뀌면 같은 것도 다시 고른 것), onPick: 제안을 골랐다.
 * ↑↓로 옮기고 ⌘↵로 승인한다. 하나를 정하면 다음 제안으로 간다
 */
export function useReviewList({ groups, reviews, focus, nonce = 0, shown = true, acts, onPick }: {
  groups: readonly ReviewGroup[]; reviews: readonly EditReview[]; focus: string | null; nonce?: number; shown?: boolean
  acts: ReturnType<typeof useReviewActions>; onPick(x: ReviewItem): void
}) {
  const flat = groups.flatMap((g) => g.items)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const els = useRef(new Map<string, HTMLElement>())
  /** 키보드로 옮겼거나 정한 뒤: 그 제안이 그려지면 글쇠를 받게 한다 */
  const catchKeys = useRef<string | null>(null)
  // 적던 글: 정해진 검토의 것은 남은 글로 보인다 (LeftDrafts)
  useEffect(() => { for (const rv of reviews) settleHunkDrafts(rv.key, rv.hunks) }, [reviews])
  useEffect(() => { for (const g of groups) for (const x of g.items) if (x.s) { const d = heldReview(x.s); settleHunkDrafts(d.rv.key, d.rv.hunks) } }, [groups])
  // 고른 제안의 묶음이 접혀 있으면 편다
  useEffect(() => { const g = groups.find((v) => v.items.some((x) => x.id === focus)); if (g) setFolded((f) => (f[g.id] ? { ...f, [g.id]: false } : f)) }, [focus, nonce]) // eslint-disable-line react-hooks/exhaustive-deps -- 고를 때만: 그 뒤에 접는 것은 막지 않는다
  useLayoutEffect(() => {
    const el = focus && shown ? els.current.get(focus) : undefined
    if (!el) return
    el.scrollIntoView({ block: 'nearest' })
    if (catchKeys.current === focus) { catchKeys.current = null; el.focus({ preventScroll: true }) }
  }, [focus, nonce, shown, flat.length])
  const pick = (x: ReviewItem, keys = false) => { if (keys) catchKeys.current = x.id; onPick(x) }
  /** 정하고, 되면 다음 제안으로. 돌려주는 글 = 정하지 못한 까닭 */
  const settle = async (gone: string[], work: () => Promise<number | void>, told: (n: number) => string = keptLine): Promise<string | null> => {
    setBusy(true); setFail(null)
    try {
      const kept = await work()
      if (kept) setFail(told(kept))
      const id = nextOf(flat, gone), next = id && flat.find((x) => x.id === id)
      if (next) pick(next, true)
      return null
    } catch (e) { const why = e instanceof Error ? e.message : String(e); setFail(why); return why } finally { setBusy(false) }
  }
  const decide = (x: ReviewItem, take: boolean, text?: string) => settle([x.id], () => acts.decide(x, take, text))
  const press = (e: React.KeyboardEvent) => {
    if (e.target instanceof Element && e.target.closest('textarea, input, select, [contenteditable="true"], [role="menu"]')) return
    const i = flat.findIndex((x) => x.id === (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-review-id]')?.dataset.reviewId : undefined))
    const at = i >= 0 ? i : flat.findIndex((x) => x.id === focus), open = groups.flatMap((g) => (folded[g.id] ? [] : g.items))
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey && !e.altKey) {
      const k = open.indexOf(flat[at]!), next = open[k < 0 ? 0 : k + (e.key === 'ArrowDown' ? 1 : -1)]
      e.preventDefault()
      if (next) pick(next, true)
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy && flat[at] && open.includes(flat[at]) && !flat[at].s?.revising) { e.preventDefault(); void decide(flat[at], true) }
  }
  return {
    busy, fail, decide, press,
    settle,
    decideAll: (g: ReviewGroup, take: boolean) => settle(g.items.map((x) => x.id), () => acts.decideAll(g, take)),
    pick: (x: ReviewItem) => pick(x),
    isOpen: (g: ReviewGroup) => !folded[g.id],
    toggle: (g: ReviewGroup) => setFolded((f) => ({ ...f, [g.id]: !f[g.id] })),
    refOf: (id: string) => (el: HTMLElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id) },
  }
}
