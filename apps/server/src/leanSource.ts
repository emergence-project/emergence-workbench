// 노트의 링크를 푸는 데 쓰는 것(개념노트 색인 · 다른 프로젝트)을 요청의 문맥에서 꺼낸다.
// 노트의 링크 길(routes/notes.ts)과 「확인함」을 적는 길(notes/head · docs/head · 정본으로 옮기기)이 함께 쓴다.
import { resolveLink } from './conceptLinks.js'
import type { LeanMark } from './conceptNotes.js'
import { leanMarks } from './leanChanges.js'
import type { ConceptLookup, LinkPlace } from './noteList.js'
import type { RouteContext } from './routes/context.js'

export function linkSource(ctx: Pick<RouteContext, 'registry' | 'conceptIndex' | 'wbOf'>) {
  const lookup = (): ConceptLookup | null => { const ix = ctx.conceptIndex(); return ix && { resolve: (n) => resolveLink(ix, n), rows: (ids) => ix.rows(ids) } }
  const placeOf = (rid: string): LinkPlace => ({ rid, other: (id) => { try { return ctx.registry.get(id) } catch { return null } } })
  /** 「확인함」을 누르는 지금 그 노트가 기댄 글의 해시 (명세 156 C30). 개념노트 색인을 쓰므로 부르기 전에 쓰는 중인 색인을 기다린다 */
  const marks = (rid: string, file: string): LeanMark[] => leanMarks(ctx.wbOf(rid), file, lookup(), placeOf(rid), ctx.registry.libraryPath)
  return { lookup, placeOf, marks }
}
