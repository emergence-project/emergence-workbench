import type { ComponentProps } from 'react'
import { cx } from './cx'

/** 세그먼트: 둘 이상 중 하나를 고르는 붙은 버튼. 안에는 <button>을 놓고 고른 것에 className="on" (styles/base.css) */
export function Segmented({ small, full, className, ...p }: ComponentProps<'div'> & {
  small?: boolean
  /** 폭에 꽉 차게, 칸마다 같은 폭 */
  full?: boolean
}) {
  return <div {...p} className={cx('segmented', small && 'small', full && 'full', className)} />
}

/** 글줄 안에 놓는 세그먼트 (<span>) */
export function SegmentedInline({ small, full, className, ...p }: ComponentProps<'span'> & { small?: boolean; full?: boolean }) {
  return <span {...p} className={cx('segmented', small && 'small', full && 'full', className)} />
}
