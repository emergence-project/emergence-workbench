import { t } from '../i18n'
import type { MoreItem } from '../parts/MoreMenu'

export interface MoreGroup { head?: string; rows: MoreItem[] }

/**
 * ⋯ 시트의 묶음 (2027-01-02 사용자 승인 시안 phone-places): 그 화면의 일이 위, 어느 화면에나 있는 일(찾기 · 목록 · 메모)이 아래 「더」.
 * doc = 글을 보는 화면이면 묶음의 이름과 글에 하는 일(대화 · 절 목차 · 기다리는 제안). 글이 아니면 화면이 준 heading대로 나누고, 이름 붙은 묶음이 없으면 한 목록이다
 */
export function moreGroups(items: readonly MoreItem[], common: readonly MoreItem[], doc?: { name: string; rows: readonly MoreItem[] }): MoreGroup[] {
  const groups: MoreGroup[] = []
  if (doc) groups.push({ head: doc.name, rows: [...doc.rows, ...items] })
  else for (const x of items) {
    const last = groups.at(-1)
    if (last && (!x.heading || x.heading === last.head)) last.rows.push(x)
    else groups.push({ ...(x.heading && { head: x.heading }), rows: [x] })
  }
  const only = groups.length < 2 && !groups[0]?.head ? groups[0] : undefined
  if (only || !groups.length) return [{ rows: [...(only?.rows ?? []), ...common] }]
  return [...groups, { head: t('더', 'More'), rows: [...common] }]
}
