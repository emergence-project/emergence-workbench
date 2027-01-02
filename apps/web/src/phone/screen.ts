import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { CHATS_PAGE, OUTPUTS_PAGE, REPO_PAGE } from '../agentChatGroups'
import type { AutoDoc } from '../ChatChips'
import type { MoreItem } from '../parts/MoreMenu'
import { go, type Route } from '../router'

/**
 * 폰 화면의 규칙 (12/26 사용자 승인, 시안 https://claude.ai/artifact/8pvs6MCN98Ki3SAMYLnBhq):
 * 아래 탭 다섯(홈 · 대화 · 중앙 · 둘러보기 · 관리, 2027-01-02 사용자 승인 시안 phone-tab-icons), 머리줄은 두 가지(탭의 첫 화면: 큰 이름 · 검색 · ＋ / 안쪽 화면: 뒤로 · 이름 · 자주 쓰는 일 하나 · ⋯, 2027-01-02).
 * 여기에는 어느 화면이 어느 탭이고 어디로 돌아가는지와, 화면이 머리줄에 주는 이름 · ⋯ 줄만 둔다. 그리는 것은 PhoneBar.tsx · PhoneTabs.tsx.
 */
export type TabKey = 'home' | 'agent' | 'central' | 'browse' | 'manage'

const HOME: ReadonlySet<Route['page']> = new Set<Route['page']>(['home', 'turns', 'memos', 'start'])
const MANAGE: ReadonlySet<Route['page']> = new Set<Route['page']>(['manage', 'settings', 'docs', 'about', 'feedback', 'account', 'repos'])

/** CentralChat.tsx의 CENTRAL_PAGE (서로 부르지 않게 글자로 적고 phoneMemo.test.ts가 견준다) */
const CENTRAL = 'central'
/** 중앙 대화인가. central은 지금 중앙 대화의 id (useCentralId) */
export const isCentral = (r: Route, central?: string): boolean => r.page === 'agent' && !!r.id && (r.id === CENTRAL || r.id === central)

/** 이 화면에서 켤 탭. 프로젝트와 라이브러리와 공부의 화면은 모두 둘러보기 안이다 */
export function tabOf(r: Route, central?: string): TabKey {
  if (r.page === 'agent') return isCentral(r, central) ? 'central' : 'agent'
  return HOME.has(r.page) ? 'home' : MANAGE.has(r.page) ? 'manage' : 'browse'
}

/** 탭을 누르면 가는 첫 화면. 중앙은 하던 대화가 있으면 그 대화로 간다 (tabRoute) */
export const TAB_ROOT: Record<TabKey, Route> = { home: { page: 'home' }, agent: { page: 'agent' }, central: { page: 'agent', id: CENTRAL }, browse: { page: 'shelves' }, manage: { page: 'manage' } }
export const tabRoute = (k: TabKey, central?: string): Route => (k === 'central' && central ? { page: 'agent', id: central } : TAB_ROOT[k])

/** 대화 하나를 보는 화면인가 (2027-01-02 사용자 승인): 중앙 말고는 아래 탭을 두지 않고, 대화의 머리줄을 폰 머리줄 한 줄에 합친다 */
export const isTalk = (r: Route): boolean => r.page === 'agent' && !!r.id && r.id !== CHATS_PAGE && r.id !== OUTPUTS_PAGE && r.id !== REPO_PAGE

/** 탭의 첫 화면인가 (큰 이름의 머리줄) */
export const isRoot = (r: Route, central?: string): boolean =>
  r.page === 'home' || r.page === 'shelves' || r.page === 'manage' || (r.page === 'agent' && !r.id) || isCentral(r, central)

/** 돌아갈 이력이 없을 때(링크로 바로 연 화면) 「뒤로」가 가는 한 단계 위 */
export function upOf(r: Route): Route {
  switch (r.page) {
    case 'projects': return r.tid && r.project ? { page: 'projects', project: r.project } : { page: 'shelves' }
    case 'memos': return r.id ? { page: 'memos', ...(r.calendar && { calendar: true }) } : { page: 'home' }
    case 'settings': return r.part ? { page: 'settings' } : { page: 'manage' }
    case 'docs': return r.view ? { page: 'docs' } : { page: 'manage' }
    case 'about': return { page: 'docs' }
    case 'feedback': return r.key || r.proposals ? { page: 'feedback' } : { page: 'manage' }
    case 'study': return r.book ? (r.chapter || r.view || r.note || r.file ? { page: 'study', book: r.book } : { page: 'study', list: true }) : r.draft ? { page: 'study', list: true } : r.list ? { page: 'study' } : { page: 'shelves' }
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
/** 지금 보는 글: ⋯ 맨 위의 「에이전트와 대화」가 이 글을 붙여 rid에서 새 대화를 연다. name은 ⋯의 묶음 이름 (「이 노트」) */
export interface TalkAbout { rid: string; name: string; doc: AutoDoc }
export interface ScreenBar { /** 안쪽 화면의 이름 (노트 · 글 · 대화 · 책의 제목) */ title?: string; /** ⋯ 시트의 줄. heading이 있는 줄부터 새 묶음이다 */ items?: (MoreItem | null | false | undefined)[]; talk?: TalkAbout }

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
  const key = bar && shown ? JSON.stringify([bar.title, bar.talk?.doc.file, bar.talk?.doc.title, rows(bar).map((x) => [x.label, !!x.disabled, !!x.checked, x.select?.value])]) : ''
  useEffect(() => {
    // 줄의 이름만 바뀌면 제자리에 둔다: 지웠다 다시 넣으면 ⋯의 차례가 뒤바뀐다
    if (key) bars.set(id, () => latest.current ?? {})
    else if (!bars.delete(id)) return
    emit()
  }, [id, key])
  useEffect(() => () => { if (bars.delete(id)) emit() }, [id])
}

/** 머리줄의 이름과 ⋯ 사이 자리: 안쪽 화면이 가장 자주 쓰는 일 하나(중앙의 「작업 현황」, 명세의 「맡기기」)를 여기에 그린다 (phone/BarAct.tsx). 머리줄이 없으면(맥 폭 · 탭의 첫 화면) null */
let slot: HTMLElement | null = null
export const setBarSlot = (el: HTMLElement | null): void => { if (slot !== el) { slot = el; emit() } }
const slotNow = () => slot
export const useBarSlot = (): HTMLElement | null => useSyncExternalStore(subscribe, slotNow, slotNow)

/** 지금 화면이 준 이름과 줄. 나중에 뜬 것(안쪽 부품)이 이긴다 */
export function useScreenBarNow(): { title?: string; items: MoreItem[]; talk?: TalkAbout } {
  useSyncExternalStore(subscribe, () => version, () => version)
  const all = [...bars.values()].map((f) => f()), items = all.flatMap(rows)
  all.reverse()
  return { title: all.find((b) => b.title)?.title, items, talk: all.find((b) => b.talk)?.talk }
}
