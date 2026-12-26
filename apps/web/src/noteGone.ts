// 노트를 지우면 작업 공간이 그 탭과 그 노트의 PDF 탭을 닫는다: 두면 없는 파일의 편집기가 남아, 더 적은 글을 저장하지 못한다
import { useEffect, useRef, type RefObject } from 'react'
import type { AutosaveGroup } from './autosave'
import { go } from './router'
import { dropWorkspaceTabs, tabKey, type Layout, type Tab } from './workspaceTabs'

const listeners = new Set<(rid: string, tab: Tab) => void>()
/** 노트를 지웠다 (docTools.tsx · Manuscript.tsx) */
export const noteGone = (rid: string, tab: Tab) => listeners.forEach((f) => f(rid, tab))

export function useNoteGone(rid: string, current: RefObject<{ layout: Layout }>, groups: Map<string, AutosaveGroup>,
  setLayout: (f: (l: Layout) => Layout) => void, ownPdfOf?: (t: Tab) => Tab | null) {
  const pdfOf = useRef(ownPdfOf)
  pdfOf.current = ownPdfOf
  useEffect(() => {
    const drop = (at: string, tab: Tab) => {
      if (at !== rid) return
      const pdf = pdfOf.current?.(tab)
      const keys = [tab, ...(pdf ? [pdf] : [])].map(tabKey)
      const { route } = dropWorkspaceTabs(current.current.layout, keys, rid, groups)
      setLayout((l) => dropWorkspaceTabs(l, keys, rid).layout)
      if (route) go(route)
    }
    listeners.add(drop)
    return () => { listeners.delete(drop) }
  }, [rid, current, groups, setLayout])
}
