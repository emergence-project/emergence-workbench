import type { PaperRow } from './api'
import { matchesSubject, type LibrarySubject } from './api/subjects'

/**
 * 논문 카드의 분야별 묶음과 분야 칩 (명세 153). 분야는 라이브러리의 「분류」 그대로이고, 수는 사이드바처럼 matchesSubject로 센다.
 * 분류가 둘 이상인 논문은 맞는 분야마다 나오고, 한 분야에는 한 번만 나온다
 */
type Field = Pick<LibrarySubject, 'id' | 'name' | 'parent'>
/** id: 분류 id, 분류 없는 논문은 '' */
export interface PaperGroup { id: string; name: string; rows: PaperRow[] }

const byCount = (a: PaperGroup, b: PaperGroup) => b.rows.length - a.rows.length
const under = (rows: PaperRow[], fields: readonly Field[], parent: string | null): PaperGroup[] =>
  fields.filter((f) => f.parent === parent).map((f) => ({ id: f.id, name: f.name, rows: rows.filter((p) => matchesSubject(p.subjects, f.id)) })).filter((g) => g.rows.length > 0).sort(byCount)

/**
 * rows(거르고 정렬한 것)를 묶는다. within이 없으면 가장 위 분야로 묶고 분류 없는 것은 맨 끝에,
 * 있으면 바로 아래 분야로 묶고 그 분야에 바로 붙은 논문은 그 분야 이름으로 맨 앞에 둔다. 하위 분야가 없으면 null (묶지 않음)
 */
export function groupPapers(rows: PaperRow[], fields: readonly Field[], within: string | undefined, noField: string): PaperGroup[] | null {
  if (within === undefined) {
    const rest = rows.filter((p) => matchesSubject(p.subjects, ''))
    return [...under(rows, fields, null), ...(rest.length ? [{ id: '', name: noField, rows: rest }] : [])]
  }
  const children = fields.filter((f) => f.parent === within)
  if (!children.length) return null
  // 바로 붙은 것: 그 분야를 적었거나, 어느 하위 분야에도 들지 않는 것 (빠지는 논문이 없게)
  const direct = rows.filter((p) => p.subjects.includes(within) || !children.some((f) => matchesSubject(p.subjects, f.id)))
  return [...(direct.length ? [{ id: within, name: fields.find((f) => f.id === within)?.name ?? within, rows: direct }] : []), ...under(rows, fields, within)]
}

export interface FieldChip { id: string; name: string; n: number }
/** 목록 위의 분야 칩: 전체 문헌은 가장 위 분야와 「분류 없음」, 한 분야를 고르면 그 하위 분야. papers는 거르지 않은 모든 논문 */
export function fieldChips(papers: PaperRow[], fields: readonly Field[], within: string | undefined, noField: string): FieldChip[] {
  const chips = under(papers, fields, within ?? null).map((g) => ({ id: g.id, name: g.name, n: g.rows.length }))
  const none = within === undefined ? papers.filter((p) => matchesSubject(p.subjects, '')).length : 0
  return none ? [...chips, { id: '', name: noField, n: none }] : chips
}
