import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** 상단바 오른쪽 묶음 안, 지금 화면의 도구를 그리는 자리 (TopBar.tsx, 12/26) */
export const PAGE_TOOLS = 'page-tools'

/** 지금 화면의 도구를 상단바에 그린다. 자리가 없으면(상단바 없이 그리는 시험 · 폰) 아무것도 그리지 않는다 */
export function PageTools({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setEl(document.getElementById(PAGE_TOOLS)), [])
  return el && createPortal(children, el)
}
