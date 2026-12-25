/** 작업 화면의 배치 상태: 되살리기 · 기억하기 · 폰 폭의 오른쪽 사이드바 (Workspace.tsx에서 나눔). 탭과 칸을 옮기는 규칙은 Workspace.tsx */
import { useCallback, useMemo, useRef, useState } from 'react'
import { usePhone } from './phoneLayout'
import { obj, store } from './store'
import { isSection, tabKey, type Layout, type Tab } from './workspaceTabs'

const DEFAULT: Layout = { panes: [{ tabs: [], active: null }, { tabs: [], active: null }], focus: 0, split: true, ctx: false, frac: 0.5, ctxWidth: 300, v: 2 }
const storeKey = (rid: string) => `rw-ws-${rid}`

export const isNoteTab = (t: Tab) => t.k === 'part'
export const isPdfTab = (t: Tab) => t.k === 'mspdf'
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

/** 폰 폭에서 보는 배치: 오른쪽 사이드바의 열림(phoneCtx)만 따로 둔다. 폰이 닫은 것이 넓은 창에 열어 둔 것을 지우지 않는다 (phoneLayout.ts useStoredFlag와 같은 규칙) */
const onPhone = (l: Layout, phoneCtx: boolean): Layout => (l.ctx === phoneCtx ? l : { ...l, ctx: phoneCtx })
/** 배치를 바꾼 결과. phone이면 오른쪽 사이드바의 열림은 phoneCtx에만 남고 layout.ctx(기억하는 값)는 그대로다 */
export function changeLayout<S extends { layout: Layout; phoneCtx: boolean }>(s: S, f: (l: Layout) => Layout, phone: boolean): S {
  const seen = phone ? onPhone(s.layout, s.phoneCtx) : s.layout, next = f(seen)
  if (next === seen) return s
  return phone ? { ...s, layout: { ...next, ctx: s.layout.ctx }, phoneCtx: next.ctx } : { ...s, layout: next }
}

/** 프로젝트마다 배치를 기억하는 상태. App이 들고 제목줄 단추(칸 켜고 끄기)와 작업 화면이 함께 쓴다 */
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
