import { useRef, useState, type ReactNode } from 'react'
import { Popover } from './Popover'

/** 입력란 아래 줄의 작은 메뉴 버튼 (＋ · 맡기는 정도 · 모델과 생각). 메뉴는 띄움 층(Popover)에 위로 연다(down이면 아래로). 창 끝에서는 뒤집거나 민다 */
export function PopButton({ label, ui, tip, children, wide, down, start, icon, pill, longTip }: { label: ReactNode; ui: string; tip: string; /** 설명이 길어 여러 줄로 보인다 */ longTip?: boolean; children(close: () => void): ReactNode; wide?: boolean; down?: boolean; /** 아래로 열 때 단추의 왼쪽 끝에 맞춘다 (머릿줄 왼쪽의 고르기) */ start?: boolean; icon?: boolean; pill?: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  return (
    <span className="ac-pop" ref={box}>
      <button className={`${icon ? 'icon-btn sm' : 'ac-pop-btn'}${pill ? ' pill' : ''}${longTip ? ' tip-wrap' : ''}${open ? ' on' : ''}`} data-ui={ui} data-tip={open ? undefined : tip} aria-label={icon ? tip : undefined} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <Popover anchor={box} onClose={() => setOpen(false)} up={!down} align={down && !start ? 'end' : 'start'} className={`ac-pop-menu${wide ? ' wide' : ''}`} role="menu" data-ui={`${ui} 항목`}>{children(() => setOpen(false))}</Popover>}
    </span>
  )
}
