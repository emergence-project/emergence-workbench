import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { go, href, registerRouteGuard, ROUTE_AGAIN, type Route } from './router'
import { Icon } from './icons'
import { api, type ResearchApi } from './api'
import { AutosaveContext, AutosaveGroup, hasClosingTabs } from './autosave'
import { t } from './i18n'
import { obj, store } from './store'
import { dragSideWidth, resetSideWidth, useSideWidth } from './sideWidth'
import { paneName } from './uiNames'
import { usePhone } from './phoneLayout'
export { type Tab, tabKey, type SectionPage, isSection, tabOfRoute, closeWorkspaceTab, type Layout, type TabRenderContext, workspaceVisibility, homeShown, leaveHome, hasVisibleManuscriptEditor, fileTabDirs } from './workspaceTabs'
import { type Tab, tabKey, isSection, tabOfRoute, routeOfTab, closeWorkspaceTab, type PaneState, type Layout, type TabRenderContext, workspaceVisibility, homeShown, leaveHome, paneOf, withPane, addTab, removeTab, setNewTabIntent, takeNewTabIntent, fileTabDirs } from './workspaceTabs'
import { EmptyBox } from './parts/Empty'
import { IconButton } from './parts/Button'

/**
 * 작업 화면: 두 칸 + 칸마다 탭 + 오른쪽 사이드바 (예전 이름 "맥락 칸", data-ui는 그대로).
 * - 사이드바나 링크로 무엇을 열면(주소가 바뀌면) 지금 칸의 고른 탭 자리에 연다 (브라우저처럼 같은 탭에서 이동, 10/8 버그 "탭이 자꾸 늘어나").
 *   이미 어느 칸에 열려 있으면 그 탭으로 간다. 새 탭은 ⌘/Ctrl+클릭으로 열 때, 고른 탭이 없거나 PDF일 때,
 *   고른 탭에 저장하지 않은 고침이 있을 때만 생긴다. 바꿔 낸 노트의 결과 PDF 탭도 함께 닫는다.
 * - 노트는 Overleaf처럼 늘 왼쪽 칸에, 그 PDF는 오른쪽 칸에 연다 (10/7 버그). 실제 PDF가 있을 때만 PDF를 연다.
 *   오른쪽 칸에 다른 노트가 보이고 있으면 그 노트 탭을 왼쪽 칸으로 옮기고 PDF를 앞에 띄운다.
 *   오른쪽 칸에 옮겨 둔 노트의 탭을 직접 누르면 그 자리에 둔다. 다시 불러온 배치는 노트 왼쪽 · PDF 오른쪽으로 바로잡는다.
 * - 탭은 다른 칸으로 끌어 옮기고, 칸 머리(탭 줄의 빈 곳)를 다른 칸으로 끌어 두 칸을 맞바꾸고(10/5 시안: 맞바꾸기 버튼 대신), 경계선을 끌어 크기를 바꾼다.
 *   두 번째 칸·오른쪽 사이드바는 끌 수 있다. 탭 줄은 탭이 없어도 늘 보인다 (10/5 시안).
 * - 배치는 프로젝트마다 이 브라우저에 기억한다.
 * - 첫 화면은 탭으로 열지 않는다. 지금 칸에 고른 탭이 없을 때(탭을 모두 닫았거나 프로젝트 이름을 눌렀을 때) 그 칸에 보인다.
 *   갈래 화면(첫 화면 포함)을 보는 동안은 탭 바 맨 앞에 그 화면이 고른 탭 하나로 보인다 (11/29). 배치에는 남기지 않는다.
 * - 맥 창(1200px 안팎)에서 쓰는 칸이 좁아지지 않게: 첫 화면을 보는 동안은 그 칸 하나만 넓게 보이고,
 *   탭이 없는 빈 칸은 기본으로 숨긴다(직접 두 칸을 켜거나 탭을 끄는 동안에는 보인다). 맥락 칸(메모)은 처음에 접혀 있다.
 */
const DEFAULT: Layout = { panes: [{ tabs: [], active: null }, { tabs: [], active: null }], focus: 0, split: true, ctx: false, frac: 0.5, ctxWidth: 300, v: 2 }
const storeKey = (rid: string) => `rw-ws-${rid}`

const isNoteTab = (t: Tab) => t.k === 'part'
const isPdfTab = (t: Tab) => t.k === 'mspdf'
/** 없앤 탭 갈래 (블록 노트와 그 결과 PDF, 2026-10-27): 저장해 둔 배치에서 뺀다 */
const GONE = new Set(['block', 'pdf'])

/** 탭 목록과 칸 배치는 복원하되, 이전 노트·결과의 선택은 주소로 다시 정한다. 노트 탭은 왼쪽 칸, PDF 탭은 오른쪽 칸으로 바로잡는다. */
export function restoreLayout(v: Layout): Layout {
  const kept = v.panes.map((p) => p.tabs.filter((t) => !isSection(t.k) && !GONE.has(t.k)))
  const tabs: [Tab[], Tab[]] = [
    [...kept[0]!.filter((t) => !isPdfTab(t)), ...kept[1]!.filter(isNoteTab)],
    [...kept[1]!.filter((t) => !isNoteTab(t)), ...kept[0]!.filter(isPdfTab)],
  ]
  const panes = tabs.map((ts, i) => ({
    tabs: ts,
    active: ts.some((t) => tabKey(t) === v.panes[i]!.active && !isNoteTab(t) && !isPdfTab(t)) ? v.panes[i]!.active : null,
  })) as Layout['panes']
  // 갈래 화면을 가린 표시(homeOff)는 그 창의 그때 주소에 딸린 것이라 되살리지 않는다 (11/30, #811 검토: 저장돼 다음에 연 갈래 화면이 가려질 수 있었다)
  const { homeOff: _homeOff, ...rest } = v
  return (rest.v ?? 1) < 2 ? { ...DEFAULT, ...rest, panes, focus: 0, ctx: false, v: 2 } : { ...DEFAULT, ...rest, panes, focus: 0 }
}

/** 저장한 배치의 겉꼴: 칸이 둘 (칸 안은 restoreLayout이 거른다) */
const twoPanes = (v: unknown): v is Layout => { const o = obj(v); return !!o && Array.isArray(o.panes) && o.panes.length === 2 }
export function load(rid: string): Layout {
  // 판 2 전에 저장한 배치는 맥락 칸을 한 번 접는다 (전에는 늘 켜져 있어 쓰는 칸이 좁았다)
  // 전에 저장한 갈래 탭(첫 화면 · 할 일 · 지도 · 기록 …)은 뺀다 (갈래는 이제 탭이 아니다). 꼴이 틀려 되살리다 깨지면 처음 배치
  try { return store.get(storeKey(rid), DEFAULT, (v) => (twoPanes(v) ? restoreLayout(v) : undefined)) } catch { return DEFAULT }
}

/** 프로젝트마다 배치를 기억하는 상태. App이 들고 제목줄 단추(칸 켜고 끄기)와 작업 화면이 함께 쓴다 */
/** Toggle the drawn panes; merging keeps every tab and the focused selection. */
export function toggleSplit(l: Layout, page: string): Layout {
  if (hasClosingTabs()) return l
  if (workspaceVisibility(l, page).shown.length !== 2) {
    // 두 칸을 합칠 때 왼쪽으로 옮겨 간 PDF 탭은 다시 열 때 오른쪽 칸으로 (10/28 피드백: 다시 나누면 PDF가 사라졌다)
    const [a, b] = l.panes
    const pdfs = b.tabs.length ? [] : a.tabs.filter(isPdfTab)
    if (!pdfs.length || pdfs.length === a.tabs.length) return { ...l, split: true, showBothPanes: true }
    const rest = a.tabs.filter((t) => !isPdfTab(t))
    const left = rest.some((t) => tabKey(t) === a.active) ? a.active : tabKey(rest[rest.length - 1]!)
    const right = pdfs.some((t) => tabKey(t) === a.active) ? a.active : tabKey(pdfs[0]!)
    return { ...l, split: true, showBothPanes: true, focus: 0, panes: [{ tabs: rest, active: left }, { tabs: pdfs, active: right }] }
  }
  const [a, b] = l.panes
  const tabs = [...a.tabs, ...b.tabs.filter((t) => !a.tabs.some((x) => tabKey(x) === tabKey(t)))]
  const active = l.focus === 1 && b.active ? b.active : a.active ?? b.active
  return { ...l, split: false, showBothPanes: false, focus: 0, panes: [{ tabs, active }, { tabs: [], active: null }] }
}

/** 원고(메인 노트)의 PDF 탭. research.yaml에 적은 첫 원고(key '')는 ms 없이 */
/**
 * 주제를 바꿔 다른 폴더로 옮겨 간 노트 (10/13 주제 폴더): 열린 노트 탭의 옛 경로를 지금 경로로 바꾼다.
 * moved는 옛 경로에 지금 경로를 준다(그대로면 undefined). 바꾼 것이 없으면 같은 배치를 돌려준다
 */
export function retargetNoteTabs(l: Layout, moved: (file: string) => string | undefined): Layout {
  let changed = false
  const panes = l.panes.map((p) => {
    let active = p.active
    let here = false
    const tabs = p.tabs.map((t) => {
      const file = t.k === 'part' ? moved(t.file) : undefined
      if (t.k !== 'part' || !file || file === t.file) return t
      here = true
      const next: Tab = { k: 'part', file }
      if (active === tabKey(t)) active = tabKey(next)
      return next
    })
    if (!here) return p
    changed = true
    // 같은 노트가 옛 경로·새 경로로 두 번 열려 있었으면 하나만 둔다
    const seen = new Set<string>()
    return { tabs: tabs.filter((t) => { const k = tabKey(t); if (seen.has(k)) return false; seen.add(k); return true }), active }
  }) as Layout['panes']
  return changed ? { ...l, panes } : l
}

export const manuscriptPdfTab = (ms: string): Tab => (ms ? { k: 'mspdf', ms } : { k: 'mspdf' })

/** 주소를 먼저 연 뒤 결과 PDF에 초점을 준다. 갈래 화면이 PDF를 가리지 않게 같은 주소가 된 뒤에만 적용한다. */
export interface WorkspaceOpenRequest { route: Route; tab: Tab }
export function applyWorkspaceOpenRequest(l: Layout, route: Route, request: WorkspaceOpenRequest): Layout {
  if (hasClosingTabs()) return l
  if (href(route) !== href(request.route) || isSection(route.page)) return l
  const at = paneOf(l, tabKey(request.tab))
  const here = at === -1 ? (l.split ? l.focus : 0) : at
  return { ...withPane(l, here, addTab(l.panes[here], request.tab)), focus: here, split: l.split || here === 1 }
}

/**
 * 노트를 컴파일하면 그 PDF를 노트 옆 칸에 보인다 (10/5 09:52 "compile을 누른 뒤 PDF를 보는 버튼이 어디에 있어?").
 * from 탭(노트)이 고른 칸의 다른 칸에 PDF 탭을 열거나 고르고, 두 칸이 꺼져 있으면 켠다. 노트 칸에 PDF 탭이 있었으면 옆 칸으로 옮긴다.
 * 이미 옆 칸에 보이면 그대로 둔다.
 */
export function showBeside(l: Layout, t: Tab, from: string): Layout {
  if (hasClosingTabs()) return l
  const key = tabKey(t)
  if (l.split && l.panes[0].active === from && l.panes[1].active === key) return l
  // 노트는 왼쪽 칸, PDF는 오른쪽 칸 (Overleaf처럼)
  let next = l
  const at = paneOf(next, from)
  const note = at === -1 ? undefined : next.panes[at].tabs.find((x) => tabKey(x) === from)
  if (note && at === 1) next = withPane(next, 1, removeTab(next.panes[1], from))
  if (note) next = withPane(next, 0, addTab(next.panes[0], note))
  if (paneOf(next, key) === 0) next = withPane(next, 0, removeTab(next.panes[0], key))
  const out: Layout = { ...withPane(next, 1, addTab(next.panes[1], t)), split: true, focus: 0 }
  // 갈래 화면을 가린 채(homeOff) 왼쪽 패널에 고른 탭이 없으면 빈 안내만 보인다 (고른 대화를 그대로 옆으로 옮긴 때): 갈래 화면을 다시 보인다 (11/30, #811 검토)
  return out.homeOff && !out.panes[0].active ? { ...out, homeOff: false } : out
}

/** 탭을 다른 칸으로 옮긴다 (끌어다 놓기). 갈래 화면을 가린 표시(homeOff)는 바꾸지 않는다 */
export function moveTab(l: Layout, key: string, to: 0 | 1): Layout {
  if (hasClosingTabs()) return l
  const from = paneOf(l, key)
  if (from === -1 || from === to) return l
  const t = l.panes[from].tabs.find((x) => tabKey(x) === key)!
  const src = l.panes[from]
  const rest = src.tabs.filter((x) => tabKey(x) !== key)
  let next = withPane(l, from, { tabs: rest, active: src.active === key ? (rest[0] ? tabKey(rest[0]) : null) : src.active })
  next = withPane(next, to, addTab(next.panes[to], t))
  return { ...next, focus: to, split: true }
}

/** 폰 폭에서 보는 배치: 오른쪽 사이드바의 열림(phoneCtx)만 따로 둔다. 폰이 닫은 것이 넓은 창에 열어 둔 것을 지우지 않는다 (phoneLayout.ts useStoredFlag와 같은 규칙) */
const onPhone = (l: Layout, phoneCtx: boolean): Layout => (l.ctx === phoneCtx ? l : { ...l, ctx: phoneCtx })
/** 배치를 바꾼 결과. phone이면 오른쪽 사이드바의 열림은 phoneCtx에만 남고 layout.ctx(기억하는 값)는 그대로다 */
export function changeLayout<S extends { layout: Layout; phoneCtx: boolean }>(s: S, f: (l: Layout) => Layout, phone: boolean): S {
  const seen = phone ? onPhone(s.layout, s.phoneCtx) : s.layout, next = f(seen)
  if (next === seen) return s
  return phone ? { ...s, layout: { ...next, ctx: s.layout.ctx }, phoneCtx: next.ctx } : { ...s, layout: next }
}

export function useLayout(rid: string | null) {
  const phone = usePhone(), phoneNow = useRef(phone)
  phoneNow.current = phone
  const [state, setLayoutState] = useState(() => ({ rid, layout: rid ? load(rid) : DEFAULT, phoneCtx: false }))
  // 자식의 주소 열기 effect 뒤에 배치를 다시 읽어 선택을 덮어쓰지 않는다.
  if (state.rid !== rid) setLayoutState({ rid, layout: rid ? load(rid) : DEFAULT, phoneCtx: false })
  const setLayout = useCallback((f: (l: Layout) => Layout) => {
    setLayoutState((prev) => {
      if (prev.rid !== rid) return prev
      const next = changeLayout(prev, f, phoneNow.current)
      if (rid && next !== prev) store.set(storeKey(rid), next.layout)
      return next
    })
  }, [rid])
  const layout = useMemo(() => (phone ? onPhone(state.layout, state.phoneCtx) : state.layout), [phone, state])
  return [layout, setLayout] as const
}

/** 탭을 여는 방법: newTab은 ⌘/Ctrl+클릭, keep은 바꾸면 안 되는 탭(저장하지 않은 고침이 있는 탭) */
export interface OpenHow {
  newTab?: boolean; keep?(key: string): boolean
  /** 바꿔 낸 탭이 노트 하나로 된 원고(연구노트 · 계산 노트)이면 그 PDF 탭. 원고의 장이면 null (PDF를 다른 장이 함께 쓴다) */
  ownPdfOf?(t: Tab): Tab | null
}

/**
 * 칸의 고른 탭 자리에 t를 둔다 (같은 탭에서 이동). 이미 있으면 고르기만 한다.
 * 고른 탭이 없거나 PDF이거나 바꾸면 안 되는 탭이거나 newTab이면 끝에 새 탭으로 더한다.
 */
function placeTab(p: PaneState, t: Tab, how: OpenHow): { pane: PaneState; replaced: Tab | null } {
  const key = tabKey(t)
  if (p.tabs.some((x) => tabKey(x) === key)) return { pane: { ...p, active: key }, replaced: null }
  const at = p.tabs.findIndex((x) => tabKey(x) === p.active)
  const cur = p.tabs[at]
  if (how.newTab || !cur || isPdfTab(cur) || how.keep?.(tabKey(cur))) return { pane: { tabs: [...p.tabs, t], active: key }, replaced: null }
  const tabs = [...p.tabs]
  tabs[at] = t
  return { pane: { tabs, active: key }, replaced: cur }
}

/** 바꿔 낸 노트의 PDF 탭을 닫는다 (연구노트는 노트마다 PDF가 있다. 원고 PDF는 같은 원고의 다른 장이 함께 쓰므로 둔다) */
function dropResultPdf(l: Layout, replaced: Tab | null, how: OpenHow): Layout {
  const own = replaced?.k === 'part' ? how.ownPdfOf?.(replaced) : null
  const key = own ? tabKey(own) : null
  if (!key) return l
  const at = paneOf(l, key)
  return at === -1 ? l : withPane(l, at, removeTab(l.panes[at], key))
}

/** 주소가 가리키는 것을 연다 */
export function openRoute(l: Layout, t: Tab, pdf: Tab | null = null, how: OpenHow = {}): Layout {
  if (hasClosingTabs()) return l
  const key = tabKey(t)
  const at = paneOf(l, key)
  if (isNoteTab(t) && l.split) {
    // 오른쪽 칸에 옮겨 둔 노트의 탭을 직접 누른 것은 그대로 둔다 (칸 바꾸기·끌어 옮기기를 존중)
    if (at === 1 && l.panes[1].active === key) return l.focus === 1 ? l : { ...l, focus: 1 }
    // 노트는 늘 왼쪽 칸에 연다 (Overleaf처럼 노트 왼쪽 · PDF 오른쪽, 10/7 버그)
    let next = at === 1 ? withPane(l, 1, removeTab(l.panes[1], key)) : l
    const placed = placeTab(next.panes[0], t, how)
    next = dropResultPdf({ ...withPane(next, 0, placed.pane), focus: 0 }, placed.replaced, how)
    // 왼쪽 칸에 남은 PDF 탭은 오른쪽 칸으로 옮긴다 (선택은 바꾸지 않는다)
    const pdfs = next.panes[0].tabs.filter(isPdfTab)
    if (pdfs.length) {
      next = withPane(next, 0, { ...next.panes[0], tabs: next.panes[0].tabs.filter((x) => !isPdfTab(x)) })
      next = withPane(next, 1, { ...next.panes[1], tabs: [...next.panes[1].tabs, ...pdfs.filter((x) => !next.panes[1].tabs.some((y) => tabKey(y) === tabKey(x)))] })
    }
    // 옆 칸의 PDF는 이 노트의 것으로 맞춘다: 존재 확인 전·PDF 없음일 때 이전 결과의 선택만 풀고 탭은 남긴다
    const o = next.panes[1]
    const shown = o.tabs.find((x) => tabKey(x) === o.active)
    if (!shown || isPdfTab(shown)) next = withPane(next, 1, { ...o, active: null })
    return pdf ? pairRoutePdf(next, t, pdf) : next
  }
  // 노트를 쓰는 칸에서 논문·자료·진술·작업물을 열면 다른 칸에 연다 (쓰던 화면을 가리지 않게)
  const writing = l.panes[l.focus].active?.startsWith('part:')
  const here = at !== -1 ? at as 0 | 1 : !l.split ? 0 : (t.k === 'doc' || t.k === 'file' || t.k === 'statement' || t.k === 'concept' || t.k === 'paper' || t.k === 'output') && writing ? (1 - l.focus) as 0 | 1 : l.focus
  const placed = placeTab(l.panes[here], t, how)
  return dropResultPdf({ ...withPane(l, here, placed.pane), focus: here }, placed.replaced, how)
}

/**
 * 왼쪽 칸 노트의 PDF를 오른쪽 칸 앞에 띄운다. 오른쪽 칸에 다른 노트가 보이고 있으면 그 탭은 왼쪽 칸으로 옮긴다.
 * 늦은 응답이 다른 탭을 고른 뒤 화면이나 초점을 되돌리지 않고, 오른쪽 칸의 논문·자료는 가리지 않는다.
 * 오른쪽 칸이 보일 때만 띄운다: 상단바의 패널 나누기가 꺼진 화면을 저절로 나누지 않는다.
 */
export function pairRoutePdf(l: Layout, t: Tab, pdf: Tab): Layout {
  if (hasClosingTabs()) return l
  if (!l.split || l.focus !== 0 || l.panes[0].active !== tabKey(t)) return l
  // 오른쪽 칸이 보이지 않으면(패널 나누기 꺼짐) 칸을 새로 열지 않는다 (10/10 14:03 반려)
  if (!l.showBothPanes && !l.panes[1].tabs.length) return l
  const o = l.panes[1]
  const shown = o.tabs.find((x) => tabKey(x) === o.active)
  if (shown && !isPdfTab(shown) && !isNoteTab(shown)) return l
  let next = l
  if (shown && isNoteTab(shown)) {
    next = withPane(next, 1, removeTab(o, tabKey(shown)))
    next = withPane(next, 0, { ...next.panes[0], tabs: [...next.panes[0].tabs, shown] })
  }
  if (paneOf(next, tabKey(pdf)) === 0) next = withPane(next, 0, removeTab(next.panes[0], tabKey(pdf)))
  return withPane(next, 1, addTab(next.panes[1], pdf))
}

/** 처음 불러오는 중인 원고 목록을 첫 원고('')로 오인하지 않고 실제 결과만 돌려준다. */
export async function routePdf(t: Tab, rapi: Pick<ResearchApi, 'manuscripts'>): Promise<Tab | null> {
  if (t.k === 'part') {
    const ms = (await rapi.manuscripts()).find((m) => m.main === t.file || m.parts.some((p) => p.file === t.file))
    return ms?.hasPdf ? manuscriptPdfTab(ms.key) : null
  }
  return null
}

// Share transient drop targets with the top bar's actual pane count.
export function useWorkspaceDragging() {
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    const start = (e: DragEvent) => { if (e.dataTransfer?.types.includes('text/x-rw-tab') || e.dataTransfer?.types.includes('text/x-rw-pane')) setDragging(true) }
    const end = () => setDragging(false)
    document.addEventListener('dragstart', start)
    document.addEventListener('dragend', end)
    document.addEventListener('drop', end)
    return () => { document.removeEventListener('dragstart', start); document.removeEventListener('dragend', end); document.removeEventListener('drop', end) }
  }, [])
  return dragging
}

export function Workspace({ rid, route, layout, setLayout, dragging, titleOf, uiTitleOf = titleOf, kindOf, ownPdfOf, renderTab, home, context, openRequest, onOpened, onCloseFailed }: {
  rid: string
  route: Route
  layout: Layout
  setLayout(f: (l: Layout) => Layout): void
  dragging: boolean
  /** 탭 이름 */
  titleOf(t: Tab): string
  /** Korean tab name for feedback part names (data-ui-item) */
  uiTitleOf?(t: Tab): string
  kindOf(t: Tab): string | null
  /** 노트 하나로 된 원고의 PDF 탭 (OpenHow.ownPdfOf) */
  ownPdfOf?(t: Tab): Tab | null
  renderTab(t: Tab, context: TabRenderContext): ReactNode
  /** 첫 화면: 지금 칸에 고른 탭이 없을 때 보인다 */
  home: ReactNode
  /** 맥락 칸 내용 (지금 칸의 대상에 맞춰 App이 그린다) */
  context: ReactNode
  openRequest?: WorkspaceOpenRequest | null
  onOpened?(): void
  onCloseFailed(message: string): void
}) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 프로젝트가 바뀌면 새로 만든다
  const groups = useMemo(() => new Map<string, AutosaveGroup>(), [rid])
  const closingTabs = useRef(new Set<string>())
  const current = useRef({ rid, layout })
  current.current = { rid, layout }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 프로젝트가 바뀌면 새로 만든다
  const session = useMemo(() => ({ alive: true }), [rid])
  /** 갈래 화면을 열기 전에 그 패널에서 고른 탭 (갈래 탭의 ×가 돌아갈 곳) */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 프로젝트가 바뀌면 새로 만든다
  const homeFrom = useMemo((): { pane: 0 | 1; key: string | null } => ({ pane: 0, key: null }), [rid])
  useEffect(() => { session.alive = true; return () => { session.alive = false } }, [session])
  useEffect(() => registerRouteGuard(() => {
    if (!hasClosingTabs()) return true
    onCloseFailed(t('탭 저장이 끝난 뒤 화면을 바꿔 주세요.', 'Wait for the tab to finish saving before changing screens.'))
    return false
  }), [onCloseFailed])

  // ⌘/Ctrl+클릭으로 연 것만 새 탭으로 (그냥 누르면 지금 탭에서 이동)
  useEffect(() => {
    const note = (e: MouseEvent) => { setNewTabIntent(e.metaKey || e.ctrlKey) }
    document.addEventListener('click', note, true)
    return () => document.removeEventListener('click', note, true)
  }, [])

  // 주소가 바뀌면 갈래 화면을 가린 표시(homeOff)를 그리기 전에 푼다: 새 갈래 화면이 한 그림도 늦지 않게
  const routeHref = href(route)
  useLayoutEffect(() => { setLayout((l) => (l.homeOff ? { ...l, homeOff: false } : l)) }, [routeHref, rid]) // eslint-disable-line react-hooks/exhaustive-deps

  // 주소가 바뀌면 그 대상을 탭으로 연다
  useEffect(() => {
    let cancelled = false
    const t = tabOfRoute(route)
    if (t) {
      const how: OpenHow = { newTab: takeNewTabIntent(), keep: (key) => groups.get(key)?.pending ?? false, ownPdfOf }
      setLayout((l) => openRoute(l, t, null, how))
      void routePdf(t, api.research(rid)).then((pdf) => {
        if (!cancelled && pdf) setLayout((l) => pairRoutePdf(l, t, pdf))
      }).catch(() => undefined)
    }
    // 갈래 화면으로 가면 지금 칸의 탭 선택을 풀어 그 칸에 갈래 화면을 보인다 (탭은 그대로 남는다).
    // 풀기 전에 고른 탭은 기억해 두었다가 갈래 탭의 ×가 그리로 돌아간다 (11/30)
    else if (isSection(route.page)) setLayout((l) => {
      const f = l.split ? l.focus : 0
      if (l.panes[f].active) { homeFrom.pane = f; homeFrom.key = l.panes[f].active }
      return withPane(l, f, { ...l.panes[f], active: null })
    })
    return () => { cancelled = true }
  }, [routeHref, rid]) // eslint-disable-line react-hooks/exhaustive-deps

  // 갈래 화면을 보다가 주소가 없는 탭(PDF · 대화)을 고르면 주소는 갈래 화면 그대로다: 사이드바에서 그 화면을 다시 고르면 선택을 풀어 다시 보인다 (11/30)
  useEffect(() => {
    if (!isSection(route.page)) return
    const again = () => { if (!hasClosingTabs()) setLayout((l) => { const f = l.split ? l.focus : 0; return l.panes[f].active || l.homeOff ? { ...withPane(l, f, { ...l.panes[f], active: null }), homeOff: false } : l }) }
    window.addEventListener(ROUTE_AGAIN, again)
    return () => window.removeEventListener(ROUTE_AGAIN, again)
  }, [routeHref, rid]) // eslint-disable-line react-hooks/exhaustive-deps

  // 일반 주소 열기 효과 뒤에 실행해야 원문 탭이 PDF의 초점을 다시 가져가지 않는다.
  useEffect(() => {
    if (!openRequest || href(openRequest.route) !== routeHref || isSection(route.page)) return
    setLayout((l) => applyWorkspaceOpenRequest(l, route, openRequest))
    onOpened?.()
  }, [openRequest, routeHref, rid]) // eslint-disable-line react-hooks/exhaustive-deps

  const activate = (i: 0 | 1, t: Tab) => {
    if (hasClosingTabs()) return
    const r = routeOfTab(rid, t)
    // 갈래 화면에서 주소가 없는 탭(PDF · 대화)을 고르면 주소는 그대로 두고 갈래 화면만 가린다 (11/30)
    setLayout((l) => ({ ...withPane(l, i, { ...l.panes[i], active: tabKey(t) }), focus: i, ...(!r && isSection(route.page) && { homeOff: true }) }))
    if (r) go(r)
  }

  const close = async (tab: Tab) => {
    const key = tabKey(tab)
    const attempt = `${rid}/${key}`
    if (closingTabs.current.has(attempt)) return
    if (closingTabs.current.size) {
      onCloseFailed(t('닫는 중인 탭의 저장이 끝난 뒤 다른 탭을 닫아 주세요.', 'Wait for the closing tab to finish saving before closing another tab.'))
      return
    }
    closingTabs.current.add(attempt)
    try {
      const ok = await groups.get(key)?.prepareClose() ?? true
      if (!session.alive || current.current.rid !== rid) return
      if (!ok) {
        onCloseFailed(t(`${titleOf(tab)}: 저장하지 않은 내용이 있어 탭을 닫지 않았습니다. 탭에서 저장 상태와 고친 내용을 확인해 주세요.`, `${titleOf(tab)}: the tab was not closed because it has unsaved changes. Check its save status and your edits.`))
        return
      }
      const next = closeWorkspaceTab(current.current.layout, key, rid, groups)
      setLayout((l) => closeWorkspaceTab(l, key, rid).layout)
      if (next.route) go(next.route)
    } finally { closingTabs.current.delete(attempt) }
  }

  /** 탭을 다른 칸으로 옮긴다 (끌어다 놓기) */
  const move = (key: string, to: 0 | 1) => setLayout((l) => moveTab(l, key, to))

  /** 두 칸 맞바꾸기 (칸 머리를 다른 칸으로 끌어 놓기) */
  const swapPanes = () => setLayout((l) => hasClosingTabs() ? l : ({ ...l, panes: [l.panes[1], l.panes[0]], focus: (1 - l.focus) as 0 | 1 }))

  const focusPane = (i: 0 | 1) => {
    if (hasClosingTabs()) return
    if (layout.focus === i) return
    setLayout((l) => ({ ...l, focus: i }))
    const p = layout.panes[i]
    const t = p.tabs.find((x) => tabKey(x) === p.active)
    const r = t ? routeOfTab(rid, t) : { page: 'overview', rid } as Route
    if (r) go(r)
  }

  // 경계선 끌기. 오른쪽 사이드바(맥락 칸) 폭은 모든 화면의 오른쪽 사이드바와 같은 하나(sideWidth.tsx, 11/30): 저장한 폭이 없으면 이 레이아웃의 옛 폭
  const ctxW = useSideWidth('right') || layout.ctxWidth
  const box = useRef<HTMLDivElement>(null)
  const dragSplit = (e: React.PointerEvent) => {
    e.preventDefault()
    const el = box.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const onMove = (ev: PointerEvent) => {
      const work = rect.width - (layout.ctx ? ctxW : 0)
      const frac = Math.min(0.8, Math.max(0.2, (ev.clientX - rect.left) / work))
      setLayout((l) => ({ ...l, frac }))
    }
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); document.body.classList.remove('resizing') }
    document.body.classList.add('resizing')
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const focused = layout.split ? layout.focus : 0
  const atHome = homeShown(layout, route.page)
  /** 갈래 화면도 탭 바에 고른 탭 하나로 보인다 (2026-11-29 사용자 결정). 열어 둔 탭이 아니라 그 화면을 보는 동안만 */
  const homeTab: Tab | null = isSection(route.page) ? { k: route.page } : null
  /** 갈래 탭의 ×: 갈래 화면을 열기 전에 고른 탭으로 돌아간다 (없으면 leaveHome의 차례) */
  const closeHome = (i: 0 | 1) => {
    if (hasClosingTabs()) return
    const prefer = homeFrom.pane === i ? homeFrom.key : null
    const next = leaveHome(layout, i, rid, prefer)
    setLayout(() => next.layout)
    if (next.route) go(next.route)
  }
  const { shown, visibleTabs } = workspaceVisibility(layout, route.page, dragging)
  const two = shown.length === 2
  /** 이름이 같은 파일 탭의 폴더 이름: 두 패널에 나뉘어 열려 있어도 붙인다 */
  const tabDirs = fileTabDirs([...layout.panes[0].tabs, ...layout.panes[1].tabs])
  const cols = [
    two ? `minmax(0, ${layout.frac}fr) 5px minmax(0, ${1 - layout.frac}fr)` : 'minmax(0, 1fr)',
    layout.ctx ? `5px ${ctxW}px` : '',
  ].join(' ')

  return (
    <main className="ws" ref={box} style={{ gridTemplateColumns: cols }} data-ui="작업 화면">
      {([0, 1] as const).map((i) => (
        <Pane key={i} i={i} two={two} visible={shown.includes(i)} pane={layout.panes[i]} focused={two && layout.focus === i} isFocus={shown.includes(i) && i === focused} titleOf={titleOf} uiTitleOf={uiTitleOf} kindOf={kindOf} tabDirs={tabDirs} renderTab={renderTab} visibleTabs={visibleTabs} groups={groups}
          home={atHome && i === focused ? home : null} homeTab={atHome && i === focused ? homeTab : null} onCloseHome={() => closeHome(i)} canSwap={layout.split}
          onSplit={i === shown[shown.length - 1] ? () => setLayout((l) => toggleSplit(l, route.page)) : undefined}
          onFocus={() => focusPane(i)} onActivate={(t) => activate(i, t)} onClose={(t) => void close(t)} onDropTab={(key) => move(key, i)} onSwap={swapPanes}
          divider={two && i === 1 ? <div className="ws-divider" onPointerDown={dragSplit} role="separator" aria-label={t('두 패널 경계 — 끌어서 크기 조절', 'Border between panes: drag to resize')} /> : null} />
      ))}
      {layout.ctx && <>
        <div className="ws-divider" onPointerDown={(e) => dragSideWidth('right', e, e.currentTarget.nextElementSibling)} onDoubleClick={() => resetSideWidth('right')} role="separator" aria-label={t('오른쪽 사이드바 경계 — 끌어서 크기 조절', 'Right sidebar border: drag to resize')} />
        <aside className="ws-ctx" data-ui="맥락 칸">{context}</aside>
      </>}
    </main>
  )
}

// 갈래 탭의 기호는 왼쪽 사이드바 줄의 기호와 같다 (원고 · 기록)
const ICON: Record<Tab['k'], ReactNode> = { overview: Icon.home, 'agent-home': Icon.spark, 'agent-chats': Icon.spark, info: Icon.projectInfo, status: Icon.projectInfo, changes: Icon.projectInfo, repo: Icon.repo, files: Icon.repo, agents: Icon.projectInfo, notes: Icon.manuscript, concepts: Icon.concept, papers: Icon.paper, edits: Icon.review, problems: Icon.branch, verification: Icon.verify, outputs: Icon.outputs, todo: Icon.comment, records: Icon.comment, tasks: Icon.block, log: Icon.comment, map: Icon.tree, statement: Icon.statement, doc: Icon.pdf, file: Icon.block, part: Icon.block, mspdf: Icon.pdf, concept: Icon.concept, paper: Icon.paper, topic: Icon.layers, task: Icon.task, output: Icon.outputs, chat: Icon.spark }

function Pane({ i, two, visible, pane, focused, isFocus, titleOf, uiTitleOf, kindOf, tabDirs, renderTab, visibleTabs, groups, home, homeTab, onCloseHome, canSwap, onSplit, onFocus, onActivate, onClose, onDropTab, onSwap, divider }: {
  i: 0 | 1; two: boolean; visible: boolean; pane: PaneState; focused: boolean; isFocus: boolean; titleOf(t: Tab): string; uiTitleOf(t: Tab): string; kindOf(t: Tab): string | null; renderTab(t: Tab, context: TabRenderContext): ReactNode; visibleTabs: Tab[]; home: ReactNode
  /** 이름이 같은 파일 탭의 폴더 이름 (fileTabDirs) */
  tabDirs: Map<string, string>
  /** 이 패널에 보이는 갈래 화면 (탭 바 맨 앞에 고른 탭으로) */
  homeTab: Tab | null; onCloseHome(): void
  groups: Map<string, AutosaveGroup>; canSwap: boolean
  /** 탭 바 오른쪽 끝의 두 패널 단추 (보이는 마지막 패널에만, 11/28 상단바에서 옮김) */
  onSplit?: () => void
  onFocus(): void; onActivate(t: Tab): void; onClose(t: Tab): void; onDropTab(key: string): void; onSwap(): void; divider: ReactNode
}) {
  const [over, setOver] = useState(false)
  const tabsRef = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState({ left: false, right: false })
  const dirOf = (t: Tab) => (t.k === 'file' ? tabDirs.get(t.path) : undefined)
  const tabSignature = JSON.stringify([homeTab && tabKey(homeTab), ...pane.tabs.map((t) => [tabKey(t), titleOf(t), kindOf(t), dirOf(t)])])
  useLayoutEffect(() => {
    const tabs = tabsRef.current
    if (!tabs) return
    const measure = () => {
      const left = tabs.scrollLeft > 1
      const right = tabs.scrollWidth - tabs.clientWidth - tabs.scrollLeft > 1
      setOverflow((prev) => prev.left === left && prev.right === right ? prev : { left, right })
    }
    const reveal = () => {
      tabs.querySelector('.ws-tab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
      measure()
    }
    reveal()
    tabs.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(reveal)
    observer.observe(tabs)
    for (const tab of tabs.children) observer.observe(tab)
    return () => { tabs.removeEventListener('scroll', measure); observer.disconnect() }
  }, [pane, tabSignature])
  return (
    <>
      {divider}
      <section className={`ws-pane${focused ? ' focused' : ''}`} data-ui={paneName(i, two)} style={{ display: visible ? undefined : 'none' }}
        // 두 패널 단추를 누르는 것은 패널 고르기가 아니다: 고른 탭이 없는 패널로 초점을 옮기며 첫 화면으로 가지 않게 (11/30)
        // 탭을 누르는 것도 여기서 패널을 고르지 않고 activate(누른 탭의 패널로 초점)에 맡긴다: 갈래 화면에서 옆 패널의 PDF 탭을 처음 누르면
        // 초점이 먼저 옮아 갈래 화면이 그 패널로 따라가 PDF 탭이 밀렸고 한 번 더 눌러야 했다 (11/30, #811 검토)
        onMouseDownCapture={(e) => { if (!(e.target instanceof Element && e.target.closest('.ws-split, .ws-tab'))) onFocus() }}>
        <div className={`ws-tabs-wrap${overflow.left ? ' overflow-left' : ''}${overflow.right ? ' overflow-right' : ''}`}>
        <div ref={tabsRef} className={`ws-tabs${over ? ' drop' : ''}`} role="tablist" data-ui="탭" draggable={canSwap}
          title={canSwap ? t('탭 바 — 옆 패널로 끌어 두 패널을 맞바꿉니다', 'Tab bar: drag to the other pane to swap the two panes') : undefined}
          onDragStart={(e) => { if (e.target !== e.currentTarget) return; e.dataTransfer.setData('text/x-rw-pane', String(i)); e.dataTransfer.effectAllowed = 'move' }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('text/x-rw-tab') || e.dataTransfer.types.includes('text/x-rw-pane')) { e.preventDefault(); setOver(true) } }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            setOver(false)
            const from = e.dataTransfer.getData('text/x-rw-pane')
            if (from !== '') { if (Number(from) !== i) onSwap(); return }
            const k = e.dataTransfer.getData('text/x-rw-tab'); if (k) onDropTab(k)
          }}>
          {homeTab && (
            <div role="tab" aria-selected className="ws-tab on home-tab" data-ui="탭 하나" data-ui-item={uiTitleOf(homeTab)} title={titleOf(homeTab)}
              // 열어 둔 탭이 아니라 끌지 않는다: 끌기가 탭 바로 올라가 두 패널을 맞바꾸지 않게 여기서 막는다
              draggable onDragStart={(e) => { e.preventDefault(); e.stopPropagation() }}
              onAuxClick={(e) => { if (e.button === 1 && homeTab.k !== 'overview') onCloseHome() }}>
              <i aria-hidden>{ICON[homeTab.k]}</i><span>{titleOf(homeTab)}</span>
              {homeTab.k !== 'overview' && <button className="x" aria-label={t(`탭 닫기: ${titleOf(homeTab)}`, `Close tab: ${titleOf(homeTab)}`)} onClick={(e) => { e.stopPropagation(); onCloseHome() }}>×</button>}
            </div>
          )}
          {pane.tabs.map((tab) => {
            const key = tabKey(tab)
            const on = !homeTab && pane.active === key
            const dir = dirOf(tab)
            /** 가리키거나 소리로 읽을 때의 이름: 이름이 같은 파일은 경로 전체 */
            const full = dir && tab.k === 'file' ? tab.path : titleOf(tab)
            return (
              <div key={key} role="tab" aria-selected={on} className={`ws-tab${on ? ' on' : ''}`} data-ui="탭 하나" data-ui-item={uiTitleOf(tab)} title={full} draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/x-rw-tab', key); e.dataTransfer.effectAllowed = 'move' }}
                onClick={() => onActivate(tab)} onAuxClick={(e) => { if (e.button === 1) onClose(tab) }}>
                <i aria-hidden>{ICON[tab.k]}</i>{kindOf(tab) && <span className="nk-tag">{kindOf(tab)}</span>}<span>{tab.k === 'mspdf' ? titleOf(tab).replace(/^(원고 PDF|Manuscript PDF) · /, 'PDF · ') : titleOf(tab)}</span>{dir && <span className="tab-dir">{dir}</span>}
                <button className="x" aria-label={t(`탭 닫기: ${full}`, `Close tab: ${full}`)} onClick={(e) => { e.stopPropagation(); onClose(tab) }}>×</button>
              </div>
            )
          })}
        </div>
        {onSplit && <IconButton sm on={two} className="ws-split" data-ui="두 칸 켜고 끄기" data-tip={t('두 패널', 'Two panes')} aria-label={t('두 패널로 보기 켜고 끄기', 'Toggle two-pane view')} aria-pressed={two} onClick={onSplit}>{Icon.split}</IconButton>}
        </div>
        <div className="ws-body">
          {home && <div className="ws-slot">{home}</div>}
          {!home && !pane.tabs.some((t) => tabKey(t) === pane.active) && <EmptyBox center>{t('왼쪽 사이드바에서 노트·자료를 고르면 여기에 열립니다. 옆 패널의 탭을 끌어 놓을 수도 있습니다.', 'Pick a note or material in the left sidebar to open it here. You can also drag a tab from the other pane.')}</EmptyBox>}
          {/* 열린 탭은 모두 그려 두고 지금 탭만 보인다 — 편집기의 고치던 내용·PDF 스크롤이 탭을 바꿔도 남는다 */}
          {pane.tabs.map((t) => {
            const key = tabKey(t)
            if (!groups.has(key)) groups.set(key, new AutosaveGroup())
            return <AutosaveContext.Provider key={key} value={groups.get(key)!}>
              <div className="ws-slot" style={{ display: !home && pane.active === key ? 'flex' : 'none' }}>{renderTab(t, { active: visible && !home && pane.active === key, visibleTabs, focused: isFocus && !home && pane.active === key })}</div>
            </AutosaveContext.Provider>
          })}
        </div>
      </section>
    </>
  )
}
