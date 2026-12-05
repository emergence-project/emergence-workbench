import type { FlashMessage } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { IconButton, TextButton } from './Button'
import { cx } from './cx'

/** 알림 한 줄: 한 일과 되돌리기. 오류는 닫을 때까지 남는다 (styles/memo.css의 .toast) */
export function Toast({ toast, onClose }: { toast: FlashMessage | null; onClose(): void }) {
  return (
    <div className={cx('toast', toast && 'show', toast?.error && 'error')} role={toast?.error ? 'alert' : 'status'} data-feedback-ui>
      {toast?.message}
      {toast?.action && <> · <TextButton type="button" className="toast-action" data-ui="되돌리기 버튼" onClick={() => { onClose(); toast.action?.run() }}>{toast.action.label}</TextButton></>}
      {toast?.error && <IconButton type="button" className="toast-close" aria-label={t('알림 닫기', 'Close notice')} onClick={onClose}>{Icon.x}</IconButton>}
    </div>
  )
}
