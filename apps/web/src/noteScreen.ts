import { useEffect, useSyncExternalStore } from 'react'
import { store } from './store'
import { t } from './i18n'

/**
 * 노트 화면(10/5 시안 "노트 화면")이 여러 부품에 걸쳐 함께 쓰는 작은 상태:
 * - 오른쪽 사이드바의 갈래 (정보 · 적기). 노트 머리줄의 말풍선이 "적기"로 바꾼다
 * - 지금 연 노트의 절 목차 (왼쪽 사이드바 맨 아래). 지금 칸에서 보이는 노트 탭이 알린다
 */

export function tiny<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: T) { if (next === value) return; value = next; listeners.forEach((f) => f()) },
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
  }
}

// ---------- 오른쪽 사이드바 갈래 ----------

/**
 * 정보 · 기록 · 수정 검토 · 에이전트 (10/22 안 A: 에이전트 패널도 오른쪽 사이드바의 탭) · 터미널 (이 컴퓨터에서 연 화면만, TerminalPane.tsx).
 * 수정 검토(review, 12/1 사용자 결정 「정보 = 지금 상태와 지난 이력, 기록 = 대화, 아직 정하지 않은 고침은 따로」): 지금 연 문서의 기다리는 제안 · 에이전트 고침
 */
export type RightMode = 'info' | 'records' | 'review' | 'agent' | 'terminal' | ExtMode
/** 확장이 낸 칸 (plugins/index.tsx의 railPane): ext:<확장 id>. 다시 열 때 기억하지 않는다 */
export type ExtMode = `ext:${string}`
export const isExtMode = (x: string): x is ExtMode => x.startsWith('ext:')
/** 레일에 버튼이 있는 칸 (터미널은 없다) */
const isSlot = (x: string): x is RightMode => x === 'info' || x === 'records' || x === 'review' || x === 'agent' || isExtMode(x)
export const normalizeRightMode = (value: string): RightMode => value === 'info' ? 'info' : 'records'
const MODE_KEY = 'rw-right-mode'
const mode = tiny<RightMode>(normalizeRightMode(store.get<string>(MODE_KEY, 'info')))
/** 에이전트 · 터미널 탭은 기억하지 않는다: 다시 열면 정보나 기록에서 시작한다(예전 패널도 닫힌 채 시작했다) */
export function setRightMode(m: RightMode) { mode.set(m); if (m === 'info' || m === 'records') store.set(MODE_KEY, m) }
export const useRightMode = () => useSyncExternalStore(mode.subscribe, mode.get, mode.get)
/** 터미널 갈래에서 나간다: 마지막에 본 정보 · 기록으로. 터미널 갈래에는 갈래 아이콘 줄이 없어 닫기 단추(TerminalPane.tsx의 SideTerminalClose)가 부른다 */
export const leaveTerminal = () => setRightMode(normalizeRightMode(store.get<string>(MODE_KEY, 'info')))
/** 지금 고른 갈래 (OPEN_RIGHT를 듣는 쪽이 읽는다) */
export const rightModeNow = () => mode.get()

/** 지금 화면의 오른쪽 사이드바가 가진 칸 (열려 있는 사이드바가 알린다. 닫혀 있으면 null이고 오른쪽 레일은 화면 종류의 기본 칸을 쓴다) */
const slots = tiny<string>('')
export function publishRightSlots(next: RightMode[] | null) { slots.set(next ? next.join(',') : '') }
export const useRightSlots = (): RightMode[] | null => { const s = useSyncExternalStore(slots.subscribe, slots.get, slots.get); return s ? s.split(',').filter(isSlot) : null }
/** 지금 화면에 열린 것의 기록 중 내 차례 수: 오른쪽 레일 기록 버튼의 주황 배지 (11/30, 지금은 PDF 화면이 알린다) */
const recordsTurn = tiny<number>(0)
export const useRecordsTurn = () => useSyncExternalStore(recordsTurn.subscribe, recordsTurn.get, recordsTurn.get)
export function useRecordsTurnOwner(n: number) { useEffect(() => { recordsTurn.set(n); return () => recordsTurn.set(0) }, [n]) }
/** 아직 저장하지 않은 내 수정의 수 (앱 문서의 편집기가 알린다, 12/27): 「수정 검토」 단추를 흐리지 않게 둔다. 내 차례가 아니어서 배지는 없다 */
const ownEdits = tiny<number>(0)
export const useOwnEdits = () => useSyncExternalStore(ownEdits.subscribe, ownEdits.get, ownEdits.get)
export function useOwnEditsOwner(n: number) { useEffect(() => { ownEdits.set(n); return () => ownEdits.set(0) }, [n]) }
/** 사이드바는 열려 있지만 보일 것이 없다 (논문 목록에서 아무것도 고르지 않았을 때): 오른쪽 레일이 어느 칸에도 불을 켜지 않는다 */
const hidden = tiny<boolean>(false)
export const useRightHidden = () => useSyncExternalStore(hidden.subscribe, hidden.get, hidden.get)
export const rightHiddenNow = () => hidden.get()
export function useRightHiddenOwner(v: boolean) { useEffect(() => { hidden.set(v); return () => hidden.set(false) }, [v]) }
/** 열려 있는 동안 자기 칸을 알린다. null이면 알리지 않는다(바깥 화면이 대신 알릴 때) */
export function useRightSlotsOwner(list: RightMode[] | null) {
  const key = list ? list.join(',') : null
  useEffect(() => {
    if (key === null) return
    publishRightSlots(key ? key.split(',').filter(isSlot) : null)
    return () => publishRightSlots(null)
  }, [key])
}

// ---------- 정보 칸 머리줄의 도구 (11/28: 이력 시계와 고치기 연필은 머리줄 하나에) ----------

/** 지금 정보 칸에 든 것이 머리줄에 둘 도구: history 이력을 볼 수 있다, edit 고칠 값이 있다 */
export interface InfoTools { history: boolean; edit: boolean }
const infoTools = tiny<string>('')
export const useInfoTools = (): InfoTools => { const s = useSyncExternalStore(infoTools.subscribe, infoTools.get); return { history: s.includes('h'), edit: s.includes('e') } }
/** 정보 칸의 내용이 떠 있는 동안 자기 도구를 알린다 */
export function useInfoToolsOwner(tools: InfoTools) {
  const key = `${tools.history ? 'h' : ''}${tools.edit ? 'e' : ''}`
  useEffect(() => { infoTools.set(key); return () => infoTools.set('') }, [key])
}
/** 정보 칸을 고치는 중인가. 평소에는 값만 보이고 머리줄의 연필이 켠다 */
const infoEditing = tiny<boolean>(false)
export const useInfoEditing = () => useSyncExternalStore(infoEditing.subscribe, infoEditing.get, infoEditing.get)
export const setInfoEditing = (on: boolean) => infoEditing.set(on)
/** 연필을 끌 때 정보 칸이 할 일(적던 설명 저장). 저장하지 못했으면 false를 돌려 고치는 채로 둔다 */
let infoLeave: (() => Promise<boolean>) | null = null
export const setInfoLeave = (f: (() => Promise<boolean>) | null) => { infoLeave = f }
export async function toggleInfoEditing() {
  if (!infoEditing.get()) return infoEditing.set(true)
  if (!infoLeave || await infoLeave()) infoEditing.set(false)
}

// ---------- 기록 칸 머리줄의 「넓게 보기」 (11/28): 지금 기록 칸이 왼쪽 기록 화면을 여는 법을 알린다. 없으면 버튼을 두지 않는다 ----------
const recordsWide = tiny<(() => void) | null>(null)
export const useRecordsWide = () => useSyncExternalStore(recordsWide.subscribe, recordsWide.get)
export const setRecordsWide = (open: (() => void) | null) => recordsWide.set(open)

/** 오른쪽 사이드바를 열고 그 갈래를 보여 달라 (App.tsx가 듣는다) */
export const OPEN_RIGHT = 'rw:open-right'
export function openRight(m: RightMode) {
  setRightMode(m)
  window.dispatchEvent(new CustomEvent(OPEN_RIGHT))
}

// ---------- 절 목차 ----------

export interface NoteSection { title: string; level: number }
export interface NoteToc {
  /** 알린 노트 (탭 key). 그 노트만 지울 수 있다 */
  owner: string
  sections: NoteSection[]
  /** 지금 절 (스크롤·커서를 따라감), 없으면 -1 */
  current: number
  jump(i: number): void
}
const toc = tiny<NoteToc | null>(null)
export function publishToc(next: NoteToc | null, owner: string) {
  const now = toc.get()
  if (next === null) { if (now?.owner === owner) toc.set(null); return }
  if (now && now.owner === next.owner && now.current === next.current && now.jump === next.jump
    && now.sections.length === next.sections.length && now.sections.every((s, i) => s.title === next.sections[i]!.title && s.level === next.sections[i]!.level)) return
  toc.set(next)
}
/**
 * 가운데 화면의 제목 목차 (11/30 결정 「모든 왼쪽 사이드바에 목록 · 목차, 목차 = 가운데 화면의 제목들」): 프로젝트 밖 화면의 본문 제목을
 * PageHeadingToc(pageToc.tsx)가 읽어 알린다. 노트 · 논문 · 소개처럼 자기 목차를 알리는 화면(publishToc)이 있으면 그것이 앞선다
 */
const pageToc = tiny<NoteToc | null>(null)
export function publishPageToc(next: NoteToc | null) {
  const now = pageToc.get()
  if (now && next && now.current === next.current && now.jump === next.jump && now.sections.length === next.sections.length
    && now.sections.every((s, i) => s.title === next.sections[i]!.title && s.level === next.sections[i]!.level)) return
  pageToc.set(next)
}
const tocNow = () => toc.get() ?? pageToc.get()
const onToc = (f: () => void) => { const a = toc.subscribe(f), b = pageToc.subscribe(f); return () => { a(); b() } }
export const useNoteToc = () => useSyncExternalStore(onToc, tocNow, tocNow)
/** 왼쪽 사이드바를 「목차」 탭으로 (논문 PDF 머리줄의 목차 단추, 11/9 22:50 시안 11절). SideTabs가 듣는다 */
export const SHOW_SIDE_TOC = 'rw:show-side-toc'
export const showSideToc = () => window.dispatchEvent(new Event(SHOW_SIDE_TOC))
/** 지금 알린 목차 (화면 밖에서 한 번 읽기: 수정 검토의 "노트에서 이 자리로") */
export const noteToc = () => toc.get()

/** LaTeX 본문의 \section·\subsection 줄 (줄 번호는 1부터) */
export function latexSections(text: string): (NoteSection & { line: number })[] {
  const out: (NoteSection & { line: number })[] = []
  text.split('\n').forEach((l, i) => {
    const m = /^\s*\\(section|subsection)\*?\{([^}]*)\}/.exec(l)
    if (m) out.push({ title: m[2]!.trim() || t('(제목 없음)', '(untitled)'), level: m[1] === 'section' ? 2 : 3, line: i + 1 })
  })
  return out
}
/** 줄 번호가 든 절 */
export const sectionAtLine = (secs: { line: number }[], line: number) => secs.reduce((cur, s, i) => (s.line <= line ? i : cur), -1)

// ---------- 왼쪽 사이드바 「파일」 보기의 파일 나무 ----------

/**
 * 파일 나무는 왼쪽 사이드바 한 곳에만 있고(10/29 결정, 머리줄 ⋯ › 「파일」로 연다: 11/30, SectionToc.tsx),
 * 저장소 쪽 가운데에는 연 파일만 보인다. 나무에서 파일을 누르면 저장소 쪽을 열고 그 파일을 탭으로 연다.
 * 사이드바가 접혀 있으면(sides 0) 저장소 쪽이 나무를 본문 왼쪽에 그린다.
 */
const repoOpen = tiny(false)
const sides = tiny(0)
/** 저장소 쪽에서 지금 보이는 파일 (나무가 그 줄을 고른다) */
const repoCurrent = tiny<{ rid: string; path: string } | null>(null)
/** 나무에서 누른 파일: 저장소 쪽이 받아 탭으로 연다 */
const repoWant = tiny<{ rid: string; path: string; n: number } | null>(null)
export const useRepoOpen = () => useSyncExternalStore(repoOpen.subscribe, repoOpen.get)
/** 목차 탭을 가진 사이드바가 화면에 있는 동안 (SideTabs가 부른다) */
export function sideMounted() { sides.set(sides.get() + 1); return () => sides.set(sides.get() - 1) }
export const useSideShown = () => useSyncExternalStore(sides.subscribe, sides.get, sides.get) > 0
export const useRepoCurrent = () => useSyncExternalStore(repoCurrent.subscribe, repoCurrent.get)
export const useRepoWant = () => useSyncExternalStore(repoWant.subscribe, repoWant.get)
/** 저장소 쪽: 열려 있는 동안 켜 두고, 지금 보이는 파일을 알린다 */
export function useRepoPage(rid: string, current: string | null) {
  useEffect(() => { repoOpen.set(true); return () => { repoOpen.set(false); repoCurrent.set(null) } }, [])
  useEffect(() => { repoCurrent.set(current ? { rid, path: current } : null) }, [rid, current])
}
/** 나무에서 파일을 열 때: 저장소 쪽이 받는다 (쪽이 아직 없으면 열면서 받는다) */
export function wantRepoFile(rid: string, path: string) { repoWant.set({ rid, path, n: (repoWant.get()?.n ?? 0) + 1 }) }
export function takeRepoWant() { repoWant.set(null) }

// ---------- 오른쪽 사이드바의 노트 칸 ----------

/**
 * 오른쪽 사이드바 "정보" 아래에 노트 화면이 자기 것을 그려 넣는 자리 (보조 노트의 증명할 진술 · 기대는 노트 · 다른 방법 · 다음 할 일).
 * 지금 칸에서 보이는 노트만 그린다 (createPortal)
 */
const slot = tiny<HTMLElement | null>(null)
export const setRightSlot = (el: HTMLElement | null) => slot.set(el)
export const useRightSlot = () => useSyncExternalStore(slot.subscribe, slot.get)


// ---------- 정보 칸의 보기 단추: 정보 · 링크 · 인용한 논문 (명세 70 정보 패널, 12/12 시안 2판 「오른쪽 단추로」) ----------

/** 노트 문서(개념노트 · 프로젝트 Markdown 노트)의 정보 칸은 세 보기로 나뉜다. 마지막에 본 보기를 기억한다 */
export type InfoView = 'info' | 'links' | 'cites'
const VIEW_KEY = 'rw-info-view'
const isInfoView = (v: string): v is InfoView => v === 'info' || v === 'links' || v === 'cites'
const infoView = tiny<InfoView>(((v) => (isInfoView(v) ? v : 'info'))(store.get<string>(VIEW_KEY, 'info')))
export const useInfoView = () => useSyncExternalStore(infoView.subscribe, infoView.get, infoView.get)
export function setInfoView(v: InfoView) { infoView.set(v); store.set(VIEW_KEY, v) }
/** 지금 정보 칸이 보기 단추를 쓰면 링크 수(0 이상), 아니면 -1. 정보 칸의 내용이 알린다 */
const viewLinks = tiny<number>(-1)
export const useInfoViews = (): number | null => { const n = useSyncExternalStore(viewLinks.subscribe, viewLinks.get, viewLinks.get); return n < 0 ? null : n }
export function useInfoViewsOwner(links: number | null) {
  const n = links ?? -1
  useEffect(() => { viewLinks.set(n); return () => viewLinks.set(-1) }, [n])
}
/** 인용한 논문 수: 지금 칸에서 보이는 노트 본문이 알린다 */
const citeCount = tiny<number>(0)
export const useCiteCount = () => useSyncExternalStore(citeCount.subscribe, citeCount.get, citeCount.get)
export function useCiteCountOwner(n: number | null) {
  useEffect(() => { if (n === null) return; citeCount.set(n); return () => citeCount.set(0) }, [n])
}
/** 인용 목록이 그려질 자리: 「인용한 논문」 보기가 두고, 노트 본문이 그 안에 목록을 그린다 (createPortal) */
const citesSlot = tiny<HTMLElement | null>(null)
export const setCitesSlot = (el: HTMLElement | null) => citesSlot.set(el)
export const useCitesSlot = () => useSyncExternalStore(citesSlot.subscribe, citesSlot.get, citesSlot.get)
/** 고른 인용 (본문의 [n]을 누르면). n은 같은 키를 다시 눌러도 목록이 다시 보이게 */
const citePick = tiny<{ key: string; n: number } | null>(null)
export const useCitePick = () => useSyncExternalStore(citePick.subscribe, citePick.get, citePick.get)
export function pickCite(key: string | null) { citePick.set(key === null ? null : { key, n: (citePick.get()?.n ?? 0) + 1 }) }
/** 본문의 [n]을 눌렀을 때: 오른쪽 정보 칸의 「인용한 논문」을 열고 그 논문을 고른다 */
export function openCite(key: string) { pickCite(key); setInfoView('cites'); openRight('info') }
/** 지금 본문 화면에 보이는 인용 키 (인용 목록의 파란 점) */
const visibleCites = tiny<string>('')
export const useVisibleCites = () => useSyncExternalStore(visibleCites.subscribe, visibleCites.get, visibleCites.get)
export const setVisibleCites = (keys: string[]) => visibleCites.set([...new Set(keys)].sort().join(' '))
