import { t } from './i18n'
import { Segmented } from './parts/Segmented'

/** 지식 종류의 이름 (명세 165): 어느 프로젝트에서나 맞는 일반지식, 조건이 맞는 두 프로젝트 이상이 쓰는 프로젝트 공통지식 */
export const scopeName = (shared: boolean): string => (shared ? t('프로젝트 공통지식', 'Shared project knowledge') : t('일반지식', 'General knowledge'))

/** 지식 종류 고르기 (정보 패널 · 수정 검토의 정보 고치기) */
export function ScopePick({ shared, disabled, onChange }: { shared: boolean; disabled?: boolean; onChange(shared: boolean): void }) {
  return <Segmented small role="radiogroup" aria-label={t('지식 종류', 'Kind of knowledge')} data-ui="지식 종류 고르기">
    {[false, true].map((v) => <button key={String(v)} type="button" className={shared === v ? 'on' : ''} role="radio" aria-checked={shared === v} disabled={disabled}
      onClick={() => { if (shared !== v) onChange(v) }}>{scopeName(v)}</button>)}
  </Segmented>
}
