import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from './cx'

/**
 * 왼쪽 목록의 줄 (12/29 사용자 결정 「왼쪽 목록을 부품 하나로」, styles/parts/side-row.css): 어느 왼쪽 사이드바에서나 높이 · 글자 · 여백이 같다.
 * 왼쪽부터 아이콘(icon) 또는 표지(mark) · 이름(label) · 오른쪽 끝에 둘 것(children: 수 .n · 주황 수 · 짧은 글) · 펼치는 줄의 꺾쇠(open).
 * 평소에는 보통 굵기이고 고른 줄(on)만 굵다. 설명은 줄에 적지 않고 title에 둔다.
 * 대화 줄처럼 두 줄짜리는 label 없이 children으로 안을 모두 그린다
 */
export function SideRow({ icon, mark, label, open, on, sub, className, children, ref, ...rest }: {
  icon?: ReactNode
  /** 아이콘 대신 색 표지 · 얼굴처럼 제 크기가 있는 것 */
  mark?: ReactNode
  label?: ReactNode
  /** 아래에 하위 줄을 펼치는 줄: 지금 펼쳤는지. 주면 오른쪽 끝에 꺾쇠가 붙는다 */
  open?: boolean
  on?: boolean
  /** 하위 줄 (.tree-notes 안) */
  sub?: boolean
  ref?: Ref<HTMLButtonElement>
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-expanded'>) {
  return (
    <button ref={ref} className={cx('nav', sub && 'tree-note', on && 'on', className)} aria-current={on ? 'page' : undefined} aria-expanded={open} {...rest}>
      {icon && <span className="q-ico" aria-hidden>{icon}</span>}
      {mark}
      {label !== undefined && <span className="label">{label}</span>}
      {children}
      {open !== undefined && <span className="tree-chev" aria-hidden><span>›</span></span>}
    </button>
  )
}

/** 왼쪽 목록의 묶음 이름 (12/29): 옅고 한 단계 작게. n은 옆의 수나 짧은 덧붙임, act는 오른쪽 끝의 단추 */
export function SideLabel({ n, act, title, children }: { n?: ReactNode; act?: ReactNode; title?: string; children: ReactNode }) {
  return <div className="side-name" title={title}>{children}{n !== undefined && <span className="side-name-n">{n}</span>}{act && <span className="side-name-act">{act}</span>}</div>
}
