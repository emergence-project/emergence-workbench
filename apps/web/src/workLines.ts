// 「작업 목록」의 줄 (12/27 사용자 승인 시안, 명세 127): 작업마다의 상태를 맡은 대화의 지금 상태로 정한다.
// 대화 하나의 단계는 centralBoard.ts kidRow 하나로 계산하고, 여기서는 그것을 작업으로 모으기만 한다.
// 저장된 작업(work_note) 말고 앱이 만드는 줄도 여기서 더한다: 작업에 잇지 않은 맡긴 대화 · 앱이 연 피드백 대화(한 줄로) · 사용자가 직접 연 대화 · 자리를 기다리는 일. 이 줄들은 저장하지 않는다
import { byRank } from '@rw/core/contract/agentWork'
import type { BoardKid, ChatBoard, WorkRank, WorkRow } from './api'
import { heldRow, kidRow, REST_MIN, today, type BoardMark, type BoardRow } from './centralBoard'
import { t } from './i18n'

/** 급한 차례: 내 차례 → 멈춤 → 진행 중 → 시작 전 → 완료 */
export type LineState = 'turn' | 'stop' | 'run' | 'todo' | 'done'
const URGENT: LineState[] = ['turn', 'stop', 'run', 'todo', 'done']

/** 줄에 이은 대화 하나. row = 그 대화의 단계 */
export interface LineChat { id: string; title: string; state: LineState; stage: string; mark: BoardMark; row: BoardRow }

/**
 * 목록에서의 높이 (2027-01-01 사용자 결정 「에이전트가 명세대로 작업중이라 내가할게 없으면 목록에서 순위를 낮춰줘」):
 * 내 차례와 멈춤보다는 아래이고, 시작 전보다는 위다 (같은 날 시안 카드의 사용자 말 「진행 중이 시작전보다는 위에 있어야하지 않아?」).
 * turn = 사용자의 답을 기다림, stop = 멈춰서 사용자가 볼 것, todo = 시작 전, run = 에이전트가 일하는 중이라 사용자가 할 것이 없음.
 * 보이는 자리일 뿐이다: 저장된 순위와 차례는 바꾸지 않는다. 앱이 아는 대화의 상태로만 정한다
 */
export type Seat = 'turn' | 'stop' | 'run' | 'todo'
const SEATS: Seat[] = ['turn', 'stop', 'run', 'todo']

export interface WorkLine {
  key: string
  title: string
  state: LineState
  /** 상태 글자: 다섯 상태의 이름, 또는 「반영 전」 */
  stage: string
  mark: BoardMark
  /** 목록의 자리: on = 시작한 일(접지 않는다), todo = 시작 전, done = 완료 */
  group: 'on' | 'todo' | 'done'
  /** 목록에서의 높이. 끝난 작업에는 뜻이 없다 */
  seat: Seat
  /** 상태 뒤에 붙는 「반영 전」의 까닭 */
  late?: string
  brief?: string
  now?: string
  /** 급한 것이 먼저 */
  chats: LineChat[]
  /** 이 대화 자신의 답할 카드를 기다리는 작업: 답하는 곳은 입력란 위다 */
  own?: true
  /** 저장된 작업 (앱이 만든 줄에는 없다) */
  row?: WorkRow
  /** 사용자가 차례를 바꿀 수 있는 작업의 id. 자리를 기다리는 일은 여는 순서가 따로 있어 옮기지 않는다 */
  move?: string
  /** 순위 (보통이면 없음): 급함은 제목을 굵게, 나중은 옅게 보인다. 끝난 작업에는 없다 */
  rank?: WorkRank
}

/** 이 목록이 누구의 것인가: 직접 하는 일의 글에 쓴다 */
export type Who = 'central' | 'main' | 'chat'
const whoName = (w: Who) => (w === 'central' ? t('중앙', 'Central') : w === 'main' ? t('주 대화', 'The main conversation') : t('이 대화', 'This conversation'))

const NAME: Record<LineState, () => string> = {
  turn: () => t('내 차례', 'Your turn'), stop: () => t('멈춤', 'Stopped'), run: () => t('진행 중', 'Working'), todo: () => t('시작 전', 'Not started'), done: () => t('완료', 'Done'),
}
const MARK: Record<LineState, BoardMark> = { turn: 'user', stop: 'error', run: 'run', todo: 'held', done: 'merged' }

/** 대화의 단계를 다섯 상태로. 차례만 끝난 대화(idle)는 할 일이 남았는데 아무도 하지 않는 것이라 멈춤이다 */
export function stateOf(r: BoardRow): LineState {
  if (r.group === 'turn') return 'turn'
  if (r.group === 'done') return 'done'
  return r.mark === 'held' ? 'todo' : r.mark === 'run' || r.mark === 'ci' ? 'run' : 'stop'
}

function chatOf(r: BoardRow): LineChat {
  const state = stateOf(r)
  return { id: r.id ?? r.key, title: r.title, state, stage: state === 'turn' ? NAME.turn() : r.stage, mark: r.mark === 'idle' && state === 'stop' ? 'error' : state === 'done' ? 'merged' : r.mark, row: r }
}
const byUrgent = (a: LineChat, b: LineChat) => URGENT.indexOf(a.state) - URGENT.indexOf(b.state)

const join = (...x: (string | undefined | false)[]) => x.filter(Boolean).join(' · ') || undefined
/** 상태 이름만으로 알 수 없는 까닭(정체 · 오류 · 비정상 종료 · 차례 끝남 · 검사 실패)은 「지금」 앞에 적는다 */
function nowOf(c: LineChat): string | undefined {
  const r = c.row
  if (r.stalled !== undefined) return join(t(`${r.stalled}분 동안 움직임이 없습니다`, `No progress for ${r.stalled} min`), r.now)
  return join(c.state === 'stop' && r.stage !== NAME.stop() && r.stage, r.now)
}

const groupOf = (s: LineState): WorkLine['group'] => (s === 'todo' ? 'todo' : s === 'done' ? 'done' : 'on')
const seatOf = (s: LineState): Seat => (s === 'done' ? 'run' : s)
const line = (key: string, title: string, state: LineState, more: Partial<WorkLine> = {}): WorkLine => ({ key, title, state, stage: NAME[state](), mark: MARK[state], group: groupOf(state), seat: seatOf(state), chats: [], ...more })

/** 차례만 방금 끝난 대화인가: 곧 다시 깨어나곤 하므로 아직 일하던 자리에 둔다 (오류 · 한도 · 사용자가 멈춤 · 정체는 바로 올린다) */
const justRested = (r: BoardRow, now: number): boolean => r.group === 'kids' && r.mark === 'idle' && !!r.at && now - Date.parse(r.at) < REST_MIN * 60_000
/** 맡은 대화들의 높이: 하나라도 답을 기다리면 turn, 하나라도 정말 멈췄으면 stop */
function seatOfChats(chats: readonly LineChat[], now: number): Seat {
  if (chats.some((c) => c.state === 'turn')) return 'turn'
  const stops = chats.filter((c) => c.state === 'stop')
  if (stops.some((c) => !justRested(c.row, now))) return 'stop'
  return stops.length || chats.some((c) => c.state === 'run') ? 'run' : seatOf(chats[0]!.state)
}

/** 대화에서 나온 줄: 가장 급한 대화의 상태와 지금 */
function chatsLine(key: string, title: string, chats: LineChat[], now: number, lead?: string): WorkLine {
  const all = [...chats].sort(byUrgent), top = all[0]!
  // 대화가 하나이고 검사 중이면 고리로: 상자 안의 점과 같다
  return line(key, title, top.state, { chats: all, seat: seatOfChats(all, now), ...(all.length === 1 && { mark: top.mark, ...(top.row.brief && { brief: top.row.brief }) }), now: join(lead, nowOf(top)) })
}

/** 저장된 작업 한 줄 */
function itemLine(r: WorkRow, kids: ReadonlyMap<string, BoardKid>, held: BoardRow | undefined, self: { row?: BoardRow; goes?: boolean; turn: boolean; who: Who }, now: number): WorkLine {
  const base = { row: r, move: held ? undefined : r.id, ...(r.brief && { brief: r.brief }) }
  const late = r.stale?.map((s) => s.why).join(' · ') || undefined
  const chats = (r.chats ?? []).flatMap((k) => { const kid = kids.get(k.id); return kid ? [chatOf(kidRow(kid, now))] : [] })
  const live = chats.filter((c) => c.state !== 'done')
  if (r.stage === 'done') {
    // 완료한 작업의 대화가 다시 일하면 접힌 곳에서 꺼낸다. 그저 쉬는 대화는 완료 그대로다
    // 사용자의 답을 기다리면 늘 꺼낸다: 답할 것이 접힌 곳에 숨지 않게 (2027-01-01)
    const again = live.filter((c) => c.state === 'run' || c.state === 'turn'), asks = again.some((c) => c.state === 'turn')
    if (!asks && (!again.length || !late)) return line(r.id, r.title, 'done', { ...base, chats: chats.sort(byUrgent), late })
    return { ...chatsLine(r.id, r.title, chats, now), ...base, late, now: asks ? t('완료한 작업인데 대화가 답을 기다립니다', 'The item is done, but its conversation waits for an answer') : t('완료한 작업인데 대화가 다시 일합니다', 'The item is done, but its conversation is working again') }
  }
  const waits = held && join(t('맡김', 'Handed over'), held.now)
  if (live.length) return { ...chatsLine(r.id, r.title, chats, now), ...base, late }
  if (held) return line(r.id, r.title, 'todo', { ...base, chats, late, now: waits })
  if (r.chats?.length) {
    // 맡은 대화가 끝난 것을 알고 에이전트가 열어 둔 작업(서버가 걸지 않는다): 무엇을 기다리는지(지금)를 보인다. 아무도 일하지 않으니 진행 중이 아니다
    if (!late && (chats.length || (r.now && r.chats.every((k) => k.gone)))) return line(r.id, r.title, r.stage === 'todo' ? 'todo' : 'stop', { ...base, chats, now: r.now ?? t('맡은 대화는 끝났고 남은 일이 있습니다', 'Its conversations ended, and work is left') })
    if (!chats.length) return r.chats.every((k) => k.gone) ? line(r.id, r.title, 'stop', { ...base, now: t('맡은 대화를 지웠습니다. 다시 맡겨야 합니다', 'Its conversation was deleted; hand it over again') }) : line(r.id, r.title, r.stage === 'todo' ? 'todo' : 'run', { ...base, late, now: r.now })
    if (chats.some((c) => c.row.pr && !kids.get(c.id)?.merged)) return line(r.id, r.title, 'stop', { ...base, chats, late, now: t('PR을 합치지 않고 대화를 닫았습니다', 'The conversation was closed without merging the pull request') })
    const who = whoName(self.who)
    return line(r.id, r.title, 'done', { ...base, group: 'on', chats, stage: t('반영 전', 'Not reflected'), now: t(`맡은 대화가 모두 끝났습니다. ${who === '중앙' ? '중앙이' : `${who}가`} 다음 차례에 확인합니다`, `All its conversations ended. ${who} checks it in its next turn`) })
  }
  if (r.stage === 'todo') return line(r.id, r.title, 'todo', { ...base, late, ...(r.now && { now: r.now }) })
  // 직접 하는 일: 그 대화가 쉬면 진행 중이 아니다. 다른 컴퓨터의 대화는 지금 상태를 모르므로 적힌 단계 그대로다
  if (!self.row) return line(r.id, r.title, 'run', { ...base, late, ...(r.now && { now: r.now }) })
  const s = stateOf(self.row), state: LineState = self.turn || s === 'turn' ? 'turn' : s === 'run' || s === 'todo' ? 'run' : 'stop', who = whoName(self.who)
  const own = self.who === 'central' ? t('중앙이 직접 하는 일', 'Central does this itself') : t(`${who}가 직접 하는 일`, `${who} does this itself`)
  const resting = s === 'stop' && self.row.mark !== 'idle' ? nowOf(chatOf(self.row)) : t(`${self.who === 'central' ? '중앙이' : `${who}가`} 지금 쉬고 있습니다`, `${who} is resting now`)
  // 쉬는 동안 다시 깨어날 것(확인 예약 · PR 검사)이 있으면 그것이 지금이다
  return line(r.id, r.title, state, { ...base, late, ...(state === 'stop' && justRested(self.row, now) && { seat: 'run' }), now: join(own, state === 'stop' ? resting : self.goes || self.row.mark === 'ci' ? self.row.now : r.now) })
}

/**
 * 이 대화 자신의 답할 카드: 직접 하는 작업이 하나면 그 작업의 것이므로 그 줄에서 답하러 간다(own).
 * 여럿이면 어느 작업의 카드인지 알 수 없어 목록 맨 위의 「답할 카드 n개」 줄 하나가 대신하고(WorkNote.tsx), 작업은 일하던 자리에서 「답 기다림」으로 보인다
 */
function ownCards(items: WorkLine[]): WorkLine[] {
  const mine = (l: WorkLine) => l.state === 'turn' && !l.chats.length, many = items.filter(mine).length > 1
  return items.map((l) => !mine(l) ? l : many ? { ...l, state: 'run', stage: t('답 기다림', 'Waiting for an answer'), mark: 'ci', seat: 'run' } : { ...l, own: true })
}

/**
 * 작업 목록의 줄 모두. 내 차례 → 멈춤 → 진행 중 → 시작 전 → 완료로 놓고(Seat), 그 안은 순위(급함 → 보통 → 나중)대로다 (2027-01-01 사용자 결정).
 * 같은 순위 안에서는 저장된 작업이 사용자가 정한 차례로 먼저 오고, 앱이 만든 줄(보통)은 그 뒤에 온다. turn = 이 대화 자신이 답을 기다리는 카드가 있다
 */
export function workLines(b: ChatBoard, o: { who: Who; turn?: boolean; now?: number }): WorkLine[] {
  const now = o.now ?? Date.now(), kids = new Map(b.kids.map((k) => [k.id, k])), rows = b.work?.rows ?? []
  const self = { row: b.self && kidRow(b.self, now), goes: !!b.self?.goes, turn: !!o.turn, who: o.who }
  const held = (b.held ?? []).map((h, i) => ({ work: h.work, row: heldRow(h, i) }))
  const heldBy = new Map(held.flatMap((h) => (h.work && rows.some((r) => r.id === h.work) ? [[h.work, h.row] as const] : [])))
  const linked = new Set(rows.flatMap((r) => (r.chats ?? []).map((k) => k.id)))
  const noted = rows.map((r) => { const l = itemLine(r, kids, heldBy.get(r.id), self, now); return r.rank && l.group !== 'done' ? { ...l, rank: r.rank } : l })
  const items = o.turn ? ownCards(noted) : noted
  const free = b.kids.filter((k) => !linked.has(k.id) && k.area !== 'ask').map((k) => ({ k, chat: chatOf(kidRow(k, now)) })).filter((x) => today(x.chat.row, now))
  const mine = free.filter((x) => !x.k.loose).map(({ k, chat }) => chatsLine(k.id, k.title, [chat], now, k.area && (k.opened === 'central' ? t('중앙이 연 대화', 'Opened by Central') : t('내가 연 대화', 'Opened by you'))))
  const app = free.filter((x) => x.k.loose).map((x) => x.chat)
  const waits = held.filter((h) => !h.work || !heldBy.has(h.work)).map(({ row }) => line(row.key, row.title, 'todo', { now: join(t('맡김', 'Handed over'), row.now), ...(row.brief && { brief: row.brief }) }))
  const all = [...items, ...mine, ...(app.length ? [chatsLine('app-feedback', t('앱 피드백 처리', 'App feedback'), app, now, t('앱이 맡김', 'Handed over by the app'))] : []), ...waits]
  return [...SEATS.flatMap((s) => byRank(all.filter((x) => x.group !== 'done' && x.seat === s))), ...all.filter((x) => x.group === 'done')]
}

/** 상자의 머리 글: 「대화 3개 · 1개 완료」 */
export function chatsLabel(chats: readonly LineChat[]): string {
  const done = chats.filter((c) => c.state === 'done').length
  return done ? t(`대화 ${chats.length}개 · ${done}개 완료`, `${chats.length} conversations · ${done} done`) : t(`대화 ${chats.length}개`, `${chats.length} conversations`)
}

/** 접힌 상자에 보이는 점의 수 */
export const DOTS_MAX = 6

/** 「관련 대화」의 줄: 답이 아직 오가지 않은 부탁 · 맡은 작업이 없는 직접 연 대화 */
export interface RelatedLine { key: string; id: string; rid: string; title: string; mark: BoardMark; stage: string; at: string; now: string }
export function relatedLines(b: ChatBoard, now = Date.now()): RelatedLine[] {
  const asks = (b.asks ?? []).map((a, i): RelatedLine => ({
    key: `ask:${i}`, id: a.id, rid: a.rid, title: a.title, at: a.at, mark: a.what === 'sent' ? 'ci' : 'run',
    stage: a.what === 'sent' ? t('답 기다림', 'Waiting for an answer') : t('답할 것', 'To answer'), now: a.what === 'sent' ? t(`부탁함: ${a.text}`, `Asked: ${a.text}`) : t(`부탁받음: ${a.text}`, `Was asked: ${a.text}`),
  }))
  const chats = b.kids.filter((k) => k.area === 'ask').map((k): RelatedLine => {
    const c = chatOf(kidRow(k, now)), by = k.opened === 'central' ? t('중앙이 연 대화', 'Opened by Central') : t('내가 연 대화', 'Opened by you')
    return { key: k.id, id: k.id, rid: k.rid, title: k.title, at: k.updated, mark: c.mark, stage: NAME[c.state](), now: t(`${by} · 아직 맡은 작업이 없습니다`, `${by} · no work item yet`) }
  })
  return [...asks, ...chats]
}
