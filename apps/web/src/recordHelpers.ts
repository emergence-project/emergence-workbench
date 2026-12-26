import type { CommentEntry, NoteHighlight } from './api'
import { findRecordRange, type RecordRange } from './recordAnchors'
import { isUserTurnRecord } from './recordsPanelHelpers'

/** 본문에 칠하는 기록: turn = 사용자 차례(주황)로 칠한다 */
export type PaintedRecord = NoteHighlight & { turn?: true }

/** 칠의 모양 (읽기 화면과 편집기가 함께 쓴다). 에이전트가 사용자에게 물은 곳은 고른 색이 아니라 사용자 차례 주황이다 (색은 styles/records.css) */
export function recordMarkLook(h: Pick<PaintedRecord, 'color' | 'turn'>): { className: string; background: string } {
  return h.turn ? { className: 'record-highlight turn', background: '' } : { className: 'record-highlight', background: `var(--paint-${h.color})` }
}

/** Prefer the exact quote; an old unquoted anchor still reveals its current source line. */
export function recordRevealRange(source: string, anchor: { quote?: string; line?: number; prefix?: string; suffix?: string; lost?: true }): RecordRange | null {
  if (anchor.lost) return null
  if (anchor.quote) return findRecordRange(source, anchor)
  if (!anchor.line || anchor.line < 1) return null
  const lines = source.split('\n')
  if (anchor.line > lines.length) return null
  const from = lines.slice(0, anchor.line - 1).reduce((offset, line) => offset + line.length + 1, 0)
  return { from, to: from + lines[anchor.line - 1]!.replace(/\r$/, '').length }
}

/**
 * Quoted records paint their anchor without becoming highlight records in the list.
 * 고른 글이 붙은 진행 중 기록은 색을 고르지 않았어도 하이라이트(노랑)로 늘 칠하고, 완료한 기록은 칠하지 않는다 (10/18 결정).
 * 에이전트가 사용자에게 물은 기록은 사용자 차례(주황)로 칠한다 (10/15)
 */
export function quotedRecordHighlights(comments: CommentEntry[]): PaintedRecord[] {
  return comments.flatMap((comment) => {
    const turn = isUserTurnRecord(comment)
    return comment.quote && comment.state !== '끝냄' ? [{
      id: comment.id, rects: comment.rects, color: comment.color ?? 'yellow', page: comment.page,
      quote: comment.quote, line: comment.line, prefix: comment.prefix, suffix: comment.suffix,
      lost: comment.lost, ...(turn && { turn }),
    }] : []
  })
}
