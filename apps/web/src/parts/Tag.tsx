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
  /** 흰 바탕: 그림 · 미리보기 위에 놓는 칩 */
  plain?: boolean
  /** 오류: 옅은 빨강 바탕에 빨간 글자 */
  danger?: boolean
  /** 주의: 알아 둘 것 (옅은 노랑 바탕). 사용자 차례가 아니다: 차례는 주황 점으로 따로 보인다 (명세 107) */
  caution?: boolean
  /** 높게 (--tag-h-tall): 누르고 지우는 칩이 여럿 놓이는 입력란 (12/24 대화 입력란의 첨부 칩) */
  tall?: boolean
}

/** 태그: 네모 칩과 알약 두 모양뿐 (12/1 사용자 결정, styles/parts/tag.css) */
export function Tag({ label, line, dim, strong, mid, plain, danger, caution, tall, className, ...p }: ComponentProps<'span'> & TagLook) {
  return <span {...p} className={tagClass({ label, line, dim, strong, mid, plain, danger, caution, tall, className })} />
}

/** 누르는 태그: 그 묶음 · 곳으로 간다 */
export function TagButton({ label, line, dim, strong, mid, plain, danger, caution, tall, className, ...p }: ComponentProps<'button'> & TagLook) {
  return <button {...p} className={tagClass({ label, line, dim, strong, mid, plain, danger, caution, tall, className })} />
}

const tagClass = ({ label, line, dim, strong, mid, plain, danger, caution, tall, className }: TagLook & { className?: string }) =>
  cx('tag', label && 'label', line && 'line', dim && 'dim', strong && 'strong', mid && 'mid', plain && 'plain', danger && 'danger', caution && 'caution', tall && 'tall', className)
