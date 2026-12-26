// 작업 현황의 「작업 목록」 절 (12/23 명세 127 PR 2, 12/25 「작업 설명」에서 이름을 바꿈): 그 대화가 직접 하는 일의 줄. 서버가 준 것(WorkBoard, contract/agentWork.ts)을 화면의 말로 옮기기만 한다.
// 걸린 것(「반영 전 n」)은 서버가 화면을 읽을 때 계산한다. 여기서는 세지 않는다
import type { Attach, WorkBoard, WorkRow, WorkSaid } from './api'
import type { BoardMark } from './centralBoard'
import { relativeTime } from './format'
import { t } from './i18n'
import { moveId } from './projectProfile'

/** 단계의 이름과 점. 관리하는 대화의 줄(centralBoard.ts)과 같은 말 · 같은 점이다 */
export const WORK_STAGE: Record<WorkRow['stage'], { name: () => string; mark: BoardMark }> = {
  todo: { name: () => t('시작 전', 'Not started'), mark: 'held' },
  doing: { name: () => t('진행 중', 'Working'), mark: 'run' },
  done: { name: () => t('완료', 'Done'), mark: 'merged' },
}

/** 아직 하는 작업과 끝난 작업 (끝난 것은 「완료한 요청 n ›」에 접는다) */
export function workGroups(w: WorkBoard): { open: WorkRow[]; done: WorkRow[] } {
  // 진행 중인 작업을 위로: 차례가 시작한 것 → 다음에 할 것으로 읽히게. 같은 단계 안에서는 사용자가 정한 차례 그대로다 (12/26)
  return { open: [...w.rows.filter((r) => r.stage === 'doing'), ...w.rows.filter((r) => r.stage === 'todo')], done: w.rows.filter((r) => r.stage === 'done') }
}

/**
 * 처음에 보이는 작업과 접는 작업 (12/25 사용자 결정): 진행 중인 작업은 모두, 시작 전 작업은 사용자가 정한 차례의 첫 하나만 보인다.
 * 나머지 시작 전 작업은 「나머지 n개 ›」에 접는다. all = 그것을 펼쳤다: 끝나지 않은 작업이 모두 보인다. 어느 쪽이든 사용자가 정한 차례 그대로다
 */
export function workFold(open: WorkRow[], all = false): { shown: WorkRow[]; rest: WorkRow[] } {
  const next = open.find((r) => r.stage === 'todo')
  const first = open.filter((r) => r.stage !== 'todo' || r === next)
  return { shown: all ? open : first, rest: open.filter((r) => !first.includes(r)) }
}

/** 접힌 줄을 펴고 접는 단추의 글: 접혔으면 「나머지 n개 ›」처럼 숨은 것의 수, 펼쳤으면 숨은 것이 없으므로 「접기 ⌄」 (「내 말」을 펼친 단추와 같은 글) */
export const restLabel = (open: boolean, hidden: string) => open ? t('접기 ⌄', 'Hide ⌄'): `${hidden} ›`

/** 절을 보일 것이 있는가: 작업 · 정리 전인 말 · 걸린 것 */
export const workShown = (w: WorkBoard | undefined): w is WorkBoard => !!w && (w.rows.length > 0 || w.loose.length > 0 || w.stale > 0)

/** 머리줄의 최신 표시: 하나라도 걸리면 「반영 전 n」, 없으면 「최신 · n분 전 확인」. 확인한 적이 없고 걸린 것도 없으면 비운다 */
export function freshness(w: WorkBoard, now = Date.now()): { stale: boolean; text: string } | undefined {
  if (w.stale > 0) return { stale: true, text: t(`반영 전 ${w.stale}`, `${w.stale} not reflected`) }
  if (!w.checked) return undefined
  return { stale: false, text: t(`최신 · ${relativeTime(Date.parse(w.checked), now)} 확인`, `Up to date · checked ${relativeTime(Date.parse(w.checked), now)}`) }
}

/** 「정리 전」 줄을 처음에 보이는 수 (가장 새 말부터). 나머지는 「정리 전 n개 더 ›」에 접는다 */
export const LOOSE_SHOWN = 3

/** 「반영 전 n ›」을 펼친 목록: 무엇이 걸렸는지 한 줄씩. 지금 도는 차례의 말(pending)은 아직 걸린 것이 아니다 */
export function staleLines(w: WorkBoard): string[] {
  const loose = w.loose.length - (w.pending ?? 0)
  return [
    ...(loose > 0 ? [t(`어느 작업에도 들지 않은 내 말 ${loose}개 (아래 「정리 전」)`, `${loose} of your messages in no work item (「Not sorted」 below)`)] : []),
    ...w.rows.flatMap((r) => (r.stale ?? []).map((s) => `${r.title}: ${s.why}`)),
    ...(w.turns ? [t(`에이전트가 설명을 확인하지 않고 끝낸 차례 ${w.turns}번`, `${w.turns} turn${w.turns > 1 ? 's' : ''} the agent ended without confirming the description`)] : []),
  ]
}

/** 까닭 목록의 끝줄: 걸린 것이 어떻게 풀리는지. 에이전트가 설명을 한 번도 쓰지 않은 대화에는 앱이 알림을 붙이지 않는다 (서버 agentWork.ts workTell) */
export function staleFoot(w: WorkBoard): string {
  if (w.readonly) return t('다른 컴퓨터의 대화라 여기서는 읽기만 합니다.', 'This conversation runs on another computer, so it is read-only here.')
  if (!w.checked) return t('에이전트가 아직 작업 목록을 쓰지 않았습니다. 앱이 자동으로 알리지 않으니, 정리해 달라고 직접 말해 주세요.', 'The agent has not written a work list yet. The app does not remind it, so ask it to sort these yourself.')
  return t('에이전트가 다음 말을 받을 때 함께 읽고 고칩니다. 이것 때문에 대화를 깨우지는 않습니다.', 'The agent reads this with your next message and fixes it. The app does not wake the conversation for it.')
}

/** 끌어 놓은 뒤의 차례 (작업 id): 아직 하는 작업 사이에서만 옮기고, 끝난 작업은 그 뒤에 그대로 둔다 */
export function movedOrder(w: WorkBoard, from: string, to: string): string[] {
  const { open, done } = workGroups(w)
  return [...moveId(open.map((r) => r.id), from, to), ...done.map((r) => r.id)]
}
/** 끌어 온 작업을 그 줄에 놓으면 앞과 뒤 어디로 가는가. 같은 단계 안에서만 옮기고, 아니면 undefined (놓을 수 없다) */
export function dropAt(open: readonly WorkRow[], from: string, to: string): { id: string; side: 'before' | 'after' } | undefined {
  const a = open.findIndex((r) => r.id === from), b = open.findIndex((r) => r.id === to)
  return a < 0 || b < 0 || a === b || open[a]!.stage !== open[b]!.stage ? undefined : { id: to, side: a < b ? 'after' : 'before' }
}
/** 한 칸 위 · 아래로 (키보드 ⌥↑ · ⌥↓). 옮길 곳이 없으면 undefined */
export function steppedOrder(w: WorkBoard, id: string, by: -1 | 1): string[] | undefined {
  // 같은 단계 안에서만: 시작 전 작업은 진행 중 작업 위로 가지 않는다
  const open = workGroups(w).open, stage = open.find((r) => r.id === id)?.stage, ids = open.filter((r) => r.stage === stage).map((r) => r.id), to = ids[ids.indexOf(id) + by]
  return ids.includes(id) && to ? movedOrder(w, id, to) : undefined
}

/** 보일 내 말: 글 없이 첨부만 보낸 말은 견주어 볼 글이 없어 뺀다 */
export const saidWords = (said: WorkSaid[]): WorkSaid[] => said.filter((s) => s.text.trim())

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** 물어보기: 그 작업을 입력란에 붙일 것 (「고른 글 · 작업 · 제목」 칩, 새 칩 종류를 만들지 않는다). 보내지는 않는다 */
export function workAttach(r: WorkRow): Attach {
  const lines = [r.brief && t(`요청: ${r.brief}`, `Request: ${r.brief}`), t(`단계: ${WORK_STAGE[r.stage].name()}`, `Stage: ${WORK_STAGE[r.stage].name()}`), r.now && t(`지금: ${r.now}`, `Now: ${r.now}`), r.pr && `PR #${r.pr.number}`,
    ...saidWords(r.said).map((s) => t(`내 말: ${s.text}`, `My words: ${s.text}`))]
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`작업 · ${r.title}`, `Work item · ${r.title}`).slice(0, 200), text: [r.title, ...lines.filter(Boolean)].join('\n').slice(0, 4000) }
}
/** 정리 전인 말에 대해 물어보기 */
export function looseAttach(s: WorkSaid): Attach {
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`정리 전 · ${clip(s.text.split('\n')[0] ?? '', 60)}`, `Not sorted · ${clip(s.text.split('\n')[0] ?? '', 60)}`).slice(0, 200), text: t(`아직 작업으로 정리하지 않은 내 말:\n${s.text}`, `My message that is not sorted into a work item yet:\n${s.text}`).slice(0, 4000) }
}

/**
 * 줄마다 점에서 이어지는 선의 class (12/26 사용자 「진행 중인 것은 직선으로 잇고, 진행 예정인 것은 들여쓰기로 "ㄴ"자로」 · 「"ㄴ"자는 한번만 쓰고, 예정 작업끼리는 다시 선으로」).
 * down = 다음 점으로 내려가는 직선, under = 들여 쓴 시작 전 작업, turn = 진행 중인 선에서 「ㄴ」자로 들어오는 첫 시작 전 작업.
 * 시작한 작업은 앞줄로 나온다. 진행 중인 작업이 없으면 들이지 않고 점만 잇는다. more = 뒤에 접힌 나머지가 있다
 */
export function workSteps(shown: readonly { stage: WorkRow['stage'] }[], more: boolean): string[] {
  const run = shown[0]?.stage === 'doing'
  return shown.map((r, i) => [
    run && r.stage === 'todo' && 'under',
    r.stage === 'todo' && shown[i - 1]?.stage === 'doing' && 'turn',
    (i < shown.length - 1 || (more && r.stage === 'todo')) && 'down',
  ].filter(Boolean).join(' '))
}
