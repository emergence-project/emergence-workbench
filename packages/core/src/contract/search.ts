/**
 * 전역 검색 API의 계약 (서버 routes/search.ts · 화면 api/search.ts).
 */
import { z } from 'zod'
import { CommentKind, CommentState } from './comments.js'

/** 검색 창이 고를 수 있는 것 하나. 화면은 kind로 주소를 만든다. 개념노트(Markdown)는 개념노트 색인에서 따로 찾는다 */
export const SearchItem = z.object({
  kind: z.enum(['project', 'card', 'note', 'part', 'statement', 'paper', 'concept', 'person']),
  id: z.string(),
  title: z.string(),
  /** 이름 말고도 찾는 글 (다른 이름, 파일 이름, 저자, 소속) */
  also: z.string().optional(),
  /** 속한 프로젝트 */
  rid: z.string().optional(),
  project: z.string().optional(),
  /** 프로젝트 안의 자리: 장은 그 원고 이름, 주제 폴더의 노트는 그 주제 이름 (같은 이름의 줄을 가려 보게) */
  within: z.string().optional(),
  /** 장·노트의 파일 (저장소 기준 경로) */
  file: z.string().optional(),
  /** 노트 구분 (원고·연구노트·계산 노트) */
  noteKind: z.enum(['paper', 'note', 'calc']).optional(),
}).strict()

/** GET /search/catalog. library: 공유 라이브러리가 있어 개념노트를 찾을 수 있는지 */
export const SearchCatalog = z.object({ items: z.array(SearchItem), library: z.boolean() }).strict()

/**
 * 찾은 기록 하나 (GET /search/records, 11/29 「기록이 많아져도」). 기록은 목록(catalog)에 넣지 않고 찾을 때마다 서버에서 찾는다:
 * 수천 개가 되면 목록이 커지기 때문이다. 화면은 rid · target · id로 그 기록이 있는 곳을 열고 그 기록을 보인다.
 */
export const RecordHit = z.object({
  rid: z.string(),
  /** 프로젝트 이름 (지식 라이브러리의 기록에는 없다) */
  project: z.string().optional(),
  /** 기록 대상 (comments/<target>.md) */
  target: z.string(),
  /** 대상의 이름 (기록 파일 머리) */
  place: z.string(),
  /** 대상의 원본 (노트 파일 · PDF 이름 · 진술 id …) */
  source: z.string().optional(),
  id: z.string(),
  kind: CommentKind,
  state: CommentState.nullable(),
  /** 맞은 글 한 줄 (글 · 인용 · 답 가운데 하나, field) */
  text: z.string(),
  field: z.enum(['body', 'quote', 'answer']),
  /** PDF 쪽 기록 */
  page: z.number().optional(),
  /** 보관 폴더(comments/archive/)의 기록 */
  archived: z.literal(true).optional(),
}).strict()

/** total: 맞은 기록 수(보이는 것은 앞의 몇 개), archived: 보관을 빼고 찾을 때 보관에서 맞은 수 */
export const RecordSearch = z.object({ items: z.array(RecordHit), total: z.number(), archived: z.number() }).strict()

export type SearchItem = z.infer<typeof SearchItem>
export type RecordHit = z.infer<typeof RecordHit>
export type RecordSearch = z.infer<typeof RecordSearch>
export type SearchCatalog = z.infer<typeof SearchCatalog>
