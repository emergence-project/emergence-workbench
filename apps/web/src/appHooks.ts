/** App.tsx의 훅 (App.tsx에서 나눔): 앱 전체 단축키. 사이드바 폭은 sideWidth.tsx */
import { useEffect, type Dispatch, type SetStateAction } from 'react'
import { letterKey } from './letterKey'
import type { useLeftSide } from './phoneLayout'
import { toggleRight } from './rightSide'

export { useGuardedRoute } from './leaveGuard'

// 빠른 메모: 글을 쓰는 중이 아닐 때 M 키 (브라우저에서 ⌘M은 창 최소화라 쓰지 않는다)
export function useAppKeys({ dialog, quickMemo, feedback, search, rid, setSideOpen, setSearch, setQuickMemo }: {
  dialog: unknown; quickMemo: boolean; feedback: boolean; search: boolean; rid: string | null | undefined
  setSideOpen: ReturnType<typeof useLeftSide>[1]
  setSearch: Dispatch<SetStateAction<boolean>>
  setQuickMemo: Dispatch<SetStateAction<boolean>>
}): void {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const typing = !!el && (/^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName) || el.isContentEditable)
      // ⌘\ 왼쪽 사이드바, ⌥⌘\ 오른쪽 사이드바 (⌥를 누르면 e.key가 바뀌어 e.code로 본다)
      if ((e.metaKey || e.ctrlKey) && e.code === 'Backslash' && e.altKey) { e.preventDefault(); toggleRight(); return }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); setSideOpen((v) => !v); return }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || dialog || quickMemo || feedback || search) return
      // 전역 검색: "/" (⌘K는 개념노트 편집기의 명령 메뉴라 쓰지 않는다)
      if (e.key === '/') { e.preventDefault(); setSearch(true); return }
      if (!rid) return
      if (letterKey(e, 'm')) { e.preventDefault(); setQuickMemo(true) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [dialog, quickMemo, feedback, search, rid, setSideOpen, setSearch, setQuickMemo])
}
