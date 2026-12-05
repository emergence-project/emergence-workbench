import type { ComponentProps } from 'react'
import { cx } from './cx'

type SelectLook = {
  /** 머리줄 · 작은 줄: 22px, 폭은 내용만큼 */
  mini?: boolean
  /** 테두리 · 바탕 · 꺾쇠 없이 글자만 (24px): 글 버튼 사이에 놓는 고르기 */
  quiet?: boolean
  /** 큰 높이: 폰 화면 · 창의 큰 입력란 옆 */
  lg?: boolean
}

/** 고르기 상자 (styles/parts/select.css). 정보 칸 · 설정 · 창은 그대로(28px, 폭에 꽉 참) */
export function Select({ mini, quiet, lg, className, ...p }: ComponentProps<'select'> & SelectLook) {
  return <select {...p} className={cx(mini ? 'mini-select' : 'rs-select', quiet && 'quiet', lg && 'lg', className)} />
}
