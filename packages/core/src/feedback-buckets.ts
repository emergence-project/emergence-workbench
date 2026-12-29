import type { FeedbackDoneWhen, FeedbackItem, FeedbackState, FeedbackStatus, FeedbackVerdict, FeedbackVerdictEntry } from './contract/feedback.js'

/**
 * 피드백 항목이 누구 차례인지 (피드백 화면 · 왼쪽 띠 · pnpm agent:feedback이 같은 규칙을 쓴다).
 * 피드백 규약의 "차례" 모듈이다: 규칙은 docs/feedback/README.md 6절, 다른 앱도 돌리는 시험 사례는 docs/feedback/cases.json.
 * 타입 말고는 아무것도 가져오지 않으므로 새 앱은 이 파일만 옮겨 써도 된다.
 */

/**
 * 중앙 대화가 사용자의 말로 남긴 글 (원문 by: central, 11/30 사용자 결정): 처리하기 전에 사용자가 그 글이 맞는지 확인한다.
 * 에이전트가 묻느라 돌지 않게 처리 기록 없이도 차례 계산이 이 물음을 붙여 사용자 차례(확인 필요)로 시작한다.
 * 진행으로 확인하면 사용자가 직접 남긴 새 항목처럼 유형대로 처리하고(확인한 진행은 다시 처리로 세지 않는다), 중단하면 처리하지 않고 끝, 논의는 여느 논의처럼.
 * 12/1부터 작업대는 사용자가 중앙 대화의 카드에서 「올리기」를 눌러야 항목을 적고 그 진행을 함께 적는다: 새 항목은 처음부터 확인된 것이고, 이 물음은 그 전에 남은 항목에 쓴다.
 * 다른 사람에게서 받은 항목(source)은 보낸 쪽이 진행으로 확인한 뒤에만 오므로 묻지 않는다 (서버 feedbackBundle.ts가 확인 전 글을 보내지 않는다)
 */
export const CENTRAL_ASK = '중앙 대화가 남긴 글입니다. 말씀하신 뜻과 맞나요? 맞으면 진행(고칠 말은 진행에 적어 주세요), 아니면 중단으로 알려 주세요.'
/** 그 물음의 영어 (화면이 영어일 때 보일 말. 파일 · 비교에는 위 한국어를 쓴다) */
export const CENTRAL_ASK_EN = 'The central conversation wrote this. Does it match what you meant? If so, choose Proceed (add any corrections there); if not, choose Stop.'
/** 그 물음을 붙인 쪽 (status.by): 에이전트가 아니라 앱이다. 처리 기록 파일에는 적지 않는다 */
export const CENTRAL_ASK_BY = 'app'
const CENTRAL_ASK_STATUS: FeedbackStatus = { state: '확인 필요', ask: CENTRAL_ASK, by: CENTRAL_ASK_BY }
type CentralPart = Pick<FeedbackItem, 'by' | 'source' | 'status' | 'review'>
/** 앱의 대화(중앙 · 그 밖의 대화, 12/2)가 사용자의 말로 남긴 글: 사용자의 확인(진행)이 있어야 새 항목 */
const fromCentral = (e: Pick<FeedbackItem, 'by' | 'source'>) => (e.by === 'central' || e.by === 'chat') && !e.source
/** 처리 기록의 물음이 에이전트가 아니라 앱이 붙인 확인 물음인가 (화면이 「앱이 묻는 것」으로 보인다) */
export const isCentralAsk = (st: FeedbackStatus | undefined) => !!st && st.by === CENTRAL_ASK_BY && st.ask === CENTRAL_ASK && !st.handled_at
/** 그 글을 사용자가 진행으로 확인했나 (첫 답이든 논의 뒤든 진행이 한 번이라도). 확인 전에는 관리자에게 보내지 않는다 */
export const centralConfirmed = (e: Pick<FeedbackItem, 'review'>) =>
  !!e.review && [...(e.review.history ?? []), e.review].some((v) => v.verdict === '진행')
/** 중앙 대화가 남긴 글인데 사용자가 아직 진행으로 확인하지 않았다 (논의 · 중단만 했어도). 판정과 처리 기록 쓰기가 이것으로 막는다 */
export const centralUnconfirmed = (e: Pick<FeedbackItem, 'by' | 'source' | 'review'>) => fromCentral(e) && !centralConfirmed(e)
/** 사용자가 진행으로 확인만 했고 그 뒤 답이 없다 */
const confirmedOnly = (e: CentralPart) => fromCentral(e) && !!e.review && !e.review.history?.length && e.review.verdict === '진행'
/**
 * 앱의 대화가 남긴 글에 사용자의 첫 답이 진행이면 그 진행(카드의 「올리기」 · 확인 물음의 진행)은 글 확인이지 만들라는 승인이 아니다 (12/2 피드백 「단계 줄」).
 * 그 답(review 또는 history의 첫 것)을 돌려준다. 화면의 단계 줄 · 정한 것이 이것으로 진행 승인과 가른다(차례 계산은 view가 같은 규칙으로 뗀다)
 */
export function centralConfirmation(e: Pick<FeedbackItem, 'by' | 'source' | 'review'>): FeedbackVerdictEntry | undefined {
  if (!fromCentral(e) || !e.review) return undefined
  const first = e.review.history?.[0] ?? e.review
  return first.verdict === '진행' ? first : undefined
}

/** 중앙 대화가 남긴 글에 처리 기록이 없으면 앱의 확인 물음을 붙인다 (서버 목록과 차례 계산이 같이 쓴다). 진행으로 확인한 뒤에는 붙이지 않는다 */
export function withCentralAsk<T extends CentralPart>(e: T): T {
  return fromCentral(e) && !e.status && !confirmedOnly(e) ? { ...e, status: CENTRAL_ASK_STATUS } : e
}
/** 차례 계산이 보는 모양: 확인 물음을 붙이고, 진행으로 확인만 한 글은 그 진행을 떼어 사용자가 직접 남긴 새 항목처럼. 두 번 불러도 같다 */
function view<T extends CentralPart>(e: T): T {
  if (!fromCentral(e)) return e
  return confirmedOnly(e) ? { ...e, review: undefined, by: undefined } : withCentralAsk(e)
}
/** 확인 전(앱이 물은 채 답이 없는) 중앙 대화의 글: 코멘트도 확인과 함께 읽으므로 코멘트만으로 에이전트 차례가 되지 않는다 */
const centralWaiting = (e: CentralPart) => fromCentral(e) && !e.review && (!e.status || isCentralAsk(e.status))

/** 다시 처리하게 하는 답: 수정(자료 값 반려) · 진행(10/9) · 논의(11/8, 고치지 않고 시안 · 물음으로 답한다) */
export const sendsBack = (v: FeedbackVerdict | string) => v === '반려' || v === '진행' || v === '논의'

/**
 * 그 답(반려 · 진행 · 논의)을 에이전트가 다시 처리했다: rework가 그 답의 시각이거나, 처리 시각(handled_at)이 그 답보다 뒤다.
 * 뒤의 것은 rework를 다른 값으로 적은 처리(12/1: 논의 12:18 뒤 18:10에 rework 17:40으로 적어 반영된 항목이 계속 대기로 셈)도 그 답을 받은 것으로 본다.
 * 같은 분은 세지 않는다(처리 바로 뒤에 보낸 반려를 놓치지 않게).
 */
const answeredBack = (e: Pick<FeedbackItem, 'status' | 'review'>) =>
  !!e.review && !!e.status && (e.status.rework === e.review.at || (!!e.status.handled_at && e.status.handled_at > e.review.at))
/** 다시 처리해서 사용자가 새 답을 승인·반려할 차례: 최신이 반려(진행)이고 에이전트가 그것을 다시 처리했다 (answeredBack) */
export const reworked = (e: Pick<FeedbackItem, 'status' | 'review'>) =>
  !!e.review && (sendsBack(e.review.verdict) || !!e.review.approved) && answeredBack(e)

/**
 * 반려한 처리는 에이전트가 다시 처리할 때(answeredBack)까지 대기로 본다.
 * 다시 처리한 뒤에 그 수정 요청 글을 고쳤으면(edited가 처리 시각 handled_at보다 뒤) 다시 대기다.
 */
const reopened = (e: Pick<FeedbackItem, 'status' | 'review'>) => !!e.review && sendsBack(e.review.verdict)
  && (!answeredBack(e) || (!!e.review.edited && (!e.status?.handled_at || e.review.edited > e.status.handled_at)))
/** 답을 기다리는 코멘트: 그 코멘트에 단 답(status.yaml replies의 to)이 없거나, 답한 뒤에 고쳤다 */
export const unansweredComments = (e: Pick<FeedbackItem, 'comments' | 'status'>) =>
  (e.comments ?? []).filter((c) => !(e.status?.replies ?? []).some((r) => r.to === c.at && (!c.edited || r.at >= c.edited)))
/**
 * 사용자의 결정을 묻는 답 (10/9): 수정의 확인 필요, 제안의 동의, 물음(ask)이 붙은 보류 · 답변.
 * 이 답에는 진행 · 중단 · 논의로, 결과를 알린 답(반영 · 답변 · 거절 · 나중에)에는 승인 · 진행 · 반려 · 논의로 답한다.
 */
export const asksUser = (e: Pick<FeedbackItem, 'status'>) => {
  const st = e.status
  return !!st && (st.state === '확인 필요' || st.state === '동의' || ((st.state === '보류' || st.state === '답변') && !!st.ask))
}
/** 일부 반영에서 통과한 조건만 승인한 것(review.approved, 12/26)은 항목을 닫지 않는다: 남은 조건이 있는 일부 반영 그대로다. 사용자가 승인 · 중단했거나 에이전트가 승인으로 기록한 항목은 끝난 것으로 본다(승인). */
export const stateOf = (item: FeedbackItem): FeedbackState | '대기' => {
  const e = view(item)
  return reopened(e) ? '대기' : ((e.review?.verdict === '승인' && !e.review.approved) || e.review?.verdict === '중단') && e.status ? '승인' : e.status?.state ?? '대기'
}

const CONFIRM_DAYS = 7
const recent = (e: FeedbackItem, now: number) => now - new Date(`${e.date}T00:00`).getTime() < CONFIRM_DAYS * 86_400_000
/**
 * 완료 조건 한 줄의 표시 (12/25 피드백 13:44 「일부 반영 9/10인데 체크가 하나도 없어」): 일부 반영의 수 · 줄의 ✓ · 단계 줄 「앱에 반영」이 이 한 규칙을 쓴다.
 * - app: 앱에서 확인함 · approved: 사용자가 승인함 · shipped: PR에서 통과했고 고침이 지금 앱에 들어 있음 (inApp === true)
 * - pr: PR에서 통과했지만 고침이 아직 앱에 없거나 모름 · user: 사용자가 확인할 조건(「내가 확인」, 12/28)이고 아직 승인하지 않음 · none: 아직
 * ✓는 앞의 셋(doneLineChecked)이다. 일부 반영의 수(partlyDone)는 none이 아닌 줄이라 「PR 통과」로 부른다: PR에서 통과한 줄은 업데이트를 기다릴 뿐 남은 일이 아니다 (12/23)
 */
export type DoneLineMark = 'app' | 'approved' | 'shipped' | 'pr' | 'user' | 'none'
export function doneLineMark(d: FeedbackDoneWhen, at: { approved?: boolean; inApp?: boolean } = {}): DoneLineMark {
  // 「내가 확인」은 사용자의 승인으로만 된다: 에이전트가 그 줄에 pr · app을 달아도 확인한 것이 되지 않는다 (12/28 독립 검토)
  if (d.user) return at.approved ? 'approved' : 'user'
  if (d.app) return 'app'
  if (at.approved) return 'approved'
  if (d.pr) return at.inApp === true ? 'shipped' : 'pr'
  return 'none'
}
export const doneLineChecked = (m: DoneLineMark): boolean => m === 'app' || m === 'approved' || m === 'shipped'
/**
 * 처리 기록이 가리키는 고침: commit, 없으면 처리 첫 줄의 「(#n)」을 "#n"으로 (화면의 결론 칸이 PR 번호를 읽는 자리와 같다).
 * 서버가 「지금 앱에 들어 있나」(inApp)를 이것으로 본다: commit 없이 처리 첫 줄에만 PR을 적은 처리도 ✓가 붙게 (12/25)
 */
export function handledRef(st: Pick<FeedbackStatus, 'commit' | 'note'> | undefined): string | undefined {
  if (!st) return undefined
  if (st.commit?.trim()) return st.commit
  const pr = /\(#(\d+)\)/.exec((st.note ?? '').split('\n')[0]!)?.[1]
  return pr ? `#${pr}` : undefined
}
/**
 * 일부만 된 반영 (12/23 사용자 결정 「완료 조건이 다 체크되지 않았다면 피드백은 완료된 것이 아니다」): 반영으로 적었는데 통과 표시(pr · app)가 없는 완료 조건이 남았다.
 * 통과한 수와 전체 수를 돌려준다. 다 통과했거나 완료 조건이 없는 처리(옛 양식)는 undefined.
 * PR에서 통과했지만 아직 앱에 들어가지 않은 줄은 남은 것으로 세지 않는다: 업데이트를 기다릴 뿐 에이전트가 더 할 일이 없다.
 * 「내가 확인」 조건(user, 12/28)은 두 수에 넣지 않는다: 에이전트가 할 일이 아니다 (userChecks)
 */
export function partlyDone(e: Pick<FeedbackItem, 'status'>): { met: number; total: number } | undefined {
  const done = (e.status?.state === '반영' ? e.status.done_when ?? [] : []).filter((d) => doneLineMark(d) !== 'user')
  const met = done.filter((d) => doneLineMark(d) !== 'none').length
  return met < done.length ? { met, total: done.length } : undefined
}
/**
 * 반영에서 사용자가 앱에서 볼 조건 (「내가 확인」, 12/28): 에이전트가 확인할 수 없어, 그것만 남으면 「반영 확인」이고 항목을 승인하는 것이 그 확인이다.
 * 날짜가 지나거나 통과한 조건만 승인해도 완료가 되지 않는다 (needsConfirm)
 */
export const userChecks = (e: Pick<FeedbackItem, 'status'>): FeedbackDoneWhen[] =>
  e.status?.state === '반영' ? (e.status.done_when ?? []).filter((d) => doneLineMark(d) === 'user') : []
/**
 * 일부 반영에서 사용자가 승인한 완료 조건인가 (12/26). 항목 전체를 승인했으면 모든 조건이 그렇다.
 * 진행으로 남은 것을 시킨 뒤에도 승인한 조건은 그대로 보인다. 재처리(반려)를 보내면 그 전의 승인은 세지 않는다
 */
export function lineApproved(e: Pick<FeedbackItem, 'review'>, text: string): boolean {
  if (e.review?.verdict === '승인' && !e.review.approved) return true
  const all = e.review ? [...(e.review.history ?? []), e.review] : []
  return all.slice(all.map((v) => v.verdict).lastIndexOf('반려') + 1).some((v) => v.approved?.includes(text))
}
/**
 * 항목을 닫지 않고 지금 승인할 수 있는 조건: 통과했고 아직 승인하지 않은 줄. 일부 반영이거나 「내가 확인」 조건이 남았을 때만, 아니면 빈 목록.
 * 「내가 확인」만 남은 항목은 고침이 앱에 없으면 볼 수 없으므로, PR을 먼저 합치는 길이 된다 (12/28).
 * 그때는 이 처리 뒤에 한 승인만 센다: 합치기(agentFeedbackTick.ts)가 처리보다 뒤인 승인만 보아, 지난 승인이나 같은 분의 승인으로는 합쳐지지 않는다.
 * 전체를 승인해 닫은 항목에는 없다: 오래된 화면에서 눌러 다시 열리지 않게
 */
export function approvableLines(e: Pick<FeedbackItem, 'status' | 'review'>): string[] {
  const part = !!partlyDone(e)
  if (!part && (!userChecks(e).length || (e.review?.verdict === '승인' && !e.review.approved))) return []
  const now = e.review && (!e.status!.handled_at || e.review.at > e.status!.handled_at) ? e.review.approved : undefined
  return e.status!.done_when!.filter((d) => !['none', 'user'].includes(doneLineMark(d)) && !(part ? lineApproved(e, d.text) : now?.includes(d.text))).map((d) => d.text)
}
/**
 * 답할 것: 에이전트가 결정을 물은 항목 (확인 필요 · 동의 · 물음이 붙은 보류 · 답변)과 일부만 된 반영 (남은 조건을 이어서 할지, partlyDone).
 * 일부만 된 반영은 날짜가 지나도 완료가 되지 않는다. 사용자가 이미 승인한 것은 끝난 것 그대로다
 */
export const needsAnswer = (item: FeedbackItem) => {
  const e = view(item)
  const st = stateOf(e)
  return st !== '대기' && st !== '승인' && (asksUser(e) || !!partlyDone(e))
}
/** 확인할 것: 최근 반영·거절·답변·나중에 중 미확인 항목, 반려 뒤 다시 처리한 항목, 또는 「내가 확인」 조건이 남은 반영(날짜와 상관없이). */
const CONFIRMED_BY_USER = ['반영', '거절', '답변', '나중에']
export const needsConfirm = (item: FeedbackItem, now = Date.now()) => {
  const e = view(item)
  return CONFIRMED_BY_USER.includes(stateOf(e)) && !asksUser(e) && ((!e.review && recent(e, now)) || reworked(e) || userChecks(e).length > 0) && !confirmedInChat(e)
}
/**
 * 대화에서 사용자와 함께 끝낸 처리 (12/1 사용자 결정 「앱 밖 대화에서 끝낸 작업은 승인을 다시 묻지 않고 닫기」, 규약 6절 3):
 * 사용자가 직접 연 대화에서 결과를 보고 끝낸 처리에는 에이전트가 처리 기록에 confirmed: <그때의 시각>을 적고, 차례 계산은 확인할 것으로 세지 않는다(완료).
 * 지금 처리의 것만 센다: 결과를 알린 답이고, confirmed가 처리 시각(handled_at)과 사용자의 마지막 답(review.at)보다 앞이 아니어야 한다
 * (다시 처리한 뒤 남은 지난 confirmed는 세지 않는다). 확인 전인 중앙 대화의 글은 이 길로 닫히지 않는다(확인은 피드백 화면에서만).
 * 상태는 그대로(반영 · 답변 …)라 화면은 처리 카드와 의견 입력란을 그대로 두고, 사용자가 반려 · 진행 · 논의 · 코멘트를 보내면 여느 항목처럼 다시 열린다
 */
export const confirmedInChat = (item: Pick<FeedbackItem, 'by' | 'source' | 'status' | 'review'>): boolean => {
  const e = view(item)
  const st = e.status
  if (!st?.confirmed || !CONFIRMED_BY_USER.includes(st.state) || asksUser(e) || partlyDone(e) || centralUnconfirmed(e)) return false
  if (st.handled_at && st.confirmed < st.handled_at) return false
  return !e.review || (reworked(e) && st.confirmed >= e.review.at)
}

export type FeedbackBucket = '확인 필요' | '대기' | '기다림' | '완료'

/**
 * 다른 PR을 기다리는 처리 (명세 145): 처리 기록에 waits_pr이 있고, 사용자가 닫거나 되돌려 보내지 않았다. 기다리는 PR 번호를 돌려준다.
 * 기다리는 동안은 누구의 차례도 아니다. 사용자가 새 말(코멘트 · 수정 요청 · 진행 · 논의)을 보내면 여느 항목처럼 에이전트 차례다
 */
export function waitingFor(item: FeedbackItem): number | undefined {
  const e = view(item)
  return e.status?.waits_pr && !['승인', '대기'].includes(stateOf(e)) && !unansweredComments(e).length ? e.status.waits_pr : undefined
}
/**
 * 기다리던 PR이 합쳐지거나 닫혀 에이전트가 이어서 할 차례 (새 처리를 적으면 사라진다).
 * PR이 끝난 뒤에 적은 처리가 있으면 끝난 기다림은 남아 있어도 보지 않는다: 한 컴퓨터가 기다림을 끝내는 사이 다른 컴퓨터가 새 처리를 적으면, 칸마다 합친 파일에 둘 다 남는다 (12/27)
 */
const waitOver = (e: FeedbackItem) => !!e.status?.waited_pr && !(e.status.handled_at && e.status.handled_at > e.status.waited_pr.at) && !['승인', '대기'].includes(stateOf(e))

/** 다음에 할 사람에 따라 모든 항목을 겹치지 않는 네 상태로 나눈다. 확인 필요 = 사용자 차례, 대기 = 에이전트 차례, 기다림 = 다른 PR을 기다림(누구의 차례도 아님) */
export function feedbackBucket(item: FeedbackItem, now = Date.now()): FeedbackBucket {
  const e = view(item)
  // 코멘트를 남기면 답할 때까지 에이전트 차례 (승인한 항목도 승인은 그대로). 확인 전 중앙 대화의 글은 확인과 함께 읽는다
  if (unansweredComments(e).length && !centralWaiting(e)) return '대기'
  if (waitingFor(e)) return '기다림'
  if (waitOver(e)) return '대기'
  if (needsAnswer(e) || needsConfirm(e, now)) return e.talking ? '대기' : '확인 필요'
  const state = stateOf(e)
  if (state === '대기' || (state === '보류' && !e.status?.ask)) return '대기'
  return '완료'
}

/**
 * 왼쪽 띠의 수: 피드백 화면 "확인 필요"에 드는 항목을 답할 것과 확인할 것으로 나눈다.
 * 답을 기다리는 코멘트가 있는 항목은 에이전트 차례라 세지 않는다 (10/10 14:33: 띠 5, 확인 필요 0).
 */
export function railCount(entries: FeedbackItem[], now = Date.now()) {
  const mine = entries.filter((e) => feedbackBucket(e, now) === '확인 필요')
  return { ask: mine.filter(needsAnswer).length, confirm: mine.length - mine.filter(needsAnswer).length }
}

/**
 * 에이전트 차례의 까닭 (규약 6절 · 에이전트 규칙 docs/feedback/agent.md). 앱마다 같은 이름을 쓴다.
 * comment 답 없는 코멘트 · rework 수정 요청 · proceed 진행 · discuss 논의 · edited 처리 뒤 고친 수정 요청 · new 새 항목 · waited 기다리던 PR이 합쳐지거나 닫힘(명세 145) · hold 물음 없는 보류
 */
export type AgentTurn = 'comment' | 'rework' | 'proceed' | 'discuss' | 'edited' | 'new' | 'waited' | 'hold'

/** 에이전트 차례(대기)인 항목의 까닭. 차례가 아니면 빈 목록 */
export function agentTurns(item: FeedbackItem, now = Date.now()): AgentTurn[] {
  const e = view(item)
  if (feedbackBucket(e, now) !== '대기') return []
  const out: AgentTurn[] = []
  if (unansweredComments(e).length) out.push('comment')
  if (reopened(e)) out.push(answeredBack(e) ? 'edited' : e.review!.verdict === '진행' ? 'proceed' : e.review!.verdict === '논의' ? 'discuss' : 'rework')
  else if (!e.status) out.push('new')
  else if (waitOver(e)) out.push('waited')
  else if (e.status.state === '보류' && !e.status.ask) out.push('hold')
  return out
}

/** 사용자 차례(확인 필요)인 항목이 답할 것(answer: 결정을 물음)인지 확인할 것(confirm: 결과를 알림)인지. 차례가 아니면 null */
export function userTurn(e: FeedbackItem, now = Date.now()): 'answer' | 'confirm' | null {
  if (feedbackBucket(e, now) !== '확인 필요') return null
  return needsAnswer(e) ? 'answer' : 'confirm'
}

/**
 * pnpm agent:feedback이 보이는 까닭 글. 할 일은 docs/feedback/agent.md 절 번호로 가리킨다.
 * talks: 자동 처리를 켠 앱이 맡길 때 (12/23). 코멘트는 종류를 고르지 않은 말이라 답만 하지 않고 말뜻을 읽는다
 */
export function agentTurnReasons(e: FeedbackItem, now = Date.now(), talks = false): string[] {
  return agentTurns(e, now).map((c) => {
    switch (c) {
      case 'comment': return talks ? `종류를 고르지 않은 말 ${unansweredComments(e).length}개 (에이전트 규칙 5 「종류 없는 말」: 말뜻을 읽고, 애매하면 되묻는다)` : `답 없는 코멘트 ${unansweredComments(e).length}개 (에이전트 규칙 5: 답만 한다)`
      case 'edited': return `처리 뒤에 고친 ${e.review!.verdict} 글 (${e.review!.edited}) — 다시 읽고 처리`
      case 'proceed': {
        const part = partlyDone(e)
        return `진행 (${e.review!.at}) — ${part ? `일부 반영(완료 조건 ${part.met}/${part.total}): 통과 표시가 없는 조건을 마저 하고, ` : '물은 대로, '}적은 글이 있으면 그대로 처리 (에이전트 규칙 4)`
      }
      case 'discuss': return `논의 (${e.review!.at}) — 고치지 말고 시안 · 물음으로 답 (에이전트 규칙 4)`
      case 'rework': return `수정 요청 (${e.review!.at}) — 다시 처리 (에이전트 규칙 4) · revised에 miss와 lesson`
      case 'new': return `새 항목${e.kind ? ` · ${e.kind}` : ''}${fromCentral(e) ? ` · 중앙 대화가 남긴 글을 사용자가 진행으로 확인${e.review?.note ? ` (덧붙인 말: ${e.review.note})` : ''}` : ''}`
      case 'waited': {
        const w = e.status!.waited_pr!
        return w.state === 'merged' ? `기다리던 PR #${w.number}이 합쳐짐 (${w.at}) — main을 받아 남은 일을 이어서 하고 새 처리로 적기`
          : `기다리던 PR #${w.number}이 합쳐지지 않고 닫힘 (${w.at}) — 그 PR 없이 할지 보고, 정할 것이 있으면 물음으로 적기`
      }
      case 'hold': return '보류 (물음 없음)'
    }
  })
}
