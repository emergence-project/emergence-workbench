// 사용자 판정 규칙 (11/20): 피드백 화면과 에이전트 feedback_answer가 함께 쓴다. feedback.ts가 길어 나눴다
import type { FeedbackItem as FeedbackListItem, FeedbackVerdict } from '@rw/core/contract/feedback'
import { approvableLines, centralUnconfirmed, partlyDone } from '@rw/core'
import { feedbackAsks } from './feedback.js'
import { t } from './i18n.js'

/**
 * 판정이 온 길 (12/1): screen = 피드백 화면의 길(PUT /api/feedback/review), agent = 에이전트 도구(feedback_answer의 verdict).
 * 요청이 보내는 값이 아니라 부르는 라우트의 코드가 정한다
 */
export type VerdictVia = 'screen' | 'agent'

/**
 * 그 항목에 이 판정을 적을 수 없으면 그 까닭 (피드백 화면 PUT /api/feedback/review와 에이전트 feedback_answer의 verdict가 같이 쓴다).
 * 결정을 묻는 답에는 진행 · 중단 · 논의로, 결과를 알린 답에는 승인 · 진행 · 반려 · 논의로 답한다 (10/9, 11/8 안 C). 예전 보류에 단 반려는 그대로 받는다
 */
export function feedbackVerdictError(item: Pick<FeedbackListItem, 'status' | 'review' | 'by' | 'source'>, verdict: FeedbackVerdict, note: string | undefined, via: VerdictVia, partial = false): string | null {
  if (!item.status) return t('아직 처리하지 않은 항목입니다', 'This item has not been handled yet')
  // 중앙 대화가 남긴 글은 진행으로 확인하기 전까지(논의 · 중단 뒤에도) 진행 · 논의 · 중단만 (11/30, 규약 6절 0, 질문은 코멘트). 반려로 확인을 건너뛰어 에이전트 차례가 되지 않게
  const unconfirmed = centralUnconfirmed(item)
  if (unconfirmed && verdict !== '진행' && verdict !== '논의' && verdict !== '중단') return t('중앙 대화가 남긴 글은 먼저 진행 · 논의 · 중단으로 확인합니다', 'Confirm feedback left by the central conversation with Proceed, Discuss or Stop first')
  // 그 확인(진행)은 사용자가 피드백 화면에서 직접 한 것만 (12/1): 에이전트가 「사용자가 말했다」며 대신 적으면 확인 없이 처리 · 보내기에 든다
  if (unconfirmed && verdict === '진행' && via !== 'screen') return t('중앙 대화가 남긴 글의 확인(진행)은 사용자가 피드백 화면에서 직접 합니다. 에이전트 도구로는 적지 못하니, 사용자에게 피드백 화면에서 진행을 눌러 달라고 알려 주세요', 'Only the user confirms (Proceed) an item left by the central conversation, on the feedback screen. An agent tool cannot record it: ask the user to press Proceed on the feedback screen')
  const asks = feedbackAsks(item.status)
  if (verdict === '승인' && (asks || item.status.state === '보류')) return t('묻는 답은 승인하지 않고 진행이나 중단으로 답합니다', 'An answer that asks you is not approved: answer it with Proceed or Stop')
  // 완료 조건이 남은 반영은 닫지 않는다 (12/23 사용자 결정): 진행으로 마저 하게 하거나, 필요 없는 조건은 보고서에서 뺀다
  const part = partlyDone(item)
  // 통과한 조건만 승인하는 것은 화면에서만 받고, 항목은 닫히지 않는다 (12/26 사용자 결정)
  if (partial) return verdict === '승인' && via === 'screen' && approvableLines(item).length ? null : t('승인할 완료 조건이 없습니다', 'There is no done condition to approve')
  if (verdict === '승인' && part) return t(`완료 조건 ${part.total}개 가운데 ${part.total - part.met}개가 남아 닫을 수 없습니다. 진행으로 마저 하게 하거나, 필요 없는 조건을 보고서에서 빼세요`, `${part.total - part.met} of ${part.total} done conditions are left, so this cannot be closed. Send Proceed to finish them, or remove the ones you do not need from the report`)
  // 확인 전인 중앙 대화의 글은 어떤 처리가 적혀 있든 중단으로 닫는다 (12/1): 승인 · 반려를 못 하므로 중단이 없으면 닫을 길이 없다
  if (verdict === '중단' && !asks && !unconfirmed) return t('중단은 에이전트가 물은 답에만 씁니다', 'Stop is only for answers where the agent asks you')
  if (verdict === '논의' && !note?.trim()) return t('논의는 무엇을 이야기할지 글을 적어 보냅니다', 'Write what to discuss before sending Discuss')
  return null
}
