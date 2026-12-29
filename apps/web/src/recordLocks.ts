import { writtenAnswers } from '@rw/core'
import { plural, t } from './i18n'

type Answered = { answers: readonly { by: string }[]; state?: string | null }

/**
 * 기록 카드 ⋯의 「수정」을 보일지 (명세 59, 소개 › 기록 카드). 답이 달렸거나 답함 · 끝냄인 기록은 고치지 않는다.
 * 서버도 같은 규칙으로 막는다(`apps/server/src/comments.ts`의 checkTextEditable)
 */
export const canEditRecord = (c: Answered): boolean => c.answers.length === 0 && c.state !== '답함' && c.state !== '끝냄'

/** 지우기 전에 묻는 글: 답도 함께 지워지면 그 수를 말한다 (12/26 사용자 결정, 전에는 답이 달린 기록을 지우지 못했다) */
export function deleteHint(records: readonly Answered[], stays: string): string {
  const answers = records.reduce((n, r) => n + writtenAnswers(r).length, 0)
  const gone = answers ? t(` 달린 답 ${answers}개도 함께 지워집니다.`, ` ${plural(answers, 'answer')} on ${records.length === 1 ? 'it' : 'them'} will be deleted too.`) : ''
  return `${t('되돌릴 수 없습니다.', 'This cannot be undone.')}${gone} ${stays}`
}
