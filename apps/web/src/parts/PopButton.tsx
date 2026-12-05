import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { visibleBox, type Box } from '../tipPlace'
import { useDismiss } from '../useDismiss'

/**
 * 메뉴 자리: 바라는 쪽(위, down이면 아래)에 안 들어가고 반대쪽이 더 넓으면 뒤집고, 들어갈 높이를 넘으면 그 높이까지(스크롤).
 * 가로는 단추 왼쪽(down이면 오른쪽)에 맞추되 보이는 칸(box) 안으로 민다. x = 단추 왼쪽에서 메뉴 왼쪽까지
 */
export function fitMenu(menu: { width: number; height: number }, btn: Box, box: Box, down = false, gap = 4): { down: boolean; x: number; max?: number } {
  const above = btn.top - box.top - gap
  const below = box.bottom - btn.bottom - gap
  const flip = down ? menu.height > below && above > below : menu.height > above && below > above
  const d = down !== flip
  const room = Math.floor(d ? below : above)
  const want = down ? btn.right - menu.width : btn.left
  const left = Math.max(box.left + gap, Math.min(want, box.right - gap - menu.width))
  return { down: d, x: left - btn.left, ...(menu.height > room && { max: Math.max(room, 0) }) }
}

/** 입력란 아래 줄의 작은 메뉴 버튼 (＋ · 맡기는 정도 · 모델과 생각). 메뉴는 패널 · 창 끝에서 잘리지 않게 뒤집거나 민다 (fitMenu) */
export function PopButton({ label, ui, tip, children, wide, down, icon, pill }: { label: ReactNode; ui: string; tip: string; children(close: () => void): ReactNode; wide?: boolean; down?: boolean; icon?: boolean; pill?: boolean }) {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<ReturnType<typeof fitMenu> | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  useDismiss(open, box, () => setOpen(false))
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return }
    const btn = box.current?.firstElementChild
    const m = pop.current
    if (btn && m) setPlace(fitMenu({ width: m.offsetWidth, height: m.scrollHeight }, btn.getBoundingClientRect(), visibleBox(m), down))
  }, [open, down])
  const d = place ? place.down : down
  return (
    <span className="ac-pop" ref={box}>
      <button className={`${icon ? 'icon-btn sm' : 'ac-pop-btn'}${pill ? ' pill' : ''}${open ? ' on' : ''}`} data-ui={ui} data-tip={open ? undefined : tip} aria-label={icon ? tip : undefined} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div ref={pop} className={`menu ac-pop-menu${wide ? ' wide' : ''}${d ? ' down' : ''}`} role="menu" data-ui={`${ui} 항목`}
        style={place ? { left: place.x, right: 'auto', ...(place.max !== undefined && { maxHeight: place.max, overflowY: 'auto' }) } : { visibility: 'hidden' }}>{children(() => setOpen(false))}</div>}
    </span>
  )
}
