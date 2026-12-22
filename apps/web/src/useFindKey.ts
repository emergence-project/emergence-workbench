import { useEffect, useRef } from 'react'

/** ⌘F: 마우스가 그 칸 위에 있거나 칸 안에 초점이 있을 때만 앱의 찾기를 연다 (브라우저 찾기 대신). PDF와 작업물 탭이 같이 쓴다 */
export function useFindKey(box: () => Element | null | undefined, ready: boolean, open: () => void) {
  const now = useRef({ box, open })
  now.current = { box, open }
  useEffect(() => {
    if (!ready) return
    const onKey = (e: KeyboardEvent) => {
      const el = now.current.box()
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f' || !el) return
      if (!el.matches(':hover') && !el.contains(document.activeElement)) return
      e.preventDefault()
      now.current.open()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ready])
}
