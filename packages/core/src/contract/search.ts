/**
 * 전역 검색 API의 계약 (서버 routes/search.ts · 화면 api/search.ts · MCP search_text).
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

/**
 * 찾은 논문 하나 (GET /search/papers). references.bib의 논문과 문헌노트를 한 줄로 합친 것이다. 논문은 수천 편이 될 수 있어 기록처럼 찾을 때마다 서버에서 찾는다.
 */
export const LibraryPaperHit = z.object({
  /** bib 키 (noteOnly면 문헌노트 id) */
  id: z.string(),
  title: z.string(),
  /** 저자의 성 */
  authors: z.array(z.string()),
  year: z.string().optional(),
  eprint: z.string().optional(),
  /** references.bib에 없고 문헌노트만 있다: 논문 라이브러리가 아니라 문헌노트를 연다 */
  noteOnly: z.literal(true).optional(),
}).strict()

/** total: 맞은 논문 수(보이는 것은 앞의 몇 개). error: references.bib를 읽지 못한 까닭 (이때 items는 문헌노트만) */
export const LibraryPaperSearch = z.object({ items: z.array(LibraryPaperHit), total: z.number(), error: z.string().optional() }).strict()

export type LibraryPaperHit = z.infer<typeof LibraryPaperHit>
export type LibraryPaperSearch = z.infer<typeof LibraryPaperSearch>
export type SearchItem = z.infer<typeof SearchItem>
export type RecordHit = z.infer<typeof RecordHit>
export type RecordSearch = z.infer<typeof RecordSearch>
export type SearchCatalog = z.infer<typeof SearchCatalog>

/**
 * 본문 찾기에서 맞은 줄 하나 (GET /search/text, 명세 87 PR 3). 노트 · 계산 노트 · 원고(md · tex)와 일지(log/)의 본문 줄이다.
 * 화면은 kind가 log면 일지를, 아니면 file을 열고 line으로 간다. key는 그 줄이 든 메인 노트(원고 세션)다
 */
export const TextHit = z.object({
  rid: z.string(),
  project: z.string(),
  /** 저장소 기준 경로 */
  file: z.string(),
  /** 노트 이름 (일지는 날짜) */
  name: z.string(),
  kind: z.enum(['paper', 'note', 'calc', 'log']),
  key: z.string().optional(),
  /** 맞은 줄 (1부터) */
  line: z.number(),
  /** 맞은 줄 한 줄 (길면 …로 자른다) */
  text: z.string(),
  /** 앞 줄 · 뒤 줄 (비었거나 없으면 없다) */
  before: z.string().optional(),
  after: z.string().optional(),
}).strict()

/** total: 맞은 줄 수(보이는 것은 앞의 몇 개) */
export const TextSearch = z.object({ items: z.array(TextHit), total: z.number() }).strict()

export type TextHit = z.infer<typeof TextHit>
export type TextSearch = z.infer<typeof TextSearch>
