/** 작업 화면의 배치 상태: 되살리기 · 기억하기 (Workspace.tsx에서 나눔). 탭과 칸을 옮기는 규칙은 Workspace.tsx */
import { useCallback, useState } from 'react'
import { obj, store } from './store'
import { isSection, tabKey, type Layout, type Tab } from './workspaceTabs'

const DEFAULT: Layout = { panes: [{ tabs: [], active: null }, { tabs: [], active: null }], focus: 0, split: true, frac: 0.5 }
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
  // 갈래 화면을 가린 표시(homeOff)는 그 창의 그때 주소에 딸린 것이라 되살리지 않는다 (11/30, #811 검토: 저장돼 다음에 연 갈래 화면이 가려질 수 있었다).
  // 예전에 여기 있던 오른쪽 사이드바의 열림 · 폭(ctx · ctxWidth, 12/27에 rightSide.ts와 sideWidth.tsx로)도 두지 않는다
  return { ...DEFAULT, panes, split: v.split ?? DEFAULT.split, frac: v.frac ?? DEFAULT.frac, ...(v.showBothPanes !== undefined && { showBothPanes: v.showBothPanes }) }
}

/** 저장한 배치의 겉꼴: 칸이 둘 (칸 안은 restoreLayout이 거른다) */
const twoPanes = (v: unknown): v is Layout => { const o = obj(v); return !!o && Array.isArray(o.panes) && o.panes.length === 2 }
export function load(rid: string): Layout {
  // 전에 저장한 갈래 탭(첫 화면 · 할 일 · 지도 · 기록 …)은 뺀다 (갈래는 이제 탭이 아니다). 꼴이 틀려 되살리다 깨지면 처음 배치
  try { return store.get(storeKey(rid), DEFAULT, (v) => (twoPanes(v) ? restoreLayout(v) : undefined)) } catch { return DEFAULT }
}

/** 프로젝트마다 배치를 기억하는 상태. App이 들고 작업 화면과 함께 쓴다. 오른쪽 사이드바의 열림은 여기가 아니라 rightSide.ts에 있다 (12/27) */
export function useLayout(rid: string | null) {
  const [state, setLayoutState] = useState(() => ({ rid, layout: rid ? load(rid) : DEFAULT }))
  // 자식의 주소 열기 effect 뒤에 배치를 다시 읽어 선택을 덮어쓰지 않는다.
  if (state.rid !== rid) setLayoutState({ rid, layout: rid ? load(rid) : DEFAULT })
  const setLayout = useCallback((f: (l: Layout) => Layout) => {
    setLayoutState((prev) => {
      if (prev.rid !== rid) return prev
      const layout = f(prev.layout)
      if (layout === prev.layout) return prev
      if (rid) store.set(storeKey(rid), layout)
      return { ...prev, layout }
    })
  }, [rid])
  return [state.layout, setLayout] as const
}
