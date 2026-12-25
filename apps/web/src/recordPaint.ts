import { useEffect, useLayoutEffect, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'
import { useRecordContext } from './RecordContext'
import { paintRecordMarks } from './recordMarks'
import { recordRevealRange } from './recordHelpers'
import { selectionAnchor } from './recordAnchors'

/**
 * Run `act` once `el` is on screen: at once, or when its tab is shown. An open tab keeps its note mounted but hidden,
 * and a hidden element cannot be scrolled to.
 */
export function whenShown(el: Element, act: () => void): () => void {
  if (el.getClientRects().length) { act(); return () => {} }
  const watch = new ResizeObserver(() => { if (el.getClientRects().length) { watch.disconnect(); act() } })
  watch.observe(el)
  return () => watch.disconnect()
}

/**
 * Paint record highlights on rendered Markdown, outline the one to reveal, and open a highlight's menu on click.
 * Research notes (NoteMarkdown) and concept notes (ObsidianMarkdown) share it; without a RecordContext it does nothing.
 * `html` is the rendered markup: painting runs again whenever it changes.
 */
export function useRecordPaint(ref: RefObject<HTMLDivElement | null>, html: string) {
  const records = useRecordContext()
  useLayoutEffect(() => {
    if (ref.current && records) return paintRecordMarks(ref.current, records.source, records.contentOffset, records.highlights)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- records 객체는 렌더마다 새로 만들어지므로 쓰는 칸만 본다
  }, [html, records?.source, records?.contentOffset, records?.highlights])
  // 고른 기록의 칠에 테두리를 둘러 다른 기록을 고를 때까지 가리킨다 (10/18, 전에는 1.6초 깜박임). 칠을 다시 그려도 남게 칠한 뒤에 단다
  useLayoutEffect(() => {
    const root = ref.current
    const id = records?.reveal?.id
    if (!root || !id) return
    const marks = [...root.querySelectorAll<HTMLElement>(`[data-record-id="${CSS.escape(id)}"]`)]
    marks.forEach((mark) => mark.classList.add('on'))
    return () => marks.forEach((mark) => mark.classList.remove('on'))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 칠과 같은 때에 다시 단다
  }, [html, records?.source, records?.contentOffset, records?.highlights, records?.reveal?.id])
  useEffect(() => {
    const root = ref.current
    if (!root || !records?.reveal) return
    const reveal = records.reveal
    const range = recordRevealRange(records.source, reveal)
    const anchor = range && selectionAnchor(records.source, range.from, range.to)
    if (!anchor) return
    const selector = `[data-record-id="${CSS.escape(reveal.id)}"]`
    const remove = root.querySelector(selector) ? undefined : paintRecordMarks(root, records.source, records.contentOffset, [{ id: reveal.id, rects: [], color: 'yellow', ...anchor }])
    const marks = [...root.querySelectorAll<HTMLElement>(selector)]
    // 칠이 없던 자리(줄만 아는 옛 기록)는 잠깐 칠하고 테두리를 단다
    if (remove) marks.forEach((mark) => mark.classList.add('on'))
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = whenShown(root, () => {
      // 부드럽게 내리지 않는다: 노트를 막 열었으면 탭 막대와 목차가 제 줄을 보이려 내리면서 이 움직임을 끊는다
      marks[0]?.scrollIntoView({ block: 'center' })
      if (remove) timer = setTimeout(remove, 1600)
    })
    return () => { stop(); if (timer) clearTimeout(timer); remove?.() }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 기록 열기(nonce)가 바뀔 때만 그 자리로 간다
  }, [html, records?.reveal?.nonce])
  /** True when the event hit a highlight and its menu was opened. */
  const openMark = (event: MouseEvent | KeyboardEvent): boolean => {
    const mark = (event.target as Element).closest<HTMLElement>('[data-record-id]')
    if (!mark || !records) return false
    if ('key' in event ? event.key !== 'Enter' && event.key !== ' ' : window.getSelection()?.isCollapsed === false) return false
    event.preventDefault(); event.stopPropagation()
    const rect = mark.getBoundingClientRect()
    records.onHighlight(mark.dataset.recordId!, { x: rect.left, y: rect.bottom })
    return true
  }
  return openMark
}
