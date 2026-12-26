import type { Anchor } from './menuPlace'

const HIGHLIGHT = 'view-comment'
/** 고른 글의 자리를 칠해 둔다: 입력 칸으로 옮겨 가면 브라우저의 고름 표시가 사라진다 (styles/pill-bar.css) */
export function paintPicked(range: Range | null) {
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') return
  if (range) CSS.highlights.set(HIGHLIGHT, new Highlight(range))
  else CSS.highlights.delete(HIGHLIGHT)
}

/** 고른 글의 칸이 뜰 자리와 칠할 범위 */
export interface Place { at: Anchor; range?: Range }
/** 지금 고른 글의 자리. 고른 것이 없으면(칠해 둔 글을 눌러 연 메뉴) 누른 점 */
export function placeOfPick(point: { x: number; y: number }): Place {
  const s = window.getSelection()
  if (s?.rangeCount && !s.isCollapsed) {
    const range = s.getRangeAt(0).cloneRange(), { left, right, top, bottom } = range.getBoundingClientRect()
    if (right > left && bottom > top) return { at: { left, right, top, bottom }, range }
  }
  return { at: { left: point.x, right: point.x, top: point.y, bottom: point.y } }
}
