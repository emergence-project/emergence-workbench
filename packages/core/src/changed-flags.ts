/** 두 열의 바뀐 자리 (가장 긴 공통 부분열 밖). 너무 길면 null */
export function changedFlags(a: string[], b: string[]): { a: boolean[]; b: boolean[] } | null {
  const n = a.length, m = b.length
  if (n * m > 4_000_000) return null
  const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!)
  const fa = new Array<boolean>(n).fill(true), fb = new Array<boolean>(m).fill(true)
  let i = 0, j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { fa[i] = false; fb[j] = false; i++; j++ }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++
    else j++
  }
  return { a: fa, b: fb }
}

/** 바뀐 글자 수: 지운 글자 + 더한 글자. 바뀐 구간이 너무 길어 셀 수 없으면 Infinity */
export function changedChars(before: string, after: string): number {
  const a = [...before], b = [...after]
  let s = 0
  while (s < a.length && s < b.length && a[s] === b[s]) s++
  let e = 0
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  const f = changedFlags(a.slice(s, a.length - e), b.slice(s, b.length - e))
  return f ? [...f.a, ...f.b].filter(Boolean).length : Infinity
}
