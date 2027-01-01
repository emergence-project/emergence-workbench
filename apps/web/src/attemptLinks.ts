import type { Attempt } from '@rw/core/contract/taskAttempts'

/**
 * 연구 흐름의 계산 (명세 180): 시도 기록에서 정해진 규칙으로 화면을 만든다. 같은 기록 · 같은 고름이면 늘 같다.
 * 기록에 없는 관계는 만들지 않는다: 근거는 `uses`에 적힌 것뿐이다
 */
export type FlowStep = Pick<Attempt, 'id' | 'title' | 'method' | 'uses'>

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

/** 이 시도를 근거로 쓴 것 */
export const usedBy = (steps: readonly FlowStep[], id: string) => steps.filter((s) => s.uses.includes(id)).map((s) => s.id)

/** 이보다 좁으면 다섯 칸을 세로로 쌓는다 */
export const FLOW_NARROW = 760

/** 고른 시도에서 떨어진 단계: -2 근거의 근거 · -1 쓴 근거 · 0 고른 시도 · 1 다음으로 · 2 그다음. 더 먼 것은 없다. 두 길로 이어지면 가까운 쪽이다 */
export type Far = -2 | -1 | 0 | 1 | 2
export function stepsAway(steps: readonly FlowStep[], sel: string): Map<string, Far> {
  const byId = new Map(steps.map((s) => [s.id, s])), out = new Map<string, Far>([[sel, 0]])
  const go = (ids: string[], next: (id: string) => string[], far: Far) => ids.flatMap(next).filter((id) => {
    if (out.has(id) || !byId.has(id)) return false
    out.set(id, far)
    return true
  })
  const uses = (id: string) => byId.get(id)?.uses ?? [], led = (id: string) => usedBy(steps, id)
  const before = go([sel], uses, -1), after = go([sel], led, 1)
  go(before, uses, -2)
  go(after, led, 2)
  return out
}

/** 선으로 잇는 관계는 바로 옆 칸 사이뿐이다. 나머지 적힌 근거는 카드에 글로 적는다 */
export const drawn = (away: ReadonlyMap<string, Far>, from: string, to: string) => away.has(from) && away.has(to) && away.get(to)! - away.get(from)! === 1

/** 점 지도에서 시도의 가로 자리(%) */
export const dotAt = (i: number, n: number) => n < 2 ? 50 : 2 + 96 * i / (n - 1)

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
