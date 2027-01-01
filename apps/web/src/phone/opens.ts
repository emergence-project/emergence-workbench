import type { KeyboardEvent, MouseEvent } from 'react'

/** 카드 전체가 시트 · 화면을 연다. 안의 단추 · 메뉴를 누르면 열지 않는다 */
export const opens = (open: () => void) => ({
  role: 'button', tabIndex: 0,
  onClick: (ev: MouseEvent) => { if (!(ev.target instanceof Element && ev.target.closest('button, a, input, textarea, form, [role="menu"]'))) open() },
  onKeyDown: (ev: KeyboardEvent) => { if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); open() } },
})
