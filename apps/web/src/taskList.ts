import { taskTurn, type BlockStatus } from '@rw/core'
import type { Task } from './api/tasks'
import { t } from './i18n'
import { CLOSED_FACE, NOT_STARTED, notStarted } from './taskFacts'
import { TASK_STATE_LABEL } from './taskView'

/**
 * 작업 목록 (명세 108 C3, 설계는 명세 102 절 7): 작업 파일의 상태를 목록의 묶음 · 상태 글 · 차례로 바꾸고, 그 순서로 늘어놓고 거르는 순수 함수들.
 * 형식 2는 서버가 계산한 대표 상태(v2.status)를, 옛 형식은 지금 판정(taskTurn)과 상태(state)를 쓴다.
 */

/** 기본 정렬의 차례: 내 차례 넷 → 에이전트 차례 → 멈춘 주장 · 모두 폐기 → 끝남 · 닫음(접힘) → 모르는 형식 · 손상 */
export const TASK_LIST_ORDER = ['recheck', 'judge', 'undelivered', 'confirm', 'agent', 'held', 'done', 'closed', 'broken'] as const
export type TaskListState = (typeof TASK_LIST_ORDER)[number]
export const TASK_LIST_LABEL: Record<TaskListState, string> = {
  recheck: t('재확인 필요', 'Needs recheck'), judge: t('판정 대기', 'Awaiting verdict'), undelivered: t('의견 전달 못 함', 'Comment not delivered'),
  confirm: t('완료 조건 확인 대기', 'Awaiting done-condition check'), agent: t('에이전트 차례', "Agent's turn"), held: t('멈춘 주장 있음 · 모두 폐기됨', 'Paused claims · all dropped'),
  done: t('해결', 'Solved'), closed: t('닫음', 'Closed'), broken: t('모르는 형식 · 손상', 'Unknown format · damaged'),
}
/** 접기 줄의 이름 「해결 · 닫음」 (명세 108) */
export const TASK_CLOSED_LABEL = `${TASK_LIST_LABEL.done} · ${TASK_LIST_LABEL.closed}`
/** 상태 점: 내 차례 주황 · 에이전트 차례 파랑 · 해결 청록 · 닫음은 고른 상태의 색(CLOSED_FACE) · 읽지 못하는 것은 고리 */
const DOT: Record<TaskListState, BlockStatus> = {
  recheck: 'blocked', judge: 'blocked', undelivered: 'blocked', confirm: 'blocked', agent: 'in-progress', held: 'stopped', done: 'solved', closed: 'stopped', broken: 'stopped',
}

const NOTE: Record<NonNullable<NonNullable<Task['v2']>['status']['note']>, string> = {
  pause: CLOSED_FACE.pause.name, drop: CLOSED_FACE.drop.name, done: CLOSED_FACE.done.name,
  rereport: t('재보고 대기', 'waiting for a new report'), 'first-report': t('첫 보고 대기', 'waiting for the first report'),
  'paused-claims': t('멈춘 주장 있음', 'Paused claims'), 'all-discarded': t('모두 폐기됨', 'All claims dropped'),
}

export interface TaskListRow {
  task: Task
  state: TaskListState
  /** 상태 글. 내 차례면 사유마다 주장 수를 붙인다 (「재확인 필요 1 · 판정 대기 2」) */
  text: string
  dot: BlockStatus
  /** 차례 점: 내 차례 · 확인만(옛 형식, 수에 넣지 않는다) · 아님 */
  turn: 'mine' | 'confirm' | null
  /** 주의가 붙은 주장 수 (차례가 아니다) */
  cautions: number
}

/** 옛 형식의 상태를 목록의 묶음으로. 멈춤은 다시 시작할 수 있는 일이라 닫음으로 접지 않는다 */
const OLD_STATE: Record<Task['state'], TaskListState> = { result: 'judge', proposed: 'confirm', working: 'agent', paused: 'held', done: 'done', stopped: 'closed' }

export function taskListRow(task: Task): TaskListRow {
  if (task.readOnly) return { task, state: 'broken', text: TASK_LIST_LABEL.broken, dot: DOT.broken, turn: null, cautions: 0 }
  const s = task.v2?.status
  if (!s) {
    const state = OLD_STATE[task.state], turn = taskTurn(task)
    return { task, state, text: turn === 'confirm' ? t('확인만', 'Confirm only') : TASK_STATE_LABEL[task.state], dot: DOT[state], turn: turn === 'decide' ? 'mine' : turn, cautions: 0 }
  }
  // 묶음과 차례는 에이전트 차례 그대로 두고, 글과 점만 바꾼다
  if (notStarted(s, task.v2?.chat)) return { task, state: s.top, text: NOT_STARTED, dot: DOT.held, turn: null, cautions: 0 }
  const reasons = s.reasons.map((r) => r.kind === 'plan-confirm' ? t('계획 승인', 'Approve the plan') : r.kind === 'end-confirm' ? t('완료 조건 확인', 'Confirm the done condition') : `${TASK_LIST_LABEL[r.kind]} ${r.count}`)
  const note = s.note && NOTE[s.note]
  const text = reasons.length ? reasons.join(' · ') : s.top === 'held' ? note ?? TASK_LIST_LABEL.held : [TASK_LIST_LABEL[s.top], note].filter(Boolean).join(' · ')
  return { task, state: s.top, text, dot: task.v2?.closed ? CLOSED_FACE[task.v2.closed.kind].dot : DOT[s.top], turn: s.mine ? 'mine' : null, cautions: new Set(s.cautions.flatMap((c) => c.claims)).size }
}

export type TaskListSort = 'state' | 'title' | 'topic' | 'agent' | 'mtime'
const rank = (r: TaskListRow) => TASK_LIST_ORDER.indexOf(r.state)
const newest = (a: TaskListRow, b: TaskListRow) => b.task.mtime - a.task.mtime
/** 절 7의 순서. 같은 상태 안에서는 최근 고친 것부터, 옛 형식의 「확인만」은 판정할 것 뒤에 */
const byState = (a: TaskListRow, b: TaskListRow) => rank(a) - rank(b) || Number(a.turn === 'confirm') - Number(b.turn === 'confirm') || newest(a, b)

/** 열린 작업 · 접힌 끝남과 닫음 · 읽지 못하는 작업. 정렬을 바꿔도 이 세 자리는 그대로다 (손상된 파일이 접기 줄에 묻히지 않게) */
export interface TaskListParts { open: TaskListRow[]; closed: TaskListRow[]; broken: TaskListRow[] }
export function sortTaskList(rows: TaskListRow[], sort: TaskListSort = 'state', dir: 1 | -1 = 1, topicName: (id: string) => string = (id) => id): TaskListParts {
  const text = (r: TaskListRow) => sort === 'title' ? r.task.title : sort === 'agent' ? r.task.agent : r.task.topic ? topicName(r.task.topic) : ''
  const compare = (a: TaskListRow, b: TaskListRow) => dir * (sort === 'state' ? byState(a, b) : sort === 'mtime' ? a.task.mtime - b.task.mtime : text(a).localeCompare(text(b))) || byState(a, b)
  const list = [...rows].sort(compare)
  const closed = (r: TaskListRow) => r.state === 'done' || r.state === 'closed'
  return { open: list.filter((r) => !closed(r) && r.state !== 'broken'), closed: list.filter(closed), broken: list.filter((r) => r.state === 'broken') }
}

/** 머릿줄 「보기」의 값: 모두 · 내 차례 · 상태 하나 · 주제 하나 */
export type TaskListFilter = 'all' | 'turn' | TaskListState | `topic:${string}`
export const isTaskFilter = (v: string): v is TaskListFilter => v === 'all' || v === 'turn' || v.startsWith('topic:') || TASK_LIST_ORDER.some((s) => s === v)
export const matchTask = (r: TaskListRow, f: TaskListFilter) => f === 'all' || (f === 'turn' ? r.turn === 'mine' : f.startsWith('topic:') ? r.task.topic === f.slice(6) : r.state === f)
/** 작업 목록을 이 「보기」로 연다 (홈의 「결과 판정」, 명세 114). 이미 열린 목록도 바뀐다 */
export const TASK_FILTER_EVENT = 'rw-tasks-filter'
let pendingFilter: TaskListFilter | null = null
export function chooseTaskFilter(f: TaskListFilter) {
  pendingFilter = f
  window.dispatchEvent(new Event(TASK_FILTER_EVENT))
}
/** 기다리는 「보기」. 렌더 중에는 읽기만 하고, 목록이 보인 뒤 clearTaskFilter로 지운다 */
export const peekTaskFilter = (): TaskListFilter | null => pendingFilter
export const clearTaskFilter = () => { pendingFilter = null }

/** 작업 단위의 내 차례 수 (왼쪽 목차의 「작업」 배지와 같은 셈) */
export const taskTurnCount = (rows: TaskListRow[]) => rows.filter((r) => r.turn === 'mine').length
