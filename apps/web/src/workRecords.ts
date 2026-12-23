import type { CommentEntry, RecordFile } from './api/comments'
import { isUserTurnRecord, type RecordAt } from './recordsPanelHelpers'
import { t } from './i18n'
import { store, str } from './store'
import { recordTitleLabel, type RecordFilter } from './recordLabels'

export type { RecordFilter } from './recordLabels'

/** 기록 화면의 종류를 고른 채로 열 때 쓰는 값 (오른쪽 사이드바의 넓게 보기 · 할 일 목록 ›). 한 번 읽으면 지운다 */
export const WORK_FILTER_KEY = { records: 'rw-records-filter' } as const
/** 넘겨받은 필터 글 (옛 맨 글도 그대로 읽는다). 없으면 null */
export const readRecordFilter = (): string | null => store.get<string | null>(WORK_FILTER_KEY.records, null, str)
/** 넘겨받은 값을 기록 화면 필터의 종류로: 종류 하나면 그것만, 아니면(전체 · 빈 값) 모두. 예전 지시는 질문과 함께 거른다 */
export function filterKinds<K extends string>(value: string | null, all: readonly K[]): K[] {
  // 지시 종류가 없는 목록(오른쪽 기록 칸)에서는 지시 기록이 질문에 들어 있다
  const kind = value === '지시' && !all.some((k) => k === '지시') ? '질문' : value
  const found = all.find((k) => k === kind)
  // 지시 종류가 있는 목록(넓은 기록 화면)에서 질문만 고르면 지시도 함께: 오른쪽 칸의 「질문」은 지시를 담고 있다 (11/30 검토)
  if (found === '질문') { const ins = all.find((k) => k === '지시'); if (ins) return [found, ins] }
  return found ? [found] : [...all]
}

/** 기록 탭을 그 필터로 연다 (10/14 13:33 제안: 오른쪽 사이드바 기록의 "기록 탭에서 보기"). 이미 열린 기록 탭도 바뀐다 */
export const WORK_FILTER_EVENT = 'rw-records-filter'
export function chooseRecordFilter(f: RecordFilter | '전체') {
  store.set(WORK_FILTER_KEY.records, f) // 저장할 수 없어도 열린 기록 탭은 바뀐다.
  window.dispatchEvent(new CustomEvent(WORK_FILTER_EVENT, { detail: f }))
}

/** 오른쪽 사이드바 기록 칸의 넓게 보기(10/28 22:25 수정 요청): 기록 화면을 필터의 곳에 그 노트가 골라진 채로 연다. null = 전체 */
export const RECORD_PLACE_EVENT = 'rw-records-place'
let pendingPlace: string | null | undefined
export function chooseRecordPlace(target: string | null) {
  pendingPlace = target
  window.dispatchEvent(new CustomEvent(RECORD_PLACE_EVENT, { detail: target }))
}
/** 기다리는 곳 (없으면 null = 전체). 렌더 중에 읽기만 하고, 보인 뒤 clearRecordPlace로 지운다 */
export const peekRecordPlace = (): string | null => pendingPlace ?? null
export function clearRecordPlace() { pendingPlace = undefined }

/** 첫 화면 「할 일」 위젯의 할 일을 누르면 작업 탭의 할 일에서 그 항목을 보인다 (10/7 15:31 수정 요청) */
export const TODO_FOCUS_EVENT = 'rw-work-todo-focus'
let pendingTodo: string | null = null
/** 할 일 하나를 가리키는 이름: 기록 대상/기록 id (2026-10-16 할 일의 정본은 기록 파일) */
export const todoKey = (todo: { target: string; id: string }) => `${todo.target}/${todo.id}`
export function focusTodo(key: string) {
  pendingTodo = key
  store.set(WORK_FILTER_KEY.records, '할 일') // 저장할 수 없어도 이번 열기에는 보인다.
  window.dispatchEvent(new Event(TODO_FOCUS_EVENT))
}
/** 읽기만 한다 (렌더 중에 불려도 같은 값). 항목을 보인 뒤 clearTodoFocus로 지운다. */
export const peekTodoFocus = (): string | null => pendingTodo
export function clearTodoFocus(key: string) { if (pendingTodo === key) pendingTodo = null }

function writtenAt(item: { entry: Pick<CommentEntry, 'id'> }): { stamp: string; order: number } {
  // 기존 시분 ID와 시분초 ID를 함께 읽고, 같은 시각의 숫자 꼬리는 숫자로 비교한다.
  const match = /^c-(\d{8})-(\d{4}(?:\d{2})?)(?:-(\d+))?$/.exec(item.entry.id)
  return match ? { stamp: `${match[1]}${match[2]!.padEnd(6, '0')}`, order: Number(match[3] ?? 1) } : { stamp: '', order: 0 }
}

export interface FlatRecord { file: RecordFile; entry: CommentEntry }

const flatRecords = (files: RecordFile[], keep: (entry: CommentEntry) => boolean): FlatRecord[] =>
  files.flatMap((file) => file.comments.filter(keep).map((entry) => ({ file, entry })))
const oldestFirst = (items: FlatRecord[]) => [...items].sort((a, b) => writtenAt(a).stamp.localeCompare(writtenAt(b).stamp))

/** 내 차례의 기록: 에이전트가 물은 질문 · 지시가 대기 (오래 기다린 것부터) */
export const userTurnRecords = (files: RecordFile[]) => oldestFirst(flatRecords(files, isUserTurnRecord))
/** 접힌 줄에 보일 한 줄: 글의 첫 줄, 글이 없으면 인용 */
export const recordLine = (entry: Pick<CommentEntry, 'body' | 'quote'>) => (entry.body.trim() || entry.quote?.trim() || '').split('\n')[0]!.trim()

/** 기록이 달린 곳의 갈래 (10/22 12:09 안 C, 10/28: 노트만이 아니라 프로젝트 · 주제 · 원고에도 달린다) */
export const PLACE_KINDS = ['project', 'topic', 'note', 'manuscript', 'other'] as const
export type PlaceKind = typeof PLACE_KINDS[number]
export const PLACE_KIND_LABEL: Record<PlaceKind, string> = {
  project: t('프로젝트', 'Project'), topic: t('주제', 'Topics'), note: t('노트', 'Notes'),
  manuscript: t('원고', 'Manuscript'), other: t('그 밖', 'Other'),
}
export function placeKind(target: string): PlaceKind {
  if (target === 'project') return 'project'
  if (target.startsWith('topic-')) return 'topic'
  if (target.startsWith('note-') || target.startsWith('calc-')) return 'note'
  if (target.startsWith('statement-') || target.startsWith('paper-') || target.startsWith('task-')) return 'other'
  // manuscript, manuscript-<원고>, 원고의 장(장 id)
  return 'manuscript'
}

export interface RecordPlace { target: string; title: string; kind: PlaceKind; count: number; turn: number; latest: string }

/**
 * 넓은 기록 화면 필터의 「곳」 (10/22 12:09 안 C의 왼쪽 목록을 11/29 필터 메뉴 안으로): 기록이 있는 곳만, 갈래 차례(프로젝트 · 주제 · 노트 · 원고 · 그 밖)로
 * 묶고 갈래 안에서는 최근에 기록이 생긴 곳이 위로. count = 끝나지 않은 기록 수, turn = 그곳의 내 차례(에이전트가 물은 질문 · 지시가 대기) 수
 */
export function placesOf({ open, done }: { open: RecordAt[]; done: RecordAt[] }): RecordPlace[] {
  const by = new Map<string, RecordPlace>()
  for (const [rows, isOpen] of [[open, true], [done, false]] as const) for (const { file, c } of rows) {
    const p = by.get(file.target) ?? { target: file.target, title: file.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(file.title), kind: placeKind(file.target), count: 0, turn: 0, latest: '' }
    if (isOpen) { p.count++; if (isUserTurnRecord(c)) p.turn++ }
    const stamp = writtenAt({ entry: c }).stamp
    if (stamp > p.latest) p.latest = stamp
    by.set(file.target, p)
  }
  const rank = (k: PlaceKind) => PLACE_KINDS.indexOf(k)
  return [...by.values()].sort((a, b) => rank(a.kind) - rank(b.kind) || b.latest.localeCompare(a.latest) || a.title.localeCompare(b.title))
}
