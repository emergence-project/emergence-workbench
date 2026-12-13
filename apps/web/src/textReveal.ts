import { selectionAnchor, type RecordAnchor } from './recordAnchors'

/** 본문 찾기로 연 자리를 칠할 때 쓰는 기록 id (실제 기록이 아니다) */
export const TEXT_HIT_ID = 'text-search-hit'

/**
 * 원본 line(1부터)에서 찾는 말 자리 (대소문자를 가리지 않는다). 말이 그 줄에 그대로 없으면(악센트가 다른 말) 줄에서 Markdown 머리표를 뺀 글.
 * 원본에 없는 줄이면 null
 */
export function textRevealAnchor(source: string, line: number, word: string): RecordAnchor | null {
  const lines = source.split('\n')
  if (line < 1 || line > lines.length) return null
  const from = lines.slice(0, line - 1).reduce((at, l) => at + l.length + 1, 0)
  const text = lines[line - 1]!.replace(/\r$/, '')
  const at = word ? text.toLowerCase().indexOf(word.toLowerCase()) : -1
  if (at >= 0) return selectionAnchor(source, from + at, from + at + word.length)
  const lead = /^\s*(?:[#>*+-]+\s+|\d+\.\s+)?/.exec(text)![0].length
  return selectionAnchor(source, from + lead, from + text.trimEnd().length)
}
