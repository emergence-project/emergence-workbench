import { useEffect, useRef, type RefObject } from 'react'
import { usePhoneBack } from './phoneBack'

/**
 * 열린 메뉴를 바깥 누르기와 Escape로 닫는다. Escape는 RecordMenu(RecordMenus.tsx)처럼 캡처 단계에서 받아
 * 막으므로 뒤에 있는 창 · 패널은 함께 닫히지 않는다.
 */
/** also: 상자 밖(body)에 띄운 메뉴처럼 안쪽으로 칠 다른 요소 (MoreMenu, 12/14) */
/** escape: false면 Esc는 안의 입력란이 맡는다 (찾기 칸: 글이 있으면 비우고, 없으면 닫는다) */
/** nested: 이 메뉴 안에서 연 메뉴의 수. 하나라도 열려 있으면 바깥 누르기 · Esc는 그 안쪽 메뉴의 것이다 (Popover.tsx, 12/23) */
export function useDismiss(open: boolean, box: RefObject<Element | null>, close: () => void, also?: RefObject<Element | null>, escape = true, nested?: RefObject<number>) {
  const onClose = useRef(close)
  onClose.current = close
  // 폰에서는 뒤로 가기도 닫는다. 글을 치는 동안 떴다 사라지는 자동 완성(escape=false)은 이력에 자리를 두지 않는다
  usePhoneBack(close, { on: open && escape })
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!nested?.current && !box.current?.contains(e.target as Node) && !also?.current?.contains(e.target as Node)) onClose.current() }
    const keydown = (e: KeyboardEvent) => {
      if (!escape || nested?.current || e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      e.preventDefault(); e.stopPropagation(); onClose.current()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keydown, true)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', keydown, true) }
  }, [open, box, also, escape, nested])
}
