// 개념노트 정보(머리말 네 칸)의 에이전트 고침 (12/23, 피드백 「MCP edit_concept」): 칸마다 쓸지 제안으로 둘지 가르고, 사용자의 고침을 기준판에 옮긴다.
// 더하기만 하는 칸은 바로 쓰고 수정 검토에서 승인한다. 사용자의 값을 지우거나 바꾸는 칸은 파일에 쓰지 않고 제안으로 둔다.
import { changedFields, INFO_FIELDS, infoText, isInfo, parseInfo, sameValues, splitInfo, type ConceptInfo, type InfoField } from '@rw/core/contract/conceptInfo'
import type { PendingEdit } from './agentEdits.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const MAX_VALUES = 100, MAX_LENGTH = 300

/** 받은 값을 다듬는다: 앞뒤 빈칸 · 빈 값 · 되풀이를 빼고, 관련 개념의 [[ ]]를 벗긴다. 여러 줄이거나 너무 길면 400 */
export function cleanInfo(v: Partial<ConceptInfo>): Partial<ConceptInfo> {
  const out: Partial<ConceptInfo> = {}
  for (const f of INFO_FIELDS) {
    const given = v[f]
    if (!given) continue
    const values = [...new Set(given.map((x) => (f === 'related' ? x.trim().replace(/^\[\[|\]\]$/g, '') : x).trim()).filter(Boolean))]
    if (values.length > MAX_VALUES || values.some((x) => x.length > MAX_LENGTH || /[\r\n]/.test(x))) throw new WorkbenchError(400, t(`${f}: 값은 한 줄 ${MAX_LENGTH}자, ${MAX_VALUES}개까지입니다`, `${f}: up to ${MAX_VALUES} values, one line of ${MAX_LENGTH} characters each`))
    out[f] = values
  }
  return out
}

/**
 * 칸마다 가른다. 사용자의 값 = 지금 값 가운데 기준판에도 있는 것(검토를 기다리는 에이전트의 값은 뺀다). 사용자가 다시 고친 정보(yours)면 모두 사용자의 것이다.
 * 사용자의 값이 새 목록의 앞에 차례 그대로 있으면 더하기만 한 것이라 쓴다 (분류는 첫째가 주 분류라 차례도 사용자의 것이다)
 */
export function planInfo(head: string, want: Partial<ConceptInfo>, p?: Pick<PendingEdit, 'base' | 'yours'>): { write: ConceptInfo; held: { field: InfoField; values: string[] }[] } {
  const now = parseInfo(head)!
  const base = p && !p.yours?.includes(head.trim()) ? parseInfo(splitInfo(p.base).head) : null
  const write = { ...now }
  const held: { field: InfoField; values: string[] }[] = []
  for (const f of changedFields(now, { ...now, ...want })) {
    const values = want[f]!
    const users = base ? now[f].filter((x) => base[f].includes(x)) : now[f]
    if (users.every((x, i) => values[i] === x)) write[f] = values
    else held.push({ field: f, values })
  }
  return { write, held }
}

/** 12/23 전에 적은 개념노트 기록(본문만)에 지금 정보를 채운다: 그때는 에이전트가 정보를 고치지 못했으므로 지금 정보가 기준판이다. 채울 것이 없으면 받은 것 그대로 */
export function withInfoOf<T extends Pick<PendingEdit, 'base' | 'after'>>(p: T, current: string): T {
  if (!isInfo(current) || isInfo(p.base)) return p
  const { head } = splitInfo(current)
  return { ...p, base: head + p.base, ...(p.after !== undefined && { after: head + p.after }) }
}

/** 사용자가 고친 칸을 기준판에 옮긴다. 에이전트도 고친 칸이면 옮기지 못하므로 yours (되돌리기를 막는다) */
export function carryInfo(baseHead: string, afterHead: string, curHead: string): { base: string; yours: boolean } {
  const base = parseInfo(baseHead), after = parseInfo(afterHead), cur = parseInfo(curHead)
  if (!base || !after || !cur) return { base: baseHead.trim(), yours: true }
  let yours = false
  for (const f of changedFields(after, cur)) {
    if (sameValues(base[f], after[f])) base[f] = cur[f]
    else yours = true
  }
  return { base: infoText(base), yours }
}

/** 정보 제안을 받는다: 제안이 바꾸는 칸만 지금 정보에 넣는다. 그 칸이 그사이 바뀌었으면 null */
export function takeInfo(text: string, s: { before: string; after: string }): string | null {
  const { head, body } = splitInfo(text)
  const now = parseInfo(head), before = parseInfo(s.before), after = parseInfo(s.after)
  if (!now || !before || !after) return null
  for (const f of changedFields(before, after)) {
    if (!sameValues(now[f], before[f])) return null
    now[f] = after[f]
  }
  return `${infoText(now)}\n\n${body}`
}
