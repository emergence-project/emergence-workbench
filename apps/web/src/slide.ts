import { useLayoutEffect, useRef, type RefObject } from 'react'

/** 줄이 미끄러지는 시간: 레일 단추처럼 짧은 거리, 작업 목록처럼 여러 줄을 건너는 거리 */
export const SLIDE_SHORT = 150
export const SLIDE_LONG = 250

/** 자리가 바뀐 것마다 옮긴 거리 (앞 자리 - 새 자리). 처음 보이는 것은 미끄러질 데가 없어 뺀다. lead = 가장 멀리 간 것 */
export function slides(before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>): { by: Map<string, number>; lead?: string } {
  const by = new Map<string, number>()
  let lead: string | undefined
  for (const [id, top] of after) {
    const was = before.get(id)
    if (was === undefined || was === top) continue
    by.set(id, was - top)
    if (lead === undefined || Math.abs(was - top) > Math.abs(by.get(lead)!)) lead = id
  }
  return { by, ...(lead !== undefined && { lead }) }
}

const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * 순서가 바뀌면 box 안의 [attr] 요소들이 새 자리로 미끄러진다 (FLIP). order = 지금 보이는 순서.
 * 줄을 펼치거나 접어 키가 바뀐 것은 순서가 바뀐 것이 아니다: 자리만 다시 재 둔다.
 * 미끄러지는 동안 가장 멀리 가는 것에 data-slide를 붙인다 (다른 줄 위로 지나가게 CSS가 쓴다). 「동작 줄이기」면 바로 바뀐다
 */
export function useSlide(box: RefObject<HTMLElement | null>, order: string, attr: string, ms = SLIDE_SHORT) {
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const all = () => [...el.querySelectorAll<HTMLElement>(`[${attr}]`)]
    const measure = () => new Map(all().map((x) => [x.getAttribute(attr)!, x.offsetTop]))
    const next = measure(), { by, lead } = slides(tops.current, next)
    tops.current = next
    if (by.size && !calm()) for (const x of all()) {
      const id = x.getAttribute(attr)!, d = by.get(id)
      if (d === undefined) continue
      const move = x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: ms, easing: 'ease' })
      if (id !== lead) continue
      x.dataset.slide = ''
      const end = () => { delete x.dataset.slide }
      move.finished.then(end, end)
    }
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => { tops.current = measure() })
    watch.observe(el)
    return () => watch.disconnect()
  }, [box, order, attr, ms])
}
