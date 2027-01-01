/**
 * 세 갈래 병합의 셈 (병합 편집기, MergeView.tsx): 처음 글(base) · 저장본(now) · 내 초안(mine)을 줄로 견주어 토막으로 나눈다.
 * 방식은 diff3이고 고르는 법은 VS Code의 Merge Editor를 따른다: 한쪽만 고친 토막은 저절로 반영하고, 둘이 다르게 고친 토막은 고를 때까지 처음 글을 둔다.
 * 장이 있는 글은 장(Part)끼리 짝지은 뒤 그 안에서만 견준다: 「상태: 아직」처럼 되풀이되는 줄이 다른 장과 짝지어지지 않는다
 */
import { changedFlags } from '@rw/core'

/** same: 아무도 안 고침 · now/mine: 한쪽만 고침 · both: 둘이 똑같이 고침 · clash: 둘이 다르게 고침 */
export type ChunkKind = 'same' | 'now' | 'mine' | 'both' | 'clash'
/** none: 아직 고르지 않음(clash) 또는 제외함(now · mine). base: 처음 글을 두기로 고름. edited: 결과를 직접 고침 */
export type Pick = 'none' | 'base' | 'now' | 'mine' | 'now+mine' | 'mine+now' | 'edited'
export interface Chunk { kind: ChunkKind; base: string[]; now: string[]; mine: string[]; /** 몇 번째 장의 토막인가 */ part: number }

/** 글의 한 부분(장). name으로 저장본과 짝짓고, 내 초안은 was(처음 글의 차례)로 짝짓는다 */
export interface Part { name: string; lines: string[]; was?: number }
export interface Sides { base: Part[]; now: Part[]; mine: Part[] }
/** 짝지은 장. 없는 쪽은 그 장이 없다 (더했거나 뺐다). nowAt = 저장본에서의 차례 */
export interface Section { base?: string[]; now?: string[]; mine?: string[]; nowAt?: number }

export interface SplitRule {
  /** 두 줄이 같은 칸(「상태: …」)인가. 주면 맞닿은 줄의 고침도 칸마다 따로 본다. 없으면(글 · 코드) 맞닿은 고침은 한 토막이다 */
  sameField?(a: string, b: string): boolean
}

const eq = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])
export const linesOf = (text: string): string[] => text.replace(/\r\n?/g, '\n').split('\n')

interface Hunk { from: number; to: number; /** 고친 쪽의 줄 */ a: number; z: number }

/** 바뀐 줄의 표시. 한 번에 견주기에 너무 길면 양쪽에 한 번씩만 있는 줄에서 끊어 나눈다 (patience diff) */
function flagsOf(x: string[], y: string[]): { a: boolean[]; b: boolean[] } {
  const whole = changedFlags(x, y)
  if (whole) return whole
  const once = (xs: string[]) => { const at = new Map<string, number>(); xs.forEach((v, i) => at.set(v, at.has(v) ? -1 : i)); return at }
  const inY = once(y), pairs: { i: number; j: number; prev: number }[] = []
  for (const [line, i] of once(x)) { const j = inY.get(line); if (i >= 0 && j !== undefined && j >= 0) pairs.push({ i, j, prev: -1 }) }
  // 두 글에서 같은 차례로 나오는 가장 긴 줄기
  const tails: number[] = []
  pairs.forEach((p, k) => {
    let lo = 0, hi = tails.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]!]!.j < p.j) lo = mid + 1; else hi = mid }
    p.prev = lo ? tails[lo - 1]! : -1
    tails[lo] = k
  })
  const cuts: { i: number; j: number }[] = []
  for (let k = tails.at(-1) ?? -1; k >= 0; k = pairs[k]!.prev) cuts.unshift(pairs[k]!)
  const a = x.map(() => true), b = y.map(() => true)
  let i = 0, j = 0
  for (const c of [...cuts, { i: x.length, j: y.length }]) {
    const f = changedFlags(x.slice(i, c.i), y.slice(j, c.j))
    if (f) { f.a.forEach((v, k) => { a[i + k] = v }); f.b.forEach((v, k) => { b[j + k] = v }) }
    if (c.i < x.length) { a[c.i] = false; b[c.j] = false }
    i = c.i + 1; j = c.j + 1
  }
  return { a, b }
}

/** 처음 글에서 바뀐 구간 */
export function hunksOf(base: string[], other: string[], rule: SplitRule = {}): Hunk[] {
  let s = 0, e = 0
  while (s < base.length && s < other.length && base[s] === other[s]) s++
  while (e < base.length - s && e < other.length - s && base[base.length - 1 - e] === other[other.length - 1 - e]) e++
  const x = base.slice(s, base.length - e), y = other.slice(s, other.length - e)
  if (!x.length && !y.length) return []
  const f = flagsOf(x, y)
  const out: Hunk[] = []
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && !f.a[i] && !f.b[j]) { i++; j++; continue }
    const h: Hunk = { from: s + i, to: s + i, a: s + j, z: s + j }
    while (i < x.length && f.a[i]) i++
    while (j < y.length && f.b[j]) j++
    h.to = s + i; h.z = s + j
    if (h.to === h.from && h.z === h.a) break // 짝이 맞지 않는 비교 결과 (있을 수 없다)
    const n = h.to - h.from, { sameField } = rule
    if (sameField && n > 1 && n === h.z - h.a && Array.from({ length: n }, (_, k) => sameField(base[h.from + k]!, other[h.a + k]!)).every(Boolean)) {
      for (let k = 0; k < n; k++) out.push({ from: h.from + k, to: h.from + k + 1, a: h.a + k, z: h.a + k + 1 })
    } else out.push(h)
  }
  return out
}

/** 장 하나를 토막으로. 토막을 차례로 이으면 세 글이 그대로 나온다 */
export function chunksOf({ base = [], now, mine }: Section, part = 0, rule: SplitRule = {}): Chunk[] {
  const whole = (kind: ChunkKind): Chunk[] => [{ kind, base, now: now ?? [], mine: mine ?? [], part }]
  // 한쪽이 장을 뺐거나 더했다: 장을 쪼개지 않는다 (뺀 장의 한 줄만 되살아나지 않게)
  if (!now && !mine) return base.length ? whole('both') : []
  if (!now) return whole(!base.length ? 'mine' : eq(mine!, base) ? 'now' : 'clash')
  if (!mine) return whole(!base.length ? 'now' : eq(now, base) ? 'mine' : 'clash')
  const left = hunksOf(base, now, rule), right = hunksOf(base, mine, rule)
  const touch = (h: Hunk, from: number, to: number) => rule.sameField
    ? (h.from < to && from < h.to) || (h.from === from && h.to === to)
    : h.from <= to && from <= h.to
  const out: Chunk[] = []
  let at = 0, l = 0, r = 0, ln = 0, rn = 0 // 처음 글 · 저장본 · 초안에서 다음에 볼 줄
  while (l < left.length || r < right.length) {
    const a = left[l], b = right[r]
    // 같은 자리면 줄을 더하기만 한 쪽부터
    const first = !b || (a && (a.from < b.from || (a.from === b.from && a.to <= b.to))) ? a! : b
    let { from, to } = first
    const ls: Hunk[] = [], rs: Hunk[] = []
    for (let more = true; more;) {
      more = false
      for (const [hunks, mineSide] of [[left, false], [right, true]] as const) {
        const h = hunks[mineSide ? r : l]
        if (!h || (h !== first && !touch(h, from, to))) continue
        if (mineSide) { rs.push(h); r++ } else { ls.push(h); l++ }
        from = Math.min(from, h.from); to = Math.max(to, h.to); more = true
      }
    }
    if (from > at) { out.push({ kind: 'same', base: base.slice(at, from), now: now.slice(ln, ln + from - at), mine: mine.slice(rn, rn + from - at), part }); ln += from - at; rn += from - at }
    const grow = (hs: Hunk[]) => hs.reduce((n, h) => n + (h.z - h.a) - (h.to - h.from), to - from)
    const n = now.slice(ln, ln + grow(ls)), m = mine.slice(rn, rn + grow(rs)), b0 = base.slice(from, to)
    ln += n.length; rn += m.length; at = to
    out.push({ kind: !rs.length ? 'now' : !ls.length ? 'mine' : eq(n, m) ? 'both' : eq(n, b0) ? 'mine' : eq(m, b0) ? 'now' : 'clash', base: b0, now: n, mine: m, part })
  }
  if (at < base.length) out.push({ kind: 'same', base: base.slice(at), now: now.slice(ln), mine: mine.slice(rn), part })
  return out
}

/**
 * 장끼리 짝짓는다. 나만 순서를 바꿨으면(또는 둘 다) 내 순서, 아니면 저장본의 순서다 (mergeEdit.ts mergeRows와 같은 약속).
 * 한쪽에만 있는 장은 그쪽에서 바로 앞이던 장의 뒤에 둔다. moved = 두 글의 장 순서가 달라 한쪽을 맞춰 놓았다
 */
export function sectionsOf({ base, now, mine }: Sides): { sections: Section[]; moved: boolean } {
  const free = now.map((_, i) => i)
  const nowOf = base.map((b) => { const k = free.findIndex((i) => now[i]!.name === b.name); return k < 0 ? undefined : free.splice(k, 1)[0] })
  // 제목만 바뀐 장: 나머지 글이 똑같은 짝이 양쪽에 하나뿐일 때만 같은 장으로 본다. 확실하지 않으면 지우고 더한 것으로 둔다
  const rest = (p: Part) => p.lines.slice(1).join('\n')
  base.forEach((b, i) => {
    if (nowOf[i] !== undefined || base.filter((x, k) => nowOf[k] === undefined && rest(x) === rest(b)).length !== 1) return
    const same = free.filter((n) => rest(now[n]!) === rest(b))
    if (same.length === 1) nowOf[i] = free.splice(free.indexOf(same[0]!), 1)[0]
  })
  type Id = string
  const sec = new Map<Id, Section>()
  base.forEach((b, i) => sec.set(`b${i}`, { base: b.lines }))
  const nowIds = now.map((p, i): Id => { const b = nowOf.indexOf(i), id = b < 0 ? `n${i}` : `b${b}`; sec.set(id, { ...sec.get(id), now: p.lines, nowAt: i }); return id })
  // 두 쪽이 같은 이름으로 더한 장은 한 장으로 견준다
  const added = (name: string, i: number): Id => { const k = free.findIndex((n) => now[n]!.name === name); return k < 0 ? `m${i}` : `n${free.splice(k, 1)[0]}` }
  const mineIds = mine.map((p, i): Id => { const id = p.was === undefined ? added(p.name, i) : `b${p.was}`; sec.set(id, { ...sec.get(id), mine: p.lines }); return id })
  const baseIds = base.map((_, i) => `b${i}`)
  const rising = (ids: Id[]) => { const at = ids.map((x) => baseIds.indexOf(x)).filter((x) => x >= 0); return at.every((x, i) => !i || at[i - 1]! < x) }
  const order = rising(mineIds) ? [...nowIds] : [...mineIds]
  for (const ids of [nowIds, mineIds, baseIds]) ids.forEach((id, i) => {
    if (order.includes(id)) return
    let after = -1
    for (let k = i - 1; k >= 0 && after < 0; k--) after = order.indexOf(ids[k]!)
    order.splice(after + 1, 0, id)
  })
  const inOrder = (ids: Id[]) => { const at = ids.map((x) => order.indexOf(x)); return at.every((x, i) => !i || at[i - 1]! < x) }
  return { sections: order.map((id) => sec.get(id)!), moved: !inOrder(nowIds) || !inOrder(mineIds) }
}

export const isChange = (c: Chunk) => c.kind !== 'same'
/** 처음 고른 것: 한쪽만 고친 토막은 그쪽, 둘이 다르게 고친 토막은 고르지 않음 */
export const firstPick = (c: Chunk): Pick => (c.kind === 'clash' ? 'none' : c.kind === 'same' ? 'base' : c.kind === 'both' ? 'now' : c.kind)
export const isOpen = (c: Chunk, pick: Pick) => c.kind === 'clash' && pick === 'none'

export function pickLines(c: Chunk, pick: Pick): string[] {
  switch (pick) {
    case 'now': return c.now
    case 'mine': return c.mine
    case 'now+mine': return [...c.now, ...c.mine]
    case 'mine+now': return [...c.mine, ...c.now]
    default: return c.base
  }
}

export const hasSide = (pick: Pick, side: 'now' | 'mine') => pick.split('+').includes(side)
/** 한쪽의 체크를 누른 뒤의 고름. 둘 다 넣을 수 없으면 하나만 남는다 */
export function toggle(c: Chunk, pick: Pick, side: 'now' | 'mine', both: boolean): Pick {
  const other = side === 'now' ? 'mine' : 'now'
  if (hasSide(pick, side)) return hasSide(pick, other) ? other : 'none'
  if (c.kind === 'clash' && both && hasSide(pick, other)) return side === 'now' ? 'mine+now' : 'now+mine'
  return side
}

// ---------- 결과 글의 자리 ----------

/** 토막마다 결과에서 시작하는 줄(0부터)과 고름. 토막은 빈틈없이 이어지므로 끝은 다음 토막의 시작이다 */
export interface Mark { at: number; pick: Pick }

export function compose(chunks: Chunk[], picks: Pick[]): { lines: string[]; marks: Mark[] } {
  const lines: string[] = []
  const marks = chunks.map((c, i): Mark => { const pick = picks[i] ?? firstPick(c), at = lines.length; lines.push(...pickLines(c, pick)); return { at, pick } })
  return { lines, marks }
}

/** 처음 글 · 새 저장본 · 고르던 결과를 다시 견준다: 이미 고른 것과 직접 고친 것은 내 쪽으로, 고르지 않은 충돌은 그대로 충돌로 남는다 */
export function rebase(chunks: Chunk[], marks: Mark[], result: string[], sections: Section[], names: string[], next: Part[]): Sides {
  const kept = sections.map((s, part) => {
    const was: string[] = [], mine: string[] = []
    let open = false
    chunks.forEach((c, i) => {
      if (c.part !== part) return
      const skip = isOpen(c, marks[i]!.pick)
      open ||= skip
      was.push(...(skip ? c.base : c.now))
      mine.push(...(skip ? c.mine : result.slice(marks[i]!.at, marks[i + 1]?.at ?? result.length)))
    })
    return {
      name: names[part] ?? '', at: s.nowAt, was, mine,
      // 저장본에서 빠진 장은 기준에도 없다. 고르지 않은 채면 처음 글이 기준으로 남아 다시 충돌이 된다
      inBase: s.now !== undefined || (open && s.base !== undefined), inMine: mine.length > 0 && (!open || s.mine !== undefined),
    }
  })
  // 기준은 저장본의 순서로 둔다: 내가 바꾼 장 순서가 내 고침으로 남는다
  const based = kept.filter((k) => k.inBase).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))
  return {
    base: based.map((k) => ({ name: k.name, lines: k.was })), now: next,
    mine: kept.filter((k) => k.inMine).map((k) => { const was = based.indexOf(k); return { name: k.name, lines: k.mine, ...(was >= 0 && { was }) } }),
  }
}
