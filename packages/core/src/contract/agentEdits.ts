/**
 * 에이전트 고침 검토 API의 계약 (앱 설정 폴더의 agent-edits.json, 서버 routes/agentEdits.ts · 화면 api/agentEdits.ts).
 * 에이전트 쓰기(/agent-edits/write)는 MCP concept_edit · note_edit가 부른다.
 */
import { z } from 'zod'
import { EditTarget } from './commentMark.js'
import { CommentFile } from './comments.js'
import { TaskStart } from './tasks.js'
export { EditTarget } from './commentMark.js'

/** 검토를 기다리는 노트 한 줄 (changes = 바뀐 곳 수) */
export const EditReviewRow = z.object({ key: z.string(), target: EditTarget, title: z.string(), since: z.string(), updated: z.string(), agents: z.array(z.string()), changes: z.number(),
  /** 한 번에 정하는 묶음의 수 (12/23) */
  bundles: z.number(),
  /** 이번 검토에 걸린 문단의 출처 링크들 (명세 109): 저장하지 않고 글에서 계산한다. 없으면 칸도 없다 */
  sources: z.array(z.object({ task: z.string(), claim: z.string(), mark: z.string() }).strict()).optional() }).strict()
/** 확인된 노트에 대한 에이전트 쓰기 시도 (사용자 차례). 명세 136 뒤로는 제안이 되어 새로 생기지 않고, 그 전의 것만 읽는다 */
export const EditAttempt = z.object({ key: z.string(), target: EditTarget, title: z.string(), at: z.string(), agent: z.string().optional(), summary: z.string().optional() }).strict()
/**
 * 바뀐 곳 하나 (문단 하나): 기준판 조각 [b0, b1)과 지금 조각 [c0, c1). section = 든 절 (「Setup › Symbols」, 절 밖이면 없음).
 * prev · next = 앞뒤의 바뀌지 않은 문단 (화면의 펼치기, 다른 바뀐 곳이 붙어 있거나 글 끝이면 없음)
 */
/** 에이전트가 고칠 때 바꾼 글마다 남긴 이유 한 줄 (10/14, MCP note_edit의 edits[].reason) */
export const EditReason = z.object({ reason: z.string(), by: z.string().optional(), at: z.string() }).strict()
export const EditHunk = z.object({ id: z.string(), b0: z.number(), b1: z.number(), c0: z.number(), c1: z.number(), base: z.string(), current: z.string(), section: z.string().optional(), prev: z.string().optional(), next: z.string().optional(), reason: EditReason.optional() }).strict()
/**
 * 바뀐 곳의 묶음 (12/23): 대화의 한 차례가 마지막으로 고친 곳들. kind: chat = 앱 안 대화의 차례(at = 그 차례가 시작한 때),
 * outside = 대화 밖에서 온 고침(앱 밖 에이전트 · 수정 요청의 답 · 노트에 반영), before = 차례를 적기 전의 고침. hunks = 바뀐 곳의 id, 문서 순서
 */
export const EditBundle = z.object({ id: z.string(), kind: z.enum(['chat', 'outside', 'before']), chat: z.string().optional(), at: z.string(), notes: z.array(z.string()), hunks: z.array(z.string()) }).strict()
/** 댓글(기록 id)을 받은 대화 (12/28). waiting = 그 대화가 일하는 중이라 아직 읽지 않았다 */
export const AskedChat = z.object({ id: z.string(), chat: z.object({ id: z.string(), rid: z.string() }).strict(), waiting: z.literal(true).optional() }).strict()
export const EditReview = z.object({
  /** 바뀐 곳에 단 댓글이 간 대화들 */
  asked: z.array(AskedChat).optional(),
  key: z.string(), target: EditTarget, title: z.string(), hash: z.string(), since: z.string(), updated: z.string(),
  agents: z.array(z.string()),
  /** 에이전트가 고칠 때 남긴 한 줄들 (최근 것이 뒤) */
  notes: z.array(z.string()),
  hunks: z.array(EditHunk),
  bundles: z.array(EditBundle),
  /** 바뀐 곳에서 묻기(10/14)가 쓰는 기록 대상 (comments/<대상>.md). rid = 그 기록이 있는 프로젝트, 개념노트면 LIBRARY_RID (12/28). 기록을 붙이지 않는 노트는 없음 */
  record: z.object({ rid: z.string(), target: z.string(), title: z.string(), source: z.string().optional() }).strict().optional(),
}).strict()
/** 제안 아래에 주고받은 말 하나 (12/27): me = 사용자의 의견, 아니면 by 에이전트의 답. 첫 말은 처음 제안의 이유다. 의견을 보내기 전에는 없다(이유는 reason). chat = 답한 대화 (12/28) */
export const SuggestionSay = z.object({ me: z.literal(true).optional(), by: z.string().optional(), at: z.string(), text: z.string(), chat: z.string().optional() }).strict()
/** 제안 (11/16 시안 2절 ②): 사람이 쓴 문단(before)을 에이전트가 바꾸려는 글(after, ''면 지움). 받기 전에는 파일이 그대로다 */
/**
 * revising · reviseError (12/1 「의견 보내기 → 다시 제안」): 의견을 받아 에이전트가 이 제안을 고쳐 쓰는 중인지, 마지막 다시 제안이 왜 실패했는지.
 * 서버가 목록을 줄 때 붙이는 값이고 저장하지 않는다 (앱을 다시 켜면 사라진다).
 * chat (12/1 「다시 제안은 그 제안을 만든 대화로」): 이 제안을 만든 앱 안 에이전트 대화의 id (저장한다. 앱 밖 에이전트나 예전 제안은 없음).
 * reviseChat: 의견을 그 대화에 보냈을 때 그 대화 (카드의 「대화 보기」). 없이 revising이면 원래 대화가 없어 한 번짜리 실행이 고치는 중
 * reviseUntil (12/8 · 12/9 사용자 결정 #928, 맡을 시간은 늘 30분): 의견을 그 대화에 보냈고 그 대화가 아직 맡지 않았을 때, 이때까지 맡지 않으면 의견을 거두고 이 컴퓨터의 한 번짜리 실행이 고친다
 * reviseReleased: 그 대화가 시간 안에 맡지 않아 한 번짜리 실행이 고치는 중 (revising과 함께)
 */
export const EditSuggestion = z.object({ talk: z.array(SuggestionSay).optional(), id: z.string(), key: z.string(), target: EditTarget, title: z.string(), before: z.string(), after: z.string(), section: z.string().optional(), reason: z.string().optional(), by: z.string().optional(), at: z.string(), chat: z.string().optional(), revising: z.boolean().optional(), reviseError: z.string().optional(), reviseChat: z.object({ id: z.string(), rid: z.string() }).strict().optional(), reviseUntil: z.string().optional(), reviseReleased: z.boolean().optional(), /** 사용자가 고른 대화가 일하는 중이라 의견을 아직 읽지 않았다 (12/28): 그 차례가 끝나면 답한다 */ reviseWaiting: z.boolean().optional(),
  /** 같은 절에 before와 똑같은 문단이 여럿일 때 몇째인가 (1/2). nth는 0부터, of = 모두 몇 */
  twin: z.object({ nth: z.number(), of: z.number() }).strict().optional(),
  /** 개념노트의 새 글 한 단위 (12/28): 성질 하나처럼. side = before 문단의 어느 쪽에 넣나 (blank = 빈 본문), seq = 에이전트가 쓴 차례, in = 들어갈 절 */
  add: z.object({ seq: z.number(), side: z.enum(['after', 'before', 'blank']), in: z.string().optional() }).strict().optional() }).strict()
/** GET /agent-edits */
export const EditList = z.object({ reviews: z.array(EditReviewRow), attempts: z.array(EditAttempt), suggestions: z.array(EditSuggestion) }).strict()
/** GET /agent-edits/suggestions?scope= (프로젝트 id 또는 노트 key) */
export const EditSuggestions = z.object({ suggestions: z.array(EditSuggestion) }).strict()
/** POST /agent-edits/suggestions: 받았으면 새 hash */
export const SuggestionDecided = z.object({ ok: z.literal(true), hash: z.string().optional() }).strict()
/** POST /agent-edits/suggestions/opinion: 의견을 받은 뒤의 제안(revising). 새 제안 글은 나중에 온다. file = 원래 대화가 없어 의견을 그 문단의 질문 기록으로 남겼을 때 그 기록 파일 (대화로 보냈으면 없음) */
export const SuggestionOpinionSent = z.object({ ok: z.literal(true), suggestion: EditSuggestion, file: CommentFile.optional() }).strict()
/** GET · POST /agent-edits/review. 바뀐 곳이 없으면 null */
export const EditReviewOne = z.object({ review: EditReview.nullable() }).strict()
/** POST /agent-edits/bundle: 정한 뒤의 검토. kept = 사용자가 다시 고친 글이라 되돌리지 않고 남긴 곳의 수 */
export const EditBundleDecided = z.object({ review: EditReview.nullable(), kept: z.number() }).strict()
/** POST /agent-edits/write. suggested = 쓰지 않고 제안으로 둔 곳의 수 (내 문단 11/16, 확인한 노트 · 잠긴 노트 명세 136), replaced = 그 제안이 갈음한 같은 대화의 새 문단 제안의 수 (12/27), fixed = 바로 고친 작은 실수의 수, movedTo = 옛 경로로 불렀을 때 노트의 지금 경로 */
export const AgentWritten = z.object({ ok: z.literal(true), hash: z.string(), changes: z.number(), suggested: z.number().optional(), replaced: z.number().optional(), fixed: z.number().optional(), key: z.string(), movedTo: z.string().optional() }).strict()
/** POST /agent-edits/new-concept: 에이전트가 만든 새 개념노트 (concept_new, 12/25). changes = 수정 검토에 올린 틀의 바뀐 곳 수 */
export const AgentConceptCreated = z.object({ ok: z.literal(true), id: z.string(), hash: z.string(), changes: z.number(), key: z.string(),
  /** 공부의 장에 적어 둔 이름이라 공부 노트로 만들었다 (명세 175) */
  study: z.string().optional() }).strict()
/** POST /agent-edits/discuss: 묻기를 남긴 뒤의 검토와 그 노트의 기록 파일 (답은 나중에 덧붙는다) */
export const EditDiscussed = z.object({ review: EditReview, file: CommentFile }).strict()
/** GET /agent-edits/note-chats?key=: 이 노트를 만든 대화와, 댓글로 연 대화 (12/28). 화면이 처음 받을 대화를 정하는 데 쓴다 (commentTo.ts). 기록이 없으면 빈 칸 */
export const NoteChats = z.object({ made: z.string().optional(), talk: z.string().optional() }).strict()
/** POST /agent-edits/comment/withdraw: 거둔 댓글의 글. 입력란으로 돌아간다 */
export const CommentWithdrawn = z.object({ ok: z.literal(true), text: z.string() }).strict()
/** DELETE /agent-edits/attempts */
export const EditOk = z.object({ ok: z.literal(true) }).strict()

// ---------- 요청 ----------
// 바뀐 곳이 아직 있는지, hash가 지금 노트와 같은지는 서버 agentEdits.ts가 본다.

export const EDIT_ACTIONS = ['accept', 'revert', 'edit'] as const
/** hash: 검토를 열 때 받은 노트 hash. text: 직접 고치기(edit)의 글 */
export const DecideBody = z.object({ key: z.string(), hash: z.string(), hunk: z.string(), action: z.enum(EDIT_ACTIONS), text: z.string().optional() })
/** 묶음 하나를 한 번에 승인하거나 되돌리기 (12/23) */
export const BundleBody = z.object({ key: z.string(), hash: z.string(), bundle: z.string(), action: z.enum(['accept', 'revert']) })
/** 바뀐 곳에서 묻기 (10/14): 질문은 답만 받고, 수정은 에이전트가 그 문단을 다시 고치게 한다 */
export const EDIT_ASKS = ['질문', '수정'] as const
/** 댓글을 받을 대화 (12/28): 있는 대화 하나, 아니면 새 대화와 고른 모델 */
export const CommentTo = z.union([z.object({ chat: z.string().min(1).max(200) }).strict(), z.object({ new: TaskStart }).strict()])
/** n = 화면에 보이는 제안의 번호. to가 없으면(받을 대화를 고르지 않는 옛 화면) 한 번짜리 실행이 답한다 */
const toChat = { to: CommentTo.optional(), n: z.number().int().positive().optional() }
export const DiscussBody = z.object({ key: z.string(), hash: z.string(), hunk: z.string(), ask: z.enum(EDIT_ASKS), text: z.string(), ...toChat })
/** 아직 읽지 않은 댓글을 거둔다: 제안의 id, 또는 바뀐 곳에 단 댓글의 기록 id와 그 검토의 key */
export const CommentWithdrawBody = z.union([z.object({ suggestion: z.string() }).strict(), z.object({ key: z.string(), record: z.string() }).strict()])
/** 제안 승인(take: true) · 거절(false). text = 사용자가 고친 글: 제안의 글 대신 이 글로 승인한다 (12/27). seen = 고치기 시작할 때의 제안 글: 그사이 바뀌었으면 쓰지 않는다 */
export const SuggestionBody = z.object({ id: z.string(), take: z.boolean(), text: z.string().max(200_000).optional(), seen: z.string().optional() })
/** 제안에 의견 보내기 (12/1): 받은 대화가 같은 문단의 새 제안으로 바꾼다. to가 없으면(대화 안의 제안 카드) 그 제안을 만든 대화로 간다 */
export const SuggestionOpinionBody = z.object({ id: z.string(), text: z.string(), ...toChat })
/** 에이전트 쓰기 (MCP note_edit · concept_edit). target 모양은 서버가 더 자세한 글로 검사한다 */
export const WriteBody = z.object({
  target: z.unknown(),
  baseHash: z.string(),
  edits: z.array(z.object({ old: z.string(), new: z.string(), reason: z.string().optional(), /** 바로 고칠 작은 실수 (명세 136 5) */ small: z.boolean().optional() })),
  /** 개념노트의 정보 (12/23): 보낸 칸만 그 목록으로 바꾼다. infoReason은 「정보」 변경사항 아래의 이유 한 줄 */
  info: z.object({ subjects: z.array(z.string()), aliases: z.array(z.string()), related: z.array(z.string()), sources: z.array(z.string()), scope: z.array(z.literal('shared')).max(1) }).partial().strict().optional(),
  infoReason: z.string().optional(),
  agent: z.string().optional(),
  summary: z.string().optional(),
  /** 앱 안 에이전트 대화에서 온 쓰기면 그 대화 id (앱 MCP가 붙인다). 제안이 생기면 함께 적어 의견을 그 대화로 보낸다 */
  chat: z.string().max(200).optional(),
})

/** POST /agent-edits/new-concept: 제목만 받는다. 같은 제목 · 다른 이름의 노트가 있으면 서버가 409로 그 노트를 알린다 */
export const NewConceptAgentBody = z.object({
  title: z.string().max(200),
  agent: z.string().optional(),
  chat: z.string().max(200).optional(),
}).strict()

export type CommentTo = z.input<typeof CommentTo>
export type NoteChats = z.infer<typeof NoteChats>
export type AskedChat = z.infer<typeof AskedChat>
export type CommentWithdrawBody = z.input<typeof CommentWithdrawBody>
export type CommentWithdrawn = z.infer<typeof CommentWithdrawn>
export type AgentConceptCreated = z.infer<typeof AgentConceptCreated>
export type EditReviewRow = z.infer<typeof EditReviewRow>
export type EditAttempt = z.infer<typeof EditAttempt>
export type EditHunk = z.infer<typeof EditHunk>
export type EditReason = z.infer<typeof EditReason>
export type EditBundle = z.infer<typeof EditBundle>
export type EditBundleDecided = z.infer<typeof EditBundleDecided>
export type BundleBody = z.input<typeof BundleBody>
export type EditReview = z.infer<typeof EditReview>
export type EditList = z.infer<typeof EditList>
export type EditReviewOne = z.infer<typeof EditReviewOne>
export type AgentWritten = z.infer<typeof AgentWritten>
export type EditOk = z.infer<typeof EditOk>
export type EditSuggestion = z.infer<typeof EditSuggestion>
export type SuggestionSay = z.infer<typeof SuggestionSay>
export type EditSuggestions = z.infer<typeof EditSuggestions>
export type SuggestionDecided = z.infer<typeof SuggestionDecided>
export type SuggestionOpinionSent = z.infer<typeof SuggestionOpinionSent>
export type EditDiscussed = z.infer<typeof EditDiscussed>
export type EditAction = (typeof EDIT_ACTIONS)[number]
export type DecideBody = z.input<typeof DecideBody>
export type EditAsk = (typeof EDIT_ASKS)[number]
export type DiscussBody = z.input<typeof DiscussBody>
