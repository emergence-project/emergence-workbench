// 오른쪽 사이드바의 상태 하나 (12/27 사용자 승인 시안 right-rail-v3): 열렸는지와 어느 칸인지를 화면 종류마다 기억한다.
// 그 전에는 프로젝트(배치의 ctx) · 지식 · 소개 · 그 밖 · 대화가 저마다 다른 키로 기억하고, 처음에 열려 있는 화면과 닫혀 있는 화면이 섞여 있었다.
// 지금 화면의 종류는 주소에서 바로 읽는다: 화면을 옮긴 뒤 곧바로 부른 openRight도 옮긴 화면의 것을 연다
import { useSyncExternalStore } from 'react'
import { phoneNow, usePhone } from './phoneLayout'
import { parseRoute, type Route } from './router'
import { obj, store } from './store'

/**
 * 정보 · 기록 · 수정 검토 · 에이전트 (10/22 안 A: 에이전트 패널도 오른쪽 사이드바의 탭) · 터미널 (이 컴퓨터에서 연 화면만, TerminalPane.tsx).
 * 수정 검토(review, 12/1 사용자 결정 「정보 = 지금 상태와 지난 이력, 기록 = 대화, 아직 정하지 않은 고침은 따로」): 지금 연 문서의 기다리는 제안 · 에이전트 고침.
 * 링크(links) · 인용한 논문(cites): 노트에만 있는 칸 (12/28 사용자 결정, 그 전에는 정보 머리줄의 보기 단추, InfoViews.tsx)
 */
const MODES = ['info', 'links', 'cites', 'records', 'review', 'agent', 'terminal'] as const
export type RightMode = (typeof MODES)[number] | ExtMode
/** 확장이 낸 칸 (plugins/index.tsx의 railPane): ext:<확장 id> */
export type ExtMode = `ext:${string}`
export const isExtMode = (x: string): x is ExtMode => x.startsWith('ext:')
export const isRightMode = (x: unknown): x is RightMode =>
  typeof x === 'string' && (MODES.some((m) => m === x) || isExtMode(x))

/** 화면 종류. 이 안에서는 다른 화면으로 가도 열림과 칸이 그대로다 */
const PLACES = ['project', 'chat', 'agent', 'library', 'docs', 'app'] as const
export type RightPlace = (typeof PLACES)[number]
const LIBRARY_PAGES = new Set<Route['page']>(['library', 'kmap', 'study', 'shelf', 'figures', 'shelves', 'review'])

/** 에이전트 화면에서 대화 id 자리에 두는 쪽: CENTRAL_PAGE · OUTPUTS_PAGE · CHATS_PAGE · REPO_PAGE (서로 부르지 않게 글자로 적고 rightSide.test.ts가 견준다) */
export const AGENT_SUBPAGES = ['central', 'outputs', 'chats', 'repo']
/** 대화 하나를 연 에이전트 화면 (새 대화 · 중앙 시작 · 작업물 · 대화 목록 · 저장소는 아니다) */
export const isChatRoute = (r: Route): boolean => r.page === 'agent' && !!r.id && !AGENT_SUBPAGES.includes(r.id)

export function rightPlaceOf(r: Route): RightPlace {
  // 작업물 받은편지함은 라이브러리의 작업물 화면처럼 고른 것의 정보를 본다
  if (r.page === 'agent') return isChatRoute(r) ? 'chat' : r.id === 'outputs' ? 'library' : 'agent'
  if ('rid' in r) return 'project'
  if (LIBRARY_PAGES.has(r.page)) return 'library'
  return r.page === 'docs' || r.page === 'about' ? 'docs' : 'app'
}

/** last = 터미널이 아닌 마지막 칸: 다시 열 때 셸이 저절로 뜨지 않게 터미널은 기억하지 않는다 */
interface Side { open: boolean; mode: RightMode; last: RightMode }
type Sides = Partial<Record<RightPlace, Side>>

export const RIGHT_KEY = 'rw-right-side'
/** 처음에는 어디서나 닫혀 있다. 문서가 없는 화면은 에이전트, 문서가 있는 화면은 정보에서 시작한다 */
const first = (p: RightPlace): Side => { const mode = p === 'app' || p === 'agent' ? 'agent' : 'info'; return { open: false, mode, last: mode } }

/** 저장한 값: { <화면 종류>: { open, mode } }. 모르는 종류와 칸은 버린다 */
export function readSides(v: unknown): Sides {
  const all = obj(v), out: Sides = {}
  for (const p of PLACES) {
    const s = obj(all?.[p])
    if (!s) continue
    const mode = isRightMode(s.mode) && s.mode !== 'terminal' ? s.mode : first(p).mode
    out[p] = { open: s.open === true, mode, last: mode }
  }
  return out
}

let sides: Sides = store.get<Sides>(RIGHT_KEY, {}, readSides)
/** 화면마다 따로 기억하던 옛 키. 값은 옮기지 않는다: 업데이트 뒤 처음 한 번은 모두 닫고 시작한다 (12/27 사용자 결정) */
for (const old of ['rw-global-right', 'rw-about-right', 'rw-agent-side', 'rw-agent-pane', 'rw-right-mode', 'rw-info-view']) store.remove(old)

/** 폰 폭의 열림: 기억하지 않고, 넓은 창에 열어 둔 것을 지우지 않는다 */
let phoneOpen = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((f) => f())
const subscribe = (f: () => void) => {
  listeners.add(f)
  window.addEventListener('hashchange', f)
  return () => { listeners.delete(f); window.removeEventListener('hashchange', f) }
}

let seen: { hash: string; place: RightPlace } | null = null
function placeNow(): RightPlace {
  const hash = typeof location === 'undefined' ? '' : location.hash
  if (seen?.hash !== hash) seen = { hash, place: rightPlaceOf(parseRoute(hash)) }
  return seen.place
}

const sideOf = (p: RightPlace): Side => sides[p] ?? first(p)
function put(p: RightPlace, patch: Partial<Side>) {
  const next = { ...sideOf(p), ...patch }
  sides = { ...sides, [p]: next }
  // 다른 창이 바꾼 다른 화면의 값은 그대로 둔다
  store.set(RIGHT_KEY, { ...store.get<Sides>(RIGHT_KEY, {}, readSides), [p]: { open: next.open, mode: next.last } })
  tell()
}

/** 지금 화면의 칸 */
export const rightModeNow = (): RightMode => sideOf(placeNow()).mode
export const useRightMode = () => useSyncExternalStore(subscribe, rightModeNow, rightModeNow)
export function setRightMode(m: RightMode) { if (rightModeNow() !== m) put(placeNow(), { mode: m, ...(m !== 'terminal' && { last: m }) }) }
/** 터미널 칸에서 나간다: 터미널을 열기 전의 칸으로 (TerminalPane.tsx의 SideTerminalClose) */
export const leaveTerminal = () => setRightMode(sideOf(placeNow()).last)

/** 지금 화면의 오른쪽 사이드바가 열려 있는지 */
export const rightOpenNow = (): boolean => (phoneNow() ? phoneOpen : sideOf(placeNow()).open)
export function useRightOpen(): boolean {
  usePhone() // 창을 폰 폭으로 좁히거나 넓히면 다시 읽는다
  return useSyncExternalStore(subscribe, rightOpenNow, rightOpenNow)
}
export function setRightOpen(open: boolean) {
  if (rightOpenNow() === open) return
  if (!phoneNow()) return put(placeNow(), { open })
  phoneOpen = open
  tell()
}
export const toggleRight = () => setRightOpen(!rightOpenNow())
/** 다음에 여는 대화 화면에서 오른쪽 사이드바가 열려 있게 */
export const openChatSideNext = () => put('chat', { open: true })

/** 오른쪽 사이드바를 열고 그 칸을 보여 달라. 대화를 연 화면은 자기 칸이 따로 있어 스스로 듣는다 (WorkAside.tsx의 useSideColumn) */
export const OPEN_RIGHT = 'rw:open-right'
export function openRight(m: RightMode) {
  if (placeNow() !== 'chat') { setRightMode(m); return setRightOpen(true) }
  if (m === 'agent' || m === 'terminal') window.dispatchEvent(new CustomEvent(OPEN_RIGHT, { detail: m }))
}
