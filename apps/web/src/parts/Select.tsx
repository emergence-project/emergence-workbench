import type { ComponentProps } from 'react'
import { cx } from './cx'

/** 고르기 상자. 정보 칸 · 설정은 그대로(28px, 폭에 꽉 참), 머리줄 · 작은 줄은 mini(22px, 폭은 내용만큼) */
export function Select({ mini, className, ...p }: ComponentProps<'select'> & { mini?: boolean }) {
  return <select {...p} className={cx(mini ? 'mini-select' : 'rs-select', className)} />
}
