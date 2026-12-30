import type { ComponentProps } from 'react'
import { Icon } from '../icons'
import { cx } from './cx'

/**
 * 고르기 알약: 누르면 고르거나 켜거나 더하는 칩 (12/27 사용자 결정 「칩 규칙」, styles/parts/pop-menu.css).
 * 메뉴를 여는 알약(MoreMenu의 chip)과 같은 모양이고 ▾만 없다. on을 주면 켜고 끄는 것이다.
 * caret은 누르면 목록이 열리는 값에만 붙인다 (MoreMenu로 못 만드는 목록, KindPick.tsx)
 */
export function PickChip({ on, small, caret, className, children, ...p }: ComponentProps<'button'> & { on?: boolean; small?: boolean; caret?: boolean }) {
  return <button type="button" aria-pressed={on} {...p} className={cx('pop-chip', !caret && 'pick', small && 'small', on && 'on', className)}><span className="pop-chip-t">{children}</span>{caret && <span className="pop-chip-caret" aria-hidden>{Icon.caret}</span>}</button>
}
