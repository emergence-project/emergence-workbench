import { useState, type ComponentProps, type DragEvent, type ReactNode } from 'react'
import { Icon } from '../icons'
import { cx } from './cx'

/**
 * 더하기 줄 · 카드 (목록 페이지 부품, 12/5): 표 맨 위 점선 줄(row) · 카드 격자 맨 앞 점선 카드(card)가 한 모양이다 (styles/parts/add-row.css).
 * 닫힌 동안은 ＋ · 이름 · 옅은 안내 한 줄의 버튼, children을 주면 그 자리에 입력란 · 단추를 놓은 열린 칸.
 * onFiles가 있으면 파일을 끌어다 놓는 곳이 되고, 끌어 올린 동안 바탕이 칠해진다.
 */
export function AddRow({ card, label, hint, onFiles, error, ui, className, children, ref, ...button }: Omit<ComponentProps<'button'>, 'children' | 'className'> & {
  card?: boolean
  label: ReactNode
  hint?: ReactNode
  /** 놓은 파일 (파일을 끌어 올렸을 때만 놓을 곳이 된다) */
  onFiles?(files: File[]): void
  /** 열린 칸에 놓을 것. 있으면 버튼 대신 */
  children?: ReactNode
  error?: string
  ui: string
  className?: string
}) {
  const [hover, setHover] = useState(false)
  const drop = onFiles && {
    onDragOver: (e: DragEvent) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setHover(true) } },
    onDragLeave: () => setHover(false),
    onDrop: (e: DragEvent) => { e.preventDefault(); setHover(false); onFiles([...e.dataTransfer.files]) },
  }
  return (
    <div className={cx('add-card add-row', card ? 'as-card' : 'as-row', children != null && 'open', hover && 'hover', className)} data-ui={ui} {...drop}>
      {children ?? <button ref={ref} type="button" className="add-row-btn" {...button}>
        <span className="add-row-label"><span className="add-row-ico" aria-hidden>{Icon.plus}</span>{label}</span>
        {hint && <span className="add-row-hint">{hint}</span>}
      </button>}
      {error && <span className="add-row-err">{error}</span>}
    </div>
  )
}
