/* 두 사이드바의 폭 (10/29 왼쪽, 11/30 결정 「오른쪽 사이드바도 경계를 끌어 폭을 바꾸고 기억」):
 * 같은 부품(SideResize) · 같은 최소 · 최대(200–480px) · 같은 저장(이 브라우저, localStorage)이다. 두 번 누르면 처음 폭.
 * 왼쪽은 처음 폭 244px. 오른쪽은 저장한 폭이 없으면(0) 화면마다의 처음 폭(CSS)을 쓰고, 한 번 끌면 모든 화면의 오른쪽 사이드바가 그 폭이다:
 * App이 `.body`에 `--right-w`를 걸고, 오른쪽 칸들의 CSS가 `var(--right-w, 처음 폭)`으로 읽는다 */
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'
import { store } from './store'

export const SIDE_MIN = 200, SIDE_MAX = 480
const LEFT_W = 244

type Edge = 'left' | 'right'
const KEY: Record<Edge, string> = { left: 'rw-side-width', right: 'rw-right-width' }
const FIRST: Record<Edge, number> = { left: LEFT_W, right: 0 }
const fits = (w: unknown): w is number => typeof w === 'number' && w >= SIDE_MIN && w <= SIDE_MAX

function widthOf(edge: Edge) {
  const saved = store.get<unknown>(KEY[edge], null)
  let value = fits(saved) ? saved : FIRST[edge]
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(w: number) { if (w === value) return; value = w; listeners.forEach((f) => f()) },
    save(w: number) { this.set(w); store.set(KEY[edge], w) },
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
  }
}
const widths: Record<Edge, ReturnType<typeof widthOf>> = { left: widthOf('left'), right: widthOf('right') }

/** 지금 폭 (오른쪽 0 = 화면마다의 처음 폭) */
export const useSideWidth = (edge: Edge) => useSyncExternalStore(widths[edge].subscribe, widths[edge].get, widths[edge].get)

/** 경계를 끌기 시작: 왼쪽 사이드바는 오른쪽 경계, 오른쪽 사이드바는 왼쪽 경계. el은 사이드바 자신(처음 폭을 잴 때) */
export function dragSideWidth(edge: Edge, e: React.PointerEvent, el: Element | null | undefined) {
  e.preventDefault()
  const x0 = e.clientX
  const w0 = widths[edge].get() || Math.round(el?.getBoundingClientRect().width ?? 300)
  let w = w0
  const onMove = (ev: PointerEvent) => {
    const dx = ev.clientX - x0
    w = Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, edge === 'left' ? w0 + dx : w0 - dx)))
    widths[edge].set(w)
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp)
    document.body.classList.remove('resizing')
    widths[edge].save(w)
  }
  document.body.classList.add('resizing')
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}
export const resetSideWidth = (edge: Edge) => widths[edge].save(FIRST[edge])

/** 사이드바 경계의 손잡이. 왼쪽은 사이드바(position: relative) 안 맨 앞에 둔다.
 *  오른쪽은 사이드바 안 맨 끝에 둔다(:first-child 규칙을 건드리지 않게). 어디에 두어도 그 사이드바의 왼쪽 경계에 붙는다: 오른쪽 칸은 스스로 스크롤하는 것이 많아(정보 칸)
 *  칸 안에 두면 함께 스크롤되므로, 화면 맨 위 층(body)에 고정 위치로 그리고 칸의 자리를 따라간다 */
export function SideResize({ edge }: { edge: Edge }) {
  const props = {
    className: `side-resize${edge === 'right' ? ' at-left' : ''}`, role: 'separator', 'aria-orientation': 'vertical' as const,
    'data-ui': edge === 'left' ? '사이드바 폭 조절' : '오른쪽 사이드바 폭 조절',
    title: t('끌어 폭 바꾸기 · 두 번 누르면 처음 폭', 'Drag to resize · double-click to reset'),
    onDoubleClick: () => resetSideWidth(edge),
  }
  const mark = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState<{ left: number; top: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const side = mark.current?.parentElement
    if (edge !== 'right' || !side) return
    const place = () => { const r = side.getBoundingClientRect(); setBox(r.width > 0 ? { left: r.left, top: r.top, height: r.height } : null) }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(side); ro.observe(document.documentElement)
    window.addEventListener('resize', place)
    return () => { ro.disconnect(); window.removeEventListener('resize', place) }
  }, [edge])
  if (edge === 'left') return <div {...props} onPointerDown={(e) => dragSideWidth(edge, e, e.currentTarget.parentElement)} />
  return <span ref={mark} hidden>{box && createPortal(
    <div {...props} style={{ left: box.left - 3, top: box.top, height: box.height }} onPointerDown={(e) => dragSideWidth(edge, e, mark.current?.parentElement)} />, document.body)}</span>
}
