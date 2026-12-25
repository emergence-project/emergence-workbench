import { go, href, type Route } from './router'
import type { AutosaveGroup } from './autosave'

export type Tab =
  | { k: 'overview' } | { k: 'log' } | { k: 'map' } | { k: 'todo' } | { k: 'records' } | { k: 'tasks' } | { k: 'agent-home' } | { k: 'agent-chats' } | { k: 'info' } | { k: 'agents' } | { k: 'status' } | { k: 'changes' } | { k: 'repo' } | { k: 'files' } | { k: 'notes' } | { k: 'concepts' } | { k: 'papers' } | { k: 'edits' } | { k: 'problems' } | { k: 'outputs' } | { k: 'verification' }
  | { k: 'doc'; name: string } | { k: 'file'; path: string } | { k: 'statement'; sid: string }
  | { k: 'part'; file: string } | { k: 'mspdf'; ms?: string } | { k: 'concept'; id: string } | { k: 'paper'; id: string } | { k: 'topic'; tid: string } | { k: 'task'; task: string } | { k: 'output'; id: string }
  /** 에이전트 대화를 노트 옆 칸에 (10/21 "창 분할로 나란히"): 주소는 없고 탭으로만 */
  | { k: 'chat'; chat: string }

export const tabKey = (t: Tab) => ('path' in t ? `file:${t.path}` : 'chat' in t ? `chat:${t.chat}` : 'task' in t ? `task:${t.task}` : 'tid' in t ? `topic:${t.tid}` : 'name' in t ? `doc:${t.name}` : 'sid' in t ? `statement:${t.sid}` : 'file' in t ? `part:${t.file}` : 'id' in t ? `${t.k}:${t.id}` : t.k === 'mspdf' && t.ms ? `mspdf:${t.ms}` : t.k)

/**
 * 갈래 화면(첫 화면 · 프로젝트 정보 · 할 일 · 지도 · 기록)은 탭이 아니다: 사이드바에서 고르면 칸에 고른 탭이 없을 때처럼
 * 그 칸에 보이고, 탭 줄에는 열어 둔 문서(장, 보조 노트, PDF …)만 남는다 (2026-10-03 피드백)
 */
export type SectionPage = 'overview' | 'info' | 'agents' | 'status' | 'changes' | 'repo' | 'files' | 'todo' | 'records' | 'tasks' | 'agent-home' | 'agent-chats' | 'log' | 'map' | 'notes' | 'concepts' | 'papers' | 'edits' | 'problems' | 'outputs' | 'verification'
const SECTIONS: readonly string[] = ['overview', 'info', 'agents', 'status', 'changes', 'repo', 'files', 'todo', 'records', 'tasks', 'agent-home', 'agent-chats', 'log', 'map', 'notes', 'concepts', 'papers', 'edits', 'problems', 'outputs', 'verification'] satisfies SectionPage[]
export const isSection = (page: string): page is SectionPage => SECTIONS.includes(page)

export function tabOfRoute(r: Route): Tab | null {
  if (isSection(r.page)) return null
  switch (r.page) {
    case 'statement': return { k: 'statement', sid: r.sid }
    case 'doc': return { k: 'doc', name: r.name }
    case 'file': return { k: 'file', path: r.path }
    case 'part': return { k: 'part', file: r.file }
    case 'topic': return { k: 'topic', tid: r.tid }
    case 'concept': return { k: 'concept', id: r.id }
    case 'paper': return { k: 'paper', id: r.id }
    case 'task': return { k: 'task', task: r.task }
    case 'output': return { k: 'output', id: r.id }
    default: return null
  }
}

/** 탭을 누르면 갈 주소. 결과 PDF 탭은 주소가 없다 (블록 주소를 바꾸지 않는다) */
export function routeOfTab(rid: string, t: Tab): Route | null {
  switch (t.k) {
    case 'overview': return { page: 'overview', rid }
    case 'log': return { page: 'log', rid }
    case 'map': return { page: 'map', rid }
    case 'todo': return { page: 'todo', rid }
    case 'records': return { page: 'records', rid }
    case 'tasks': return { page: 'tasks', rid }
    case 'agent-home': return { page: 'agent-home', rid }
    case 'agent-chats': return { page: 'agent-chats', rid }
    case 'info': return { page: 'info', rid }
    case 'agents': return { page: 'agents', rid }
    case 'status': return { page: 'status', rid }
    case 'changes': return { page: 'changes', rid }
    case 'repo': return { page: 'repo', rid }
    case 'files': return { page: 'files', rid }
    case 'notes': return { page: 'notes', rid }
    case 'concepts': return { page: 'concepts', rid }
    case 'papers': return { page: 'papers', rid }
    case 'edits': return { page: 'edits', rid }
    case 'problems': return { page: 'problems', rid }
    case 'outputs': return { page: 'outputs', rid }
    case 'verification': return { page: 'verification', rid }
    case 'statement': return { page: 'statement', rid, sid: t.sid }
    case 'doc': return { page: 'doc', rid, name: t.name }
    case 'file': return { page: 'file', rid, path: t.path }
    case 'part': return { page: 'part', rid, file: t.file }
    case 'topic': return { page: 'topic', rid, tid: t.tid }
    case 'mspdf': return null
    case 'concept': return { page: 'concept', rid, id: t.id }
    case 'paper': return { page: 'paper', rid, id: t.id }
    case 'task': return { page: 'task', rid, task: t.task }
    case 'output': return { page: 'output', rid, id: t.id }
    case 'chat': return null
  }
}

/** Use the latest layout: selection and pane ownership may change while saving. */
export function closeWorkspaceTab(layout: Layout, key: string, rid: string, groups?: Map<string, AutosaveGroup>): { layout: Layout; route: Route | null } {
  const i = paneOf(layout, key)
  if (i === -1) return { layout, route: null }
  groups?.delete(key)
  const p = layout.panes[i]
  const idx = p.tabs.findIndex((t) => tabKey(t) === key)
  const tabs = p.tabs.filter((t) => tabKey(t) !== key)
  const nextActive = p.active === key ? tabs[Math.min(idx, tabs.length - 1)] ?? null : tabs.find((t) => tabKey(t) === p.active) ?? null
  const other = (1 - i) as 0 | 1
  const o = layout.panes[other]
  const otherActive = layout.split ? o.tabs.find((t) => tabKey(t) === o.active) : undefined
  const focused = p.active === key && layout.focus === i
  const moveFocus = focused && !nextActive && !!otherActive
  const next = { ...withPane(layout, i, { tabs, active: nextActive ? tabKey(nextActive) : null }), focus: moveFocus ? other : layout.focus }
  const route = focused ? (nextActive && routeOfTab(rid, nextActive)) || (otherActive && routeOfTab(rid, otherActive)) || (!nextActive && !otherActive ? { page: 'overview' as const, rid } : null) : null
  return { layout: next, route }
}

export interface PaneState { tabs: Tab[]; active: string | null }
export interface Layout {
  panes: [PaneState, PaneState]
  focus: 0 | 1
  split: boolean
  /** Explicitly opening two panes keeps the empty pane visible, including on section pages. */
  showBothPanes?: boolean
  /** 갈래 화면에서 주소가 없는 탭(PDF · 대화)을 골라 갈래 화면을 가린 동안만 true. 주소가 바뀌거나 같은 화면을 다시 고르면 풀린다 (11/30) */
  homeOff?: boolean
  ctx: boolean
  /** 왼쪽 칸이 두 칸 중 차지하는 비율 */
  frac: number
  ctxWidth: number
  /** 저장 형식 판. 2부터 맥락 칸이 처음에 접혀 있다 */
  v?: number
}

export interface TabRenderContext {
  active: boolean; visibleTabs: Tab[]
  /** 지금 칸(초점)에서 보이는 탭: 왼쪽 사이드바 절 목차와 오른쪽 사이드바가 이 노트를 따른다 */
  focused: boolean
}

/**
 * 갈래 화면이 지금 패널에 보이는지: 주소가 갈래 화면이고, 그 화면에서 주소가 없는 탭(PDF · 대화)을 골라 나오지 않았을 때 (homeOff, 11/30).
 * 탭의 선택(active)으로 정하지 않는다: 패널 나누기 · 끌어 옮기기 · 나란히가 선택을 바꿔도 주소와 본문이 어긋나지 않게
 */
export const homeShown = (layout: Layout, page: string): boolean => isSection(page) && !layout.homeOff

/**
 * 갈래 탭의 ×: 갈래 화면을 열기 전에 고른 탭(prefer) → 그 패널의 주소 있는 마지막 탭 → 그 패널의 마지막 탭(PDF · 대화) 순으로 고른다.
 * 패널이 비었으면 옆 패널에 고른 탭의 주소, 그것도 없으면 첫 화면 (11/30)
 */
export function leaveHome(layout: Layout, i: 0 | 1, rid: string, prefer: string | null): { layout: Layout; route: Route | null } {
  const p = layout.panes[i]
  const pick = p.tabs.find((x) => tabKey(x) === prefer) ?? [...p.tabs].reverse().find((x) => routeOfTab(rid, x)) ?? p.tabs[p.tabs.length - 1]
  if (pick) {
    const route = routeOfTab(rid, pick)
    return { layout: { ...withPane(layout, i, { ...p, active: tabKey(pick) }), focus: i, homeOff: !route }, route }
  }
  const other = (1 - i) as 0 | 1
  const o = layout.panes[other]
  const shown = layout.split ? o.tabs.find((x) => tabKey(x) === o.active) : undefined
  const route = shown ? routeOfTab(rid, shown) : null
  return route ? { layout: { ...layout, focus: other }, route } : { layout, route: { page: 'overview', rid } }
}

// Keep button ownership and polling consistent with the panes actually rendered below.
export function workspaceVisibility(layout: Layout, page: string, dragging = false): { shown: (0 | 1)[]; visibleTabs: Tab[] } {
  const focused = layout.split ? layout.focus : 0
  const atHome = homeShown(layout, page)
  const shown: (0 | 1)[] = layout.split && layout.showBothPanes ? [0, 1]
    : atHome && !dragging ? [focused]
    : !layout.split ? [0]
    : dragging ? [0, 1]
    : (() => { const panes = ([0, 1] as const).filter((i) => layout.panes[i].tabs.length > 0); return panes.length ? [...panes] : [0] })()
  const visibleTabs = shown.flatMap((i) => atHome && i === focused ? [] : layout.panes[i].tabs.filter((t) => tabKey(t) === layout.panes[i].active))
  return { shown, visibleTabs }
}

export const hasVisibleManuscriptEditor = (tabs: Tab[], ms: string, msOfFile: (file: string) => string | undefined): boolean =>
  tabs.some((t) => t.k === 'part' && msOfFile(t.file) === ms)

export const paneOf = (l: Layout, key: string): -1 | 0 | 1 => {
  const i = l.panes.findIndex((p) => p.tabs.some((t) => tabKey(t) === key))
  return i === 0 ? 0 : i === 1 ? 1 : -1
}
export const withPane = (l: Layout, i: number, p: PaneState): Layout => {
  const panes: Layout['panes'] = [l.panes[0], l.panes[1]]
  panes[i] = p
  return { ...l, panes }
}
export const addTab = (p: PaneState, t: Tab): PaneState =>
  p.tabs.some((x) => tabKey(x) === tabKey(t)) ? { ...p, active: tabKey(t) } : { tabs: [...p.tabs, t], active: tabKey(t) }
export const removeTab = (p: PaneState, key: string): PaneState =>
  ({ tabs: p.tabs.filter((x) => tabKey(x) !== key), active: p.active === key ? null : p.active })

/**
 * 이름이 같은 파일 탭에 붙일 폴더 이름 (12/23): 경로 → 구별되는 가장 짧은 끝 폴더. 이름이 하나뿐인 탭은 없다.
 * 끝 폴더도 같으면 갈릴 때까지 위 폴더를 더한다 (VS Code의 탭 이름처럼). 저장소 맨 위의 파일은 "/"
 */
export function fileTabDirs(tabs: Tab[]): Map<string, string> {
  const byName = new Map<string, string[][]>()
  for (const path of new Set(tabs.flatMap((t) => (t.k === 'file' ? [t.path] : [])))) {
    const parts = path.split('/')
    const name = parts[parts.length - 1]!
    byName.set(name, [...(byName.get(name) ?? []), parts])
  }
  const dirs = new Map<string, string>()
  for (const group of byName.values()) {
    if (group.length < 2) continue
    const at = (depth: number) => group.map((parts) => parts.slice(0, -1).slice(-depth).join('/') || '/')
    let depth = 1
    // 경로가 서로 달라 가장 깊은 폴더까지 가면 반드시 갈린다
    while (new Set(at(depth)).size < group.length) depth++
    at(depth).forEach((dir, i) => dirs.set(group[i]!.join('/'), dir))
  }
  return dirs
}

/** 마지막 클릭이 ⌘/Ctrl+클릭이었는지. 주소 열기가 한 번 읽고 지운다 (뒤로 가기 등은 같은 탭에서) */
let newTabIntent = false
export const setNewTabIntent = (v: boolean) => { newTabIntent = v }
export const takeNewTabIntent = () => { const v = newTabIntent; newTabIntent = false; return v }
/** 지금 탭을 바꾸지 않고 새 탭으로 연다 (노트 속 작업물 칩). 이미 그 주소면 할 일이 없다 */
export function goNewTab(r: Route): void {
  if (href(r) === location.hash) return
  setNewTabIntent(true)
  go(r)
}

/** 폰 폭에서 보는 배치: 오른쪽 사이드바의 열림(phoneCtx)만 따로 둔다. 폰이 닫은 것이 넓은 창에 열어 둔 것을 지우지 않는다 (phoneLayout.ts useStoredFlag와 같은 규칙) */
export const onPhone = (l: Layout, phoneCtx: boolean): Layout => (l.ctx === phoneCtx ? l : { ...l, ctx: phoneCtx })
/** 배치를 바꾼 결과. phone이면 오른쪽 사이드바의 열림은 phoneCtx에만 남고 layout.ctx(기억하는 값)는 그대로다 */
export function changeLayout<S extends { layout: Layout; phoneCtx: boolean }>(s: S, f: (l: Layout) => Layout, phone: boolean): S {
  const seen = phone ? onPhone(s.layout, s.phoneCtx) : s.layout, next = f(seen)
  if (next === seen) return s
  return phone ? { ...s, layout: { ...next, ctx: s.layout.ctx }, phoneCtx: next.ctx } : { ...s, layout: next }
}
