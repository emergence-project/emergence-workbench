// 작업 현황의 「작업 목록」 절 (12/23 명세 127 PR 2, 12/25 「작업 설명」에서 이름을 바꿈): 접기 · 차례 · 최신 표시. 줄과 상태는 workLines.ts가 정한다.
// 걸린 것(「반영 전 n」)은 서버가 화면을 읽을 때 계산한다. 여기서는 세지 않는다
import type { Attach, WorkBoard, WorkSaid } from './api'
import { rowAttach } from './centralBoard'
import { relativeTime } from './format'
import { t } from './i18n'
import { moveId } from './projectProfile'
import type { WorkLine } from './workLines'

/** 아직 하는 작업과 끝난 작업 (끝난 것은 「완료한 요청 n ›」에 접는다). 줄은 이미 보일 차례다 (workLines.ts) */
export const workGroups = (lines: readonly WorkLine[]): { open: WorkLine[]; done: WorkLine[] } => ({ open: lines.filter((r) => r.group !== 'done'), done: lines.filter((r) => r.group === 'done') })

/**
 * 처음에 보이는 작업과 접는 작업 (12/25 사용자 결정): 시작한 작업은 모두, 시작 전 작업은 순위가 가장 높은 것 가운데 사용자가 정한 차례의 첫 하나만 보인다.
 * 나머지 시작 전 작업은 「나머지 n개 ›」에 접는다. all = 그것을 펼쳤다: 끝나지 않은 작업이 모두 보인다. 어느 쪽이든 사용자가 정한 차례 그대로다
 */
export function workFold<T extends Pick<WorkLine, 'group'>>(open: readonly T[], all = false): { shown: readonly T[]; rest: T[] } {
  const next = open.find((r) => r.group === 'todo')
  const first = open.filter((r) => r.group !== 'todo' || r === next)
  return { shown: all ? open : first, rest: open.filter((r) => !first.includes(r)) }
}

/** 처음에 펴 보이는 답할 줄의 수. 나머지는 「답할 것 n개 더 ›」에 접는다 (2027-01-01 사용자 승인 시안) */
export const TURN_SHOWN = 3
/**
 * 답을 기다리는 줄 가운데 펴 보일 것과 접을 것. all = 접은 것을 펼쳤다, keep = 허락 카드에 할 말을 적는 중인 줄: 급한 것이 새로 와도 접지 않는다(적던 글이 사라지지 않게).
 * left = 접힌 답할 것의 수: 작업이 아니라 기다리는 대화를 세고, 펴 보인 줄에 이미 있는 대화는 뺀다
 */
export function turnFold<T extends Pick<WorkLine, 'key' | 'chats'>>(turn: readonly T[], { max = TURN_SHOWN, all = false, keep }: { max?: number; all?: boolean; keep?: string } = {}): { shown: readonly T[]; more: number; left: number } {
  const first = turn.filter((l, i) => i < max || l.key === keep), rest = turn.filter((l) => !first.includes(l))
  const waits = (ls: readonly T[]) => ls.flatMap((l) => (l.chats.length ? l.chats.filter((c) => c.state === 'turn').map((c) => c.id) : [l.key]))
  const seen = new Set(waits(first))
  return { shown: all ? turn : first, more: rest.length, left: new Set(waits(rest).filter((x) => !seen.has(x))).size }
}

/** 접힌 줄을 펴고 접는 단추의 글: 접혔으면 「나머지 n개 ›」처럼 숨은 것의 수, 펼쳤으면 숨은 것이 없으므로 「접기 ⌄」 (「사용자 말」을 펼친 단추와 같은 글) */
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
    ...(loose > 0 ? [t(`어느 작업에도 들지 않은 사용자 말 ${loose}개 (아래 「정리 전」)`, `${loose} of your messages in no work item (「Not sorted」 below)`)] : []),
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

type Placed = Pick<WorkLine, 'group' | 'seat' | 'move' | 'row' | 'rank'>
/** 차례를 서로 바꿀 수 있는 줄인가: 같은 자리(내 차례 · 멈춤 · 시작 전 · 일하는 중), 같은 순위. 순위를 넘는 것은 펼친 줄의 「순위」로 바꾼다 */
const sameSpot = (a: Placed, b: Placed) => a.group === b.group && a.seat === b.seat && a.rank === b.rank
/** 끌어 놓은 뒤의 차례. order = 저장된 차례의 작업 id 모두: 보이는 차례로 적으면 잠깐 내려간 일하는 작업의 차례까지 바뀐다 */
export const movedOrder = (order: readonly string[], from: string, to: string): string[] => moveId([...order], from, to)
/** 끌어 온 작업을 그 줄에 놓으면 앞과 뒤 어디로 가는가. 같은 자리 · 같은 순위 안에서만 옮기고, 아니면 undefined (놓을 수 없다) */
export function dropAt(open: readonly Placed[], from: string, to: string): { id: string; side: 'before' | 'after' } | undefined {
  const a = open.findIndex((r) => r.move === from), b = open.findIndex((r) => r.move === to)
  return a < 0 || b < 0 || a === b || !sameSpot(open[a]!, open[b]!) ? undefined : { id: to, side: a < b ? 'after' : 'before' }
}
/** 한 칸 위 · 아래로 (키보드 ⌥↑ · ⌥↓). 옮길 곳이 없으면 undefined */
export function steppedOrder(lines: readonly Placed[], order: readonly string[], id: string, by: -1 | 1): string[] | undefined {
  // 같은 자리 · 같은 순위 안에서만
  const me = lines.find((r) => r.move === id)
  if (!me || me.group === 'done') return undefined
  const ids = lines.flatMap((r) => (sameSpot(r, me) && r.move ? [r.move] : [])), to = ids[ids.indexOf(id) + by]
  return to ? movedOrder(order, id, to) : undefined
}

/** 보일 내 말: 글 없이 첨부만 보낸 말은 견주어 볼 글이 없어 뺀다 */
export const saidWords = (said: WorkSaid[]): WorkSaid[] => said.filter((s) => s.text.trim())

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** 물어보기: 그 작업을 입력란에 붙일 것 (「고른 글 · 작업 · 제목」 칩, 새 칩 종류를 만들지 않는다). 보내지는 않는다 */
export function workAttach(r: WorkLine): Attach {
  if (!r.row && r.chats.length === 1) return rowAttach(r.chats[0]!.row)
  const lines = [r.brief && t(`요청: ${r.brief}`, `Request: ${r.brief}`), t(`단계: ${r.stage}`, `Stage: ${r.stage}`), r.now && t(`지금: ${r.now}`, `Now: ${r.now}`), r.row?.pr && `PR #${r.row.pr.number}`,
    ...r.chats.map((c) => t(`맡은 대화: ${c.title} (${c.id}) · ${c.stage}`, `Conversation: ${c.title} (${c.id}) · ${c.stage}`)),
    ...saidWords(r.row?.said ?? []).map((s) => t(`사용자 말: ${s.text}`, `User's words: ${s.text}`))]
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`작업 · ${r.title}`, `Work item · ${r.title}`).slice(0, 200), text: [r.title, ...lines.filter(Boolean)].join('\n').slice(0, 4000) }
}
/** 정리 전인 말에 대해 물어보기 */
export function looseAttach(s: WorkSaid): Attach {
  return { kind: 'selection', ref: t('작업 현황', 'Work status'), label: t(`정리 전 · ${clip(s.text.split('\n')[0] ?? '', 60)}`, `Not sorted · ${clip(s.text.split('\n')[0] ?? '', 60)}`).slice(0, 200), text: t(`아직 작업으로 정리하지 않은 사용자 말:\n${s.text}`, `User's message that is not sorted into a work item yet:\n${s.text}`).slice(0, 4000) }
}

/**
 * 줄마다 점에서 이어지는 선의 class (12/26 사용자 「진행 중인 것은 직선으로 잇고, 진행 예정인 것은 들여쓰기로 "ㄴ"자로」 · 「"ㄴ"자는 한번만 쓰고, 예정 작업끼리는 다시 선으로」).
 * down = 다음 점으로 내려가는 직선, under = 들여 쓴 시작 전 작업, turn = 위의 시작한 작업에서 「ㄴ」자로 들어오는 첫 시작 전 작업,
 * pass = 들여 쓴 줄의 왼쪽으로 지나가는 선: 아래에 일하는 작업이 더 있다 (2027-01-01).
 * 위에 시작한 작업이 없으면 들이지 않고 점만 잇는다. more = 시작 전 작업 뒤에 접힌 나머지가 있다
 */
export function workSteps(shown: readonly Pick<WorkLine, 'group'>[], more: boolean): string[] {
  const under = shown[0]?.group === 'on', last = shown.map((r) => r.group).lastIndexOf('todo'), below = last < shown.length - 1
  return shown.map((r, i) => r.group !== 'todo'
    ? (i < shown.length - 1 ? 'down' : '')
    : [under && 'under', shown[i - 1]?.group === 'on' && 'turn', (i < last || more || (below && !under)) && 'down', under && below && 'pass'].filter(Boolean).join(' '))
}
