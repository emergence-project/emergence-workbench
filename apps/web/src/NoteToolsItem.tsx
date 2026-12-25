import { t } from './i18n'

/** 권한 메뉴 맨 아래의 「노트 쓰기 허용」 (명세 112, 12/23 시안 A): 이 대화만 켠다. 눌러도 메뉴를 닫지 않아 켜진 것이 보인다 */
export function NoteToolsItem({ on, readOnly, onChange }: { on: boolean; readOnly: boolean; onChange(on: boolean): void }) {
  return (
    <button role="menuitemcheckbox" aria-checked={on} className="ac-pop-item ac-pop-switch" data-ui="노트 쓰기 허용" disabled={readOnly} onClick={() => onChange(!on)}>
      <span className="ac-pop-check" aria-hidden />
      <span className="ac-pop-what"><span>{t('노트 쓰기 허용', 'Allow note writing')}</span>
        <span className="muted">{readOnly ? t('「읽기만」에서는 노트를 고치지 않습니다', 'Read only does not change notes') : t('이 대화만. 고친 문단은 수정 검토를 거칩니다', 'This conversation only. Changed paragraphs go to edit review')}</span></span>
      <span className="switch" aria-hidden />
    </button>
  )
}
