import type { Attempt } from '@rw/core/contract/taskAttempts'

/**
 * 연구 흐름의 계산 (명세 180): 시도 기록에서 정해진 규칙으로 그림을 만든다. 같은 기록 · 같은 고름 · 같은 폭이면 그림이 늘 같다.
 * 가로는 시작한 차례, 줄은 방법. 선은 시도의 오른쪽에서 나가 왼쪽으로 들어온다. 바로 다음 시도로 가는 선은 곧게, 건너뛰는 선만 줄의 위나 아래로 돌아간다.
 * 기록에 없는 관계는 만들지 않는다: 근거 선은 `uses`에 적힌 것뿐이다
 */
export type FlowStep = Pick<Attempt, 'id' | 'title' | 'method' | 'uses'> & { outcome?: string | undefined }

/** 이어진 같은 방법의 묶음 */
export interface FlowRun { method: string; from: number; to: number; /** 앞에 쓰다 떠났던 방법으로 돌아왔다 */ back: boolean }
export function flowRuns(steps: readonly FlowStep[]): FlowRun[] {
  const out: FlowRun[] = [], seen = new Set<string>()
  steps.forEach((s, i) => {
    const last = out.at(-1)
    if (last?.method === s.method) { last.to = i; return }
    out.push({ method: s.method, from: i, to: i, back: seen.has(s.method) })
    seen.add(s.method)
  })
  return out
}

/** 쓴 근거와, 이 시도를 근거로 쓴 것 */
export const usedBy = (steps: readonly FlowStep[], id: string) => steps.filter((s) => s.uses.includes(id)).map((s) => s.id)

/** 폰 모양으로 바뀌는 폭 */
export const FLOW_NARROW = 620

/** 그림에 이름으로 보일 시도. 다 들어가지 않으면 고른 것과 그 근거, 마지막, 되돌아온 곳, 처음, 많이 쓰인 것의 차례로 남기고 나머지는 묶는다 */
export function shownSteps(steps: readonly FlowStep[], sel: string, width: number, less = 0): Set<number> {
  const cap = Math.max(4, (width < FLOW_NARROW ? 8 : Math.floor((width - 110) / 112)) - less)
  if (steps.length <= cap && !less) return new Set(steps.keys())
  const at = new Map(steps.map((s, i) => [s.id, i])), runs = flowRuns(steps), uses = new Map<string, number>()
  for (const s of steps) for (const u of s.uses) uses.set(u, (uses.get(u) ?? 0) + 1)
  const mine = steps[at.get(sel) ?? -1]
  const ids = [sel, ...(mine?.uses ?? []), ...usedBy(steps, sel)].flatMap((id) => at.get(id) ?? [])
  const often = [...uses].sort((a, b) => b[1] - a[1] || (at.get(a[0]) ?? 0) - (at.get(b[0]) ?? 0)).flatMap(([id]) => at.get(id) ?? [])
  const out = new Set<number>()
  for (const i of [...ids, steps.length - 1, ...runs.filter((r) => r.back).map((r) => r.from), 0, ...often, ...runs.map((r) => r.from)]) if (out.size < cap) out.add(i)
  // 하나만 묶으면 자리를 아끼지 못한다: 둘까지는 이름으로 보인다
  let spare = less ? 0 : 2
  for (const r of runs) for (let i = r.from; i <= r.to && spare; i++) if (!out.has(i) && (i === r.from || out.has(i - 1)) && (i === r.to || out.has(i + 1))) { out.add(i); spare-- }
  return out
}

interface Item { i: number; run: number; lane: number; /** 묶음이면 끝 자리 */ to?: number }
function items(steps: readonly FlowStep[], shown: Set<number>, lanes: string[]): Item[] {
  const out: Item[] = []
  flowRuns(steps).forEach((r, run) => {
    const lane = lanes.indexOf(r.method)
    let from = r.from
    const fold = (to: number) => { if (to >= from) out.push({ i: from, to, run, lane }) }
    for (let i = r.from; i <= r.to; i++) if (shown.has(i)) { fold(i - 1); out.push({ i, run, lane }); from = i + 1 }
    fold(r.to)
  })
  return out
}

export interface FlowBox { x: number; y: number; w: number; h: number; run: number; /** 시도의 자리 */ i: number; /** 묶음이면 끝 자리 */ to?: number }
export interface FlowLine { from: string; to: string; d: string }
export interface FlowPicture { narrow: boolean; w: number; h: number; laneW: number; lanes: { name: string; y: number; back?: boolean }[]; boxes: FlowBox[]; time: string[]; lines: FlowLine[] }

/** 12px 글의 대략 폭. 재지 않고 세어 어느 컴퓨터에서도 같은 그림이 된다 */
const textW = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 12 : 6.9), 0)
/** 두 줄로 접은 이름의 폭 */
const halfW = (s: string) => { const a = s.split(' '); return Math.min(...a.map((_, i) => Math.max(textW(a.slice(0, i + 1).join(' ')), textW(a.slice(i + 1).join(' '))))) }

type Point = [number, number]
/** 꺾이는 곳을 둥글게 */
export function roundPath(points: Point[]): string {
  const p = points.filter((a, i) => !i || a[0] !== points[i - 1]![0] || a[1] !== points[i - 1]![1])
  let d = `M${p[0]}`
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1]!, b = p[i]!, c = p[i + 1]!, la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(7, la / 2, lc / 2)
    d += `L${b[0] + (a[0] - b[0]) / la * r} ${b[1] + (a[1] - b[1]) / la * r}Q${b} ${b[0] + (c[0] - b[0]) / lc * r} ${b[1] + (c[1] - b[1]) / lc * r}`
  }
  return `${d}L${p.at(-1)}`
}

/** 건너뛰는 선의 길 하나. 같은 시도로 들어가는 선은 한 길로 모은다 */
interface Way { rels: [number, number][]; flip: boolean; down: boolean; level: number; at: number[] }
/** 엇갈리는 길은 줄의 위와 아래로, 겹치는 길은 한 칸씩 밖으로 나눈다. 돌려주는 것은 위와 아래에 쓴 칸 수 */
function route(ways: Way[], into: (i: number) => number, out: (i: number) => number): [number, number] {
  const all = ways.map((g) => { g.at = [...new Set(g.rels.flatMap(([a, b]) => [out(a), into(b)]))].sort((a, b) => a - b); return { g, lo: g.at[0]!, hi: g.at.at(-1)! } }).sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo))
  let best: { cost: number; mask: number; levels: number[] } | undefined
  for (let m = 0; m < 1 << Math.min(all.length, 8); m++) {
    if (all.some(({ g }, i) => m >> i & 1 && !g.flip)) continue
    const levels: number[] = []
    let cost = 0
    all.forEach((a, i) => {
      let level = 0
      all.slice(0, i).forEach((b, j) => {
        if ((m >> i & 1) !== (m >> j & 1) || b.lo >= a.hi + 6 || a.lo >= b.hi + 6) return
        level = Math.max(level, levels[j]! + 1)
        cost += 10 * a.g.at.filter((p) => p > b.lo && p < b.hi).length
      })
      levels.push(level)
      cost += level + (m >> i & 1 ? 1.5 : 0)
    })
    if (!best || cost < best.cost) best = { cost, mask: m, levels }
  }
  all.forEach(({ g }, i) => { g.down = !!(best!.mask >> i & 1); g.level = best!.levels[i]! })
  const used = (down: boolean) => Math.max(0, ...ways.filter((g) => g.down === down).map((g) => g.level + 1))
  return [used(false), used(true)]
}

/** 번호 한 줄과 이름 두 줄 */
const NODE_H = 58, STEP = 17
/** 그림 하나 */
export function drawFlow(steps: readonly FlowStep[], sel: string, width: number): FlowPicture {
  const lanes = [...new Set(steps.map((s) => s.method))], runs = flowRuns(steps)
  let its = items(steps, shownSteps(steps, sel, width), lanes)
  // 묶음까지 놓으면 폭을 넘을 때는 이름으로 보이는 것을 하나씩 줄인다 (넷까지)
  const least = (list: Item[]) => 122 + list.reduce((n, q) => n + (q.to === undefined ? 76 : 44) + 21, 0)
  for (let less = 1; width >= FLOW_NARROW && least(its) > width && less < 12; less++) its = items(steps, shownSteps(steps, sel, width, less), lanes)
  const pos = new Map(its.flatMap((q, n) => (q.to === undefined ? [[q.i, n] as const] : []))), at = new Map(steps.map((s, i) => [s.id, i]))
  const rels = steps.flatMap((s, b) => s.uses.flatMap((u): [number, number][] => { const a = at.get(u); return a !== undefined && a < b && pos.has(a) && pos.has(b) ? [[a, b]] : [] }))
  const next = ([a, b]: [number, number]) => pos.get(b) === pos.get(a)! + 1
  const near = rels.filter(next), far = rels.filter((r) => !next(r))
  const bundle = (laneOf: (i: number) => number): Way[] => {
    const into = new Map<number, [number, number][]>()
    for (const r of far) into.set(r[1], [...(into.get(r[1]) ?? []), r])
    const ways: Way[] = [], single = new Map<string, Way>()
    for (const list of into.values()) {
      const key = list.length === 1 ? `${list[0]![0]}/${laneOf(list[0]![1])}` : '', same = single.get(key)
      if (key && same) { same.rels.push(list[0]!); continue }
      const way: Way = { rels: list, flip: list.every(([a]) => laneOf(a) === laneOf(list[0]![1])), down: false, level: 0, at: [] }
      if (key) single.set(key, way)
      ways.push(way)
    }
    return ways
  }
  const line = ([a, b]: [number, number], p: Point[]): FlowLine => ({ from: steps[a]!.id, to: steps[b]!.id, d: roundPath(p) })
  const time: string[] = [], lines: FlowLine[] = []

  if (width < FLOW_NARROW) {
    let y = 4, lane = -1
    const heads: FlowPicture['lanes'] = [], boxes: FlowBox[] = []
    for (const q of its) {
      if (q.lane !== lane) { heads.push({ name: lanes[q.lane]!, y: y - 6, back: runs[q.run]!.back }); y += 24; lane = q.lane }
      const h = q.to === undefined ? 50 : 44
      boxes.push({ x: 0, y, w: 0, h, run: q.run, i: q.i, ...(q.to !== undefined && { to: q.to }) })
      y += h + 16
    }
    y -= 10
    const box = (i: number) => boxes[pos.get(i)!]!, into = (i: number) => box(i).y + 15, out = (i: number) => box(i).y + box(i).h - 15
    const ways = bundle(() => 0), [a, b] = route(ways, into, out), L = a ? a * 9 + 14 : 2, R = b ? b * 9 + 14 : 2
    for (const q of boxes) { q.x = L; q.w = width - L - R }
    boxes.forEach((q, n) => { const p = boxes[n - 1]; if (p) time.push(`M${L + 20} ${p.y + p.h}V${q.y}`) })
    for (const r of near) lines.push({ from: steps[r[0]]!.id, to: steps[r[1]]!.id, d: `M${L + 20} ${box(r[0]).y + box(r[0]).h}V${box(r[1]).y - 1}` })
    for (const g of ways) for (const r of g.rels) {
      const e = g.down ? width - R : L, d = g.down ? 1 : -1, k = e + d * (13 + g.level * 9)
      lines.push(line(r, [[e + d, out(r[0])], [k, out(r[0])], [k, into(r[1])], [e + d * 2, into(r[1])]]))
    }
    return { narrow: true, w: width, h: y, laneW: L + 34, lanes: heads, boxes, time, lines }
  }

  const nodes = its.filter((q) => q.to === undefined), fit = (q: Item) => Math.min(150, Math.max(84, Math.ceil(halfW(steps[q.i]!.title)) + 20))
  const foldW = (q: Item) => Math.max(40, Math.ceil(textW(`${q.to! - q.i + 1}건`)) + 12), sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  // 자리가 넉넉할 때만 칸 사이를 넓게
  const big = width > 1000 && 170 + 30 * its.length + sum(nodes.map(fit)) + sum(its.filter((q) => q.to !== undefined).map(foldW)) <= width
  const outs = new Set(far.map((r) => pos.get(r[0])!)), ins = new Set(far.map((r) => pos.get(r[1])!)), direct = new Set(near.map((r) => pos.get(r[1])!))
  const laneW = Math.ceil(Math.min(big ? 150 : 110, Math.max(...lanes.map(big ? textW : halfW)))) + (big ? 20 : 12)
  // 칸 사이는 그 자리를 지나는 선만큼만 벌린다
  const gaps = its.map((_, n) => !n ? 0 : big ? 30 : outs.has(n - 1) ? ins.has(n) || direct.has(n) ? 24 : 14 : ins.has(n) || direct.has(n) ? 18 : 10)
  const room = width - laneW - sum(its.filter((q) => q.to !== undefined).map(foldW)) - sum(gaps) - 2
  const need = nodes.map(fit), even = Math.floor(room / nodes.length), own = even < Math.max(...need)
  const more = own ? Math.max(0, Math.floor((room - sum(need)) / nodes.length)) : 0
  const nodeW = (q: Item) => own ? room < sum(need) ? Math.max(76, Math.floor(fit(q) * room / sum(need))) : fit(q) + more : Math.min(150, even)
  const spread = its.length < 2 ? 0 : Math.max(0, Math.min(14, (room - sum(nodes.map(nodeW))) / (its.length - 1)))
  let x = laneW
  const boxes = its.map((q, n): FlowBox => { if (n) x += gaps[n]! + spread; const w = q.to === undefined ? nodeW(q) : foldW(q), b = { x, y: 0, w, h: q.to === undefined ? NODE_H : 28, run: q.run, i: q.i, ...(q.to !== undefined && { to: q.to }) }; x += w; return b })
  const box = (i: number) => boxes[pos.get(i)!]!, laneOf = (i: number) => lanes.indexOf(steps[i]!.method)
  const into = (i: number) => box(i).x - (big ? 15 : 9), out = (i: number) => box(i).x + box(i).w + (big ? 9 : 5)
  const ways = bundle(laneOf), used = lanes.map((_, l): [number, number] => { const mine = ways.filter((g) => laneOf(g.rels[0]![1]) === l); return mine.length ? route(mine, into, out) : [0, 0] })
  let y = 6
  const tops = used.map(([up, down]) => { const top = y + (up ? up * STEP + 8 : 6); y = top + NODE_H + (down ? down * STEP + 8 : 0) + 12; return top })
  its.forEach((q, n) => { boxes[n]!.y = tops[q.lane]! + (q.to === undefined ? 0 : (NODE_H - 28) / 2) })
  const mid = (i: number) => tops[laneOf(i)]! + NODE_H / 2
  its.forEach((q, n) => {
    const p = its[n - 1]
    if (!p) return
    const a = boxes[n - 1]!.x + boxes[n - 1]!.w, b = boxes[n]!.x, m = q.to === undefined && (ins.has(n) || direct.has(n)) ? into(q.i) : (a + b) / 2, ya = tops[p.lane]! + NODE_H / 2, yb = tops[q.lane]! + NODE_H / 2
    time.push(roundPath([[a, ya], [m, ya], [m, yb], [b, yb]]))
  })
  for (const r of near) { const a = box(r[0]), b = box(r[1]), m = into(r[1]); lines.push(line(r, a.y === b.y ? [[a.x + a.w, mid(r[0])], [b.x - 1, mid(r[1])]] : [[a.x + a.w, mid(r[0])], [m, mid(r[0])], [m, mid(r[1])], [b.x - 1, mid(r[1])]])) }
  for (const g of ways) {
    const top = tops[laneOf(g.rels[0]![1])]!, k = g.down ? top + NODE_H + 13 + g.level * STEP : top - 13 - g.level * STEP
    for (const r of g.rels) { const a = box(r[0]), b = box(r[1]), ax = out(r[0]), bx = into(r[1]); lines.push(line(r, [[a.x + a.w, mid(r[0])], [ax, mid(r[0])], [ax, k], [bx, k], [bx, mid(r[1])], [b.x - 1, mid(r[1])]])) }
  }
  return { narrow: false, w: Math.max(width, Math.ceil(x) + 2), h: y, laneW, lanes: lanes.map((name, l) => ({ name, y: tops[l]! })), boxes, time, lines }
}
