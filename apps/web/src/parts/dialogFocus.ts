import type { KeyboardEvent } from 'react'
import { isDialogHostDisplayed } from '../dialogVisibility'

/** 창 안에서 Tab으로 고를 수 있는 것 (기본). 창마다 더 좁히려면 trapTab에 다른 선택자를 준다 */
export const DIALOG_CONTROLS = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]'

/**
 * 창 안에서 Tab을 돌린다: 마지막에서 Tab은 처음으로, 처음에서 Shift+Tab은 마지막으로 (WAI-ARIA 「Dialog (Modal)」 패턴).
 * 보이지 않는 것(getClientRects가 빈 것)은 건너뛴다. 창의 onKeyDown에서 부른다
 */
export function trapTab(e: KeyboardEvent, root: HTMLElement | null, controls = DIALOG_CONTROLS) {
  if (e.key !== 'Tab' || !root) return
  const list = [...root.querySelectorAll<HTMLElement>(controls)].filter((el) => el.getClientRects().length > 0)
  const first = list[0], last = list[list.length - 1]
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
}

/** 창이 닫힐 때 연 곳(opener)으로 초점을 돌린다. 연 곳이 아직 화면에 보일 때만. useEffect의 정리 함수로 쓴다 */
export function restoreFocus(opener: Element | null) {
  return () => { if (opener instanceof HTMLElement && isDialogHostDisplayed(opener)) opener.focus() }
}
