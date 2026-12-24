// 작업 현황의 「작업 설명」 절 (12/23 명세 127 PR 2): 그 대화가 직접 하는 일의 줄. 서버가 준 것(WorkBoard, contract/agentWork.ts)을 화면의 말로 옮기기만 한다.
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

/** 아직 하는 작업과 끝난 작업 (끝난 것은 「끝난 요청 n ›」에 접는다) */
export function workGroups(w: WorkBoard): { open: WorkRow[]; done: WorkRow[] } {
  return { open: w.rows.filter((r) => r.stage !== 'done'), done: w.rows.filter((r) => r.stage === 'done') }
}

/** 절을 보일 것이 있는가: 작업 · 정리 전인 말 · 걸린 것 */
export const workShown = (w: WorkBoard | undefined): w is WorkBoard => !!w && (w.rows.length > 0 || w.loose.length > 0 || w.stale > 0)

/** 머리줄의 최신 표시: 하나라도 걸리면 「반영 전 n」, 없으면 「최신 · n분 전 확인」. 확인한 적이 없고 걸린 것도 없으면 비운다 */
export function freshness(w: WorkBoard, now = Date.now()): { stale: boolean; text: string } | undefined {
  if (w.stale > 0) return { stale: true, text: t(`반영 전 ${w.stale}`, `${w.stale} not reflected`) }
  if (!w.checked) return undefined
  return { stale: false, text: t(`최신 · ${relativeTime(Date.parse(w.checked), now)} 확인`, `Up to date · checked ${relativeTime(Date.parse(w.checked), now)}`) }
}

/** 「반영 전 n ›」을 펼친 목록: 무엇이 걸렸는지 한 줄씩 */
export function staleLines(w: WorkBoard): string[] {
  return [
    ...(w.loose.length ? [t(`어느 작업에도 들지 않은 내 말 ${w.loose.length}개 (아래 「정리 전」)`, `${w.loose.length} of your messages in no work item (「Not sorted」 below)`)] : []),
    ...w.rows.flatMap((r) => (r.stale ?? []).map((s) => `${r.title}: ${s.why}`)),
    ...(w.turns ? [t(`에이전트가 설명을 확인하지 않고 끝낸 차례 ${w.turns}번`, `${w.turns} turn${w.turns > 1 ? 's' : ''} the agent ended without confirming the description`)] : []),
  ]
}

/** 끌어 놓은 뒤의 차례 (작업 id): 아직 하는 작업 사이에서만 옮기고, 끝난 작업은 그 뒤에 그대로 둔다 */
export function movedOrder(w: WorkBoard, from: string, to: string): string[] {
  const { open, done } = workGroups(w)
  return [...moveId(open.map((r) => r.id), from, to), ...done.map((r) => r.id)]
}
/** 한 칸 위 · 아래로 (끌 수 없는 화면과 키보드에서). 옮길 곳이 없으면 undefined */
export function steppedOrder(w: WorkBoard, id: string, by: -1 | 1): string[] | undefined {
  const ids = workGroups(w).open.map((r) => r.id), to = ids[ids.indexOf(id) + by]
  return ids.includes(id) && to ? movedOrder(w, id, to) : undefined
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** 물어보기: 그 작업을 입력란에 붙일 것 (「고른 글 · 작업 · 제목」 칩, 새 칩 종류를 만들지 않는다). 보내지는 않는다 */
export function workAttach(r: WorkRow): Attach {
  const lines = [r.brief && t(`요청: ${r.brief}`, `Request: ${r.brief}`), t(`단계: ${WORK_STAGE[r.stage].name()}`, `Stage: ${WORK_STAGE[r.stage].name()}`), r.now && t(`지금: ${r.now}`, `Now: ${r.now}`), r.pr && `PR #${r.pr.number}`,
    ...r.said.map((s) => t(`내 말: ${s.text}`, `My words: ${s.text}`))]
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`작업 · ${r.title}`, `Task · ${r.title}`).slice(0, 200), text: [r.title, ...lines.filter(Boolean)].join('\n').slice(0, 4000) }
}
/** 정리 전인 말에 대해 물어보기 */
export function looseAttach(s: WorkSaid): Attach {
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`정리 전 · ${clip(s.text.split('\n')[0] ?? '', 60)}`, `Not sorted · ${clip(s.text.split('\n')[0] ?? '', 60)}`).slice(0, 200), text: t(`아직 작업으로 정리하지 않은 내 말:\n${s.text}`, `My message that is not sorted into a work item yet:\n${s.text}`).slice(0, 4000) }
}
