/**
 * 노트 문서 API의 계약 (명세 70): 마크다운 개념노트와 프로젝트 노트를 한 모양으로 읽고 고친다.
 * rid는 프로젝트 id 또는 지식 라이브러리(LIBRARY_RID). doc은 개념노트 id(라이브러리) 또는 노트 본문 파일(프로젝트, 노트 목록의 file)이다.
 * 저장 형식은 그대로다: 개념노트는 concepts/<id>.md의 머리말, 프로젝트 노트는 노트 폴더의 note.yaml에 적는다.
 * 서버 routes/docs.ts · 화면 api/docs.ts.
 */
import { z } from 'zod'
import { BLOCK_COLORS, BLOCK_KINDS } from '../note-blocks.js'

/** 노트 종류: 지식 라이브러리의 개념노트, 프로젝트의 노트(연구노트 · 계산 노트) */
export const DocKind = z.enum(['concept', 'note'])

/**
 * 사용자 확인: none 표시 없음 · todo 검토 예정 · ok 확인함(확인한 뒤 본문 그대로) · changed 확인 뒤 본문이 바뀜.
 * 고를 때는 none · todo · ok 셋 중 하나를 보낸다.
 */
export const DocReview = z.enum(['none', 'todo', 'ok', 'changed'])
export const DocReviewChoice = z.enum(['none', 'todo', 'ok'])

/** 노트 하나 (본문과 함께) */
export const NoteDoc = z.object({
  rid: z.string(),
  doc: z.string(),
  kind: DocKind,
  /** 본문 파일 (저장소 기준). 이력(/history?path=)과 Finder에 쓴다 */
  file: z.string(),
  title: z.string(),
  /** 머리말을 뺀 본문 */
  body: z.string(),
  /** 본문이 시작하는 파일의 줄 번호 (1부터) */
  bodyLine: z.number(),
  /** 본문 파일 전체의 hash: 본문을 고칠 때 baseHash */
  hash: z.string(),
  /** 머리말의 hash (개념노트는 hash와 같고, 프로젝트 노트는 note.yaml): 머리말을 고칠 때 baseHash */
  headHash: z.string(),
  /** 고치기 잠금: 앱과 에이전트가 본문을 고치지 않는다 */
  locked: z.boolean(),
  review: DocReview,
  /** 적은 요약 (프로젝트 노트는 note.yaml의 description) */
  summary: z.string().optional(),
}).strict()

/** GET /researches/:rid/docs/blocks: 프로젝트의 Markdown 노트에 있는 블록 (명세 123). 화면이 끼워 넣은 블록을 그리고 참조를 고를 때 쓴다 */
export const DocBlock = z.object({
  /** 노트 본문 파일 · 노트 이름 · 그 노트의 몇째 블록 */
  doc: z.string(), note: z.string(), n: z.number(),
  kind: z.enum(BLOCK_KINDS), title: z.string(), color: z.enum(BLOCK_COLORS).optional(), label: z.string().optional(),
  tags: z.array(z.string()), body: z.string(),
  /** 블록의 첫 줄(파일에서 1부터)과 그 노트의 원고 열쇠: 원래 블록으로 갈 때 */
  line: z.number(), key: z.string().optional(),
  /** 잠긴 노트: 이름표를 새로 붙이지 못한다 */
  locked: z.boolean().optional(),
}).strict()
export const DocBlocks = z.object({ blocks: z.array(DocBlock) }).strict()
/** GET /researches/:rid/docs/blocks/users?labels=a,b&not=<노트>: 이 이름표를 참조하거나 끼워 넣은 다른 노트. 블록이나 노트를 지울 때 알린다 */
export const DocBlockUsersQuery = z.object({ labels: z.string().regex(/^[a-z0-9]{5}(,[a-z0-9]{5}){0,499}$/), not: z.string().optional() })
export const DocBlockUsers = z.object({ users: z.array(z.object({ label: z.string(), rid: z.string(), /** 다른 프로젝트의 노트일 때 그 이름 */ project: z.string().optional(), doc: z.string(), note: z.string() }).strict()) }).strict()
export type DocBlockUsers = z.infer<typeof DocBlockUsers>
/** POST /researches/:rid/docs/blocks/label: 화면이 본 블록에 이름표를 붙인다 (이미 있으면 그것). 그 사이 블록이 바뀌었으면 409 */
export const DocBlockLabelBody = z.object({ doc: z.string().min(1), n: z.number().int().min(0), kind: z.enum(BLOCK_KINDS), title: z.string(), body: z.string() }).strict()
export const DocBlockLabel = z.object({ label: z.string() }).strict()

/** PUT /researches/:rid/docs/body */
export const DocBodyBody = z.object({ doc: z.string().min(1), body: z.string(), baseHash: z.string() }).strict()
/** PATCH /researches/:rid/docs/head: 보낸 칸만 고친다. summary는 빈 글이면 지운다 */
export const DocHeadBody = z.object({
  doc: z.string().min(1),
  patch: z.object({
    title: z.string().optional(),
    summary: z.string().nullable().optional(),
    locked: z.boolean().optional(),
    review: DocReviewChoice.optional(),
  }).strict(),
  baseHash: z.string(),
}).strict()
/** POST /researches/:rid/docs/reveal */
export const DocRevealBody = z.object({ doc: z.string().min(1) }).strict()
export const DocOk = z.object({ ok: z.literal(true) }).strict()

/** 지운 노트 하나 (15일 보관) */
export const DocTrashed = z.object({
  id: z.string(),
  name: z.string(),
  /** 원래 자리 (저장소 기준) */
  from: z.string(),
  at: z.string(),
  until: z.string(),
}).strict()
/** DELETE /researches/:rid/docs?doc= : 지우기 전에 이 노트를 링크한 노트 수는 GET …/docs/backlinks로 본다 */
export const DocTrashList = z.object({ items: z.array(DocTrashed) }).strict()
/** POST /researches/:rid/docs/trash/:id/restore: 되살린 노트 */
export const DocRestored = z.object({ doc: z.string(), file: z.string() }).strict()
/** GET /researches/:rid/docs/backlinks?doc=: 이 노트를 [[링크]]한 노트 수 (같은 곳 안에서) */
export const DocBacklinks = z.object({ count: z.number() }).strict()

/** GET /api/docs/search?q=: 두 종류 노트의 본문 찾기. 모든 낱말이 이름이나 본문에 든 노트와, 낱말이 있는 줄 */
export const DocSearchHit = z.object({
  rid: z.string(),
  doc: z.string(),
  kind: DocKind,
  title: z.string(),
  /** 프로젝트 노트의 프로젝트 이름 */
  project: z.string().optional(),
  hits: z.array(z.object({ line: z.number(), heading: z.string(), text: z.string() }).strict()),
}).strict()
export const DocSearch = z.object({ items: z.array(DocSearchHit) }).strict()

export type DocKind = z.infer<typeof DocKind>
export type DocReview = z.infer<typeof DocReview>
export type DocReviewChoice = z.infer<typeof DocReviewChoice>
export type NoteDoc = z.infer<typeof NoteDoc>
export type DocBodyBody = z.input<typeof DocBodyBody>
export type DocHeadBody = z.input<typeof DocHeadBody>
export type DocTrashed = z.infer<typeof DocTrashed>
export type DocTrashList = z.infer<typeof DocTrashList>
export type DocRestored = z.infer<typeof DocRestored>
export type DocBacklinks = z.infer<typeof DocBacklinks>
export type DocOk = z.infer<typeof DocOk>
export type DocSearchHit = z.infer<typeof DocSearchHit>
export type DocSearch = z.infer<typeof DocSearch>
export type DocBlock = z.infer<typeof DocBlock>
export type DocBlocks = z.infer<typeof DocBlocks>
export type DocBlockLabelBody = z.input<typeof DocBlockLabelBody>
export type DocBlockLabel = z.infer<typeof DocBlockLabel>
