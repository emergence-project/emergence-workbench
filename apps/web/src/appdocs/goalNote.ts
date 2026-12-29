import type { EntrustGoal } from '../api'
import { t } from '../i18n'

const count = (g: EntrustGoal, r: EntrustGoal['conditions'][number]['result']) => g.conditions.filter((c) => c.result === r).length
/** 목표의 결과 한마디 */
export const goalNote = (g: EntrustGoal): string => {
  if (g.state === 'wait') return t('다른 에이전트가 조건을 보는 중', 'Another agent is checking the conditions')
  if (g.state === 'failed') return `${t('조건을 확인하지 못함', 'The conditions could not be checked')}${g.why ? ` · ${g.why}` : ''}`
  if (count(g, 'met') === g.conditions.length) return t('조건이 모두 채워져 끝남', 'Ended because every condition is met')
  return [t(`조건 ${g.conditions.length}개 가운데 ${count(g, 'met')}개가 채워짐`, `${count(g, 'met')} of ${g.conditions.length} conditions are met`), count(g, 'short') > 0 && t(`${count(g, 'short')}개가 모자람`, `${count(g, 'short')} not met`), count(g, 'unsure') > 0 && t(`${count(g, 'unsure')}개는 직접 확인`, `${count(g, 'unsure')} for you to check`)].filter(Boolean).join(' · ')
}
