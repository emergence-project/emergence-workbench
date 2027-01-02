import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { menuPlace, type Anchor, type MenuPlace } from '../menuPlace'
import { usePhoneBack } from '../phoneBack'
import { usePhone } from '../phoneLayout'
import { useDismiss } from '../useDismiss'

/** 메뉴가 들어갈 창 크기. 폰에서는 넘친 메뉴가 innerWidth를 넓히니 문서 폭으로 잰다 (tipPlace.ts와 같이) */
const viewSize = () => ({ width: Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth), height: window.innerHeight })

const boxOf = (a: RefObject<Element | null> | Anchor): Anchor | null => 'current' in a ? a.current?.getBoundingClientRect() ?? null : a

type PlaceOpts = { align?: 'start' | 'end'; up?: boolean; side?: 'below' | 'right' }
/** 그린 것(el)을 재어 기준 옆 창 안의 자리를 정한다 (menuPlace.ts) */
function placeOf(anchor: RefObject<Element | null> | Anchor, el: HTMLElement | null, opts: PlaceOpts): MenuPlace | null {
  const a = boxOf(anchor)
  return el && a ? menuPlace(a, { width: el.offsetWidth, height: el.scrollHeight }, viewSize(), opts) : null
}
const same = (a: MenuPlace | null, b: MenuPlace | null) => a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.bottom === b.bottom && a.maxHeight === b.maxHeight)

/** 띄운 것의 style: 자리를 잡기 전에는 안 보이게(visibility로 숨기면 안의 autoFocus가 커서를 못 받아 opacity로). 화면 CSS의 옛 자리(right · top)는 덮는다 */
export function placeStyle(at: MenuPlace | null): CSSProperties {
  const p = at ?? { left: 0, top: 0 }
  return {
    position: 'fixed', right: 'auto', left: p.left, top: p.top ?? 'auto', bottom: p.bottom ?? 'auto',
    ...(p.maxHeight !== undefined && { maxHeight: p.maxHeight, overflowY: 'auto' as const }), ...(!at && { opacity: 0 }),
  }
}

/**
 * 브라우저의 popover(맨 위 층)로 띄운 것의 자리 (분류 고르기 · 열 고르기): 열려 있는 동안 기준을 따라가고 크기가 바뀌면 다시 잰다.
 * 띄우기는 브라우저가 하니 자리만 이 부품과 같은 셈(menuPlace)으로 정한다.
 */
export function useFollowPlace(anchor: RefObject<Element | null>, el: RefObject<HTMLElement | null>, open: boolean, opts: PlaceOpts = {}) {
  const [at, setAt] = useState<MenuPlace | null>(null)
  const { align = 'end', up = false, side = 'below' } = opts
  useLayoutEffect(() => {
    if (!open) { setAt(null); return }
    const fit = () => { const next = placeOf(anchor, el.current, { align, up, side }); setAt((prev) => same(prev, next) ? prev : next) }
    fit()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    if (el.current) ro?.observe(el.current)
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit, true) }
  }, [open, anchor, el, align, up, side])
  return at
}

/** 이 띄움 층을 품은 띄움 층에 안에서 열림(1) · 닫힘(-1)을 알린다 (React의 부모로 안다: 둘 다 body에 그려 DOM으로는 모른다) */
const Nested = createContext<((by: 1 | -1) => void) | null>(null)

/**
 * 띄움 층 (12/14, 할 일 94): 버튼 · 입력란 · 누른 자리 옆에 뜨는 메뉴 · 고르기 · 작은 창을 body에 띄우고 창 안에 자리를 잡는다.
 * 자리 안에 그리면(position: absolute) 넘친 것을 자르는 패널 · 목록 · sticky 머리줄(맥 앱 WKWebView, #1291)에 잘린다. 그래서 띄우는 것은 모두 이 부품을 쓴다(parts.test가 맨 `.menu`를 막는다).
 * 그린 뒤 잰 크기로 자리를 정하고(menuPlace.ts: 창 끝을 넘으면 안으로, 아래에 자리가 없으면 위로, 둘 다 모자라면 안에서 굴림), 내용 크기가 바뀌면 다시 잰다.
 * 바깥 누르기 · Esc로 닫고, 기준이 움직이면(목록이 구르면) 어긋나니 닫는다.
 * anchor: 기준 요소(버튼 · 입력란을 감싼 것) 또는 누른 자리 같은 상자. 바깥 누르기에서 기준 요소는 안쪽으로 친다(다시 누르면 토글).
 */
export function Popover({ anchor, onClose, align = 'end', up = false, side = 'below', follow = false, escape = true, matchWidth = false, dock = false, className, style, ...rest }: Omit<ComponentProps<'div'>, 'ref'> & {
  anchor: RefObject<Element | null> | Anchor; onClose(): void
  /** 기준의 어느 끝에 맞출지: end(오른쪽 끝, 처음 값) · start(왼쪽 끝) */
  align?: 'start' | 'end'
  /** 위로 여는 것이 처음 (입력란 아래 줄) */
  up?: boolean
  /** right: 기준 오른쪽에 위를 맞춰 연다 (레일의 숨은 프로젝트) */
  side?: 'below' | 'right'
  /** 글을 넣는 작은 창(분류 고르기 · 초안 맡기기)처럼, 목록이 굴러도 닫지 않고 기준을 따라간다 */
  follow?: boolean
  /** false: Esc는 안의 입력란이 맡는다 (찾기 칸 · 자동 완성) */
  escape?: boolean
  /** 기준과 같은 폭 이상 (입력란 아래 자동 완성) */
  matchWidth?: boolean
  /** 폰에서는 기준 옆 대신 화면 맨 아래(자판이 뜨면 자판 위)에 선다: 고른 글에 적는 칸 (2027-01-02 사용자 승인). 뒤로 가기로 닫힌다 */
  dock?: boolean
}) {
  const docked = usePhone() && dock
  usePhoneBack(onClose, { on: docked })
  const el = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<MenuPlace | null>(null)
  const anchorRef = useRef<Element | null>(null)
  anchorRef.current = 'current' in anchor ? anchor.current : null
  const ref = 'current' in anchor ? anchor : anchorRef
  const point = 'current' in anchor ? null : anchor
  const fit = () => {
    const next = placeOf(anchor, el.current, { align, up, side })
    if (next) setAt((prev) => same(prev, next) ? prev : next)
  }
  // 처음 그린 것(창 왼쪽 위, 폭을 다 쓸 수 있는 자리, 안 보이게)을 재어 옮긴다. 그리기 전에 끝나 옮겨 가는 것이 보이지 않는다
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fit은 그릴 때마다 새로 만들어진다. 기준 · 맞춤이 바뀔 때만 다시 잰다
  useLayoutEffect(fit, [align, up, side, point?.top, point?.left])
  useEffect(() => {
    const m = el.current
    if (!m || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => fit())
    ro.observe(m)
    return () => ro.disconnect()
  })
  // 메뉴 안에서 연 메뉴(모델 메뉴의 계정): 안쪽이 열려 있는 동안 바깥 메뉴는 닫히지 않는다. 바깥 메뉴가 먼저 떠서 먼저 듣는다
  const nested = useRef(0), tellOuter = useContext(Nested)
  const count = useCallback((by: 1 | -1) => { nested.current += by }, [])
  useEffect(() => {
    tellOuter?.(1)
    return () => tellOuter?.(-1)
  }, [tellOuter])
  useDismiss(true, ref, onClose, el, escape, nested)
  useEffect(() => {
    const start = boxOf(anchor)
    const scroll = (e: Event) => {
      if (e.target instanceof Node && (el.current?.contains(e.target) || anchorRef.current?.contains(e.target))) return
      if (follow) return fit()
      const now = boxOf(anchor)
      if (!point && start && now && Math.abs(now.top - start.top) <= 1 && Math.abs(now.left - start.left) <= 1) return
      onClose()
    }
    document.addEventListener('scroll', scroll, true)
    const resize = () => follow ? fit() : onClose()
    window.addEventListener('resize', resize)
    return () => { document.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', resize) }
    // 연 동안 한 번: 처음 자리와 견준다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const base = matchWidth ? boxOf(anchor) : null
  return createPortal(<Nested.Provider value={count}><div {...rest} ref={el} className={`menu popover${docked ? ' docked' : ''}${className ? ` ${className}` : ''}`} style={{ ...style, ...(base && { minWidth: base.right - base.left }), ...(!docked && placeStyle(at)) }} /></Nested.Provider>, document.body)
}
