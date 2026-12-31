/**
 * 고치는 동안 다른 곳(에이전트 · 다른 창 · 다른 컴퓨터)에서 바뀐 것과 내 고침을 합친다.
 * 창이 연 때의 값(opened)을 쥐고 저장할 때 지금 값(now)과 견준다: 나만 고쳤으면 내 것, 다른 곳만 고쳤으면 그쪽 것.
 * 둘 다 다르게 고친 칸은 조용히 고르지 않고 clash에 담는다. 지금 파일의 해시만 붙여 보내면 다른 곳의 고침이 말없이 사라진다.
 */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** 칸 하나. clash가 있으면 둘 다 고친 것이다 (value는 내 것) */
export function merge3<T>(opened: T, mine: T, now: T): { value: T; clash: boolean } {
  if (same(mine, opened) || same(mine, now)) return { value: now, clash: false }
  return { value: mine, clash: !same(now, opened) }
}

/** 칸 여럿. changed = 지금과 다른, 보낼 칸만 */
export function mergeFields<T extends object>(opened: T, mine: T, now: T): { value: T; changed: Partial<T>; clash: (keyof T)[] } {
  const value: T = { ...now }, changed: Partial<T> = {}, clash: (keyof T)[] = []
  for (const k of new Set<keyof T>([...keysOf(opened), ...keysOf(mine), ...keysOf(now)])) {
    const m = merge3(opened[k], mine[k], now[k])
    value[k] = m.value
    if (m.clash) clash.push(k)
    if (!same(m.value, now[k])) changed[k] = m.value
  }
  return { value, changed, clash }
}
const keysOf = <T extends object>(o: T): (keyof T)[] => Object.keys(o).filter((k): k is Extract<keyof T, string> => k in o)

/**
 * 순서가 있는 줄 여럿. was = 내 줄이 opened의 몇 번째였나 (없으면 내가 더한 줄). 지금 줄과는 name으로 짝짓는다.
 * 다른 곳에서 더한 줄은 그 앞 줄의 뒤에 넣는다. 나만 순서를 바꿨으면 내 순서, 아니면 지금 순서다. at = 지금 목록에서의 차례
 */
export function mergeRows<T extends object>(opened: T[], mine: { was?: number; row: T }[], now: T[], name: (x: T) => string): { rows: { row: T; at?: number }[]; clash: string[] } {
  const free = now.map((_, i) => i), clash: string[] = []
  const nowOf = opened.map((o) => { const k = free.findIndex((i) => name(now[i]!) === name(o)); return k < 0 ? undefined : free.splice(k, 1)[0] })
  const kept = mine.flatMap((m) => (m.was === undefined ? [] : [m.was]))
  // 내가 뺀 줄을 다른 곳에서 고쳤다
  opened.forEach((o, i) => { const at = nowOf[i]; if (!kept.includes(i) && at !== undefined && !same(now[at], o)) clash.push(name(o)) })
  const rows = mine.flatMap(({ was, row }): { row: T; at?: number }[] => {
    if (was === undefined) return [{ row }]
    const at = nowOf[was], from = opened[was]!
    if (at === undefined) { // 다른 곳에서 뺐거나 이름을 바꿨다
      if (same(row, from)) return []
      clash.push(name(row))
      return [{ row }]
    }
    const m = mergeFields(from, row, now[at]!)
    if (m.clash.length) clash.push(name(row))
    return [{ row: m.value, at }]
  })
  const rising = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1]! < x)
  if (rising(kept)) { // 나는 순서를 바꾸지 않았다: 지금 순서로
    const spots = rows.flatMap((r, i) => (r.at === undefined ? [] : [i])), sorted = spots.map((i) => rows[i]!).sort((a, b) => a.at! - b.at!)
    spots.forEach((i, k) => { rows[i] = sorted[k]! })
  }
  for (const at of free) { // 다른 곳에서 더한 줄
    let after = -1
    for (let p = at - 1; p >= 0 && after < 0; p--) after = rows.findIndex((r) => r.at === p)
    rows.splice(after + 1, 0, { row: now[at]!, at })
  }
  return { rows, clash: [...new Set(clash)] }
}
