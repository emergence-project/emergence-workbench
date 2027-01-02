import { copyText } from '../clipboard'
import { flash } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { IconButton } from '../parts/Button'

/** 폰의 아래 칸(고른 글 메뉴 · 댓글 · 첨부 · 기록)의 첫 줄: 무엇을 하는지, 고른 글, 닫기 (2027-01-02 사용자 승인 시안 phone-pdf-menu B) */
export function DockHead({ label, quote, copy, onClose }: { label: string; quote?: string; /** 복사할 글. 없으면 복사 단추가 없다 */ copy?: string; onClose(): void }) {
  return (
    <div className="dock-head">
      <b>{label}</b><span>{quote}</span>
      {copy && <IconButton type="button" data-ui="고른 글 복사" aria-label={t('고른 글 복사', 'Copy the selected text')} onClick={() => void copyText(copy).then((ok) => flash(ok ? t('복사했습니다', 'Copied') : t('복사하지 못했습니다', 'Could not copy')))}>{Icon.copy}</IconButton>}
      <IconButton type="button" data-ui="아래 칸 닫기" aria-label={t('닫기', 'Close')} onClick={onClose}>{Icon.x}</IconButton>
    </div>
  )
}
