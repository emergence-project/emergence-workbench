// 작업 현황의 줄 (11/19 피드백 "뭐가 남아있고, 뭐가 정체되어 있는지", 12/23 명세 127):
// 내 차례(사용자를 기다리는 것만) → 관리하는 대화(멈춤 → 진행 중 → 검사 중 → 시작 전) → 오늘 완료. 서버가 준 것(BoardKid)을 단계로 옮기기만 한다
import { APP_RID, type Attach, type BoardKid, type ChatBoard } from './api'
import { t } from './i18n'
import { qk } from './queries'

/** 대화 하나의 작업 현황 (목록 키 아래라 대화가 바뀌면 함께 다시 받는다) */
export const boardKey = (id: string) => [...qk.agentChatLists, 'board', id] as const

export type BoardGroup = 'turn' | 'kids' | 'done'
/** 상태 표시: 점(채움) · 고리(빈 원). 주황은 사용자 차례에만, 멈춘 것은 노랑 */
export type BoardMark = 'run' | 'ci' | 'user' | 'merged' | 'held' | 'error' | 'idle'
export type BoardRow = {
  key: string
  /** 대화 id (자리 기다림은 없음) */
  id?: string
  /** 그 대화의 대상: 줄 앞의 상자 표지 (12/26 사용자 결정, PlaceMark.tsx ChatMark) */
  rid: string
  title: string
  /** 요청 요약과 지금 하는 일 */
  brief?: string
  now?: string
  stage: string
  mark: BoardMark
  group: BoardGroup
  /** 관리하는 대화의 차례: 0 멈춤 · 1 진행 중 · 2 검사 중 · 3 시작 전 */
  rank: number
  /** 마지막으로 움직인 때 (ISO) */
  at?: string
  /** 정체면 그대로인 분 */
  stalled?: number
  /** 앱이 보고를 한 번 다시 부탁했는데도 보고 없이 끝남 (11/30): 무채색 태그 「보고 없음」 */
  noReport?: boolean
  /** 내 차례 줄이 기다리는 허락 카드의 id (12/1): 줄 아래에 그 대화의 허락 카드를 펼쳐 바로 답한다 (CentralBoardAsk.tsx). 계획 · 시안 카드는 아니다 */
  ask?: string
  /** 펼친 줄의 링크 */
  pr?: { number: number; url: string }
  feedback?: string
  task?: { rid: string; id: string }
}

/** 이 단계에서 이만큼(분) 움직임이 없으면 정체. 사용자를 기다리는 것은 정체로 치지 않는다 */
export const STALL_MIN = { run: 20, ci: 30, ready: 10, ask: 10 } as const

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

function kidRow(k: BoardKid, now: number): BoardRow | undefined {
  const base = {
    key: k.id, id: k.id, rid: k.rid, title: k.title, at: k.updated, ...(k.brief && { brief: k.brief }), ...(k.now && { now: k.now }), ...(k.noReport && { noReport: true }),
    ...(k.pr && { pr: k.pr }), ...(k.feedback && { feedback: k.feedback }), ...(k.task && { task: { rid: k.rid, id: k.task } }),
  }
  const row = (rank: number, mark: BoardMark, stage: string): BoardRow => ({ ...base, group: 'kids', rank, mark, stage })
  const done = (stage: string, mark: BoardMark): BoardRow | undefined => (sameDay(new Date(k.updated), new Date(now)) ? { ...base, group: 'done', rank: 0, mark, stage } : undefined)
  /** 오래 그대로면 멈춤 맨 위로 (11/19) */
  const moving = (r: BoardRow, min: number): BoardRow => {
    const m = Math.floor((now - Date.parse(k.updated)) / 60_000)
    return m >= min ? { ...r, rank: 0, mark: 'error', stage: t('정체', 'Stalled'), stalled: m } : r
  }
  if (k.archived || k.merged) return done(k.merged ? t('합쳐짐', 'Merged') : t('닫음', 'Closed'), k.merged ? 'merged' : 'idle')
  // 사용자의 답을 기다림. 허락은 줄 아래에서 바로 답하고, 나머지는 그 대화에서 그림 · 계획 · 물음을 보고 답한다
  if (k.turn) return {
    ...base, group: 'turn', rank: 0, mark: 'user',
    stage: k.wait === 'plan' ? t('계획 보기 ›', 'See plan ›') : k.wait === 'mockup' ? t('시안 고르기 ›', 'Choose mockup ›') : k.wait === 'ask' ? t('허락 필요', 'Needs approval') : t('답하기 ›', 'Answer ›'),
    ...(k.wait === 'ask' && k.ask && { ask: k.ask.id }),
  }
  if (k.state === 'waiting') {
    // 중앙이 답할 허락: 오래 그대로면 사용자가 바로 답할 수 있게 내 차례로 (12/1)
    const r = moving(row(1, 'run', t('허락 기다림', 'Waits for Central')), STALL_MIN.ask)
    return r.stalled !== undefined && k.ask ? { ...r, group: 'turn', mark: 'user', stage: t('허락 필요', 'Needs approval'), ask: k.ask.id } : r
  }
  if (k.limited) return row(0, 'error', t('멈춤', 'Stopped'))
  if (k.state === 'error') return row(0, 'error', k.crashes ? (k.crashes > 1 ? t(`비정상 종료 ${k.crashes}번째`, `Crashed ${k.crashes} times`) : t('비정상 종료', 'Crashed')) : t('오류', 'Error'))
  if (k.state === 'running') return moving(row(1, 'run', t('진행 중', 'Working')), STALL_MIN.run)
  if (k.state === 'queued') return row(3, 'held', t('시작 전', 'Not started'))
  if (k.state === 'stopped') return row(0, 'error', t('멈춤', 'Stopped'))
  if (k.ci === 'failed') return moving(row(2, 'ci', t('검사 실패', 'Checks failed')), STALL_MIN.ask)
  if (k.ci === 'passed') return moving(row(2, 'ci', t('합칠 준비', 'Ready to merge')), STALL_MIN.ready)
  if (k.pr) return moving(row(2, 'ci', t('검사 중', 'In checks')), STALL_MIN.ci)
  // 앱이 연 피드백 대화는 할 일이 끝나 쉬는 것이다. 맡긴 대화는 확인할 것이 남았다
  return k.loose ? done(t('완료', 'Done'), 'idle') : row(0, 'idle', t('차례 끝남', 'Turn ended'))
}

const GROUPS: BoardGroup[] = ['turn', 'kids', 'done']

/** 작업 현황의 줄. 한 대화는 한 줄이다: 내 차례에 보인 것은 아래에 다시 적지 않는다 */
export function boardRows(b: ChatBoard, now = Date.now()): BoardRow[] {
  const rows = b.kids.map((k) => kidRow(k, now)).filter((r): r is BoardRow => !!r)
  ;(b.held ?? []).forEach((h, i) => rows.push({
    key: `held:${i}`, rid: APP_RID, title: h.title, ...(h.brief && { brief: h.brief }), now: t(`자리가 나면 시작합니다 (순서 ${i + 1})`, `Starts when there is room (#${i + 1} in line)`),
    stage: t('시작 전', 'Not started'), mark: 'held', group: 'kids', rank: 3, ...(h.at && { at: h.at }),
  }))
  // 내 차례와 관리하는 대화는 오래된 것이 위, 끝난 것은 최근 것이 위
  return rows.sort((x, y) => GROUPS.indexOf(x.group) - GROUPS.indexOf(y.group) || x.rank - y.rank || (x.group === 'done' ? (y.at ?? '').localeCompare(x.at ?? '') : (x.at ?? '').localeCompare(y.at ?? '')))
}

/** 「중앙」 줄과 작업 현황 버튼의 수: 결정 = 관리하는 대화 중 내 차례인 줄 수(작업 현황 「내 차례」 배지는 여기에 이 대화 자신의 답할 카드 한 줄을 더한다: WorkBoard.tsx TurnSection), 멈춤 = 관리하는 대화 중 멈춘 것, 남음 = 끝나지 않은 것 */
export function boardCounts(rows: readonly BoardRow[]) {
  const turn = rows.filter((r) => r.group === 'turn').length
  return { turn, stopped: rows.filter((r) => r.group === 'kids' && r.rank === 0).length, left: rows.filter((r) => r.group !== 'done').length }
}

/** 물어보기 (12/23): 그 줄을 입력란에 붙일 것. 에이전트가 어느 일인지 알게 요청 · 단계 · 지금을 함께 준다 */
export function rowAttach(r: BoardRow): Attach {
  const lines = [r.brief && t(`요청: ${r.brief}`, `Request: ${r.brief}`), t(`단계: ${r.stage.replace(/ ›$/, '')}`, `Stage: ${r.stage.replace(/ ›$/, '')}`), r.now && t(`지금: ${r.now}`, `Now: ${r.now}`), r.pr && `PR #${r.pr.number}`]
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`작업 · ${r.title}`, `Task · ${r.title}`).slice(0, 200), text: [r.title, ...lines.filter(Boolean)].join('\n').slice(0, 4000) }
}

/** 접힌 「관리하는 대화」에 보이는 줄 (12/25 사용자 「대화가 많을 테니, 접거나 간략히」): 멈춘 것은 모두, 셋이 안 되면 하는 중 → 차례 끝남 → 시작 전으로 채운다. 차례는 바꾸지 않는다 */
export function kidsShown(kids: BoardRow[], n = 3): BoardRow[] {
  const order: BoardMark[] = ['error', 'run', 'ci', 'idle', 'held'], at = (r: BoardRow) => order.indexOf(r.mark), stopped = kids.filter((r) => r.mark === 'error').length
  const few = new Set([...kids].sort((a, b) => at(a) - at(b)).slice(0, Math.max(n, stopped)))
  return kids.filter((r) => few.has(r))
}
