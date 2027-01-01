/**
 * 형식 2 작업의 상태 계산 (명세 106 C2, 규칙의 정본은 명세 102 절 7).
 * 상태는 파일에 저장하지 않는다. 작업 파일에서 읽은 칸과 지문 비교 결과만 받아 「내 차례 사유」 목록과 대표 상태를 낸다.
 * 대화 상태(담당 대화가 도는가)는 읽지 않는다: 그래서 내 차례가 기기마다 같다.
 */
import type { TaskState, TaskStatus } from './contract/tasks.js'

/** 주장 하나의 지문 비교 결과 (명세 102 절 6): 일치 · 바뀜 · 비교 못 함. 명세 107이 채운다. 없으면 일치로 본다 */
export type MarkCompare = 'match' | 'changed' | 'unable'

export interface TaskStatusClaim {
  id: string
  verdict?: 'approve' | 'send-back' | 'pause' | 'discard' | 'reject' | undefined
  sentAt?: string | undefined
  evidence?: readonly unknown[] | undefined
  /** 이 주장이 가리키는 노트의 블록 (명세 123) */
  block?: string | undefined
}

/** 블록을 맡겨 생겼고(명세 123) 아직 보고를 받지 못한 주장: 볼 것이 없으니 판정 대기가 아니라 에이전트 차례다. 다른 주장은 근거가 없어도 보통 판정 규칙을 따른다 (명세 102 절 7) */
export const awaitsFirstReport = (c: TaskStatusClaim, resultAt: string | undefined): boolean => !c.verdict && !resultAt && !!c.block && c.evidence?.length === 0

export interface TaskStatusInput {
  closed?: { kind: 'pause' | 'drop' | 'done' } | undefined
  planBy: 'none' | 'agent' | 'user'
  resultAt?: string | undefined
  endConfirmedAt?: string | undefined
  claims: readonly TaskStatusClaim[]
}

type Reason = TaskStatus['reasons'][number]

/**
 * 대표 상태는 절 7의 차례(1 닫음 … 8 끝남)로 먼저 맞는 것 하나다. 사유 목록은 맞는 것을 모두 담는다.
 * 시각은 "YYYY-MM-DD HH:MM" 글이라 글 차례로 견준다.
 */
export function taskStatus(t: TaskStatusInput, marks: Readonly<Record<string, MarkCompare>> = {}): TaskStatus {
  const ids = (pick: (c: TaskStatusClaim) => boolean) => t.claims.filter(pick).map((c) => c.id)
  // 2 재확인 필요: 승인한 주장만. 의견을 보낸 주장 · 멈춤 · 폐기는 지문이 바뀌어도 사유가 아니다
  const recheck = ids((c) => c.verdict === 'approve' && marks[c.id] === 'changed')
  const unable = ids((c) => c.verdict === 'approve' && marks[c.id] === 'unable')
  const cautions: TaskStatus['cautions'] = []
  if (unable.length) cautions.push({ kind: 'mark-unable', claims: unable })

  // 1 닫음: 남은 판정 대기 · 전달 못 한 의견은 그대로 두고 차례에서만 뺀다. 근거가 바뀐 것은 주의 태그로만
  if (t.closed) {
    if (recheck.length) cautions.push({ kind: 'closed-changed', claims: recheck })
    return { top: 'closed', note: t.closed.kind, reasons: [], mine: false, cautions }
  }

  // 3 판정 대기: 판정이 없는 주장. 첫 보고를 기다리는 주장은 뺀다 (재보고로 판정이 이력으로 내려간 주장 · 새 주장으로 바뀐 옛 주장 포함)
  const given = (c: TaskStatusClaim) => awaitsFirstReport(c, t.resultAt)
  const judge = ids((c) => !c.verdict && !given(c))
  // 4 의견 전달 못 함: 「의견 보내기」인데 전달 시각이 없음
  const undelivered = ids((c) => c.verdict === 'send-back' && !c.sentAt)
  // 5 완료 조건 확인 대기의 두 사유
  const reported = t.claims.some((c) => !given(c)) || !!t.resultAt
  // 완료 조건을 비운 작업(none)은 승인을 기다리지 않는다 (명세 156 Q8): 에이전트가 제안했을 때만 사유다
  const planConfirm = t.planBy === 'agent'
  const endConfirm = t.planBy === 'user' && t.claims.length === 0 && !!t.resultAt && (!t.endConfirmedAt || t.endConfirmedAt < t.resultAt)

  const reasons: Reason[] = []
  const claimReason = (kind: Reason['kind'], claims: string[]) => { if (claims.length) reasons.push({ kind, count: claims.length, claims }) }
  claimReason('recheck', recheck)
  claimReason('judge', judge)
  claimReason('undelivered', undelivered)
  if (planConfirm) reasons.push({ kind: 'plan-confirm', count: 1 })
  if (endConfirm) reasons.push({ kind: 'end-confirm', count: 1 })
  const out = (top: TaskStatus['top'], note?: TaskStatus['note']): TaskStatus => ({ top, ...(note ? { note } : {}), reasons, mine: reasons.length > 0, cautions })

  if (recheck.length) return out('recheck')
  if (judge.length) return out('judge')
  if (undelivered.length) return out('undelivered')
  if (planConfirm || endConfirm) return out('confirm')
  // 6 에이전트 차례: 5의 사유가 없을 때만. 재보고 대기 = 전달한 「의견 보내기」 주장이 있음, 첫 보고 대기 = 보고도, 블록을 맡겨 생긴 것이 아닌 주장도 없음
  if (t.claims.some((c) => c.verdict === 'send-back' && !!c.sentAt)) return out('agent', 'rereport')
  if (!reported) return out('agent', 'first-report')
  // 7 멈춘 주장 있음 · 모두 폐기됨
  if (t.claims.some((c) => c.verdict === 'pause')) return out('held', 'paused-claims')
  if (t.claims.length > 0 && t.claims.every((c) => c.verdict === 'discard')) return out('held', 'all-discarded')
  // 완료 조건이 없으면 저절로 끝나지 않는다: 사용자가 상태 메뉴에서 닫거나 완료 조건을 정할 때까지 「진행 중」
  if (t.planBy === 'none') return out('agent')
  // 8 끝남: 위 어느 것도 아님. 풀면 plan-by: user이고, 주장이 있으면 모두 승인 · 기각이나 폐기(승인이나 기각 하나 이상 · 재확인 사유 없음),
  // 주장이 없으면 result-at이 있고 end-confirmed-at이 그보다 늦거나 같음
  return out('done')
}

/**
 * 옛 화면이 읽는 옛 상태 값으로 옮긴다 (명세 106의 「고침」: 화면은 107 · 108이 바꾼다).
 * 내 차례인 넷은 result(판단 대기), 에이전트 차례는 working, 닫음과 멈춘 주장은 그 꼴대로.
 */
export function legacyStateOf(s: Pick<TaskStatus, 'top' | 'note'>): TaskState {
  if (s.top === 'closed') return s.note === 'pause' ? 'paused' : s.note === 'drop' ? 'stopped' : 'done'
  if (s.top === 'agent') return 'working'
  if (s.top === 'held') return s.note === 'all-discarded' ? 'stopped' : 'paused'
  if (s.top === 'done') return 'done'
  return 'result'
}

/** 1절을 누가 확인했나. 칸이 없는 옛 형식 작업은 user로 본다 (명세 102 절 3) */
export const planByOf = (t: { v2?: { planBy: 'none' | 'agent' | 'user' } | undefined }): 'none' | 'agent' | 'user' => t.v2?.planBy ?? 'user'
