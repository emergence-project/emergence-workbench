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

// ---------- 노트 옮기기 (2026-12-28, 서버 noteMove.ts) ----------

/** 받는 곳: 프로젝트와 그 주제(null = 주제 없음), 또는 지식 라이브러리(LIBRARY_RID)와 그 분류(null = 분류 없음) */
export const DocMoveTo = z.object({
  rid: z.string().min(1), group: z.string().min(1).nullable(),
  /** 받는 곳이 이 프로젝트의 작업일 때 그 id (명세 156): 노트가 그 작업에 딸리고 주제에서 빠진다. group은 null이다 */
  task: z.string().min(1).optional(),
  /** 공부 노트의 자리 (명세 175): 다듬는 공부의 id. rid는 라이브러리이고 group은 null이다 */
  study: z.string().min(1).optional(),
  /** 사본을 반영할 원래 개념노트의 id (명세 175). rid는 라이브러리이고 group은 null이다 */
  onto: z.string().min(1).optional(),
}).strict()
const MoveGroup = z.object({ id: z.string(), title: z.string(), /** 위 분류 (주제에는 없다) */ parent: z.string().optional(), notes: z.number() }).strict()
/** GET /researches/:rid/docs/move?doc=: 고를 수 있는 곳과 지금 자리 */
export const DocMovePlaces = z.object({
  here: DocMoveTo,
  projects: z.array(z.object({ rid: z.string(), title: z.string(), notes: z.number(), /** 주제 없는 노트 수 */ loose: z.number(), topics: z.array(MoveGroup) }).strict()),
  /** 노트가 있는 프로젝트의 작업 (최근 것부터). notes = 딸린 노트 수. 라이브러리의 노트면 비어 있다 */
  tasks: z.array(z.object({ id: z.string(), title: z.string(), notes: z.number(), closed: z.literal(true).optional() }).strict()),
  /** 라이브러리가 없으면 null. enabled = 분류 나무가 있음 */
  library: z.object({ enabled: z.boolean(), notes: z.number(), loose: z.number(), subjects: z.array(MoveGroup) }).strict().nullable(),
  /** 이 개념노트를 장에 적은 공부 (명세 175). 공부 노트이거나, 확인하지 않아 공부 노트로 돌릴 수 있을 때만 */
  study: z.array(z.object({ id: z.string(), title: z.string(), /** 과목 안에서 몇째 장인지 (1부터). 0이면 어느 장에도 적히지 않았다 */ no: z.number(), /** 과목이 둘 이상이면 몇째 과목인지 */ part: z.number().optional() }).strict()).optional(),
  /** 공부 노트면 지금 본문의 해시와 적어 둔 분류. 해시는 옮길 때 그대로 돌려보낸다: 읽지 않은 글에 확인함이 붙지 않게 */
  polishing: z.object({ body: z.string(), subject: z.string().nullable() }).strict().optional(),
  /** 사본이면 원래 개념노트와 그 첫 분류 (명세 175): 그곳에만 반영한다 */
  original: z.object({ doc: z.string(), title: z.string(), group: z.string().nullable() }).strict().optional(),
}).strict()
const MoveNote = z.object({ rid: z.string(), doc: z.string(), title: z.string() }).strict()
/**
 * 옮기면 끊기는 것: locked 잠긴 노트라 고치지 않음 · section 노트는 열리지만 그 절로는 가지 않음 · block 끼워 넣거나 참조한 블록이 보이지 않음 ·
 * list 개념노트를 고른 목록(프로젝트의 개념노트 · 관련 노트 · 공부 계획)에서 빠짐
 */
export const DocMoveBreak = z.enum(['locked', 'section', 'block', 'list'])
/** POST /researches/:rid/docs/move/preview: 옮기기 전에 보이는 것. refuse가 있으면 옮기지 못하는 까닭 */
export const DocMovePlan = z.object({
  /** 이 계획의 지문: 옮길 때 다시 세운 계획과 다르면(그사이 노트가 바뀜) 409 */
  plan: z.string(),
  refuse: z.string().optional(),
  links: z.array(MoveNote),
  pictures: z.array(z.object({ name: z.string(), copy: z.boolean() }).strict()),
  records: z.number(),
  breaks: z.array(MoveNote.extend({ why: DocMoveBreak }).strict()),
  /** 지금 읽지 못해(폴더가 없음 등) 그 안의 링크를 확인하지 못한 프로젝트의 이름 */
  unread: z.array(z.string()).optional(),
  /** 사본을 반영할 때 (명세 175): 지금 개념노트의 본문과 반영한 뒤의 본문 */
  text: z.object({ before: z.string(), after: z.string() }).strict().optional(),
  /** 사본을 만든 뒤 개념노트가 바뀌었다: 지금 본문(now)과 그 해시, 사본의 본문(mine). was = 사본을 만들 때의 본문. git 기록에서 찾지 못하면 없다 */
  changed: z.object({ hash: z.string(), was: z.string().optional(), now: z.string(), mine: z.string() }).strict().optional(),
}).strict()
export const DocMovePreviewBody = z.object({ doc: z.string().min(1), to: DocMoveTo }).strict()
/** POST /researches/:rid/docs/move */
export const DocMoveBody = DocMovePreviewBody.extend({ plan: z.string().min(1), /** 공부 노트를 개념노트로 옮길 때: 창을 연 때 본문의 해시 */ body: z.string().optional() }).strict()
export const DocMoved = z.object({ rid: z.string(), doc: z.string(), title: z.string(), links: z.number(), undo: z.string() }).strict()
/** POST /docs/undo: 옮기기 · 제목 바꾸기를 되돌린다. skipped = 그사이 또 바뀌어 그대로 둔 노트나 파일의 이름 */
export const DocUndoBody = z.object({ undo: z.string().min(1) }).strict()
export const DocUndone = z.object({ rid: z.string(), doc: z.string(), skipped: z.array(z.string()) }).strict()

// ---------- 주제 옮기기 (2026-12-29, 서버 topicMove.ts): 주제와 그 노트를 통째로 다른 프로젝트로. to.group이 null이면 새 주제로, 아니면 그 주제에 합친다 ----------

/** 먼저 풀어야 옮길 수 있는 까닭: locked 잠긴 노트 · edits 검토하지 않은 에이전트 고침 · other 그 밖(message에 적힌 것) */
export const TopicMoveBlock = z.enum(['locked', 'edits', 'other'])
/** POST /researches/:rid/topics/:tid/move/preview. blocked가 있으면 하나도 옮기지 않는다 */
export const TopicMovePlan = DocMovePlan.extend({
  /** 이 주제가 주 주제인 노트 수: 함께 옮긴다 */
  notes: z.number(),
  blocked: z.array(MoveNote.extend({ why: TopicMoveBlock, message: z.string() }).strict()),
  /** 이 프로젝트에 남는 것: 이 주제의 작업 수, 주 주제가 다른 노트의 이름 */
  stays: z.object({ tasks: z.number(), notes: z.array(z.string()) }).strict(),
}).strict()
export const TopicMovePreviewBody = z.object({ to: DocMoveTo }).strict()
/** POST /researches/:rid/topics/:tid/move */
export const TopicMoveBody = TopicMovePreviewBody.extend({ plan: z.string().min(1) }).strict()
export const TopicMoved = z.object({ rid: z.string(), tid: z.string(), title: z.string(), /** 옮긴 노트의 새 본문 파일 */ docs: z.array(z.string()), links: z.number(), undo: z.string() }).strict()

/** PATCH /researches/:rid/docs/head의 답: 프로젝트 노트의 제목을 바꾸면 고친 링크의 노트 수 · 잠겨서 못 고친 노트 수 · 되돌리기 표 */
export const DocHeadSaved = NoteDoc.extend({ relinked: z.object({ changed: z.number(), locked: z.number(), undo: z.string() }).strict().optional() }).strict()

export type DocMoveTo = z.infer<typeof DocMoveTo>
export type DocMovePlaces = z.infer<typeof DocMovePlaces>
export type DocMoveBreak = z.infer<typeof DocMoveBreak>
export type DocMovePlan = z.infer<typeof DocMovePlan>
export type DocMovePreviewBody = z.input<typeof DocMovePreviewBody>
export type DocMoveBody = z.input<typeof DocMoveBody>
export type DocMoved = z.infer<typeof DocMoved>
export type TopicMoveBlock = z.infer<typeof TopicMoveBlock>
export type TopicMovePlan = z.infer<typeof TopicMovePlan>
export type TopicMovePreviewBody = z.input<typeof TopicMovePreviewBody>
export type TopicMoveBody = z.input<typeof TopicMoveBody>
export type TopicMoved = z.infer<typeof TopicMoved>
export type DocUndoBody = z.input<typeof DocUndoBody>
export type DocUndone = z.infer<typeof DocUndone>
export type DocHeadSaved = z.infer<typeof DocHeadSaved>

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
