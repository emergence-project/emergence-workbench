import { useEffect, useRef, type ReactNode } from 'react'
import { cx } from './cx'
import { focusFirst, restoreFocus, trapTab } from './dialogFocus'

/** 열린 창들, 나중에 연 것이 뒤에. 창 위에 확인 창이 뜨면 Esc 하나는 맨 위 창만 닫는다 */
const open: object[] = []
const used = new WeakSet<Event>()

/** 창: 여러 값을 한 번에 저장하거나 확인을 받을 때. Esc와 바깥 누르기로 닫힌다. 열면 첫 입력란(없으면 창)에 초점이 가고, Tab은 창 안에서 돌고, 닫으면 연 곳으로 초점이 돌아간다 (parts/dialogFocus.ts) */
export function Dialog({ title, ui, children, onClose, footer, wide, className }: {
  title: string; children: ReactNode; footer: ReactNode; onClose(): void; wide?: boolean
  /** 그 창만의 폭 (두 칸 창처럼). 모양은 바꾸지 않는다 */
  className?: string
  /** 피드백 모드에서 보이는 부위 이름. 제목이 길 때만 따로 준다 */
  ui?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  // 연 곳: 처음 그릴 때의 초점. 닫히면 그리로 돌린다
  const opener = useRef(document.activeElement)
  useEffect(() => { focusFirst(box.current); return restoreFocus(opener.current) }, [])
  useEffect(() => { open.push(box); return () => { open.splice(open.indexOf(box), 1) } }, [])
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      // 맨 위 창이 닫히며 바로 빠지면 그 아래 창이 같은 Esc를 맨 위로서 받을 수 있어, 쓴 Esc를 적어 둔다
      if (e.key !== 'Escape' || e.isComposing || used.has(e) || open.at(-1) !== box) return
      used.add(e)
      onClose()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} onKeyDown={(e) => trapTab(e, box.current)} className={cx('dialog', wide && 'wide', className)} role="dialog" aria-modal="true" aria-label={title} data-ui={`${ui ?? title} 창`}>
        <div className="dialog-head" data-ui="제목">{title}</div>
        {children != null && children !== false && <div className="dialog-body">{children}</div>}
        <div className="dialog-foot" data-ui="아래 버튼">{footer}</div>
      </div>
    </div>
  )
}
