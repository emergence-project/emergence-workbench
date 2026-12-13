import type { ComponentProps } from 'react'
import { t } from '../i18n'
import { Button } from './Button'
import { cx } from './cx'

/**
 * 띠: 화면 맨 위나 목록 위의 한 줄 안내 (styles/block.css의 .banner). danger는 오류 · 충돌(빨간 바탕)이고, 화면 읽기 프로그램이 바로 읽게 role="alert"를 붙인다.
 * onClose를 주면 오른쪽 끝에 「닫기」를 둔다. 알림 종 아래의 알림 배너(NoticeBanners.tsx, styles/parts/banner.css)와는 다른 것이다
 */
export function Banner({ danger, onClose, className, role, children, ...p }: ComponentProps<'div'> & { danger?: boolean; onClose?(): void }) {
  return (
    <div {...p} role={role ?? (danger ? 'alert' : undefined)} className={cx('banner', danger && 'danger', className)}>
      {children}
      {onClose && <><span className="sp" /><Button ghost onClick={onClose}>{t('닫기', 'Close')}</Button></>}
    </div>
  )
}
