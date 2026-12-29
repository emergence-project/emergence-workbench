// 개념노트의 새 글은 읽는 단위(성질 하나, 정의, 예 하나)마다 제안 하나로 (12/28 피드백 「개념노트 성질별 제안 카드」).
// 확인하지 않은 노트에서도 새 글은 파일에 쓰지 않는다. 사용자가 읽고 승인한 단위만 본문에 들어간다.
// 어떤 차례로 승인해도 에이전트가 쓴 차례(seq)대로 놓인다: 하나를 승인하면 같은 자리에 기다리던 다른 단위의 붙일 자리(before)를 옮긴다.
import { conceptParts, isBlankSlot, partName } from '@rw/core'
import { isInfo } from '@rw/core/contract/conceptInfo'
import { diffBlocks, fillBlank, headOf, joinBlocks, placeOf, sectionAt, splitBlocks, type Hunk } from './agentEditsDiff.js'
import type { Suggestion } from './agentSuggest.js'

/** after = 앞 문단(before) 뒤에, before = 뒤 문단(before) 앞에, blank = 빈 본문에 넣는다 */
type Side = NonNullable<Suggestion['add']>['side']
export type NewPart = Pick<Suggestion, 'before' | 'after' | 'section'> & { add: { side: Side; in?: string } }

/** 문단 조각. 빈 줄로 띄운 목록은 맨 앞 항목마다 한 조각이다 (splitBlocks는 목록 전체를 한 조각으로 둔다) */
const piecesOf = (text: string): string[] => splitBlocks(text).flatMap((b) => (/^(?:\d+[.)]|[-*+])\s/.test(b) && !b.includes('```') ? b.split(/(?<=\n[ \t]*\r?\n)(?=(?:\d+[.)]|[-*+])\s)/) : [b]))

const glue = (side: Side, lead: string, text: string) => (side === 'after' ? `${lead}\n\n${text}` : side === 'before' ? `${text}\n\n${lead}` : text)
/** 이 제안이 더하는 글 (붙일 자리의 문단은 뺀다) */
export function partText(s: Pick<Suggestion, 'before' | 'after' | 'add'>, after = s.after): string {
  if (s.add?.side === 'after' && after.startsWith(s.before)) return after.slice(s.before.length).trim()
  if (s.add?.side === 'before' && after.endsWith(s.before)) return after.slice(0, after.length - s.before.length).trim()
  return after.trim()
}

/** 조각 [from, to) 가운데 글에서 한 곳만 가리키는 가장 짧은 앞(뒤) 조각들. 못 찾으면 null */
function leadAt(text: string, all: readonly string[], at: number, side: 'after' | 'before'): { before: string; section?: string } | null {
  for (let n = 1; n <= 4; n++) {
    const from = side === 'after' ? at - n + 1 : at, to = from + n
    if (from < 0 || to > all.length || isInfo(all[from]!)) return null
    const before = joinBlocks(all.slice(from, to)).trim(), section = sectionAt(all.slice(0, from).join(''))
    if (placeOf(text, before, section) >= 0) return { before, ...(section && { section }) }
  }
  return null
}

const inSection = (prefix: string) => { const s = sectionAt(prefix); return s ? { in: s } : {} }

/**
 * 에이전트가 쓰려는 글(next)에서 새 글을 떼어 단위마다 제안으로 돌려준다. applied = 새 글을 뺀 나머지.
 * mixed = 있던 문단의 고침에 붙어 온 새 글 등, 따로 떼지 못해 그 문단의 고침과 함께 제안으로 둘 문단의 글
 */
export function splitNewParts(text: string, next: string, slots?: ReadonlySet<string>): { applied: string; parts: NewPart[]; mixed: string[] } {
  const head = headOf(text), nextHead = headOf(next), body = next.slice(nextHead.length).trim()
  if (!text.slice(head.length).trim()) {
    const parts = conceptParts(piecesOf(body)).map((p): NewPart => ({ before: '', after: joinBlocks(p).trim(), add: { side: 'blank' } }))
    return { applied: nextHead + text.slice(head.length), parts: body ? parts : [], mixed: [] }
  }
  const base = piecesOf(text), cur = piecesOf(next), hunks = diffBlocks(base, cur)
  const runs: Hunk[][] = []
  for (const h of hunks) {
    const run = runs[runs.length - 1], last = run?.[run.length - 1]
    if (last && last.b1 === h.b0 && last.c1 === h.c0 && !isInfo(last.base)) run!.push(h); else runs.push([h])
  }
  const changed = new Set(hunks.flatMap((h) => Array.from({ length: h.b1 - h.b0 }, (_, k) => h.b0 + k)))
  const parts: NewPart[] = [], mixed: string[] = [], out = [...cur]
  for (const run of [...runs].reverse()) {
    const { b0, c0 } = run[0]!, { b1, c1 } = run[run.length - 1]!
    const added = cur.slice(c0, c1).filter((b) => b.trim() && !isBlankSlot(b, slots))
    if (!added.length || isInfo(run[0]!.base)) continue
    // 붙일 자리: 빈 틀의 자리를 건너뛴 바로 앞 문단, 없으면 바로 뒤 문단
    let i = b0 - 1
    while (i >= 0 && isBlankSlot(base[i]!, slots)) i--
    const fresh = base.slice(b0, b1).every((b) => !b.trim() || isBlankSlot(b, slots))
    const after = fresh && i >= 0 && !changed.has(i) ? leadAt(text, base, i, 'after') : null
    const lead = after ?? (fresh && (i < 0 || isInfo(base[i]!)) && b1 < base.length ? leadAt(text, base, b1, 'before') : null)
    if (!lead) {
      // 있던 문단을 고치면서 그 뒤에 이어 쓴 글: 그 문단째 제안으로 둔다
      // 문단을 나누는 법이 조각과 다르므로(목록), 그 글이 든 문단으로 적는다
      for (const h of run) {
        const isNew = h.b0 === h.b1, piece = isNew ? h.current : h.base
        if (isNew || (h.current.startsWith(h.base) && /^[ \t]*\r?\n/.test(h.current.slice(h.base.length)))) mixed.push(...splitBlocks(isNew ? next : text).filter((b) => b.includes(piece)).map((b) => b.trim()))
      }
      continue
    }
    const side = after ? 'after' as const : 'before' as const, prefix = base.slice(0, after ? i + 1 : b1).join('')
    parts.unshift(...conceptParts(added, sectionAt(prefix)).map((p): NewPart => ({ ...lead, after: glue(side, lead.before, joinBlocks(p).trim()), add: { side, ...inSection(prefix) } })))
    out.splice(c0, c1 - c0, ...base.slice(b0, b1))
  }
  if (!parts.length) return { applied: next, parts, mixed }
  // 새 글만 있었으면 본문은 바이트까지 그대로 둔다 (붙은 자리의 빈 줄만 달라지지 않게)
  const keys = (list: readonly string[]) => list.filter((b) => !isInfo(b)).map((b) => b.trim()).join('\0')
  return { applied: keys(out) === keys(base) ? nextHead + text.slice(head.length) : joinBlocks(out), parts, mixed }
}

const sameSpot = (a: Suggestion, b: Suggestion) => a.key === b.key && !!a.add && !!b.add && a.before === b.before && a.add.side === b.add.side

/**
 * 새로 온 단위를 기다리는 제안에 더한다. 같은 대화가 같은 이름의 단위를 다시 보내면 앞의 것을 갈음하고, 그 밖에는 모두 남긴다.
 * revising = 의견을 받아 고치는 중인 제안: 이름이 바뀌어 왔어도 하나뿐이면 그것의 새 글이다. replaced = 글이 달라진 갈음의 수
 */
export function addParts(all: readonly Suggestion[], made: readonly Suggestion[], revising: readonly string[], talk: (was: Suggestion, now: Suggestion) => Partial<Suggestion>): { all: Suggestion[]; replaced: number } {
  const out = [...all], used = new Set<string>()
  let replaced = 0
  const twin = (s: Suggestion) => {
    const free = out.filter((x) => x.add && x.key === s.key && !used.has(x.id)), name = partName(partText(s)), named = (x: Suggestion) => !!name && partName(partText(x)) === name
    const own = free.filter((x) => !!s.chat && x.chat === s.chat)
    return free.find((x) => partText(x) === partText(s)) ?? own.find((x) => x.add?.in === s.add?.in && named(x))
      ?? (made.length === 1 ? own.filter((x) => revising.includes(x.id)).find((_, __, l) => l.length === 1) : undefined)
  }
  for (const s of made) {
    const was = twin(s), seq = was?.add?.seq ?? Math.max(-1, ...out.filter((x) => x.key === s.key).map((x) => x.add?.seq ?? -1)) + 1
    const now: Suggestion = { ...s, add: { ...s.add!, seq }, ...(was && { id: was.id, ...talk(was, s) }) }
    used.add(now.id)
    if (!was) { out.push(now); continue }
    if (partText(was) !== partText(s)) replaced++
    out[out.indexOf(was)] = now
  }
  return { all: out, replaced }
}

/** 같은 자리에 기다리는 단위들은 온 때가 아니라 쓴 차례로 보인다 */
export function inWrittenOrder(list: readonly Suggestion[]): Suggestion[] {
  const out = [...list], seen = new Set<string>()
  list.forEach((s) => {
    if (!s.add || seen.has(s.id)) return
    const at = list.flatMap((x, i) => (sameSpot(x, s) ? [i] : []))
    const sorted = at.map((i) => list[i]!).sort((a, b) => a.add!.seq - b.add!.seq)
    at.forEach((i, k) => { out[i] = sorted[k]!; seen.add(list[i]!.id) })
  })
  return out
}

/** 빈 틀의 자리: 새 글을 바로 뒤에 넣으면 뺀다 */
const SLOTS = /^(?:[ \t]*\r?\n)+(?:\d+[.)]|[-*+]|\*\*(?:Proof|증명)\.?\*\*[ \t]*∎?)[ \t]*(?=\r?\n|$)/
/** 글의 맨 앞에 있는 빈 자리의 길이 (없으면 0) */
function slotAt(rest: string, slots?: ReadonlySet<string>): number {
  const m = SLOTS.exec(rest)
  if (m) return m[0].length
  const lead = /^(?:[ \t]*\r?\n)+/.exec(rest)?.[0].length ?? 0
  const own = lead ? [...slots ?? []].find((s) => rest.startsWith(s, lead) && /^[ \t]*(?:\r?\n|$)/.test(rest.slice(lead + s.length))) : undefined
  return own ? lead + own.length : 0
}

/** 새 글을 붙일 자리에 넣는다. 그 자리가 없으면 null */
export function putPart(text: string, s: Suggestion, slots?: ReadonlySet<string>): string | null {
  if (s.add?.side === 'blank') return fillBlank(text, s.after)
  const at = placeOf(text, s.before, s.section)
  if (at < 0) return null
  let rest = text.slice(at + s.before.length)
  if (s.add?.side === 'after') for (let n = slotAt(rest, slots); n; n = slotAt(rest, slots)) rest = rest.slice(n)
  return text.slice(0, at) + s.after + rest
}

/** 붙일 문단을 사용자나 에이전트가 고쳐 찾을 수 없는 단위는 그 절의 끝에 붙인다. 절도 없으면 그대로 둔다(승인할 때 409) */
export function relocate(all: readonly Suggestion[], key: string, text: string, slots?: ReadonlySet<string>): Suggestion[] {
  let pieces: string[] | undefined
  return all.map((s) => {
    if (s.key !== key || !s.add || s.add.side === 'blank' || placeOf(text, s.before, s.section) >= 0) return s
    pieces ??= piecesOf(text)
    let prefix = '', at = -1
    pieces.forEach((b, i) => { prefix += b; if (!isInfo(b) && !isBlankSlot(b, slots) && b.trim() && sectionAt(prefix) === s.add!.in) at = i })
    const lead = at >= 0 ? leadAt(text, pieces, at, 'after') : null
    return lead ? moved(s, 'after', lead) : s
  })
}

function moved(s: Suggestion, side: 'after' | 'before', lead: { before: string; section?: string }): Suggestion {
  const { section: _, ...rest } = s
  return { ...rest, ...lead, after: glue(side, lead.before, partText(s)), add: { ...s.add!, side } }
}

/**
 * done을 승인해 글이 text가 됐다: 같은 자리에 기다리던 단위의 붙일 자리를 옮긴다. 뒤에 올 것은 방금 넣은 글 뒤로, 앞에 올 것은 그 앞으로.
 * done이 새 글이 아니라 문단의 고침이면, 그 문단에 붙어 있던 단위는 고친 문단 뒤로 간다. after = 실제로 넣은 글
 */
export function followTaken(all: readonly Suggestion[], done: Suggestion, after: string, text: string): Suggestion[] {
  const put = piecesOf(after.trim()), pieces = piecesOf(text), key = (b: string) => b.trim()
  if (!put.length) return [...all]
  /** 넣은 글의 첫 조각이 놓인 자리 */
  const starts = pieces.flatMap((_, i) => (put.every((b, k) => key(pieces[i + k] ?? '') === key(b)) ? [i] : []))
  const start = starts.length === 1 ? starts[0]! : starts.find((i) => sectionAt(pieces.slice(0, i).join('')) === done.section)
  if (start === undefined) return [...all]
  const own = piecesOf(partText(done, after.trim())).length
  const first = done.add?.side === 'after' ? start + put.length - own : start, last = done.add?.side === 'before' ? start + own - 1 : start + put.length - 1
  return all.map((s) => {
    if (s.id === done.id || !s.add || s.key !== done.key || s.before !== done.before) return s
    if (done.add && s.add.side !== done.add.side) return s
    const later = !done.add ? s.add.side === 'after' : s.add.seq > done.add.seq
    if (done.add?.side === 'after' && !later) {
      // 붙일 문단까지 고쳐 승인했으면 고친 문단에 붙인다
      const lead = after.trim().startsWith(done.before) || first < 1 ? null : leadAt(text, pieces, first - 1, 'after')
      return lead ? moved(s, 'after', lead) : s
    }
    if (done.add?.side === 'before' && later) return s
    const lead = later ? leadAt(text, pieces, last, 'after') : leadAt(text, pieces, first, 'before')
    return lead ? moved(s, later ? 'after' : 'before', lead) : s
  })
}
