import { APP_ANSWER_BY, USER_ANSWER_BY, type CommentEntry } from './contract/comments.js'
import { endsConverted } from './record-task.js'

/**
 * 기록의 차례 규칙 (12/23: 화면 recordsPanelHelpers.ts와 서버 commentsRead.ts · recordArchive.ts에 같은 식이 한 벌씩 있었고, 12/22에도 두 곳을 따로 고쳤다).
 * 홈의 「확인 필요」 수(서버 셈)와 기록 화면의 「내 차례 n」(화면 셈)이 이 한 곳을 쓴다. 규칙을 바꾸면 record-turn.test.ts도 함께 고친다.
 */

/** 에이전트가 하거나 답하는 종류: 질문은 답하고, 지시는 하고 답한다 (10/15). 상태는 대기 · 답함 · 끝냄 */
export const isTalkKind = (kind: string): boolean => kind === '질문' || kind === '지시'

/** 사람과 에이전트가 쓴 답. 앱의 안내 줄(작업으로 전환 등)은 답으로 세지 않는다. 화면에 보이는 답의 수는 모두 이것을 센다 (12/28) */
export const writtenAnswers = <A extends { by: string }>(c: { answers: readonly A[] }): A[] => c.answers.filter((a) => a.by !== APP_ANSWER_BY)

/** 기록에 달린 마지막 글(앱의 안내 줄은 건너뜀)을 쓴 에이전트. 답이 없거나 마지막 글이 사용자의 것이면 undefined */
export const lastAnsweringAgent = (c: Pick<CommentEntry, 'answers'>): string | undefined => {
  if (endsConverted(c)) return undefined // 작업으로 전환한 기록은 작업에서 이어 본다 (명세 108)
  const last = writtenAnswers(c).at(-1)
  return last && last.by !== USER_ANSWER_BY ? last.by : undefined
}

/**
 * 닫기 전까지 사용자 차례 (12/1 사용자 결정): 사용자가 쓴 기록의 마지막 글이 에이전트의 답이고 그 뒤로 사용자가 답하지도 닫지도(끝냄) 않았다.
 * 읽음을 따로 적지 않는다: 펼쳐 봐도 그대로이고, 답하거나 닫으면 사라진다.
 */
export const hasNewAnswer = (c: Pick<CommentEntry, 'by' | 'state' | 'answers'>): boolean => !c.by && c.state !== '끝냄' && lastAnsweringAgent(c) !== undefined

/** 에이전트가 남긴 메모 (12/28): 사용자가 답하거나 물을 수 있고, 그 글은 메모를 쓴 대화로 간다. 종류는 메모 그대로이고 상태도 적지 않는다 */
export const isAgentMemo = (c: Pick<CommentEntry, 'kind' | 'by'>): boolean => c.kind === '메모' && Boolean(c.by)

/** 에이전트의 메모에 사용자가 단 글이 마지막이라 에이전트의 답을 기다린다 */
export const memoWaits = (c: Pick<CommentEntry, 'kind' | 'by' | 'state' | 'answers'>): boolean => isAgentMemo(c) && c.state !== '끝냄' && writtenAnswers(c).at(-1)?.by === USER_ANSWER_BY

/** 에이전트의 메모에 사용자가 단 글에 답이 왔고, 아직 답하지도 닫지도 않았다 (hasNewAnswer와 같은 「닫기 전까지」) */
export const hasMemoAnswer = (c: Pick<CommentEntry, 'kind' | 'by' | 'state' | 'answers'>): boolean =>
  isAgentMemo(c) && c.state !== '끝냄' && lastAnsweringAgent(c) !== undefined && c.answers.some((a) => a.by === USER_ANSWER_BY)

/** 에이전트가 쓴 기록에 글을 달았는데 그 대화가 답 없이 끝났다 (12/28): 사용자의 글 뒤에 앱이 까닭을 적었다 (서버 recordOrigin.ts). 이어 적으면 다시 묻는다 */
export const endedUnanswered = (c: Pick<CommentEntry, 'by' | 'state' | 'answers'>): boolean =>
  Boolean(c.by) && c.state !== '끝냄' && c.answers.at(-1)?.by === APP_ANSWER_BY && writtenAnswers(c).at(-1)?.by === USER_ANSWER_BY && !endsConverted(c)

/**
 * 사용자 차례인 기록: 에이전트가 쓴(by) 질문 · 지시가 대기(10/15. 사용자가 이어 쓰면 답함이 된다), 또는 사용자가 쓴 질문 · 지시에
 * 에이전트가 답했고 아직 답하지도 닫지도 않은 것(hasNewAnswer), 또는 에이전트의 메모에 물은 것에 답이 온 것(hasMemoAnswer),
 * 또는 에이전트의 메모 · 질문 · 지시에 단 글이 답 없이 끝난 것(endedUnanswered). 사용자가 쓴 질문 · 지시의 대기는 에이전트 차례다.
 */
export const isUserTurnRecord = (c: Pick<CommentEntry, 'kind' | 'by' | 'state' | 'answers'>): boolean =>
  hasMemoAnswer(c) || (isAgentMemo(c) || isTalkKind(c.kind)) && endedUnanswered(c) || isTalkKind(c.kind) && (c.by ? c.state === '대기' : hasNewAnswer(c))

/** 완료: 끝냄, 그리고 에이전트가 물은 것에 사용자가 답한 것(답함). 답했으면 사용자의 일은 끝났다 (11/23). 그 답을 받은 대화가 답 없이 끝났으면 아직 아니다 (12/28) */
export const isDoneRecord = (c: Pick<CommentEntry, 'state' | 'kind' | 'by' | 'answers'>): boolean => c.state === '끝냄' || (isTalkKind(c.kind) && Boolean(c.by) && c.state === '답함' && !endedUnanswered(c))
