// 확인 전인 중앙 대화의 글에 에이전트가 적을 수 있는 것 (12/1, #839 독립 검토의 후속. 규약 6절 0 · 에이전트 규칙 2 · 4절).
// 처리 기록 쓰기(feedback.ts writeFeedbackAnswer)와 에이전트 도구(agentFeedbackTick.ts feedbackAnswer)가 같이 쓴다:
// 도구는 판정을 적기 전에 이 문지기를 먼저 보아, 한 호출이 전부 되거나 전부 안 되게 한다.
// feedback.ts를 가져오지 않는다 (feedback.ts가 이 파일을 부른다)
import { agentTurns, centralUnconfirmed, stamp } from '@rw/core'
import type { FeedbackItem, FeedbackVerdict } from '@rw/core/contract/feedback'
import { t } from './i18n.js'

/**
 * 그 항목에 이 처리를 적을 수 없으면 그 까닭. 중앙 대화가 남긴 글은 사용자가 진행으로 확인하기 전에 처리하지 않는다:
 * - 사용자가 청한 논의에 답할 때만 처리 상태를 적고,
 * - 그때도 묻는 답(확인 필요, 제안은 동의)만 적는다. 결과를 알린 답(반영 · 답변 · 거절 · 나중에)이 적히면 사용자가 확인도 중단도 못 하는 채 남았다.
 * 코멘트에 단 답(replies)은 처리가 아니라 막지 않는다
 */
export function unconfirmedAnswerError(item: FeedbackItem, a: { state?: string }, now: number): string | null {
  if (!a.state || !centralUnconfirmed(item)) return null
  if (!agentTurns(item, now).includes('discuss')) return t('사용자가 아직 확인하지 않은 중앙 대화의 글입니다. 피드백 화면에서 진행으로 확인한 뒤에 처리합니다', 'The user has not confirmed this item left by the central conversation yet. Handle it after the user answers Proceed on the feedback screen')
  if (a.state !== '확인 필요' && a.state !== '동의') return t('사용자가 아직 확인하지 않은 중앙 대화의 글입니다. 논의에는 묻는 답(확인 필요, 제안은 동의)과 물음(ask)만 적고, 처리는 사용자가 피드백 화면에서 진행으로 확인한 뒤에 합니다', 'The user has not confirmed this item left by the central conversation yet. Answer the discussion only with an asking answer (확인 필요, or 동의 for a suggestion) and ask; handle it after the user answers Proceed on the feedback screen')
  return null
}

/** 그 판정을 적은 뒤의 항목 (차례 계산용: 적기 전에 문지기를 미리 본다). setFeedbackReview가 적는 모양과 같다 */
export function withVerdict<T extends FeedbackItem>(item: T, verdict: FeedbackVerdict, note: string | undefined, now: Date): T {
  const b = item.review
  const history = b ? [...(b.history ?? []), { verdict: b.verdict, at: b.at, ...(b.note && { note: b.note }), ...(b.edited && { edited: b.edited }), ...(b.approved && { approved: b.approved }) }] : []
  return { ...item, review: { verdict, at: stamp('t', now), ...(note?.trim() && { note: note.trim() }), ...(history.length && { history }) } }
}
