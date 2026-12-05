import type { ComponentProps } from 'react'
import { cx } from './cx'

/** 빈 상태: 상자 없는 옅은 한 줄. 무엇이 생기고 어떻게 더하나를 적는다. center는 빈 패널 가운데 (styles/parts/empty.css) */
export function Empty({ center, className, ...p }: ComponentProps<'p'> & { center?: boolean }) {
  return <p {...p} className={cx('empty', center && 'center', className)} />
}

/** 안에 버튼 줄이나 여러 문단이 드는 빈 상태 */
export function EmptyBox({ center, className, ...p }: ComponentProps<'div'> & { center?: boolean }) {
  return <div {...p} className={cx('empty', center && 'center', className)} />
}
