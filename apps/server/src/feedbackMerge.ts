import YAML from 'yaml'
import { mergeJournalText } from '@rw/core'

/**
 * 두 컴퓨터가 같은 피드백 파일을 따로 고쳤을 때의 세 갈래 합치기 (10/22 "두 맥 동기화와 충돌 대비").
 * 줄 단위 합치기(git merge-file · git merge)는 같은 날짜 파일 끝에 양쪽이 덧붙인 항목을 부딪힘으로 보고 멈춘다.
 * - 날짜 파일(YYYY-MM-DD.md): "## 시각 · 유형 · 부위" 항목 단위 (일지와 같은 규칙, mergeJournalText)
 * - reviews.yaml · status.yaml · handoff.yaml · about.yaml(소개 절 확인): 맨 위 키(피드백 항목) 단위, 같은 키를 양쪽이 고쳤으면 칸 단위.
 *   목록 칸(comments · replies · revised)은 양쪽이 더한 것을 모두 둔다. 같은 칸을 서로 다르게 고쳤으면 null(사람이 합친다).
 *   handoff.yaml은 같은 항목을 양쪽이 맡았으면 먼저 맡은 쪽(at이 이른 쪽)을 둔다.
 *   reviews.yaml은 같은 항목의 승인·반려를 양쪽이 다르게 적었으면 둘 다 남긴다: 나중 것이 최신, 다른 것은 history로 (11/23 "git pull로 합친 뒤 다시 눌러 주세요"에서 멈췄다).
 * 합칠 수 없는 파일이면 undefined (부르는 쪽이 git의 줄 단위 합치기를 쓴다)
 */
export type TextMerge = (base: string, ours: string, theirs: string) => string | null

export function feedbackMergeFor(file: string): TextMerge | undefined {
  const name = file.split('/').pop() ?? ''
  if (/^\d{4}-\d{2}-\d{2}\.md$/.test(name)) return mergeJournalText
  if (name === 'handoff.yaml') return (b, o, th) => mergeYamlMap(b, o, th, earlierClaim)
  if (name === 'reviews.yaml') return (b, o, th) => mergeYamlMap(b, o, th, keepBothVerdicts)
  if (name === 'status.yaml' || name === 'about.yaml') return (b, o, th) => mergeYamlMap(b, o, th)
  return undefined
}

const CONFLICT = Symbol('conflict')
type Merged = unknown | typeof CONFLICT

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** 견줄 때 쓰는 글: 칸의 차례만 다른 값은 같은 글이 된다 (목록의 차례는 뜻이 있어 그대로) */
const keyOf = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (isMap(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
const same = (a: unknown, b: unknown) => keyOf(a) === keyOf(b)
/**
 * 적은 때의 차례 (뒤가 나중이면 음수). 시간대가 적힌 값끼리는 실제 때로 견준다. 읽지 못하는 때는 읽히는 것보다 앞, 둘 다 못 읽으면 글자 차례.
 * 앱이 적는 at · edited에는 시간대가 없다(분 단위 지역 시각): 그 값끼리는 글자 그대로 견주는 것과 같아, 시간대가 다른 두 컴퓨터의 앞뒤는 가리지 못한다
 */
function byTime(a: string, b: string): number {
  const [x, y] = [Date.parse(a), Date.parse(b)]
  if (Number.isNaN(x) && Number.isNaN(y)) return a < b ? -1 : a > b ? 1 : 0
  return Number.isNaN(x) ? -1 : Number.isNaN(y) ? 1 : x - y
}

function merge3(b: unknown, o: unknown, th: unknown): Merged {
  if (same(o, th)) return o
  if (same(b, o)) return th
  if (same(b, th)) return o
  if (Array.isArray(o) && Array.isArray(th) && (b === undefined || Array.isArray(b))) {
    const base = new Set((b as unknown[] | undefined ?? []).map(keyOf))
    const mine = new Set(o.map(keyOf))
    const theirs = new Set(th.map(keyOf))
    // 양쪽에 남은 것과 이쪽이 더한 것은 이쪽 차례대로, 저쪽이 더한 것은 끝에. 한쪽이 지운 것은 뺀다
    return [...o.filter((x) => theirs.has(keyOf(x)) || !base.has(keyOf(x))), ...th.filter((x) => !mine.has(keyOf(x)) && !base.has(keyOf(x)))]
  }
  if (isMap(o) && isMap(th) && (b === undefined || isMap(b))) {
    const out: Record<string, unknown> = {}
    const bm = (b ?? {}) as Record<string, unknown>
    for (const k of new Set([...Object.keys(o), ...Object.keys(th)])) {
      const v = merge3(bm[k], o[k], th[k])
      if (v === CONFLICT) return CONFLICT
      if (v !== undefined) out[k] = v
    }
    return out
  }
  return CONFLICT
}

/** handoff.yaml: 같은 피드백을 두 컴퓨터가 맡았으면 먼저 맡은 쪽 (같은 때면 컴퓨터 이름 차례) */
function earlierClaim(o: unknown, th: unknown): unknown {
  const at = (v: unknown) => (isMap(v) && typeof v.at === 'string' ? Date.parse(v.at) : NaN)
  const [a, b] = [at(o), at(th)]
  if (Number.isNaN(a)) return th
  if (Number.isNaN(b)) return o
  if (a !== b) return a < b ? o : th
  return String((o as { machine?: unknown }).machine) <= String((th as { machine?: unknown }).machine) ? o : th
}

/**
 * reviews.yaml: 같은 피드백의 승인·반려를 두 컴퓨터가 다르게 적었으면 어느 쪽도 버리지 않는다.
 * 나중에 적은 쪽(edited, 없으면 at. 같으면 이 컴퓨터)이 최신이 되고, 다른 쪽의 최신과 두 history는 history에 at 차례로 모은다.
 * 코멘트는 양쪽 것을 모두 둔다. 한쪽이 지운 항목은 남은 쪽을 둔다
 */
function keepBothVerdicts(o: unknown, th: unknown): unknown {
  if (!isMap(o) || !isMap(th)) return o ?? th
  const when = (v: Record<string, unknown>) => String(v.edited ?? v.at ?? '')
  const [now, other] = byTime(when(o), when(th)) < 0 ? [th, o] : [o, th]
  const { history: h1, comments: c1, ...latest } = now
  const { history: h2, comments: c2, ...older } = other
  const list = (v: unknown) => (Array.isArray(v) ? v : [])
  const union = (...xs: unknown[]) => xs.filter((x, i) => xs.findIndex((y) => same(x, y)) === i)
  const history = union(...list(h1), ...list(h2), ...(isMap(older) && older.verdict !== undefined ? [older] : []))
    .filter((x) => !same(x, latest))
    .map((x, i) => ({ x, i, at: isMap(x) ? String(x.at ?? '') : '' }))
    .sort((p, q) => byTime(p.at, q.at) || p.i - q.i)
    .map((p) => p.x)
  const comments = union(...list(c1), ...list(c2))
  return { ...latest, ...(history.length && { history }), ...(comments.length && { comments }) }
}

/**
 * 맨 위가 키 → 값인 YAML 파일을 키 단위로 합친다. 이 컴퓨터의 파일 모양(주석 · 차례)을 두고 바뀐 키만 고친다.
 * resolve: 같은 키를 양쪽이 서로 다르게 고쳤을 때 고를 값 (없으면 칸 단위로 합쳐 보고, 안 되면 null)
 */
export function mergeYamlMap(base: string, ours: string, theirs: string, resolve?: (o: unknown, th: unknown) => unknown): string | null {
  let b: unknown, o: unknown, th: unknown
  try { [b, o, th] = [base, ours, theirs].map((s) => (s.trim() ? YAML.parse(s) : {}) ?? {}) } catch { return null }
  if (!isMap(o) || !isMap(th) || !isMap(b)) return null
  const doc = ours.trim() ? YAML.parseDocument(ours) : new YAML.Document({})
  if (!isMap(doc.toJS())) return null
  for (const k of new Set([...Object.keys(o), ...Object.keys(th)])) {
    let v = merge3(b[k], o[k], th[k])
    if (v === CONFLICT) {
      if (!resolve) return null
      v = resolve(o[k], th[k])
    }
    if (same(v, o[k])) continue
    if (v === undefined) doc.delete(k)
    else doc.set(k, v)
  }
  return doc.toString({ lineWidth: 0 })
}
