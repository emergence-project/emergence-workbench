import type { ComponentProps, CSSProperties } from 'react'
import { cx } from './cx'

/**
 * 카드 격자 (목록 페이지 부품, 12/5): 공용 카드(Card · DocCard)를 놓는 격자 (styles/parts/card-grid.css).
 * 카드 폭은 격자가 정하는 값 하나(min)다. 보통은 칸이 그 폭 이상으로 늘어나 줄을 채우고, fixed면 그 폭 그대로 두고 줄마다 높이를 맞춘다.
 * 카드는 제 폭을 적지 않는다. 격자 둘레 여백은 쓰는 화면이 className으로 준다
 */
export function CardGrid({ min, fixed, className, style, ...div }: ComponentProps<'div'> & { min: string; fixed?: boolean }) {
  return <div {...div} className={cx('card-grid', fixed && 'fixed', className)} style={{ ...style, '--card-grid-w': min } as CSSProperties} />
}
