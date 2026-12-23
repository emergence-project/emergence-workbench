// 기계 검증 목록의 고르기 · 찾기 · 정렬 (명세 123 「모아 보는 화면」)
import { BLOCK_KINDS } from '@rw/core'
import { BLOCK_STATES, findBlocks, isBlockTodo, type BlockState } from '@rw/core/plugins/verification'
import type { VerificationBlock } from '../../api/verification'
import { t } from '../../i18n'
import type { TableSort } from '../../parts/ListTable'

export const STATE_NAME: Record<BlockState, string> = {
  judge: t('판정 대기', 'Awaiting verdict'), recheck: t('다시 확인', 'Check again'), counterexample: t('반례 있음', 'Counterexample'), revise: t('고칠 것', 'Needs changes'),
  checking: t('검증 중', 'Checking'), none: t('검증 전', 'Not checked'), paused: t('멈춤', 'Paused'), approved: t('승인', 'Approved'), false: t('성립하지 않음', 'Does not hold'),
}

export interface BlockFilter { /** 'all'이거나 종류 */ kind: string; tag: string; /** 'todo' · 'all' · 'archived' · 상태 */ state: string; q: string }
/** 열면 할 일만 보인다 */
export const FIRST_FILTER: BlockFilter = { kind: 'all', tag: 'all', state: 'todo', q: '' }
export const FIRST_SORT: TableSort = { col: 'at', dir: -1 }

/** 보관한 블록은 「보관함」에서만 보인다. 할 일이 생기면 다시 나온다 */
export const isHidden = (b: VerificationBlock) => !!b.archived && !isBlockTodo(b.state)

/** 목록의 줄. 범위가 「모두」면 프로젝트가 붙는다 */
export type Row = VerificationBlock & { rid?: string; project?: string }
export function filterBlocks<T extends Row>(blocks: readonly T[], f: BlockFilter, tagNames: Readonly<Record<string, readonly string[]>> = {}): T[] {
  return findBlocks(blocks.filter((b) => (f.kind === 'all' || b.kind === f.kind) && (f.tag === 'all' || b.tags.includes(f.tag))
    && (f.state === 'archived' ? !!b.archived : !isHidden(b)) && (f.state === 'all' || f.state === 'archived' || (f.state === 'todo' ? isBlockTodo(b.state) : b.state === f.state))), f.q, tagNames)
}

/** 종류와 상태는 정한 차례, 나머지는 글자 · 날 차례. 빈 제목과 태그 없음은 어느 쪽으로 정렬해도 맨 끝이고, 같으면 노트에 적힌 차례다 */
export function sortBlocks<T extends Row>(blocks: readonly T[], { col, dir }: TableSort): T[] {
  const text = (x: string | undefined, y: string | undefined) => (x && y ? dir * x.localeCompare(y) : x ? -1 : y ? 1 : 0)
  return [...blocks].sort((a, b) => col === 'kind' ? dir * (BLOCK_KINDS.indexOf(a.kind) - BLOCK_KINDS.indexOf(b.kind))
    : col === 'state' ? dir * (BLOCK_STATES.indexOf(a.state) - BLOCK_STATES.indexOf(b.state))
      : col === 'title' ? text(a.title, b.title) : col === 'tag' ? text(a.tags[0], b.tags[0]) : col === 'note' ? text(a.note, b.note) : col === 'project' ? text(a.project, b.project) : col === 'uses' ? dir * (a.uses - b.uses) : dir * (a.at - b.at))
}

export type GroupBy = 'none' | 'project' | 'note' | 'tag'
export interface BlockGroup { id: string; name: string; rows: Row[]; todo: number }
/** 프로젝트나 노트나 태그로 묶는다. 태그가 여럿인 블록은 태그마다 나온다. 태그 없는 것은 맨 끝이고, 줄의 차례는 그대로다 */
export function groupBlocks(rows: readonly Row[], by: Exclude<GroupBy, 'none'>): BlockGroup[] {
  const groups = new Map<string, { name: string; rows: Row[] }>()
  for (const b of rows) for (const [id, name] of by === 'project' ? [[b.rid ?? '', b.project ?? '']] as const : by === 'note' ? [[`${b.rid ?? ''}:${b.doc}`, b.project ? `${b.project} · ${b.note}` : b.note]] as const : b.tags.length ? [...new Set(b.tags)].map((x) => [x, x] as const) : [['', '']] as const) {
    const g = groups.get(id) ?? { name, rows: [] }
    g.rows.push(b); groups.set(id, g)
  }
  return [...groups].map(([id, g]) => ({ id, ...g, todo: g.rows.filter((b) => isBlockTodo(b.state)).length })).sort((a, b) => (a.id && b.id ? a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1) : a.id ? -1 : 1))
}

/** 오늘 · 어제 · 12월 20일, 다른 해면 해도 */
export function changedDay(ms: number, now = new Date()): string {
  const d = new Date(ms), before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return t('오늘', 'Today')
  if (d.toDateString() === before.toDateString()) return t('어제', 'Yesterday')
  const year = d.getFullYear() !== now.getFullYear()
  return d.toLocaleDateString(t('ko-KR', 'en-US'), { month: 'long', day: 'numeric', ...(year && { year: 'numeric' }) })
}

/** 세부정보에 연 블록. 이름표가 있으면 그것으로 찾아, 제목이나 자리가 바뀌어도 같은 블록이다 */
export interface Picked { doc: string; n: number; label?: string }
export const findPicked = (blocks: readonly VerificationBlock[], p: Picked | null): VerificationBlock | undefined =>
  p ? blocks.find((b) => (p.label ? b.label === p.label : b.doc === p.doc && b.n === p.n)) : undefined

/** 칸의 목록: 노트를 열었으면 그 노트의 블록(할 일이 위, 나머지는 적힌 차례), 아니면 프로젝트의 할 일 */
export function paneBlocks(blocks: readonly VerificationBlock[], file: string | undefined): VerificationBlock[] {
  const here = blocks.filter((b) => !isHidden(b) && (!file || b.doc === file))
  const todo = here.filter((b) => isBlockTodo(b.state))
  return file ? [...todo, ...here.filter((b) => !isBlockTodo(b.state))] : todo
}
