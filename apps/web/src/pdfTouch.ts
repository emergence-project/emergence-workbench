import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { ZOOM_MAX } from './viewZoom'

/** 쪽에 대한 비율 (0~1) */
export interface PageBox { x: number; y: number; w: number; h: number }
export interface AreaDraft { page: number; x0: number; y0: number; x: number; y: number }

/** 이만큼 누르고 있으면 영역 잡기가 시작된다 (브라우저가 글을 고르는 때와 비슷하게) */
const HOLD_MS = 450
/** 이보다 움직였으면 누르고 있는 것이 아니라 미는 것이다 (px) */
const SLOP = 10
const TAP_MS = 300

export const draftBox = (a: AreaDraft): PageBox => ({ x: Math.min(a.x0, a.x), y: Math.min(a.y0, a.y), w: Math.abs(a.x - a.x0), h: Math.abs(a.y - a.y0) })
/** 누르고만 떼면 영역이 아니다: 아무 일도 없다 */
export const bigEnough = (b: PageBox): boolean => b.w >= 0.02 && b.h >= 0.01
/** 벌린 만큼의 배율. 폭에 맞춘 것보다 작아지지 않는다 */
export const pinchZoom = (from: number, ratio: number): number => Math.min(ZOOM_MAX, Math.max(1, Math.round(from * ratio * 100) / 100))

const part = (v: number, all: number) => Math.min(1, Math.max(0, v / (all || 1)))
export const pagePoint = (el: Element, x: number, y: number) => { const r = el.getBoundingClientRect(); return { x: part(x - r.left, r.width), y: part(y - r.top, r.height) } }

interface Handlers {
  zoom: number; setZoom(z: number): void; setPinching(on: boolean): void
  /** 글 · 링크 · 단추가 아닌 곳인가 */
  blank(at: EventTarget | null): boolean
  /** 잡는 중인 영역 (null = 그만둠) */
  draw(a: AreaDraft | null): void
  take(page: number, box: PageBox): void
}

/**
 * 폰에서 PDF를 손가락으로 (2027-01-02 사용자 승인 시안 phone-pdf-menu): 글이 없는 곳을 길게 누른 뒤 끌면 영역, 두 손가락으로 벌리면 PDF만 커지고, 두 번 누르면 폭에 맞춤과 두 배를 오간다.
 * 그냥 밀면 늘 넘어간다. React의 onTouchMove는 넘김을 막지 못해(passive) 직접 듣는다.
 */
export function usePdfTouch(wrap: RefObject<HTMLElement | null>, on: boolean, scale: number, handlers: Handlers): { /** 벌리는 중이라 배율이 바뀐 자리를 여기서 맞춘다 */ focused(): boolean } {
  const now = useRef(handlers)
  now.current = handlers
  /** 손가락 아래에 머물 자리: 쪽 안의 비율과 화면의 점 */
  const focus = useRef<{ el: Element; fx: number; fy: number; x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const f = focus.current, c = wrap.current
    if (!f || !c) return
    const r = f.el.getBoundingClientRect()
    c.scrollLeft += r.left + f.fx * r.width - f.x
    c.scrollTop += r.top + f.fy * r.height - f.y
  }, [scale, wrap])

  useEffect(() => {
    const c = wrap.current
    if (!on || !c) return
    let hold = 0, forget = 0
    let area: { el: Element; draft: AreaDraft } | null = null
    let pinch: { dist: number; zoom: number } | null = null
    let from: { x: number; y: number; at: number } | null = null
    let tap: { x: number; y: number; at: number } | null = null
    const aim = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest('.pdf-page') ?? c.querySelector('.pdf-page')
      if (!el) return
      const r = el.getBoundingClientRect()
      focus.current = { el, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height, x, y }
      window.clearTimeout(forget)
    }
    const release = () => { window.clearTimeout(forget); forget = window.setTimeout(() => { focus.current = null }, 300) }
    const spread = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]]
      return a && b ? { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } : null
    }
    const stopArea = () => { window.clearTimeout(hold); if (area) { area = null; now.current.draw(null) } }
    const start = (e: TouchEvent) => {
      const two = spread(e)
      if (two) {
        e.preventDefault()
        stopArea()
        from = tap = null
        pinch = { dist: two.dist, zoom: now.current.zoom }
        aim(two.x, two.y)
        now.current.setPinching(true)
        return
      }
      const t = e.touches[0]
      if (!t) return
      from = { x: t.clientX, y: t.clientY, at: Date.now() }
      const el = e.target instanceof Element ? e.target.closest('.pdf-page') : null
      if (!el || !now.current.blank(e.target)) return
      window.clearTimeout(hold)
      hold = window.setTimeout(() => {
        const at = pagePoint(el, t.clientX, t.clientY)
        area = { el, draft: { page: Number(el.getAttribute('data-page')), x0: at.x, y0: at.y, ...at } }
        window.getSelection()?.removeAllRanges()
        // 아이폰의 사파리에는 떨림이 없다
        if ('vibrate' in navigator) navigator.vibrate(12)
        now.current.draw(area.draft)
      }, HOLD_MS)
    }
    const move = (e: TouchEvent) => {
      const two = pinch && spread(e)
      if (pinch && two) {
        e.preventDefault()
        if (focus.current) { focus.current.x = two.x; focus.current.y = two.y }
        now.current.setZoom(pinchZoom(pinch.zoom, two.dist / (pinch.dist || 1)))
        return
      }
      const t = e.touches[0]
      if (!t) return
      if (area) {
        e.preventDefault()
        area.draft = { ...area.draft, ...pagePoint(area.el, t.clientX, t.clientY) }
        now.current.draw(area.draft)
      } else if (from && Math.hypot(t.clientX - from.x, t.clientY - from.y) > SLOP) { window.clearTimeout(hold); from = tap = null }
    }
    const end = (e: TouchEvent) => {
      window.clearTimeout(hold)
      if (pinch) { if (e.touches.length < 2) { pinch = null; release(); now.current.setPinching(false) } return }
      if (area) {
        // 뒤따르는 누르기가 방금 잡은 영역을 풀지 않게
        e.preventDefault()
        const { draft } = area, box = draftBox(draft)
        stopArea()
        if (bigEnough(box)) now.current.take(draft.page, box)
        return
      }
      if (!from || Date.now() - from.at > TAP_MS || !(e.target instanceof Element) || e.target.closest('a, button')) { tap = null; return }
      if (tap && from.at - tap.at < TAP_MS && Math.hypot(from.x - tap.x, from.y - tap.y) < 30) {
        e.preventDefault()
        aim(from.x, from.y)
        now.current.setZoom(now.current.zoom === 1 ? 2 : 1)
        release()
        tap = null
      } else tap = { x: from.x, y: from.y, at: Date.now() }
    }
    const cancel = () => { stopArea(); from = tap = null; if (pinch) { pinch = null; release(); now.current.setPinching(false) } }
    const menu = (e: Event) => { if (area || now.current.blank(e.target)) e.preventDefault() }
    const hard = { passive: false }
    c.addEventListener('touchstart', start, hard)
    c.addEventListener('touchmove', move, hard)
    c.addEventListener('touchend', end, hard)
    c.addEventListener('touchcancel', cancel)
    c.addEventListener('contextmenu', menu)
    return () => {
      cancel(); window.clearTimeout(forget)
      c.removeEventListener('touchstart', start); c.removeEventListener('touchmove', move); c.removeEventListener('touchend', end)
      c.removeEventListener('touchcancel', cancel); c.removeEventListener('contextmenu', menu)
    }
  }, [on, wrap])
  return { focused: () => !!focus.current }
}
