// ---------- 전역 검색 (서버 search.ts · recordSearch.ts · textSearch.ts) ----------
import type { RecordSearch, SearchCatalog, TextSearch } from '@rw/core/contract/search'
import { json, req } from './http'

export type { RecordHit, SearchItem, TextHit } from '@rw/core/contract/search'

export const searchApi = {
  /** 검색 창을 열 때 한 번: 모든 프로젝트의 노트 이름, 문헌노트, 사람. library: 공유 라이브러리가 있어 개념노트를 찾을 수 있는지 */
  catalog: () => req('/api/search/catalog').then((r) => json<SearchCatalog>(r)),
  /** 기록 글 · 인용 · 답 찾기 (모든 프로젝트와 지식 라이브러리). archived: 보관한 기록도 */
  records: (q: string, archived: boolean, limit = 6) =>
    req(`/api/search/records?${new URLSearchParams({ q, limit: String(limit), ...(archived && { archived: '1' }) })}`).then((r) => json<RecordSearch>(r)),
  /** 노트 · 계산 노트 · 원고 · 일지 본문의 줄 찾기 (모든 프로젝트, 명세 87 PR 3) */
  text: (q: string, limit = 8) => req(`/api/search/text?${new URLSearchParams({ q, limit: String(limit) })}`).then((r) => json<TextSearch>(r)),
}
