import { useEffect, useRef, type ReactNode } from 'react'
import { focusFirst, restoreFocus, trapTab } from './dialogFocus'

/** 창: 여러 값을 한 번에 저장하거나 확인을 받을 때. Esc와 바깥 누르기로 닫힌다. 열면 첫 입력란(없으면 창)에 초점이 가고, Tab은 창 안에서 돌고, 닫으면 연 곳으로 초점이 돌아간다 (parts/dialogFocus.ts) */
export function Dialog({ title, ui, children, onClose, footer, wide }: {
  title: string; children: ReactNode; footer: ReactNode; onClose(): void; wide?: boolean
  /** 피드백 모드에서 보이는 부위 이름. 제목이 길 때만 따로 준다 */
  ui?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  // 연 곳: 처음 그릴 때의 초점. 닫히면 그리로 돌린다
  const opener = useRef(document.activeElement)
  useEffect(() => { focusFirst(box.current); return restoreFocus(opener.current) }, [])
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) onClose() }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} onKeyDown={(e) => trapTab(e, box.current)} className={`dialog${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} data-ui={`${ui ?? title} 창`}>
        <div className="dialog-head" data-ui="제목">{title}</div>
        {children != null && children !== false && <div className="dialog-body">{children}</div>}
        <div className="dialog-foot" data-ui="아래 버튼">{footer}</div>
      </div>
    </div>
  )
}
