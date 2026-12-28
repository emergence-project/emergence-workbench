import type { CommentEntry, RecordFile } from './api/comments'
import type { Route } from './router'
import type { Tab } from './Workspace'
import type { RecordFilter } from './recordLabels'
import { endedUnanswered, hasMemoAnswer,hasNewAnswer, isAgentMemo, isDoneRecord, isTalkKind, isUserTurnRecord, localDate, todoDue, writtenAnswers } from '@rw/core'
import { monthDay, recordDay } from './format'

/** 오른쪽 기록 패널의 필터: 전체와 기록 종류 */
export type PanelFilter = '전체' | RecordFilter
export const recordKind = (c: Pick<CommentEntry, 'kind'>) => c.kind === '코멘트' ? '메모' : c.kind
/** 사용자가 이어 쓴 답의 이름 (파일 값, docs/repo-format.md §6.2) */
import { USER_ANSWER_BY } from '@rw/core/contract/comments'
export { USER_ANSWER_BY }
/**
 * 차례 규칙은 core record-turn.ts 한 곳에 있고 서버(commentsRead.ts · recordArchive.ts)와 함께 쓴다 (12/23, 전에는 같은 식이 두 곳에 있었다).
 * isTalkKind: 에이전트가 하거나 답하는 종류(이어 쓰기가 있다). isUserTurnRecord: 사용자 차례. 목록의 「내 차례 n」 · 맨 위 정렬 · 레일과 사이드바의 주황 수가 쓴다.
 * hasNewAnswer: 닫기 전까지 점 (12/1). isDoneRecord: 완료(끝냄, 에이전트가 물은 것에 답함). 답했으면 「완료 n」으로 접는다 (11/23 시안 코멘트)
 */
export { endedUnanswered, hasMemoAnswer,hasNewAnswer, isAgentMemo, isDoneRecord, isTalkKind, isUserTurnRecord }
/** 에이전트가 물어 내 답을 기다리는 기록 (10/15): 에이전트가 쓴(by) 질문 · 지시가 대기. 카드 상단줄의 차례 점은 이것에만 붙는다 */
export const isAgentAskTurn = (c: Pick<CommentEntry, 'kind' | 'by' | 'state'>) => isTalkKind(c.kind) && Boolean(c.by) && c.state === '대기'
export const filterRecords = (items: CommentEntry[], filter: PanelFilter) => items.filter((c) => c.kind !== '하이라이트' && (filter === '전체' || recordKind(c) === filter))
/** Count source records actually classified, excluding changed or removed entries and newly split items. */
export function classifiedRecordCount(before: CommentEntry[], after: CommentEntry[]): number {
  const current = new Map(after.map((c) => [c.id, c]))
  return before.filter((c) => {
    const next = current.get(c.id)
    return c.unsorted && next && !next.unsorted && next.body === c.body
  }).length
}
export const recordDate = (id: string) => { const day = recordDay(id); return day ? monthDay(day) : '' }
/** 기록 줄 아래 오른쪽의 시점 (10/18): 오늘 쓴 것은 시각(14:20), 그 전은 날짜(10/12). title은 날짜와 시각 모두 */
export function recordWhen(id: string, now = new Date()): { label: string; title: string } {
  const m = /^c-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(id)
  if (!m) return { label: recordDate(id), title: recordDay(id) }
  const day = `${m[1]}-${m[2]}-${m[3]}`
  const time = `${m[4]}:${m[5]}`
  return { label: day === localDate(now) ? time : monthDay(day), title: `${day} ${time}` }
}
/** 답의 시각(YYYY-MM-DD HH:MM)을 「10/12 11:40」으로. 전체는 툴팁에 (12/26) */
export const answerWhen = (at: string) => /^\d{4}-\d{2}-\d{2}/.test(at) ? `${monthDay(at)}${at.slice(10)}` : at

/**
 * 오른쪽 사이드바 기록의 필터 메뉴 (11/28 결정 「둘째 줄」): 종류마다 체크(메모 · 할 일 · 질문). 예전 지시는 질문과 함께 거른다.
 * 11/21~11/27의 전체 · 할 일 · 대기 한 줄을 바꿨다: 답을 기다리는 것은 따로 묶지 않고 카드의 덧붙임 글로만 알린다
 */
export const SIDE_KINDS = ['메모', '할 일', '질문'] as const
export type SideKind = typeof SIDE_KINDS[number]
export const sideKindOf = (c: Pick<CommentEntry, 'kind'>): SideKind | null => {
  const kind = recordKind(c)
  return kind === '지시' ? '질문' : kind === '메모' || kind === '할 일' || kind === '질문' ? kind : null
}
export const inSideKinds = (c: Pick<CommentEntry, 'kind'>, kinds: ReadonlySet<string>, kindOf: KindOf = sideKindOf) => { const kind = kindOf(c); return kind !== null && kinds.has(kind) }
/** 기록 → 필터 종류 */
export type KindOf = (c: Pick<CommentEntry, 'kind'>) => string | null
/**
 * 넓은 기록 화면의 종류 (11/30 사용자 결정 「안 A」: 맡긴 일을 기록 종류 지시로 합침): 지시 기록은 완료 조건이 있는 지시(작업 파일)와 함께 「지시」.
 * 오른쪽 기록 칸은 지시 종류가 없어 예전처럼 질문에 넣는다(sideKindOf)
 */
export const wideKindOf: KindOf = (c) => recordKind(c) === '지시' ? '지시' : sideKindOf(c)
/** 정렬 (11/28): 최근 것 먼저 | 오래된 것 먼저 | 마감 순(11/29: 할 일은 마감이 이른 것부터, 마감이 없으면 먼저 적은 것부터. 서버 openTodos · STATUS와 같은 차례. 할 일이 아닌 기록은 그 뒤에 최근 것부터).
 * 내 차례와 고정은 어느 쪽이든 위에 남는다 */
export type SideOrder = 'new' | 'old' | 'due'
/** 할 일의 마감 (서버 todos.ts와 같은 글 · 같은 날로 읽는다). 할 일이 아니거나 마감이 없으면 null */
export const recordDue = (c: Pick<CommentEntry, 'id' | 'kind' | 'body' | 'quote'>) => {
  if (c.kind !== '할 일') return null
  const day = recordDay(c.id)
  return day ? todoDue((c.body.trim() || c.quote?.trim() || '').replace(/\r\n/g, '\n').replace(/\s*\n\s*/g, ' '), day) : null
}
/** 상태 고르기 (10/18 결정): 진행 중(끝내지 않은 기록, 메모 포함) | 완료(끝냄) */
export type StatusFilter = '진행 중' | '완료'
export const filterByStatus = (items: CommentEntry[], status: StatusFilter) => items.filter((c) => isDoneRecord(c) === (status === '완료'))
/** 순서 (10/18, 11/28): 내 차례가 맨 위, 다음은 위에 고정한 것, 나머지는 최근 것이 위 (기록 id가 c-날짜-시각이라 글자 순이 시간 순) */
type Sortable = Pick<CommentEntry, 'id' | 'kind' | 'by' | 'state' | 'pinned' | 'answers'> & Partial<Pick<CommentEntry, 'body' | 'quote'>>
const byTime = (a: Sortable, b: Sortable, newest: boolean) => a.id === b.id ? 0 : (a.id < b.id) === newest ? 1 : -1
const byDue = (a: Sortable, b: Sortable) => {
  const todo = (c: Sortable) => c.kind === '할 일'
  if (todo(a) !== todo(b)) return todo(a) ? -1 : 1
  if (!todo(a)) return byTime(a, b, true)
  const due = (c: Sortable) => recordDue({ id: c.id, kind: c.kind, body: c.body ?? '', quote: c.quote }) ?? '9999'
  return due(a).localeCompare(due(b)) || byTime(a, b, false)
}
export const compareRecords = (a: Sortable, b: Sortable, order: SideOrder = 'new') => Number(isUserTurnRecord(b)) - Number(isUserTurnRecord(a))
  || Number(b.pinned ?? false) - Number(a.pinned ?? false) || (order === 'due' ? byDue(a, b) : byTime(a, b, order === 'new'))
export const sortRecords = <T extends Sortable>(items: T[], order: SideOrder = 'new') => [...items].sort((a, b) => compareRecords(a, b, order))

/**
 * 할 일마다 그 할 일에 이은 질문 · 지시 (10/19 결정 "할 일에 에이전트에게"). lift면 에이전트가 물어 내 차례인 것은 대화에서 빼고 수만 센다:
 * 그것은 목록 맨 위 카드로 따로 보이고 거기서 답한다 (11/29, 할 일 아래 입력란은 내 질문에만 이어 쓴다)
 */
export function todoTalks(comments: CommentEntry[], lift: boolean | 'asked' = false): Map<string, { records: CommentEntry[]; lifted: number }> {
  const todos = new Set(comments.filter((x) => x.kind === '할 일').map((x) => x.id))
  const map = new Map<string, { records: CommentEntry[]; lifted: number }>()
  for (const x of comments) {
    if (!x.todo || !todos.has(x.todo)) continue
    const talk = map.get(x.todo) ?? { records: [], lifted: 0 }
    if (lift && isUserTurnRecord(x) && (lift !== 'asked' || x.by)) talk.lifted++
    else talk.records.push(x)
    map.set(x.todo, talk)
  }
  return map
}

/** 첫 문장으로 볼 가장 짧은 길이: 「네.」에서 끊지 않게 */
const SENTENCE_MIN = 12
/** 점으로 끝나도 문장 끝이 아닌 것: 줄임말(Eq. · et al.)과 문장 머리의 번호(2.) */
const NOT_END = /(?:\b(?:eqs?|figs?|secs?|refs?|tab|thm|lem|prop|cor|def|al|cf|vs|resp|approx|e\.g|i\.e)|(?:^|[.?!]\s+)\(?\d+)\.$/i
/** 수가 뒤에 올 때만 줄임말인 것: 「No. 3」은 넘기고 「the app. Then」에서는 끊는다 */
const NOT_END_BEFORE_NUMBER = /\b(?:nos?|pp?|ch|app|vol)\.$/i
/** 한 줄에서 첫 문장이 끝나는 자리(문장 부호 다음). 없으면 -1 */
function firstSentenceEnd(line: string): number {
  for (const m of line.matchAll(/[.?!](?=\s)/g)) {
    const end = m.index + 1, head = line.slice(0, end)
    if (end >= SENTENCE_MIN && !NOT_END.test(head) && !(NOT_END_BEFORE_NUMBER.test(head) && /^\s+\d/.test(line.slice(end)))) return end
  }
  return -1
}
/** 답의 첫 문장. 에이전트는 답을 결론부터 쓴다(ask.ts). 굵은 글 · 제목 · 목록 표시는 뗀다 */
export function answerConclusion(body: string): string {
  const line = body.split('\n').map((l) => l.replace(/^\s*(?:#{1,6}|[-*]|>)\s+/, '').replace(/\*\*|__|`/g, '').trim()).find(Boolean) ?? ''
  const end = firstSentenceEnd(line)
  return end < 0 ? line : line.slice(0, end)
}
/** 할 일 카드 안에만 있는 질문 · 지시: 차례와 상관없이 모두. 에이전트가 물어 내 차례인 것은 따로 카드가 있어 뺀다 */
export const talksInTodo = (comments: CommentEntry[], c: CommentEntry): CommentEntry[] =>
  c.kind === '할 일' ? comments.filter((x) => x.todo === c.id && !(x.by && isUserTurnRecord(x))) : []
/** 접힌 기록에 세어 보일 답. 할 일은 그 할 일에 대해 물은 질문의 답까지 본다. 작은 카드와 한 줄 기록이 같이 쓴다 (12/28) */
export const shownAnswers = (comments: CommentEntry[], c: CommentEntry) => [c, ...talksInTodo(comments, c)].flatMap((x) => writtenAnswers(x))
/** 접힌 카드에 보일 에이전트의 마지막 답 (12/26 「결론 한 줄, 과정은 접기」). count = 사람과 에이전트가 쓴 답의 수 */
export function lastConclusion(comments: CommentEntry[], c: CommentEntry): { by: string; text: string; count: number } | null {
  const said = shownAnswers(comments, c)
  const last = said.filter((a) => a.by !== USER_ANSWER_BY).reduce<(typeof said)[number] | null>((best, a) => !best || a.at >= best.at ? a : best, null)
  return last && { by: last.by, text: answerConclusion(last.body), count: said.length }
}

/** 기록 한 줄과 그 파일 (여러 대상의 기록을 한 목록에 놓을 때) */
export interface RecordAt { file: RecordFile; c: CommentEntry }
/** 넓은 기록 화면에서 열린 할 일 카드 안에 두는 내 차례: 그 할 일에 대해 내가 물은 것에 온 답. 에이전트가 먼저 물은 것은 따로 카드로 둔다 */
export const foldedTurns = (file: Pick<RecordFile, 'comments'>, c: CommentEntry): CommentEntry[] =>
  c.kind !== '할 일' || isDoneRecord(c) ? [] : file.comments.filter((x) => x.todo === c.id && !x.by && isUserTurnRecord(x))
/** 넓은 기록 화면의 기록 하나에 든 내 차례 수 */
export const turnsIn = ({ file, c }: RecordAt): number => Number(isUserTurnRecord(c)) + foldedTurns(file, c).length
/**
 * 묶음 없이 한 목록으로 (11/28 결정 「목록 하나」): 진행 중(내 차례 · 고정 · 나머지)과 완료로만 나눈다.
 * 할 일에 대해 물은 질문은 그 할 일이 목록에 있으면 할 일 아래 대화로만 보인다(따로 줄을 두지 않는다, 10/19). 에이전트가 물어 내 차례인 것은 맨 위에도 카드로 둔다
 */
export function flatRecords(files: RecordFile[], kinds: ReadonlySet<string>, order: SideOrder = 'new', kindOf: KindOf = sideKindOf, fold = false): { open: RecordAt[]; done: RecordAt[] } {
  const rows: RecordAt[] = []
  for (const file of files) {
    const listed = file.comments.filter((c) => inSideKinds(c, kinds, kindOf))
    const todos = new Set(listed.filter((c) => c.kind === '할 일').map((c) => c.id))
    // fold (넓은 기록 화면, 12/26): 내가 할 일에 대해 물은 것에 온 답은 그 할 일 카드 안에 보이므로 따로 줄을 두지 않는다
    const folded = new Set(fold ? listed.filter((c) => c.kind === '할 일').flatMap((c) => foldedTurns(file, c)).map((c) => c.id) : [])
    // 내 차례(에이전트가 물은 것)는 할 일에 딸려도 맨 위 카드로 둔다: 사이드바 "기록"의 수와 같게 (11/29)
    for (const c of listed) if (!(c.todo && todos.has(c.todo)) || (isUserTurnRecord(c) && !folded.has(c.id))) rows.push({ file, c })
  }
  rows.sort((a, b) => compareRecords(a.c, b.c, order) || (a.file.target < b.file.target ? -1 : a.file.target > b.file.target ? 1 : 0))
  return { open: rows.filter((r) => !isDoneRecord(r.c)), done: rows.filter((r) => isDoneRecord(r.c)) }
}
/** 이어진 같은 파일의 줄을 한 덩어리로 (RecordList는 파일 하나를 받는다) */
export function recordRuns(rows: RecordAt[]): { file: RecordFile; items: CommentEntry[] }[] {
  const runs: { file: RecordFile; items: CommentEntry[] }[] = []
  for (const { file, c } of rows) {
    const last = runs.at(-1)
    if (last && last.file.target === file.target) last.items.push(c)
    else runs.push({ file, items: [c] })
  }
  return runs
}
export function recordRoute(rid: string, file: Pick<RecordFile, 'target' | 'source'>, firstPartOf: (target: string) => string | undefined): Route | null {
  if (file.target === 'project') return null
  if (file.target.startsWith('note-') || file.target.startsWith('calc-')) return file.source ? { page: 'part', rid, file: file.source } : null
  if (file.target.startsWith('statement-')) return { page: 'statement', rid, sid: file.source ?? file.target.slice(10) }
  if (file.target.startsWith('paper-')) return file.source ? { page: 'doc', rid, name: file.source } : null
  if (file.target.startsWith('topic-')) return { page: 'topic', rid, tid: file.source ?? file.target.slice(6) }
  if (file.target.startsWith('task-')) return { page: 'task', rid, task: file.source ?? file.target.slice(5) }
  const part = firstPartOf(file.target)
  return part ? { page: 'part', rid, file: part } : null
}

/** PDF 쪽에 붙은 기록은 원문과 주소를 공유하되 결과 PDF 탭에서 보여 준다. */
export function recordPdfTab(file: Pick<RecordFile, 'target' | 'source'>, manuscriptKeyOf: (target: string) => string | undefined): Tab | null {
  if (file.target === 'manuscript' || file.target.startsWith('manuscript-')) {
    const ms = manuscriptKeyOf(file.target)
    return ms === undefined ? null : ms ? { k: 'mspdf', ms } : { k: 'mspdf' }
  }
  return null
}

export interface RecordEdit { text: string; original: string; hash: string }
/** An appended answer can refresh the edit hash; a changed body needs explicit review. */
export function rebaseRecordEdit(edit: RecordEdit, body: string, hash: string): RecordEdit {
  return edit.hash !== hash && edit.original === body ? { ...edit, hash } : edit
}

const TITLE_MAX = 60
/** 할 일의 첫 줄(제목)과 나머지(본문). 빈 줄로 시작하는 본문은 앞 빈 줄을 뗀다. 첫 줄이 길면 첫 문장까지만 제목이다: 한 문단으로 적은 할 일이 통째로 굵어지지 않게 */
export function todoParts(text: string): { title: string; rest: string } {
  const body = text.trim(), line = body.indexOf('\n'), first = line < 0 ? body.length : line
  const end = first > TITLE_MAX ? firstSentenceEnd(body.slice(0, first)) : -1, cut = end < 0 ? line : end
  return cut < 0 ? { title: body, rest: '' } : { title: body.slice(0, cut).trim().replace(end < 0 ? /$^/ : /\.$/, ''), rest: body.slice(cut + 1).replace(/^\s*\n/, '').trim() }
}
