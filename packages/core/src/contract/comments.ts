/**
 * 노트 기록 · PDF 코멘트 API의 계약 (workbench/comments/<대상>.md, 서버 routes/comments.ts · 화면 api/comments.ts).
 * 기록 올리기(records/unpublished · publish)는 서버 routes/feedback.ts에 있다.
 * 파일 형식은 docs/repo-format.md §6, 여기는 앱 서버와 화면 사이의 모양이다.
 */
import { z } from 'zod'

/** 코멘트는 예전 입력과 논문 API에서 쓰는 이름. 노트에서는 메모로 읽힌다 */
export const COMMENT_KINDS = ['메모', '할 일', '질문', '지시', '하이라이트', '코멘트'] as const
/** 질문·지시는 대기·답함·끝냄, 할 일은 대기·끝냄. 나머지는 상태가 없다(null). 지시(10/15) = 에이전트가 하고 답하는 기록 */
export const COMMENT_STATES = ['대기', '답함', '끝냄'] as const
/** 하이라이트 색 (노트 기록과 논문 하이라이트) */
export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'] as const
export const CommentKind = z.enum(COMMENT_KINDS)
export const CommentState = z.enum(COMMENT_STATES)
export const HighlightColor = z.enum(HIGHLIGHT_COLORS)

export const CommentAnswer = z.object({ by: z.string(), at: z.string(), body: z.string() }).strict()
/** 기록을 쓴 에이전트 이름 (정보 줄의 by, 10/15). 없으면 사용자가 쓴 것 */
export const RECORD_AUTHOR_RE = /^[a-z][a-z0-9-]{0,19}$/
/** 기록을 쓴 대화의 id (정보 줄의 chat, 12/28) */
export const RECORD_CHAT_RE = /^[\w-]{1,64}$/
/** 쓴 이 칸이 꼭 있어야 하는 기록의 첫날 (10/21 결정 "기록의 쓴 이"): 이날부터 by도 src도 없는 기록은 앱 밖에서 쓴 것 */
export const RECORD_AUTHOR_REQUIRED_FROM = '20261022'
/** 사용자가 질문 · 지시 아래에 이어 쓴 답의 이름 (`### 답 · 사용자 · …`) */
export const USER_ANSWER_BY = '사용자'
/** 앱이 대화 사이에 적은 한 줄(기다림 안내 · 작업으로 전환 등)의 이름 (`### 답 · 앱 · …`): 답으로 세지 않는다 */
export const APP_ANSWER_BY = '앱'

const entry = {
  id: z.string(),
  kind: CommentKind,
  /** 머리의 위치 그대로 (p.4, L42 …) */
  where: z.string(),
  page: z.number().optional(),
  /** 고른 글의 사각형들 [x, y, w, h] — PDF 포인트, 쪽 왼쪽 위 원점 */
  rects: z.array(z.array(z.number())),
  quote: z.string().optional(),
  color: HighlightColor.optional(),
  line: z.number().optional(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  unsorted: z.literal(true).optional(),
  split: z.literal(true).optional(),
  /** 위에 고정 (11/28): 목록에서 내 차례 다음, 나머지보다 위에 놓는다 */
  pinned: z.literal(true).optional(),
  /** 본문에서 인용을 다시 찾지 못함 */
  lost: z.literal(true).optional(),
  /** 연결한 일지 항목의 날짜와 시각, 같은 분에 두 번 적었을 때의 보조 번호 */
  journal: z.string().optional(),
  journalIndex: z.number().optional(),
  /** 고침 검토의 바뀐 곳에서 물은 것 (10/14): 질문 = 답만, 수정 = 그 문단을 다시 고쳐 달라는 것. editBase = 고치기 전 글의 앞부분 (다시 고친 뒤에도 같은 바뀐 곳을 찾는다) */
  edit: z.enum(['질문', '수정']).optional(),
  editBase: z.string().optional(),
  /** 가리킨 화면 부위(피드백 모드와 같은 이름, 바깥부터 › 로 잇는다)와 그 부위의 글자 (10/15) */
  part: z.string().optional(),
  partText: z.string().optional(),
  /** 쓴 에이전트 (claude, codex …). 없으면 사용자. 에이전트가 쓴 질문이 대기면 사용자 차례다 (10/15) */
  by: z.string().optional(),
  /** 이 기록을 쓴 앱의 대화 id (12/28, by와 함께만). 사용자가 단 글은 이 대화로 간다 (서버 recordOrigin.ts) */
  chat: z.string().optional(),
  /** 앱이 적은 쓴 이 (10/21): user = 사용자가 앱에서, app = 앱이 저절로 (개념노트 초안의 할 일 등). 에이전트는 by */
  src: z.enum(['user', 'app']).optional(),
  /** by도 src도 없는 새 기록 (RECORD_AUTHOR_REQUIRED_FROM부터): 앱 · MCP를 거치지 않고 파일에 직접 쓴 것. 화면은 "작성자 없음" 오류 */
  noAuthor: z.literal(true).optional(),
  /** 이 질문 · 지시가 묻는 할 일 (같은 파일의 할 일 id, 10/19 결정 "할 일에 에이전트에게"). 화면은 그 할 일 아래 대화로 보인다 */
  todo: z.string().optional(),
  body: z.string(),
  state: CommentState.nullable(),
  answers: z.array(CommentAnswer),
}
export const CommentEntry = z.object(entry).strict()
/** 노트 기록의 하이라이트: 기록 한 항목과 같은 모양에 종류·색이 정해진 것 */
export const NoteHighlight = z.object({ ...entry, kind: z.literal('하이라이트'), color: HighlightColor }).strict()

/** 대상 하나의 기록 파일 */
export const CommentFile = z.object({
  target: z.string(),
  title: z.string(),
  /** 대상의 원래 파일 (자료 PDF 이름, 노트 본문 경로 …) */
  source: z.string().optional(),
  hash: z.string(),
  comments: z.array(CommentEntry),
  highlights: z.array(NoteHighlight),
}).strict()
/** 프로젝트 적기의 기록 묶음 (하이라이트 없이) */
export const RecordFile = CommentFile.omit({ highlights: true }).strict()
/** 에이전트 함: 아직 답이 없는 질문 */
export const PendingQuestion = z.object({
  target: z.string(), title: z.string(), source: z.string().optional(), file: z.string(),
  id: z.string(), where: z.string(), quote: z.string().optional(), body: z.string(),
  /** 답이 달린 뒤 사용자가 이어 써 다시 대기가 된 질문 · 지시: 마지막 글 (STATUS가 처음 질문만 보이지 않게) */
  lastAnswer: z.object({ by: z.string(), body: z.string() }).strict().optional(),
  /** 할 일에 대해 물은 것이면 그 할 일 글 (10/19) */
  todo: z.object({ id: z.string(), body: z.string() }).strict().optional(),
}).strict()

/** GET /api/record-turns: 답을 기다리는 에이전트 기록 (모든 프로젝트 · 지식 라이브러리). 상단바 알림 종의 「답할 것」 (11/23) */
export const RecordTurn = z.object({ rid: z.string(), target: z.string(), title: z.string(), source: z.string().optional(), id: z.string(), kind: CommentKind, by: z.string(), body: z.string() }).strict()
/** 완료 기록이 많이 쌓인 곳(200개 넘고 보관으로 옮길 것이 있는 곳): 종이 정리를 권한다 */
export const RecordTidy = z.object({ rid: z.string(), done: z.number(), ready: z.number() }).strict()
export const RecordTurns = z.object({ turns: z.array(RecordTurn), tidy: z.array(RecordTidy) }).strict()

// ---------- 완료 기록 보관 (11/23) ----------
/** 옮긴(옮길) 기록: 대상과 기록 id */
export const ArchiveMove = z.object({ target: z.string(), ids: z.array(z.string()) }).strict()
/** GET …/records/archive: 보관한 기록(읽기 전용)과 지금 옮길 수 있는 수, 기준 날 수 */
export const RecordArchive = z.object({ files: z.array(RecordFile), ready: z.number(), days: z.number() }).strict()
/** POST …/records/archive: 옮긴 것 (되돌리기에 그대로 보낸다) */
export const RecordsArchived = z.object({ moved: z.array(ArchiveMove) }).strict()
export const RestoreArchiveBody = z.object({ moves: z.array(ArchiveMove).max(2000) })
export const RecordsRestored = z.object({ restored: z.number() }).strict()

/** GET /comments */
export const CommentOverview = z.object({
  files: z.array(z.object({ target: z.string(), title: z.string(), source: z.string().optional(), count: z.number() }).strict()),
  pending: z.array(PendingQuestion),
}).strict()
/** GET /records */
export const RecordList = z.object({ files: z.array(RecordFile) }).strict()
/** POST /comments/:target: 덧붙인 항목 (하이라이트일 수도 있다)과 파일 hash */
export const CommentAdded = z.object({ entry: CommentEntry, hash: z.string() }).strict()

// ---------- 요청 ----------
// 길이, 빈 글, 종류에 맞는 상태, 사각형 모양은 서버 comments.ts가 본다 (모양이 틀린 사각형은 버린다).

const baseHash = z.string({ error: (iss) => (iss.input === undefined ? 'baseHash is required' : undefined) })
export const NewCommentBody = z.object({
  /** 자동: 분류 전 기록 (메모로 적는다) */
  kind: z.union([CommentKind, z.literal('자동')]),
  /** 파일을 처음 만들 때 머리에 쓸 이름 (예: 논문 sample2007) */
  title: z.string(),
  source: z.string().optional(),
  page: z.number().optional(),
  rects: z.array(z.array(z.number())).optional(),
  quote: z.string().optional(),
  color: HighlightColor.optional(),
  line: z.number().optional(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  edit: z.enum(['질문', '수정']).optional(),
  editBase: z.string().optional(),
  part: z.string().optional(),
  partText: z.string().optional(),
  /** 에이전트가 쓸 때 그 이름 (MCP record_add). 영어 소문자 · 숫자 · -, 20자까지 */
  by: z.string().regex(RECORD_AUTHOR_RE, 'by: lowercase letters, digits and -, up to 20').optional(),
  /** 에이전트가 앱의 대화에서 쓸 때 그 대화 id (12/28) */
  chat: z.string().regex(RECORD_CHAT_RE, 'chat: a conversation id').optional(),
  /** 질문 · 지시를 같은 파일의 할 일에 잇는다 (10/19): 할 일 id */
  todo: z.string().regex(/^c-[\w-]+$/, 'todo: a to-do record id').optional(),
  text: z.string(),
})
export const ClassifyBody = z.object({ baseHash })
/** kind: 고칠 때 종류 바꾸기 (10/21, 메모 · 할 일 · 질문 · 지시 사이, 사용자가 쓰고 답이 없는 기록만) */
export const CommentChangeBody = z.object({ text: z.string().optional(), state: CommentState.optional(), color: HighlightColor.optional(), kind: CommentKind.optional(), pinned: z.boolean().optional(), baseHash })
/** 에이전트가 쓴 답 덧붙이기 (MCP record_answer): by = 에이전트 이름 */
export const AgentAnswerBody = z.object({ by: z.string(), body: z.string() })
/** 사용자가 질문 · 지시 아래에 이어 쓰기 (덧붙이기라 baseHash 없음) */
export const ReplyBody = z.object({ text: z.string() })
/** answer: 답 번호 */
export const ApplyAnswerBody = z.object({ answer: z.number(), baseHash })

export type CommentKind = z.infer<typeof CommentKind>
export type CommentState = z.infer<typeof CommentState>
export type HighlightColor = z.infer<typeof HighlightColor>
export type CommentAnswer = z.infer<typeof CommentAnswer>
export type CommentEntry = z.infer<typeof CommentEntry>
export type NoteHighlight = z.infer<typeof NoteHighlight>
export type CommentFile = z.infer<typeof CommentFile>
export type RecordFile = z.infer<typeof RecordFile>
export type PendingQuestion = z.infer<typeof PendingQuestion>
export type RecordTurn = z.infer<typeof RecordTurn>
export type RecordTidy = z.infer<typeof RecordTidy>
export type RecordTurns = z.infer<typeof RecordTurns>
export type ArchiveMove = z.infer<typeof ArchiveMove>
export type RecordArchive = z.infer<typeof RecordArchive>
export type RecordsArchived = z.infer<typeof RecordsArchived>
export type RecordsRestored = z.infer<typeof RecordsRestored>
export type CommentOverview = z.infer<typeof CommentOverview>
export type RecordList = z.infer<typeof RecordList>
export type CommentAdded = z.infer<typeof CommentAdded>
export type NewCommentBody = z.input<typeof NewCommentBody>
export type ClassifyBody = z.input<typeof ClassifyBody>
export type CommentChangeBody = z.input<typeof CommentChangeBody>
export type AgentAnswerBody = z.input<typeof AgentAnswerBody>
export type ApplyAnswerBody = z.input<typeof ApplyAnswerBody>
export type ReplyBody = z.input<typeof ReplyBody>
