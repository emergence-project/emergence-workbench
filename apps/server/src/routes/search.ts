// 전역 검색 (제목줄의 돋보기, "/" 키)
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import * as C from '@rw/core/contract/search'
import { replies } from '../contract.js'
import { searchCatalog, searchPapers, withLibraryPapers } from '../search.js'
import { searchRecords, type RecordPlace } from '../recordSearch.js'
import { forgetRecordsOutside } from '../commentsRead.js'
import { forgetTextOutside, searchText, type TextPlace } from '../textSearch.js'
import type { RouteContext } from './context.js'

export function registerSearch(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, recordsRoot } = ctx
  /** 검색 창을 열 때 한 번: 고를 수 있는 것의 이름 목록. 찾기는 화면에서 바로 한다 (개념노트 본문은 /api/concepts/list?q=, 기록은 아래 /api/search/records) */
  // papers=1이면 references.bib의 논문도 (MCP search_library). 읽지 못하면 빈 목록이 아니라 오류로 답한다.
  // 없으면 논문과 문헌노트를 뺀다: 검색 창은 그것을 아래 /api/search/papers로 찾는다
  app.get<{ Querystring: { papers?: unknown } }>('/api/search/catalog', replies(C.SearchCatalog), async (req): Promise<C.SearchCatalog> => {
    const items = searchCatalog(registry, (await ctx.libraryReads.library()).notes)
    return { items: req.query.papers === '1' ? withLibraryPapers(items, registry.libraryPath) : items.filter((x) => x.kind !== 'paper'), library: !!registry.libraryPath }
  })
  /**
   * 논문 찾기: 라이브러리의 논문(references.bib)과 문헌노트를 한 줄로 합쳐 찾는다. 논문은 수천 편이 될 수 있어 맞은 앞의 몇 편과 수만 보낸다.
   * bib를 읽지 못해도 오류로 답하지 않는다: 까닭(error)과 함께 문헌노트에서 찾은 것을 준다
   */
  app.get<{ Querystring: { q?: unknown; limit?: unknown } }>('/api/search/papers', replies(C.LibraryPaperSearch), async (req): Promise<C.LibraryPaperSearch> => {
    const one = (v: unknown) => (typeof v === 'string' ? v : '')
    const limit = Math.min(50, Math.max(1, Number(one(req.query.limit)) || 5))
    if (!registry.libraryPath) return { items: [], total: 0 }
    return searchPapers((await ctx.libraryReads.library()).notes, registry.libraryPath, one(req.query.q).slice(0, 200), limit)
  })
  /**
   * 기록 찾기 (11/29 「기록이 많아져도」): 모든 프로젝트와 지식 라이브러리의 기록 글 · 인용 · 답. archived=1이면 보관한 기록도.
   * 기록은 수천 개가 될 수 있어 목록(catalog)에 넣지 않고 찾을 때마다 여기서 찾는다(바뀐 파일만 다시 읽는 캐시 위에서)
   */
  app.get<{ Querystring: { q?: unknown; archived?: unknown; limit?: unknown } }>('/api/search/records', replies(C.RecordSearch), async (req): Promise<C.RecordSearch> => {
    // 같은 이름을 두 번 보내면(?q=a&q=b) 배열이 온다: 글 하나만 받는다
    const one = (v: unknown) => (typeof v === 'string' ? v : '')
    const q = one(req.query.q).slice(0, 200)
    const limit = Math.min(50, Math.max(1, Number(one(req.query.limit)) || 8))
    const places: RecordPlace[] = []
    for (const r of registry.list()) {
      if (!r.available) continue
      try { places.push({ rid: r.id, project: r.title, root: recordsRoot(r.id) }) } catch { /* 읽지 못한 프로젝트는 건너뛴다 */ }
    }
    if (registry.libraryPath) places.push({ rid: LIBRARY_RID, root: recordsRoot(LIBRARY_RID) })
    forgetRecordsOutside(places.map((p) => p.root))
    return searchRecords(places, q, { archived: one(req.query.archived) === '1', limit })
  })
  /**
   * 본문 찾기 (명세 87 PR 3): 모든 프로젝트의 노트 · 계산 노트 · 원고(md · tex)와 일지 본문을 줄 단위로. 맞은 곳마다 프로젝트 · 파일 · 줄 번호 · 앞뒤 한 줄.
   * 기록 찾기처럼 바뀐 파일만 다시 읽는 캐시 위에서 찾을 때마다 찾는다. MCP search_text도 이 경로를 쓴다
   */
  app.get<{ Querystring: { q?: unknown; limit?: unknown } }>('/api/search/text', replies(C.TextSearch), async (req): Promise<C.TextSearch> => {
    const one = (v: unknown) => (typeof v === 'string' ? v : '')
    const q = one(req.query.q).slice(0, 200)
    const limit = Math.min(50, Math.max(1, Number(one(req.query.limit)) || 8))
    const places: TextPlace[] = []
    for (const r of registry.list()) {
      if (!r.available) continue
      try { places.push({ rid: r.id, project: r.title, wb: registry.get(r.id) }) } catch { /* 읽지 못한 프로젝트는 건너뛴다 */ }
    }
    forgetTextOutside(places)
    return searchText(places, q, { limit })
  })
}
