import { approvableLines, centralConfirmation, isCentralAsk, partlyDone, userChecks, waitingFor } from '@rw/core'
import type { FeedbackItem } from './api'
import { resultOf } from './feedbackAnswerKind'
import { stateOf, userTurn } from './feedbackBuckets'
import { inTurn, typeKey } from './feedbackListFilter'
import { t } from './i18n'

/**
 * 피드백 표의 상태 칸과 펼친 보고서의 단계 줄 (12/2 사용자 결정 「이대로 만들기」, 시안 feedback-redesign 2 · 3절).
 * 상태는 「내가 할 일」을 말한다. 차례 계산(core feedback-buckets.ts)은 그대로 쓰고 이름만 붙인다.
 * - 사용자 차례(주황 점): 진행 승인(계획: 동의 · 확인 필요 · 보류) · 일부 반영(반영했지만 완료 조건이 남음, 뒤에 「PR 통과 n/m」, 12/23 · 12/25) · 반영 확인(반영, 뒤에 #PR. 남은 것이 「내가 확인」 조건뿐일 때도, 12/28) · 답 확인(답변 · 거절 · 나중에) · 답 필요(물음이 붙은 답변, 중앙 대화의 확인 물음)
 * - 에이전트 차례(점 없이 흐림): 만드는 중(맡은 대화가 일하는 중) · 에이전트 차례
 * - 기다림(점 없이 흐림, 명세 145): 다른 PR이 합쳐지기를 기다린다. 누구의 차례도 아니다. 이름은 「#n을 기다림」(waitName)
 * - 끝남
 */
export type RowStateName = '진행 승인' | '일부 반영' |'반영 확인' | '답 확인' | '답 필요' | '만드는 중' | '에이전트 차례' | '기다림' | '끝남'
export interface RowState {
  state: RowStateName
  /** 사용자 차례인가 (주황 점) */
  mine: boolean
  /** 상태 뒤의 흐린 덧말: 일부 반영의 PR에서 통과한 조건 수(표의 좁은 칸이라 「PR 7/9」, 툴팁 PASSED_TIP. ✓ 수가 아니다, 12/25), 반영 확인의 #PR, 만드는 중의 PR #n */
  extra?: string
  /** 끝남이면 승인인지 중단인지 */
  stopped?: boolean
  /** 기다림이면 기다리는 PR 번호 */
  waits?: number
}
/** 맡은 대화의 지금: 일하는 중인지와 그 PR 번호 */
export interface ChatNow { running: boolean; pr?: number }

export const ROW_STATES: RowStateName[] = ['진행 승인', '일부 반영', '반영 확인', '답 확인', '답 필요', '만드는 중', '에이전트 차례', '기다림', '끝남']

export function rowState(e: FeedbackItem, chat?: ChatNow, now = Date.now()): RowState {
  const turn = userTurn(e, now)
  const st = stateOf(e)
  if (turn) {
    if (isCentralAsk(e.status) || (st === '답변' && !!e.status?.ask)) return { state: '답 필요', mine: true }
    const part = st === '반영' && partlyDone(e)
    if (part) return { state: '일부 반영', mine: true, extra: `PR ${part.met}/${part.total}` }
    if (turn === 'answer') return { state: '진행 승인', mine: true }
    if (st === '반영') {
      const pr = resultOf('반영', e.status?.note, e.status?.commit)
      return { state: '반영 확인', mine: true, ...(pr.startsWith('#') && { extra: pr }) }
    }
    return { state: '답 확인', mine: true }
  }
  const waits = waitingFor(e)
  if (waits) return { state: '기다림', mine: false, waits }
  if (inTurn(e, 'done', now)) return { state: '끝남', mine: false, ...(e.review?.verdict === '중단' && { stopped: true }) }
  if (chat?.running) return { state: '만드는 중', mine: false, ...(chat.pr && { extra: `PR #${chat.pr}` }) }
  return { state: '에이전트 차례', mine: false }
}

/**
 * 일부 반영의 수가 무엇을 세는지 이름으로 (12/25 피드백 13:44 「일부 반영 9/10인데 체크가 하나도 없어」):
 * 수는 PR(또는 앱)에서 통과한 완료 조건이고(core partlyDone), 줄의 ✓는 고침이 지금 앱에 들어 있어야 붙는다(core doneLineMark)
 */
export const passedLabel = (part: { met: number; total: number }): string => `${t('PR 통과', 'Passed in PR')} ${part.met}/${part.total}`
export const PASSED_TIP = t('PR에서 통과한 완료 조건 수입니다. 줄의 ✓는 변경사항이 지금 앱에 들어 있어야 붙습니다', 'Done conditions that passed in the pull request. A line gets ✓ only once the fix is in the running app')

/** 다른 PR을 기다리는 항목의 상태 이름 (명세 145): 표의 상태 칸과 단계 줄이 함께 쓴다 */
export const waitName = (n: number): string => t(`#${n}을 기다림`, `Waiting for #${n}`)

/** 일부 반영의 두 버튼 이름 (12/26): 피드백 화면 · 크게 본 창 · 폰이 함께 쓴다 */
export const approvePartName = (n: number) => t(`통과한 ${n}개 승인`, `Approve ${n} passed`)
export const restName = (n: number) => t(`남은 ${n}개 진행`, `Go ahead with ${n} left`)
/**
 * 「확인 · 닫기」 옆에 「통과한 n개 승인」을 함께 둘 조건들 (12/28): 「내가 확인」 조건이 남았는데 고침이 아직 앱에 없으면 볼 수 없다.
 * 이 버튼은 항목을 닫지 않고 PR을 합치게 한다 (합치기 설정이 「승인 뒤」일 때 닫아야 합쳐지던 모순)
 */
export const passedFirst = (e: FeedbackItem): string[] => e.inApp === false && userChecks(e).length ? approvableLines(e) : []
/** 완료 조건 줄의 「내가 확인」 표시 */
export const userCheckName = (): string => t('내가 확인', 'I check')

/**
 * 단계 줄에서 지난 단계에 ✓를 붙이나. 「앱에 반영」(3)은 고침이 지금 앱에 들어 있을 때(inApp === true)나 사용자가 승인했을 때만:
 * 완료 조건 줄의 ✓와 같은 규칙 (core doneLineMark의 shipped · approved, 12/25). 업데이트 전이면 ✓ 없이 남는다
 */
export function stageDone(e: Pick<FeedbackItem, 'inApp' | 'review'>, stage: Stage, i: number): boolean {
  if (i >= stage.now) return false
  return i !== APP_STAGE || e.inApp === true || (e.review?.verdict === '승인' && !e.review.approved)
}
export const APP_STAGE = 3

/** 보고서의 단계 줄 (시안 3절): 보고서 › 진행 승인 › 만드는 중 › 앱에 반영 › 반영 확인. 두 승인 자리(1 · 4)는 사용자가 정하는 곳 */
export const STAGES = ['보고서', '진행 승인', '만드는 중', '앱에 반영', '반영 확인'] as const
export const GATE_STAGES: readonly number[] = [1, 4]
export interface Stage {
  /** 지금 단계의 번호 (0–4). 5면 모두 지남(끝남) */
  now: number
  /** 지금 단계가 사용자 차례인가 (주황 ●) */
  mine: boolean
}

/**
 * 지금 있는 기록으로 단계를 셈한다 (새 저장 칸 없이, 12/2 PR1a):
 * 처리 전 · 보고서를 다시 쓰는 중 = 보고서, 계획을 묻는 답 = 진행 승인, 맡은 대화가 일하는 중 · 진행 · 반려를 받은 에이전트 차례 = 만드는 중
 * (앱의 대화가 남긴 글의 첫 진행은 글 확인이라 세지 않는다. 수정 유형은 사용자가 직접 남긴 수정처럼 진행 승인 없이 만든다, 규약 6절 0),
 * 반영 = 반영 확인(앱에 반영은 지난 단계), 끝남 = 모두 지남.
 * 사실을 묻고 답한 항목(질문 유형, 답변 · 거절 · 나중에)은 만들지 않으니 단계 줄이 없다(null).
 */
export function stageOf(e: FeedbackItem, row: RowState, asks = false): Stage | null {
  // 다른 PR을 기다림 (명세 145): 만들기 앞에 멈춰 있다. 진행 승인 자리에 「#n을 기다림」을 보인다. 합치기를 요청할 수 있는 동안만 주황이고, 요청한 뒤에는 꺼진다 (12/26)
  if (row.state === '기다림') return { now: 1, mine: asks }
  const made = e.status?.state === '반영'
  if (!made && (typeKey(e) === '질문' || ['답변', '거절', '나중에'].includes(e.status?.state ?? ''))) return null
  if (row.state === '답 확인' || row.state === '답 필요') return row.state === '답 필요' ? { now: 0, mine: true } : null
  if (row.state === '진행 승인') return { now: 1, mine: true }
  if (row.state === '반영 확인' || row.state === '일부 반영') return { now: 4, mine: true }
  if (row.state === '만드는 중') return { now: 2, mine: false }
  if (row.state === '끝남') return { now: 5, mine: false }
  // 에이전트 차례: 진행 · 반려를 받았으면 만드는 중, 그 밖(새 항목 · 논의 · 질문에 답하기)은 보고서.
  // 앱의 대화가 남긴 글의 첫 진행(카드의 「올리기」)은 글 확인일 뿐이라 진행 승인이 아니다: 사용자가 직접 남긴 새 항목처럼 보고서 (12/2 피드백 「단계 줄」)
  const confirmedOnly = !!centralConfirmation(e) && !e.review?.history?.length
  const back = e.review && !confirmedOnly && (e.review.verdict === '진행' || e.review.verdict === '반려')
  return { now: back ? 2 : 0, mine: false }
}

/** 사용자 차례의 첫 줄 물음 (주황 굵게) */
export const LEAD_ASK: Partial<Record<RowStateName, 'go' | 'check' | 'answer'>> = { '진행 승인': 'go', '일부 반영': 'go', '반영 확인': 'check', '답 확인': 'check', '답 필요': 'answer' }

/** 승인 한 번이면 닫히는 사용자 차례 (반영 확인 · 답 확인): 앱의 「확인만」 모양(옅은 고리 점, 주황 아닌 글자)으로 보인다 (11/23 결정 필요 · 확인만, 12/8 피드백) */
export const confirmOnly = (row: RowState): boolean => row.state === '반영 확인' || row.state === '답 확인'

/**
 * 행동 줄과 크게 본 창 위 줄의 주 버튼: 진행 승인 · 일부 반영 = 이대로 진행(진행), 반영 확인 · 답 확인 = 확인 · 닫기(승인). 그 밖은 없음.
 * 일부 반영은 완료 조건이 남아 닫지 못하고, 진행하면 에이전트가 남은 것을 마저 한다 (12/23). 통과한 조건만 승인하는 버튼은 그 옆에 있다 (JudgeButton, 12/26).
 * talks(자동 처리를 켬): 답은 대화에서 하므로 답 필요에도 이대로 진행을 둔다 (12/23)
 */
export function primaryOf(row: RowState, talks = false): '진행' | '승인' | null {
  if (row.state === '진행 승인' || row.state === '일부 반영' ||(talks && row.state === '답 필요')) return '진행'
  if (row.state === '반영 확인' || row.state === '답 확인') return '승인'
  return null
}
