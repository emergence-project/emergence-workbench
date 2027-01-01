/* 두 사이드바의 폭 (10/29 왼쪽, 11/30 결정 「오른쪽 사이드바도 경계를 끌어 폭을 바꾸고 기억」):
 * 같은 부품(SideResize) · 같은 최소 · 최대(200–480px) · 같은 저장(이 브라우저, localStorage)이다. 두 번 누르면 처음 폭.
 * 처음 폭은 왼쪽 244px, 오른쪽은 어느 화면에서나 320px이다 (12/27: 전에는 화면마다 260–380px로 달랐다). 한 번 끌면 모든 화면의 오른쪽 사이드바가 그 폭이다:
 * App이 `.body`에 `--right-w`를 걸고, 오른쪽 칸들의 CSS가 `var(--right-w)`로 읽는다 */
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { t } from './i18n'
import { store } from './store'

export const SIDE_MIN = 200, SIDE_MAX = 480
const LEFT_W = 244, RIGHT_W = 320

type Edge = 'left' | 'right'
const KEY: Record<Edge, string> = { left: 'rw-side-width', right: 'rw-right-width' }
const FIRST: Record<Edge, number> = { left: LEFT_W, right: RIGHT_W }
const GALLERY_MIN = 280, GALLERY_MAX = 720

function widthIn(key: string, first: number, fits: (w: number) => boolean) {
  let value = store.get(key, first, (v) => (typeof v === 'number' && fits(v) ? v : undefined))
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(w: number) { if (w === value) return; value = w; listeners.forEach((f) => f()) },
    save(w: number) { this.set(w); store.set(key, w) },
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
  }
}
const widthOf = (edge: Edge) => widthIn(KEY[edge], FIRST[edge], (w) => w >= SIDE_MIN && w <= SIDE_MAX)
const widths: Record<Edge, ReturnType<typeof widthIn>> = { left: widthOf('left'), right: widthOf('right') }

/** 지금 폭 */
export const useSideWidth = (edge: Edge) => useSyncExternalStore(widths[edge].subscribe, widths[edge].get, widths[edge].get)

/** 세로 경계 끌기: 처음 폭 w0에서 끈 만큼 바꾼다. 놓으면 end */
function dragWidth(e: React.PointerEvent, edge: Edge, w0: number, min: number, max: number, set: (w: number) => void, end: (w: number) => void) {
  e.preventDefault()
  const x0 = e.clientX
  let w = w0
  const onMove = (ev: PointerEvent) => {
    const dx = ev.clientX - x0
    w = Math.round(Math.min(max, Math.max(min, edge === 'left' ? w0 + dx : w0 - dx)))
    set(w)
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp)
    document.body.classList.remove('resizing')
    end(w)
  }
  document.body.classList.add('resizing')
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}
/** 경계를 끌기 시작: 왼쪽 사이드바는 오른쪽 경계, 오른쪽 사이드바는 왼쪽 경계 */
export const dragSideWidth = (edge: Edge, e: React.PointerEvent) => dragWidth(e, edge, widths[edge].get(), SIDE_MIN, SIDE_MAX, (w) => widths[edge].set(w), (w) => widths[edge].save(w))
export const resetSideWidth = (edge: Edge) => widths[edge].save(FIRST[edge])

/* 크게 보기 창의 오른쪽 칸 (PictureGallery.tsx, 2027-01-01 사용자 결정). 끌기 전에는 칸마다 처음 폭이 달라(대화 400px, 의견 300px, styles/gallery.css) 0으로 둔다.
 * 본문에는 창의 절반 가까이를 늘 남긴다: 좁은 창에서는 CSS가 55%로 막는다 */
const gallery = widthIn('rw-gallery-side', 0, (w) => w >= GALLERY_MIN && w <= GALLERY_MAX)
export const useGallerySide = (): CSSProperties | undefined => {
  const w = useSyncExternalStore(gallery.subscribe, gallery.get, gallery.get)
  return w ? widthVar(w) : undefined
}
const widthVar = (w: number): CSSProperties & Record<'--gallery-side', string> => ({ '--gallery-side': `${w}px` })
/** 그 칸의 왼쪽 경계에 놓는 손잡이 */
export const GalleryResize = () => (
  <div className="side-resize gallery-resize" role="separator" aria-orientation="vertical" data-ui="크게 보기 대화 폭 조절" title={t('끌어 폭 바꾸기 · 두 번 누르면 처음 폭', 'Drag to resize · double-click to reset')}
    onPointerDown={(e) => dragWidth(e, 'right', e.currentTarget.parentElement?.querySelector<HTMLElement>('.gallery-foot')?.offsetWidth ?? GALLERY_MIN, GALLERY_MIN, GALLERY_MAX, (w) => gallery.set(w), (w) => gallery.save(w))} onDoubleClick={() => gallery.save(0)} />
)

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
  if (edge === 'left') return <div {...props} onPointerDown={(e) => dragSideWidth(edge, e)} />
  return <span ref={mark} hidden>{box && createPortal(
    <div {...props} style={{ left: box.left - 3, top: box.top, height: box.height }} onPointerDown={(e) => dragSideWidth(edge, e)} />, document.body)}</span>
}
