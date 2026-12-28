import { t } from './i18n'

export interface FixPicture { kind: 'before' | 'after'; path: string; label: string; alt: string }

/** 처리 기록의 전후 그림. 두 장이면 [전, 후], 한 장이면 후: 남길 때 그림이 없던 항목이다 (12/28 피드백) */
export function fixPictures(pictures?: string[]): FixPicture[] {
  const two = (pictures ?? []).slice(0, 2)
  return two.map((path, k) => (k === two.length - 1
    ? { kind: 'after', path, label: t('후', 'After'), alt: t('고친 뒤 화면', 'Screen after the fix') }
    : { kind: 'before', path, label: t('전', 'Before'), alt: t('수정 전 화면', 'Screen before the fix') }))
}
