/**
 * 첫 화면의 위젯 배치 (12/5 사용자 결정, .agents/goals/archive/2026-12-05-grid-home.md). 설정 config.yaml `ui.layouts`에 화면 종류마다 하나.
 * 격자는 고정이다: 가로 4칸, 줄 높이 96px, 간격 16px. 위젯 크기는 가로 칸(1–4) × 세로 줄.
 * 넓은 본문(사이드바를 접는 등)에서는 칸 폭을 지키려고 5칸으로 편다(12/6 사용자 결정, 프로젝트 첫 화면). 5칸 배치는 따로 남긴다(화면 종류 projectWide).
 * 목록에 없는 위젯은 숨긴 것이고, 그 화면 종류의 배치가 없으면 코드의 기본 배치를 쓴다.
 * 여기는 순수 계산만 둔다(겹침 풀기 · 옮기기 · 크기 바꾸기 · 좁은 화면 접기 · 읽기). 위젯의 모양과 기본 자리는 화면(apps/web)이 정한다.
 */

export const GRID_COLS = 4
/** 넓은 본문의 칸 수 (12/6): 본문이 GRID_WIDE_PX 이상이고 그 화면에 5칸 배치가 있으면 */
export const GRID_WIDE_COLS = 5
export const GRID_ROW_PX = 96
export const GRID_GAP_PX = 16
export const GRID_MAX_H = 12

/**
 * 배치를 남기는 화면 종류: 프로젝트 첫 화면, 지식 · 논문 · 그림 라이브러리 첫 화면 (12/6), 앱 홈 (12/6).
 * projectWide는 넓은 본문의 프로젝트 첫 화면(5칸, 12/6): 4칸 배치와 따로 남겨 한쪽을 고쳐도 다른 쪽이 흐트러지지 않는다
 */
export const LAYOUT_KINDS = ['project', 'projectWide', 'knowledge', 'papers', 'figures', 'home'] as const
export type LayoutKind = (typeof LAYOUT_KINDS)[number]
/** 화면 종류마다 격자 칸 수 */
export const layoutCols = (kind: LayoutKind): number => kind === 'projectWide' ? GRID_WIDE_COLS : GRID_COLS

/**
 * 화면 종류마다 아는 위젯 id. 모르는 id(새 버전이 더한 위젯)는 읽을 때 버린다.
 * project의 work는 「확인 항목」(12/6 「작업」을 확인 항목 · 할 일 todo 둘로 나눔, 저장한 배치에서 제자리를 지키려고 id를 이어 받음)
 */
export const LAYOUT_WIDGETS = {
  project: ['intro', 'judge', 'work', 'todo', 'topics', 'notes', 'records', 'flows', 'reviews', 'outputs'],
  projectWide: ['intro', 'judge', 'work', 'todo', 'topics', 'notes', 'records', 'flows', 'reviews', 'outputs'],
  knowledge: ['find', 'recent', 'check', 'stats', 'subjects', 'map'],
  papers: ['find', 'opened', 'recommend', 'check', 'stats', 'projects'],
  figures: ['find', 'recent', 'check', 'stats', 'unused'],
  home: ['projects', 'calendar', 'memos', 'answers', 'notes', 'recommend'],
} as const satisfies Record<LayoutKind, readonly string[]>
export type WidgetId<K extends LayoutKind = LayoutKind> = (typeof LAYOUT_WIDGETS)[K][number]

/** 위젯 고르기: 기간 · 보이는 양(fit = 크기에 맞춤) · 보기. 위젯은 이 가운데 제가 받는 것만 내보인다 */
export const WIDGET_PERIODS = ['today', 'week', 'month', 'all'] as const
export const WIDGET_AMOUNTS = ['fit', 3, 5, 6, 10, 12] as const
export const WIDGET_VIEWS = ['cards', 'list'] as const
export type WidgetPeriod = (typeof WIDGET_PERIODS)[number]
export type WidgetAmount = (typeof WIDGET_AMOUNTS)[number]
export type WidgetView = (typeof WIDGET_VIEWS)[number]

/** 위젯 하나의 자리와 고르기. x · y는 칸 · 줄 번호(0부터), w · h는 칸 · 줄 수 */
export interface WidgetPlace<Id extends string = string> {
  id: Id
  x: number
  y: number
  w: number
  h: number
  period?: WidgetPeriod
  amount?: WidgetAmount
  view?: WidgetView
}
export type ScreenLayouts = { [K in LayoutKind]?: WidgetPlace<WidgetId<K>>[] }
export interface WidgetSize { w: number; h: number }

/** 그 화면 종류가 아는 위젯 id인가 */
export function isWidgetId<K extends LayoutKind>(kind: K, id: string): id is WidgetId<K> {
  const known: readonly string[] = LAYOUT_WIDGETS[kind]
  return known.includes(id)
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const pick = <T>(list: readonly T[], v: unknown): T | undefined => list.find((x) => x === v)

/**
 * 저장된 배치 한 화면을 믿지 않고 읽는다: 모르는 id · 같은 id 두 번 · 수가 아닌 자리는 버리고, 칸을 벗어난 자리는 격자 안으로 당기고,
 * 모르는 고르기 값은 뺀다. 겹치거나 위가 빈 자리는 끌어올려 푼다. 배열이 아니면 undefined(기본 배치를 씀)
 */
export function normalizeLayout<K extends LayoutKind>(kind: K, raw: unknown): WidgetPlace<WidgetId<K>>[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const out: WidgetPlace<WidgetId<K>>[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const r: Record<string, unknown> = { ...item }
    const id = typeof r.id === 'string' ? r.id : ''
    if (!isWidgetId(kind, id) || seen.has(id)) continue
    if (!isInt(r.x) || !isInt(r.y) || !isInt(r.w) || !isInt(r.h)) continue
    seen.add(id)
    const cols = layoutCols(kind)
    const w = clamp(r.w, 1, cols)
    const place: WidgetPlace<WidgetId<K>> = { id, x: clamp(r.x, 0, cols - w), y: Math.max(0, r.y), w, h: clamp(r.h, 1, GRID_MAX_H) }
    const period = pick(WIDGET_PERIODS, r.period), amount = pick(WIDGET_AMOUNTS, r.amount), view = pick(WIDGET_VIEWS, r.view)
    if (period) place.period = period
    if (amount !== undefined) place.amount = amount
    if (view) place.view = view
    out.push(place)
  }
  return settle(out)
}

/** 화면 종류마다의 배치. 모르는 화면 종류는 버린다. 하나도 없으면 undefined */
export function normalizeLayouts(raw: unknown): ScreenLayouts | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const src: Record<string, unknown> = { ...raw }
  // 종류마다 한 줄 (모든 종류를 적었는지 satisfies가 본다). 읽을 것이 없는 종류는 뺀다
  const out: ScreenLayouts = {
    project: normalizeLayout('project', src.project),
    projectWide: normalizeLayout('projectWide', src.projectWide),
    knowledge: normalizeLayout('knowledge', src.knowledge),
    papers: normalizeLayout('papers', src.papers),
    figures: normalizeLayout('figures', src.figures),
    home: normalizeLayout('home', src.home),
  } satisfies Record<LayoutKind, unknown>
  for (const kind of LAYOUT_KINDS) if (!out[kind]) delete out[kind]
  return Object.keys(out).length ? out : undefined
}

/**
 * 화면 종류 하나의 배치를 바꾼 배치 모음: next를 그 종류가 아는 위젯만으로 읽어 넣고, undefined(또는 읽을 것이 없음)면 그 종류를 빼서 기본 배치로.
 * 서버는 layouts를 통째로 바꾸므로 다른 화면 종류의 배치는 그대로 둔다
 */
export function withLayout(layouts: ScreenLayouts | undefined, kind: LayoutKind, next: readonly WidgetPlace[] | undefined): ScreenLayouts {
  const src: Record<string, unknown> = { ...layouts }
  delete src[kind]
  if (next) src[kind] = next
  return normalizeLayouts(src) ?? {}
}

/**
 * 배치를 저장할 때 그 버전이 알던 위젯 (12/8 피드백 「할 일 위젯」): 화면 종류마다 id 목록. 저장한 배치에 없고 이 목록에도 없는 위젯은
 * 저장한 뒤에 새로 생긴 것이라 기본 자리에 저절로 더하고, 목록에 있는데 배치에 없는 위젯은 사용자가 뺀 것이라 계속 숨긴다.
 * 서버가 배치를 저장할 때 그 종류의 LAYOUT_WIDGETS를 통째로 적는다(normalizeUi). 기본 배치로 되돌리면 지운다
 */
export type LayoutKnown = { [K in LayoutKind]?: string[] }

/**
 * 알던 목록 없이 저장된 옛 배치(12/8 전)가 몰랐던 위젯: 12/6에 「작업」을 나눠 새로 생긴 할 일(todo)과 12/23에 생긴 결과 판정(judge).
 * 옛 배치는 이 둘만 빼고 모두 알던 것으로 읽는다(12/8 사용자 결정: 지금 배치에도 할 일이 나타난다)
 */
const LEGACY_UNKNOWN: { [K in LayoutKind]?: readonly string[] } = { project: ['todo', 'judge'], projectWide: ['todo', 'judge'] }

/** 그 화면 종류의 배치가 알던 위젯. 목록이 없으면 옛 배치로 본다 */
export function knownOf(kind: LayoutKind, known: LayoutKnown | undefined): readonly string[] {
  const list = known?.[kind]
  if (list) return list
  const later = LEGACY_UNKNOWN[kind] ?? []
  return LAYOUT_WIDGETS[kind].filter((id) => !later.includes(id))
}

/** 알던 목록을 믿지 않고 읽는다: 모르는 화면 종류 · 모르는 id는 버린다. 하나도 없으면 undefined */
export function normalizeKnown(raw: unknown): LayoutKnown | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const src: Record<string, unknown> = { ...raw }
  const out: LayoutKnown = {}
  for (const kind of LAYOUT_KINDS) {
    const v = src[kind]
    if (Array.isArray(v)) out[kind] = [...new Set(v.filter((id): id is string => typeof id === 'string' && isWidgetId(kind, id)))]
  }
  return Object.keys(out).length ? out : undefined
}

/** 배치 변경(layoutPatch)에 맞춰 알던 목록을 고친다: 새 배치를 저장한 종류는 지금 버전의 위젯 모두, 기본으로 되돌린 종류는 지운다 */
export function patchKnown(known: LayoutKnown | undefined, patch: unknown): LayoutKnown | undefined {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return known
  const src: Record<string, unknown> = { ...patch }
  const out: LayoutKnown = { ...known }
  for (const kind of LAYOUT_KINDS) {
    if (!(kind in src)) continue
    if (Array.isArray(src[kind])) out[kind] = [...LAYOUT_WIDGETS[kind]]
    else if (src[kind] === null) delete out[kind]
  }
  return Object.keys(out).length ? out : undefined
}

/** 화면 종류 몇의 배치만 바꾸는 요청 (12/7): 값이 배열이면 그 종류의 새 배치, null이면 그 종류를 기본 배치로. 없는 종류는 그대로 둔다 */
export type LayoutPatch = { [K in LayoutKind]?: readonly WidgetPlace[] | null }

/**
 * 저장된 배치 모음에 화면 종류 몇의 변경만 합친다 (12/7). 다른 창 · 다른 기기에서 고친 종류와, 화면이 아직 읽지 못한 종류를 지우지 않으려고
 * 화면은 고친 종류만 보내고 서버가 지금 저장된 값에 합친다. 모르는 종류와 배열 · null이 아닌 값은 무시한다
 */
export function patchLayouts(layouts: ScreenLayouts | undefined, patch: unknown): ScreenLayouts | undefined {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return layouts
  const src: Record<string, unknown> = { ...patch }
  let out: ScreenLayouts = { ...layouts }
  for (const kind of LAYOUT_KINDS) {
    if (!(kind in src)) continue
    const v = src[kind]
    if (v === null) out = withLayout(out, kind, undefined)
    else if (Array.isArray(v)) out = withLayout(out, kind, v)
  }
  return Object.keys(out).length ? out : undefined
}

// ---------- 격자 계산 ----------

export const overlaps = (a: WidgetPlace, b: WidgetPlace) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
/** 배치 차례: 위에서 아래, 같은 줄이면 왼쪽부터 (폰에서 쌓는 차례) */
export const layoutOrder = <P extends WidgetPlace>(list: readonly P[]): P[] => [...list].sort((a, b) => a.y - b.y || a.x - b.x)

/** 놓인 것과 겹치지 않는 가장 위 줄 */
function lowestFree(item: WidgetPlace, placed: readonly WidgetPlace[]): number {
  for (let y = 0; ; y++) if (!placed.some((p) => overlaps({ ...item, y }, p))) return y
}

/**
 * 겹침을 풀고 위로 끌어올린다(세로 당김: 위에 빈 칸이 남지 않는다). pinned 위젯은 먼저 제자리에 두고, 그와 겹치는 위젯은 아래로 밀린다.
 * 그다음 모두(pinned 포함) 차례대로 다시 끌어올린다
 */
export function settle<P extends WidgetPlace>(list: readonly P[], pinned?: string): P[] {
  const first = list.find((p) => p.id === pinned)
  const placed: P[] = first ? [{ ...first }] : []
  for (const item of layoutOrder(list.filter((p) => p.id !== pinned))) placed.push({ ...item, y: lowestFree(item, placed) })
  const out: P[] = []
  for (const item of layoutOrder(placed)) out.push({ ...item, y: lowestFree(item, out) })
  // 처음 목록의 차례를 지킨다 (저장한 글이 덜 바뀌게)
  return list.map((p) => out.find((q) => q.id === p.id)!)
}

/** 위젯 하나를 칸 (x, y)로 옮긴다. 격자(cols 칸) 밖은 안으로 당긴다 */
export function moveWidget<P extends WidgetPlace>(list: readonly P[], id: string, x: number, y: number, cols = GRID_COLS): P[] {
  return settle(list.map((p) => p.id === id ? { ...p, x: clamp(Math.round(x), 0, cols - p.w), y: Math.max(0, Math.round(y)) } : p), id)
}

/** 위젯 하나의 크기를 바꾼다. 최소 크기보다 작게, 격자(cols 칸) 오른쪽 끝보다 넓게, 12줄보다 높게는 안 된다 */
export function resizeWidget<P extends WidgetPlace>(list: readonly P[], id: string, w: number, h: number, min: WidgetSize = { w: 1, h: 1 }, cols = GRID_COLS): P[] {
  return settle(list.map((p) => p.id === id ? { ...p, w: clamp(Math.round(w), Math.min(min.w, cols - p.x), cols - p.x), h: clamp(Math.round(h), min.h, GRID_MAX_H) } : p), id)
}

/**
 * 키보드로 한 줄 위 · 아래: 당김 때문에 한 줄 옮기기가 제자리로 돌아오면, 배치가 바뀌는 데까지 더 간다. 더 갈 데가 없으면 그대로
 */
export function nudgeWidget<P extends WidgetPlace>(list: readonly P[], id: string, dy: -1 | 1, cols = GRID_COLS): P[] {
  const now = list.find((p) => p.id === id)
  if (!now) return [...list]
  const same = (a: readonly P[]) => a.every((p, i) => p.x === list[i]!.x && p.y === list[i]!.y)
  const bottom = Math.max(...list.map((p) => p.y + p.h))
  for (let step = 1; step <= bottom + 1; step++) {
    const y = now.y + dy * step
    if (y < 0) break
    const next = moveWidget(list, id, now.x, y, cols)
    if (!same(next)) return next
  }
  return [...list]
}

/** 위젯을 더한다: 바라는 자리(없으면 맨 아래 왼쪽)에 두고 겹치면 민다 */
export function addWidget<P extends WidgetPlace>(list: readonly P[], place: P): P[] {
  const bottom = list.reduce((m, p) => Math.max(m, p.y + p.h), 0)
  return settle([...list.filter((p) => p.id !== place.id), { ...place, y: bottom }], place.id)
}

export const removeWidget = <P extends WidgetPlace>(list: readonly P[], id: string): P[] => settle(list.filter((p) => p.id !== id))

/**
 * 좁은 화면에서 접는다. cols가 배치의 칸 수(from, 4 또는 5)와 같으면 그대로, 1은 차례대로 한 줄씩 쌓는다(줄 수는 그대로).
 * 2는 가로 2칸 이하인 위젯이 차례로 둘 이어지면 나란히, 아니면 2칸 전체로 쌓는다(외톨이 반 폭 위젯 옆에 빈 칸이 남지 않게)
 */
export function foldLayout<P extends WidgetPlace>(list: readonly P[], cols: number, from: number = GRID_COLS): P[] {
  if (cols >= from) return list.map((p) => ({ ...p }))
  const order = layoutOrder(list)
  const out: P[] = []
  let y = 0
  for (let i = 0; i < order.length; i++) {
    const a = order[i]!, b = order[i + 1]
    if (cols === 2 && a.w <= 2 && b && b.w <= 2) {
      out.push({ ...a, x: 0, y, w: 1 }, { ...b, x: 1, y, w: 1 })
      y += Math.max(a.h, b.h)
      i++
      continue
    }
    out.push({ ...a, x: 0, y, w: cols })
    y += a.h
  }
  return out
}

/** 접는 칸 수: 본문 폭이 이것보다 좁으면 2칸, 폰 폭이면 1칸 (CSS 컨테이너 쿼리와 같은 값) */
export const GRID_FOLD_PX = { two: 720, one: 480 } as const
/**
 * 5칸으로 펴는 본문 폭 (12/6): 칸 폭 180px × 5 + 간격 4개. 사이드바를 둘 다 펼친 흔한 창(1512px)에서 4칸 칸 폭이 188px쯤이라,
 * 그보다 넓어지면 칸을 넓히지 않고 한 칸을 더해 카드 크기를 비슷하게 지킨다
 */
export const GRID_WIDE_PX = 5 * 180 + 4 * GRID_GAP_PX
/** 본문 폭의 칸 수. wide면(그 화면에 5칸 배치가 있음) 넓은 본문에서 5칸 */
export const gridColsFor = (width: number, wide = false): 1 | 2 | 4 | 5 =>
  width < GRID_FOLD_PX.one ? 1 : width < GRID_FOLD_PX.two ? 2 : wide && width >= GRID_WIDE_PX ? 5 : 4
