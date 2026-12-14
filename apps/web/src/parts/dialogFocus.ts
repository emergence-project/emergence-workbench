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

/** 창을 열 때 먼저 초점을 받을 입력란 (글 칸 · 고르기 상자). 숨겼거나 못 쓰는 칸은 뺀다 */
const FIELDS = 'input:not([hidden]):not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)'

/**
 * 창을 열 때 초점을 창 안으로 옮긴다 (WAI-ARIA 「Dialog (Modal)」 패턴, 12/14 할 일 94).
 * 이미 창 안에 초점이 있으면(autoFocus) 그대로 둔다. 없으면 첫 입력란, 입력란이 없으면 fallback:
 * 'root'는 창 자체(tabIndex -1)라 확인 창에서 지우기 단추에 초점이 먼저 가지 않는다. 'button'은 첫 단추(카드 고치기 창이 써 오던 것)
 */
export function focusFirst(root: HTMLElement | null, fallback: 'root' | 'button' = 'root') {
  if (!root || root.contains(document.activeElement)) return
  const field = [...root.querySelectorAll<HTMLElement>(FIELDS)].find((el) => el.getClientRects().length > 0)
  if (field) return field.focus()
  if (fallback === 'button') { root.querySelector<HTMLElement>('button:enabled')?.focus(); return }
  if (!root.hasAttribute('tabindex')) root.tabIndex = -1
  root.focus()
}
