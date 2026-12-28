// 노트 기록 가운데 「수정 검토」의 바뀐 곳 하나에 단 댓글 (화면 editTalk.ts · 서버 routes/noteComments.ts가 함께 쓴다)
import { plainInfo } from './contract/conceptInfo.js'

/**
 * 바뀐 곳에서 묻기 (10/14): 그 바뀐 곳에서 물은 것(edit 표시)을 고른다.
 * 물을 때의 지금 글(quote)이 아직 그 바뀐 곳에 있거나, 다시 고쳐 글이 바뀌었어도 고치기 전 글(editBase)이 같으면 같은 바뀐 곳이다.
 */
export function talksOf<T extends { edit?: unknown; quote?: string | undefined; editBase?: string | undefined }>(h: { base: string; current: string }, records: readonly T[]): T[] {
  return records.filter((c) => c.edit && isTalkOf(h, c))
}
export const isTalkOf = (h: { base: string; current: string }, c: { quote?: string | undefined; editBase?: string | undefined }): boolean =>
  (!!c.quote?.trim() && !!h.current && h.current.includes(c.quote.trim())) || (!!c.editBase && !!h.base && plainInfo(h.base).startsWith(c.editBase))
