import { useRef, useState, type ReactNode } from 'react'
import { Icon } from '../icons'
import { Popover } from './Popover'

/** 입력란 아래 줄의 작은 메뉴 버튼 (＋ · 맡기는 정도 · 모델과 생각). 메뉴는 띄움 층(Popover)에 위로 연다(down이면 아래로). 창 끝에서는 뒤집거나 민다 */
export function PopButton({ label, ui, tip, children, wide, down, start, icon, pill, chip, disabled, longTip, held, name }: { /** 보이는 글이 없는 단추의 이름 (화면 읽기) */ name?: string; /** 여닫음을 바깥이 갖는다 (입력란의 칩: 글을 쓰면 닫힌다) */ held?: { open: boolean; set(open: boolean): void }; label: ReactNode; ui: string; tip: string; /** 설명이 길어 여러 줄로 보인다 */ longTip?: boolean; children(close: () => void): ReactNode; wide?: boolean; down?: boolean; /** 아래로 열 때 단추의 왼쪽 끝에 맞춘다 (머릿줄 왼쪽의 고르기) */ start?: boolean; icon?: boolean; pill?: boolean; /** 메뉴를 여는 알약 칩 모양 (MoreMenu의 chip과 같다): 창과 설정 줄 안에서 */ chip?: boolean; disabled?: boolean }) {
  const [own, setOwn] = useState(false)
  const open = held?.open ?? own, setOpen = held?.set ?? setOwn
  const box = useRef<HTMLSpanElement>(null)
  return (
    <span className="ac-pop" ref={box}>
      <button type="button" className={`${icon ? 'icon-btn sm' : chip ? 'pop-chip' : 'ac-pop-btn'}${pill ? ' pill' : ''}${longTip ? ' tip-wrap' : ''}${open ? ' on' : ''}`} data-ui={ui} data-tip={open ? undefined : tip} aria-label={icon ? tip : name} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>{label}{chip && <span className="pop-chip-caret" aria-hidden>{Icon.caret}</span>}</button>
      {open && <Popover anchor={box} onClose={() => setOpen(false)} up={!down} align={down && !start ? 'end' : 'start'} className={`ac-pop-menu${wide ? ' wide' : ''}`} role="menu" data-ui={`${ui} 항목`}>{children(() => setOpen(false))}</Popover>}
    </span>
  )
}
