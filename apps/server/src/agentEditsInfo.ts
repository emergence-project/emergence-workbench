// 개념노트 정보(머리말 칸들)의 에이전트 고침 (12/23, 피드백 「MCP concept_edit」): 칸마다 쓸지 제안으로 둘지 가르고, 사용자의 고침을 기준판에 옮긴다.
// 더하기만 하는 칸은 바로 쓰고 수정 검토에서 승인한다. 사용자의 값을 지우거나 바꾸는 칸은 파일에 쓰지 않고 제안으로 둔다.
import { changedFields, INFO_FIELDS, infoText, isInfo, parseInfo, sameValues, splitInfo, type ConceptInfo, type InfoField } from '@rw/core/contract/conceptInfo'
import type { PendingEdit } from './agentEdits.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const MAX_VALUES = 100, MAX_LENGTH = 300

/**
 * 받은 값을 다듬는다: 앞뒤 빈칸 · 빈 값 · 되풀이를 빼고, 관련 개념의 [[ ]]를 벗긴다. 여러 줄이거나 너무 길면 400.
 * existing = 지금 파일의 정보. 거기 이미 있는 값은 사용자가 적은 것이라 길이 · 줄바꿈을 묻지 않고 그 글 그대로 둔다
 * (사용자의 긴 출처가 있는 칸에 에이전트가 값을 더하지 못하거나, 그 값이 다듬어져 바뀌는 일을 막는다)
 */
export function cleanInfo(v: Partial<ConceptInfo>, existing?: ConceptInfo): Partial<ConceptInfo> {
  const out: Partial<ConceptInfo> = {}
  for (const f of INFO_FIELDS) {
    const given = v[f]
    if (!given) continue
    const had = new Map((existing?.[f] ?? []).map((x) => [x.trim(), x]))
    const values = [...new Set(given.map((x) => (f === 'related' ? x.trim().replace(/^\[\[|\]\]$/g, '') : x).trim()).filter(Boolean))]
    const tooMany = values.length > MAX_VALUES && values.length > had.size
    if (f === 'scope' && values.some((x) => x !== 'shared')) throw new WorkbenchError(400, t('scope: 값은 shared뿐입니다', 'scope: the only value is shared'))
    if (tooMany || values.some((x) => !had.has(x) && (x.length > MAX_LENGTH || /[\r\n]/.test(x)))) throw new WorkbenchError(400, t(`${f}: 값은 한 줄 ${MAX_LENGTH}자, ${MAX_VALUES}개까지입니다`, `${f}: up to ${MAX_VALUES} values, one line of ${MAX_LENGTH} characters each`))
    out[f] = values.map((x) => had.get(x) ?? x)
  }
  return out
}

/**
 * 칸마다 가른다. 사용자의 값 = 지금 값 가운데 기준판에도 있는 것(검토를 기다리는 에이전트의 값은 뺀다).
 * 에이전트가 고친 뒤 사용자가 다시 고친 칸(yoursInfo)은 지금 값이 모두 사용자의 것이다. 다른 칸이 그 뒤에 바뀌어도 그대로다.
 * 사용자의 값이 새 목록의 앞에 차례 그대로 있으면 더하기만 한 것이라 쓴다 (분류는 첫째가 주 분류라 차례도 사용자의 것이다).
 * 지식 종류(scope)는 사용자가 정하는 것이라 더하기도 늘 제안으로 둔다 (명세 165)
 */
export function planInfo(head: string, want: Partial<ConceptInfo>, p?: Pick<PendingEdit, 'base' | 'yours' | 'yoursInfo'>): { write: ConceptInfo; held: { field: InfoField; values: string[] }[] } {
  const now = parseInfo(head)!
  // 12/23의 첫 기록은 yours에 정보 조각 글 전체를 적었다: 그 글이 지금과 같으면 모든 칸을 사용자의 것으로 본다
  const base = p && !p.yours?.includes(head.trim()) ? parseInfo(splitInfo(p.base).head) : null
  const write = { ...now }
  const held: { field: InfoField; values: string[] }[] = []
  for (const f of changedFields(now, { ...now, ...want })) {
    const values = want[f]!
    const users = base && !p?.yoursInfo?.includes(f) ? now[f].filter((x) => base[f].includes(x)) : now[f]
    if (f !== 'scope' && users.every((x, i) => values[i] === x)) write[f] = values
    else held.push({ field: f, values })
  }
  return { write, held }
}

/** 확인한 노트 · 잠긴 노트: 바뀌는 칸을 모두 제안으로 둔다 (명세 136 5) */
export const holdInfo = (head: string, want: Partial<ConceptInfo>): ReturnType<typeof planInfo> => {
  const now = parseInfo(head)!
  return { write: now, held: changedFields(now, { ...now, ...want }).map((field) => ({ field, values: want[field]! })) }
}

/** 12/23 전에 적은 개념노트 기록(본문만)에 지금 정보를 채운다: 그때는 에이전트가 정보를 고치지 못했으므로 지금 정보가 기준판이다. 채울 것이 없으면 받은 것 그대로 */
export function withInfoOf<T extends Pick<PendingEdit, 'base' | 'after'>>(p: T, current: string): T {
  if (!isInfo(current) || isInfo(p.base)) return p
  const { head } = splitInfo(current)
  return { ...p, base: head + p.base, ...(p.after !== undefined && { after: head + p.after }) }
}

/**
 * 사용자가 고친 칸을 기준판에 옮긴다. 에이전트도 고친 칸이면 옮기지 못하므로 그 칸을 fields에 남긴다 (되돌리기와 에이전트의 바꾸기를 막는다).
 * had = 앞서 남긴 칸. 칸이 기준판과 같아지면(사용자가 에이전트 고침 전 값으로 돌림) 뺀다. 꼴이 깨진 조각은 broken (조각 글 전체로 막는다)
 */
export function carryInfo(baseHead: string, afterHead: string, curHead: string, had: readonly InfoField[] = []): { base: string; fields: InfoField[]; broken?: true } {
  const base = parseInfo(baseHead), after = parseInfo(afterHead), cur = parseInfo(curHead)
  if (!base || !after || !cur) return { base: baseHead.trim(), fields: [...had], broken: true }
  const fields = new Set(had)
  for (const f of changedFields(after, cur)) {
    if (sameValues(base[f], after[f])) base[f] = cur[f]
    else fields.add(f)
  }
  return { base: infoText(base), fields: INFO_FIELDS.filter((f) => fields.has(f) && !sameValues(base[f], cur[f])) }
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
