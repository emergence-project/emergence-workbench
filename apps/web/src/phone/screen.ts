import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { CHATS_PAGE, OUTPUTS_PAGE, REPO_PAGE } from '../agentChatGroups'
import type { MoreItem } from '../parts/MoreMenu'
import { go, type Route } from '../router'

/**
 * 폰 화면의 규칙 (12/26 사용자 승인, 시안 https://claude.ai/artifact/8pvs6MCN98Ki3SAMYLnBhq):
 * 아래 탭 다섯(홈 · 프로젝트 · 에이전트 · 라이브러리 · 공부), 머리줄은 두 가지(탭의 첫 화면: 큰 이름 · 검색 · ＋ / 안쪽 화면: 뒤로 · 이름 · 자주 쓰는 일 하나 · ⋯, 2027-01-02).
 * 여기에는 어느 화면이 어느 탭이고 어디로 돌아가는지와, 화면이 머리줄에 주는 이름 · ⋯ 줄만 둔다. 그리는 것은 PhoneBar.tsx · PhoneTabs.tsx.
 */
export type TabKey = 'home' | 'projects' | 'agent' | 'library' | 'study'

const HOME: ReadonlySet<Route['page']> = new Set<Route['page']>(['home', 'turns', 'memos', 'manage', 'settings', 'docs', 'about', 'feedback', 'account', 'start', 'repos'])
const LIBRARY: ReadonlySet<Route['page']> = new Set<Route['page']>(['shelves', 'library', 'kmap', 'shelf', 'figures', 'review', 'network'])

/** 이 화면에서 켤 탭. 앱의 일(설정 · 피드백 · 앱 문서)은 홈의 ⚙ 안이라 홈 */
export function tabOf(r: Route): TabKey {
  if (HOME.has(r.page)) return 'home'
  if (LIBRARY.has(r.page)) return 'library'
  return r.page === 'agent' ? 'agent' : r.page === 'study' ? 'study' : 'projects'
}

/** 탭을 누르면 가는 첫 화면 */
export const TAB_ROOT: Record<TabKey, Route> = { home: { page: 'home' }, projects: { page: 'projects' }, agent: { page: 'agent' }, library: { page: 'shelves' }, study: { page: 'study' } }

/** 대화 하나를 보는 화면인가 (2027-01-02 사용자 승인): 아래 탭을 두지 않고, 대화의 머리줄을 폰 머리줄 한 줄에 합친다 */
export const isTalk = (r: Route): boolean => r.page === 'agent' && !!r.id && r.id !== CHATS_PAGE && r.id !== OUTPUTS_PAGE && r.id !== REPO_PAGE

/** 탭의 첫 화면인가 (큰 이름의 머리줄) */
export const isRoot = (r: Route): boolean =>
  r.page === 'home' || r.page === 'shelves' || (r.page === 'projects' && !r.project) || (r.page === 'agent' && !r.id) || (r.page === 'study' && !r.book && !r.list && !r.draft)

/** 돌아갈 이력이 없을 때(링크로 바로 연 화면) 「뒤로」가 가는 한 단계 위 */
export function upOf(r: Route): Route {
  switch (r.page) {
    case 'projects': return r.tid && r.project ? { page: 'projects', project: r.project } : { page: 'projects' }
    case 'memos': return r.id ? { page: 'memos', ...(r.calendar && { calendar: true }) } : { page: 'home' }
    case 'settings': return r.part ? { page: 'settings' } : { page: 'manage' }
    case 'docs': return r.view ? { page: 'docs' } : { page: 'manage' }
    case 'about': return { page: 'docs' }
    case 'feedback': return r.key || r.proposals ? { page: 'feedback' } : { page: 'manage' }
    case 'study': return r.book ? (r.chapter || r.view || r.note || r.file ? { page: 'study', book: r.book } : { page: 'study', list: true }) : r.draft ? { page: 'study', list: true } : { page: 'study' }
    case 'account': case 'repos': return { page: 'manage' }
    default: return 'rid' in r && r.rid ? { page: 'projects', project: r.rid } : TAB_ROOT[tabOf(r)]
  }
}

/** 뒤로: 앱 안에서 온 자리가 있으면 그 자리, 없으면 한 단계 위 */
export function goBack(r: Route): void {
  const nav = (window as { navigation?: { canGoBack?: boolean } }).navigation
  if (nav?.canGoBack ?? history.length > 1) history.back()
  else go(upOf(r))
}

/** 지금 화면의 프로젝트: ＋로 만드는 것이 이 프로젝트에 붙는다 */
export const routeProject = (r: Route): string | undefined => ('rid' in r ? r.rid : r.page === 'projects' ? r.project : undefined)

// ---------- 화면이 머리줄에 주는 것 ----------
export interface ScreenBar { /** 안쪽 화면의 이름 (노트 · 글 · 대화 · 책의 제목) */ title?: string; /** ⋯ 시트의 줄 */ items?: (MoreItem | null | false | undefined)[] }

const bars = new Map<symbol, () => ScreenBar>()
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version++; for (const f of listeners) f() }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

const rows = (b: ScreenBar) => (b.items ?? []).filter((x): x is MoreItem => !!x)

/** 지금 보이는 탭 안인가: 작업 화면은 열린 탭을 모두 그려 두고 하나만 보인다 (Workspace.tsx). 숨은 탭은 머리줄에 아무것도 주지 않는다 */
export const BarShown = createContext(true)

/** 이 화면이 떠 있는 동안 폰 머리줄의 이름과 ⋯ 줄을 준다. null이면 주지 않는다 (맥 폭 · 고치는 중) */
export function useScreenBar(bar: ScreenBar | null): void {
  const id = useMemo(() => Symbol('bar'), []), shown = useContext(BarShown)
  const latest = useRef(bar)
  latest.current = bar
  const key = bar && shown ?JSON.stringify([bar.title, rows(bar).map((x) => [x.label, !!x.disabled, !!x.checked])]) : ''
  useEffect(() => {
    if (!key) return
    bars.set(id, () => latest.current ?? {})
    emit()
    return () => { bars.delete(id); emit() }
  }, [id, key])
}

/** 머리줄의 이름과 ⋯ 사이 자리: 안쪽 화면이 가장 자주 쓰는 일 하나(중앙의 「작업 현황」, 명세의 「맡기기」)를 여기에 그린다 (phone/BarAct.tsx). 머리줄이 없으면(맥 폭 · 탭의 첫 화면) null */
let slot: HTMLElement | null = null
export const setBarSlot = (el: HTMLElement | null): void => { if (slot !== el) { slot = el; emit() } }
const slotNow = () => slot
export const useBarSlot = (): HTMLElement | null => useSyncExternalStore(subscribe, slotNow, slotNow)

/** 지금 화면이 준 이름과 줄. 나중에 뜬 것(안쪽 부품)이 이긴다 */
export function useScreenBarNow(): { title?: string; items: MoreItem[] } {
  useSyncExternalStore(subscribe, () => version, () => version)
  const all = [...bars.values()].map((f) => f()), items = all.flatMap(rows)
  return { title: all.reverse().find((b) => b.title)?.title, items }
}
