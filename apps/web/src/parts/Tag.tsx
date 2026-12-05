import type { ComponentProps } from 'react'
import { cx } from './cx'

type TagLook = {
  /** 알약: 사용자가 새로 지어 붙일 수 있는 말 (분야 · 분류 · 묶음). 아니면 네모 칩 (상태 · 종류) */
  label?: boolean
  /** 테두리만 */
  line?: boolean
  /** 아직 없는 것 (line과 함께) */
  dim?: boolean
  /** 진한 칠 */
  strong?: boolean
  /** 진한 테두리 (strong과 함께) */
  mid?: boolean
}

/** 태그: 네모 칩과 알약 두 모양뿐 (12/1 사용자 결정, styles/parts/tag.css) */
export function Tag({ label, line, dim, strong, mid, className, ...p }: ComponentProps<'span'> & TagLook) {
  return <span {...p} className={tagClass({ label, line, dim, strong, mid, className })} />
}

/** 누르는 태그: 그 묶음 · 곳으로 간다 */
export function TagButton({ label, line, dim, strong, mid, className, ...p }: ComponentProps<'button'> & TagLook) {
  return <button {...p} className={tagClass({ label, line, dim, strong, mid, className })} />
}

const tagClass = ({ label, line, dim, strong, mid, className }: TagLook & { className?: string }) =>
  cx('tag', label && 'label', line && 'line', dim && 'dim', strong && 'strong', mid && 'mid', className)
