import { useEffect, useRef, type RefObject } from 'react'
import type { RecordSelection } from './RecordContext'
import { readRecordSelection } from './recordMarks'
import { onTouchPick } from './touchPick'

/**
 * Watch text selections inside `box` (read view, `.ob-md`, and the conclusion line of a task report) and report them as source anchors.
 * The editor (`.cn-edit`) and the record menus report their own selections, so they are skipped.
 * Shared by research-note records (Comments.tsx) and concept-note memos (ConceptRecords.tsx).
 */
export function useRecordSelection(box: RefObject<HTMLElement | null>, source: string, contentOffset: number, onSelect: (selection: RecordSelection | null) => void) {
  const report = useRef(onSelect)
  report.current = onSelect
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const onUp = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Shift' && !event.key.startsWith('Arrow')) return
      if ((event.target as Element).closest?.('[data-ui="고른 글 메뉴"], [data-ui="하이라이트 메뉴"], .cn-edit')) return
      clearTimeout(timer)
      timer = setTimeout(() => { const got = read(); if (got !== undefined) report.current(got) }, 0)
    }
    /** undefined: 편집기의 글이라 여기서 다루지 않는다 */
    const read = (): RecordSelection | null | undefined => {
      const s = window.getSelection()
      if (!s?.rangeCount || !box.current) return null
      // 고른 범위의 처음이 든 글: 마지막 문단을 세 번 누르면 끝은 노트 밖의 다음 칸에 닿는다
      const start = s.getRangeAt(0).startContainer
      const element = start instanceof Element ? start : start.parentElement
      if (box.current.contains(start) && element?.closest('.cn-edit')) return undefined
      const root = element?.closest<HTMLElement>('.ob-md, .tk-rep-concl')
      return root && box.current.contains(root) ? readRecordSelection(root, s, source, contentOffset) : null
    }
    const offTouch = onTouchPick(() => { const got = read(); if (got) report.current(got) })
    document.addEventListener('mouseup', onUp)
    document.addEventListener('keyup', onUp)
    return () => { offTouch(); clearTimeout(timer); document.removeEventListener('mouseup', onUp); document.removeEventListener('keyup', onUp) }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- box는 ref라 바뀌지 않는다
  }, [source, contentOffset])
}
