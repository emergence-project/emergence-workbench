/**
 * 에이전트 대화 API의 계약 (프로젝트 관리 1단계, 2026-10-21 사용자 결정 "프로젝트 관리 먼저").
 * 앱이 맥의 Claude Code(Agent SDK)를 띄워 프로젝트 하나 · 일 하나의 대화를 돌린다. 서버 routes/agentChats.ts · 화면 api/agentChats.ts.
 * 대화 기록은 앱 설정 폴더의 agent-chats/<id>.json (연구 저장소에는 넣지 않는다).
 */
import { z } from 'zod'
import { PROJECT_DESCRIPTION_MAX } from '../char-count.js'
import { FEEDBACK_MISSES } from '../feedback-lessons.js'
import { FEEDBACK_VERDICTS } from './feedback.js'
import { WorkLinks } from './agentWork.js'
import { CLOUDS } from './agentCloud.js'
import { OPEN_PICK } from './openPick.js'
export * from './agentChatsItems.js'
import { DEBATE_ASKS, DEBATE_ASKS_MAX, CHAT_WRITE, CHAT_STATES, ASK_ANSWERS, CHAT_MODES, CHAT_KINDS, ChatAuto, ChatModel, AGENT_KINDS, AgentId, CHAT_EFFORTS, ATTACH_KINDS, IMAGE_TYPES, ChatScope, Attach, ROOM_VERDICTS, DebateSeat, Chat, OtherApp, FeedbackCardText, ProjectCardText, SendCardText } from './agentChatsItems.js'
// ---------- 요청 ----------

/** 붙여 넣은 그림 (base64, 한 장 5MB까지). name은 파일 이름으로 보낸 지시의 칩에 보인다 */
export const ImageIn = z.object({ type: z.enum(IMAGE_TYPES), data: z.string().max(7_000_000), name: z.string().max(200).optional() }).strict()
/** 한 번에 보내는 글의 길이 한도. 입력란이 보내기 전에 같은 값으로 알린다 */
export const CHAT_TEXT_MAX = 20000
/** 한 번에 붙이는 그림 수 */
export const CHAT_IMAGES_MAX = 4
/** 그림을 붙인 말의 몸 한도: 그림 4장(ImageIn)과 글이 다 들어가게. 앱의 기본 한도(5MB)는 base64로 바꾼 그림 한 장도 넘는다 */
export const CHAT_BODY_MAX = 30 * 1024 * 1024
/** 입력란에 올리는 파일 하나의 크기와 한 번에 붙이는 수 (12/26) */
export const CHAT_FILE_MAX = 50 * 1024 * 1024
export const CHAT_FILES_MAX = 10
/** PUT /agent-chats/files?name=&chat=&here=: 보내기 전에 올린 파일 하나. ref를 첨부(kind upload)에 적어 보낸다 */
export const ChatFileUp = z.object({ ref: z.string(), name: z.string(), bytes: z.number().int() }).strict()
export type ChatFileUp = z.infer<typeof ChatFileUp>
/** GET /agent-chats/files?ref=&chat=&here=: 전에 올린 파일을 다시 쓸 수 있는가 (보내지 못해 다시 보낼 때) */
export const ChatFileHave = z.object({ have: z.boolean() }).strict()
export type ChatFileHave = z.infer<typeof ChatFileHave>
const message = {
  /** 첨부(attach · images)가 있으면 비워도 된다 (12/24 피드백 「첨부만으로는 보내지지 않음」, hasContent) */
  text: z.string().trim().max(CHAT_TEXT_MAX),
  attach: z.array(Attach).max(20).optional(),
  images: z.array(ImageIn).max(CHAT_IMAGES_MAX).optional(),
  /** 보낸 기기의 지금 화면 한 줄 (앱 화면 · 프로젝트 · 노트나 파일 · 주소). 서버는 대화마다 마지막 것과 다를 때만 지시에 붙인다 */
  view: z.string().trim().max(400).optional(),
}
/** 보낼 것이 있나: 글이나 첨부 하나 (12/24) */
const hasContent = (b: { text: string; attach?: unknown[]; images?: unknown[] }) => !!b.text || !!b.attach?.length || !!b.images?.length
const EMPTY = { message: 'text, attach or images', path: ['text'] }
/** auto: 토글 값(권한 이름을 바꾸면 빠지고 그 이름의 기본값으로, 같이 보내면 그대로 둔다) */
export const ChatSettings = z.object({ write: z.enum(CHAT_WRITE).optional(), mode: z.enum(CHAT_MODES).optional(), model: ChatModel.optional(), effort: z.enum(CHAT_EFFORTS).optional(), auto: ChatAuto.optional(), account: z.string().min(1).max(40).optional() }).strict()
export const ChatSource = WorkLinks.pick({ spec: true, feedback: true, todo: true }).refine((x) => Object.values(x).some((v) => v !== undefined), 'empty source')
export const NewChatBody = z.object({
  rid: z.string().min(1),
  agent: AgentId.optional(),
  ...message,
  title: z.string().trim().max(120).optional(),
  scope: ChatScope.optional(),
  /** 서버가 있어도 이 컴퓨터에서 돌린다 (새 대화의 「이 맥」, 11/20) */
  here: z.boolean().optional(),
  /** 시작한 곳 (명세 133 PR 4): 명세 · 할 일 · 피드백 · 답한 물음의 글. 앱이 첫 말에 출처를 붙이고 첫 작업의 링크를 채운다. 명세를 맡는 것(초안 PR)은 POST /api/agent-work/specs/take */
  source: ChatSource.optional(),
  /** 이 컴퓨터가 아니라 고른 클라우드에서 한다 (12/27, 앱 개발 대화만, 화면에서 누른 요청만) */
  cloud: z.enum(CLOUDS).optional(),
  ...ChatSettings.shape,
}).strict().refine(hasContent, EMPTY)
/** 이어서 지시. 일하는 중이면 다음 차례에 읽는다 */
export const ChatMessageBody = z.object(message).strict().refine(hasContent, EMPTY)
/** POST /agent-chats/:id/side: 곁 질문 */
export const SideBody = z.object({ text: z.string().trim().min(1).max(4000) }).strict()
/** 검토할 에이전트 (11/23 "여러 에이전트에게 동시 검토, 각각 독립 검토"): 고른 에이전트마다 따로 읽고 카드를 하나씩 붙인다. 없으면 Codex. 일한 에이전트는 서버가 뺀다 (명세 168) */
export type Reviewer = z.infer<typeof AgentId>
export const ReviewBody = z.object({ by: z.array(AgentId).min(1).max(20).optional() }).strict()
export const ForgetBody = z.object({ label: z.string().min(1) }).strict()
/** note = 거절하며 할 말(에이전트에게 그대로 간다), mode = 계획을 승인하며 이어 갈 맡기는 정도(ask · edit), choice = 시안 카드에서 고른 안의 번호, typed = 무거운 카드에 친 문장(12/9), seen = PR 댓글 카드가 보인 댓글 전문(1/2) */
export const AskAnswerBody = z.object({ ask: z.string().min(1), seen: z.string().max(20_000).optional(),answer: z.enum(ASK_ANSWERS), note: z.string().trim().max(4000).optional(), mode: z.enum(CHAT_MODES).optional(), choice: z.number().int().min(0).max(9).optional(), typed: z.string().trim().max(100_000).optional(), answers: z.record(z.string().max(1000), z.string().max(4000)).optional() }).strict()
/**
 * 피드백 카드 (12/1 사용자 결정, 서버 agentFeedbackCard.ts).
 * POST /agent-central/feedback/add (중앙의 feedback_add): 피드백 파일에 쓰지 않고 중앙 대화에 카드를 연다. card = 카드 id, chat = 중앙 대화 id
 * POST /agent-chats/:id/feedback-card (화면만): 사용자가 카드에 답한다. file = 올리기(edit가 있으면 고친 글 그대로), drop = 올리지 않기
 */
/** chat = 카드를 열 대화 (중앙이 아닌 앱 안 대화, 12/2). 없으면 중앙 대화 */
export const FeedbackCardAskBody = z.object({ kind: FeedbackCardText.shape.kind, target: z.string(), text: z.string(), chat: z.string().optional() })
/** replaced = 답하지 않은 옛 카드를 이 카드가 대신했다 (지침 제안 카드만) */
export const FeedbackCardAsked = z.object({ card: z.string(), chat: z.string(), replaced: z.literal(true).optional() }).strict()
/**
 * POST /agent-central/feedback/revise (feedback_revise, 12/14 피드백 14:37): 카드를 연 대화가, 사용자가 답하기 전에만 글을 고치거나(fb) 거둔다(withdraw).
 * 올릴지는 여전히 사용자만 정한다. chat = 카드가 있는 대화 (없으면 중앙)
 */
export const FeedbackCardReviseBody = z.object({ card: z.string().min(1), chat: z.string().optional(), withdraw: z.boolean().optional(), kind: FeedbackCardText.shape.kind.optional(), target: z.string().optional(), text: z.string().optional() }).strict()
export type FeedbackCardReviseBody = z.infer<typeof FeedbackCardReviseBody>
export const FeedbackCardAnswerBody = z.object({
  card: z.string().min(1),
  answer: z.enum(['file', 'drop']),
  edit: z.object({ kind: FeedbackCardText.shape.kind, target: z.string().trim().min(1).max(200), text: z.string().trim().min(1).max(4000) }).strict().optional(),
}).strict()
export type FeedbackCardAsked = z.infer<typeof FeedbackCardAsked>
/**
 * 프로젝트 제안 카드 (12/14 피드백 14:38). POST /agent-central/project/add (중앙의 project_propose): 중앙 대화에 카드를 연다(아무것도 만들지 않음).
 * POST /agent-chats/:id/project-card (화면만): made = 화면이 POST /researches/new로 만든 뒤 그 rid를 알린다(edit = 고쳐서 만든 글), drop = 만들지 않기
 */
export const ProjectCardAskBody = z.object({ title: z.string().trim().min(1).max(120), parent: z.string().trim().max(500).optional(), goal: z.string().trim().max(PROJECT_DESCRIPTION_MAX).optional() }).strict()
export const ProjectCardAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['made', 'drop']), rid: z.string().optional(), edit: ProjectCardText.optional() }).strict()
export type ProjectCardAskBody = z.infer<typeof ProjectCardAskBody>
export type ProjectCardAnswerBody = z.infer<typeof ProjectCardAnswerBody>
/** project_send (12/15): 중앙이 프로젝트로 보내기 카드를 연다. project = 받을 프로젝트 id */
export const SendCardAskBody = z.object({ project: z.string().trim().min(1), text: z.string().trim().min(1).max(4000), why: z.string().trim().max(200).optional() }).strict()
export const SendCardAnswerBody = z.object({ card: z.string().min(1), answer: z.enum(['send', 'drop']), edit: SendCardText.pick({ rid: true, text: true }).optional(), /** 받을 대화 (12/15 사용자: 카드에서 고름). 없으면 그 프로젝트의 새 대화 */ to: z.string().min(1).optional() }).strict()
/** 보내기 카드가 여는 새 대화 (서버 안에서만): from = 카드를 띄운 대화 */
export const SendToProjectBody = z.object({ rid: z.string().min(1), text: z.string().trim().min(1).max(4000), from: z.string().optional() }).strict()
export const SendToProjectDone = z.object({ kid: z.string() }).strict()
export type SendCardAskBody = z.infer<typeof SendCardAskBody>
export type SendCardAnswerBody = z.infer<typeof SendCardAnswerBody>
export type SendToProjectBody = z.infer<typeof SendToProjectBody>
export type SendToProjectDone = z.infer<typeof SendToProjectDone>
export type FeedbackCardAnswerBody = z.infer<typeof FeedbackCardAnswerBody>
/**
 * POST /agent-chats/:id/mockup: 대화가 시안 카드를 연다 (mockup_ask, 11/30 사용자 결정 「시안 승인은 사용자만」).
 * mockups = 작업 폴더 mockups/ 안의 시안 (이름 · 경로, 확장자는 있어도 없어도), options = 고를 안의 이름 (없거나 하나면 「진행」 한 버튼), q = 물음
 */
export const MockupAskBody = z.object({
  mockups: z.array(z.string().trim().min(1).max(300)).min(1).max(6),
  options: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
  q: z.string().trim().max(300).optional(),
}).strict()
export const MockupAsked = z.object({ ask: z.string() }).strict()
/** GET /agent-chats/:id/mockup/:ask?wait=초: 답을 기다린다. wait = 아직, answered = 답함(꼭 한 번. go = 진행 · 아니면 바꿔서 다시, choice · option = 고른 안, note = 사용자의 말), sent = 답이 이미 새 말로 감, gone = 답하기 전에 멈추거나 없어짐, closing = 앱이 닫히는 중(다시 묻지 말 것, 답은 다시 켠 뒤 새 말로) */
export const MockupState = z.object({ state: z.enum(['wait', 'answered', 'sent', 'gone', 'closing']), go: z.boolean().optional(), choice: z.number().optional(), option: z.string().optional(), note: z.string().optional() }).strict()
/** 도는 동안 보내 기다리는 지시 하나 빼기 (기다리는 것 가운데 몇째). at = 사용자가 본 그 지시의 시각: 누르는 사이 앞의 지시가 읽혀 순번이 밀려도 다른 지시를 빼지 않는다 (12/26) */
export const UnqueueBody = z.object({ index: z.number().int().min(0), at: z.string().optional() }).strict()
/** POST /agent-chats/:id/unqueue: 뺀 지시의 그림도 돌려준다 (입력란에서 고쳐 다시 보내게) */
export const Unqueued = z.object({ chat: Chat, images: z.array(ImageIn).optional() }).strict()
/** whenDone: 일하는 중이면 멈추지 않고, 일이 끝나면 보관하게 표시한다(archived: true) · 그 표시를 지운다(false) */
export const ArchiveBody = z.object({ archived: z.boolean(), whenDone: z.boolean().optional() }).strict()
/** POST /agent-chats/:id/main: 프로젝트의 주 대화로 정하거나 푼다 */
export const MainBody = z.object({ main: z.boolean() }).strict()
/** POST /agent-chats/main: 프로젝트를 처음 열 때 주 대화가 없으면 만든다. 만들었으면 chat. interview = 사용자가 「에이전트와 만들기」를 누름(명세 171): 주 대화를 열어 인터뷰를 시작하고, 이미 있던 대화라도 chat을 준다 */
export const MainEnsureBody = z.object({ rid: z.string().min(1), interview: z.literal(true).optional(), context: z.string().trim().max(2000).optional() }).strict()
export const MainEnsured = z.object({ chat: Chat.optional() }).strict()
export type MainEnsured = z.infer<typeof MainEnsured>
export const TitleBody = z.object({ title: z.string().min(1).max(200) }).strict()
/** 「기록으로 남기기」(10/28): 붙일 곳의 이름을 주면 작은 모델이 대화에서 기록 초안을 쓴다 */
export const ProjectHandoffBody = z.object({
  id: z.string().min(1).max(150), title: z.string().trim().min(1).max(1000), summary: z.string().max(2000),
}).strict()
export type ProjectHandoffBody = z.infer<typeof ProjectHandoffBody>
export const RecordDraftBody = z.object({ place: z.string().min(1).max(300) }).strict()
export const RecordDraft = z.object({ text: z.string() }).strict()
export type RecordDraftBody = z.infer<typeof RecordDraftBody>
export type RecordDraft = z.infer<typeof RecordDraft>
/** 되돌리기: 차례를 연 내 지시(user 항목의 point) 앞으로. 지운 지시의 글 · 붙인 것과, 앱 고치기 대화면 되돌린 파일 수 */
export const RewindBody = z.object({ point: z.string().min(1) }).strict()
export const Rewound = z.object({ chat: Chat, text: z.string(), attach: z.array(Attach).optional(), files: z.number().optional() }).strict()

// ---------- 격리된 Codex 대화의 커밋 (명세 138, 앱 MCP file_commit) ----------
export const CommitFilesBody = z.object({ files: z.array(z.string().min(1).max(1000)).min(1).max(200), message: z.string().trim().min(1).max(4000) }).strict()
export type CommitFilesBody = z.infer<typeof CommitFilesBody>
/** others = 이 대화가 고친 기록이 없는 파일 (셸 명령으로 고친 것도 여기 든다) */
export const FilesCommitted = z.object({ commit: z.string(), others: z.array(z.string()).optional() }).strict()
export type FilesCommitted = z.infer<typeof FilesCommitted>

// ---------- 앱 고치기 대화: 앱이 대신 하는 일 (에이전트는 앱 MCP app_submit · app_checks로 부른다) ----------

/** 바뀐 것을 커밋해 올리고 PR을 연다 (이미 있으면 그 PR에 더한다). title = 한국어 한 줄, draft = 초안으로 열거나 바꾼다 (false와 없음은 같다: 초안을 풀지 않는다, 1/2) */
export const AppSubmitBody = z.object({ title: z.string().trim().min(1).max(120), body: z.string().max(20000), draft: z.boolean().optional() }).strict()
/**
 * notes = 올리기 전 검사가 막지 않고 알린 것 (예: 소개 검사가 짚은 소개 절, 11/27), kept = 이미 있던 PR에 올렸지만 제목과 설명은 바꾸지 못한 까닭 (12/25).
 * draft = PR이 초안이다 (hold = app_merge가 합치지 않음, app = 앱이 맡은 PR이라 app_merge가 풀고 합침, theirs = app과 같지만 다른 이가 엶), notDraft = 초안으로 바꾸지 못한 까닭 (1/2)
 */
export const AppSubmitted = z.object({ number: z.number(), url: z.string(), created: z.boolean(), notes: z.array(z.string()).optional(), kept: z.string().optional(), draft: z.enum(['hold', 'app', 'theirs']).optional(), notDraft: z.string().optional() }).strict()
/** app_sync: 브랜치가 갈라져 나온 main의 커밋, 꾸러미를 새로 깔았는지, 꾸러미 목록이 main과 다른 파일, main을 병합한 결과와 그 파일 (12/26, 서버의 appSyncMerge.ts) */
export const AppSynced = z.object({ base: z.string(), installed: z.boolean(), changed: z.array(z.string()), merge: z.object({ state: z.enum(['merged', 'already', 'conflict', 'open', 'dirty', 'guarded', 'manual']), files: z.array(z.string()), links: z.array(z.string()).optional(), edited: z.array(z.string()).optional(), fresh: z.boolean().optional(), restored: z.array(z.string()).optional(), kept: z.array(z.string()).optional(), missing: z.array(z.string()).optional() }).strict() }).strict()
/** 그 PR의 CI: done = 모두 끝남, ok = 모두 통과, log = 실패한 줄과 기록 끝부분, conflict = main과 부딪혀 시험 CI가 시작하지 않음 (12/25) */
export const AppChecks = z.object({
  pr: z.number().optional(),
  checks: z.array(z.object({ name: z.string(), state: z.string(), link: z.string().optional() }).strict()),
  done: z.boolean(),
  ok: z.boolean(),
  log: z.string().optional(),
  conflict: z.literal(true).optional(),
}).strict()
/** 자기 PR을 squash로 합친 결과 (app_merge): sha = main에 생긴 커밋 */
/** inApp = 합친 커밋이 지금 도는 앱에 들어 있나 (11/29: 대개 false. 도는 앱은 다시 시작한 뒤에야 바뀐다), running = 도는 앱의 한 줄 (appVersion.ts) */
export const AppMerged = z.object({ number: z.number(), sha: z.string(), inApp: z.boolean().optional(), running: z.string().optional() }).strict()
/** 앱 저장소의 PR 닫기 (pr_close, 서버 prClose.ts): why = 허락 카드에 보일 까닭, replaced_by = 대신한 PR */
export const PrCloseBody = z.object({ number: z.number().int().positive(), why: z.string().trim().min(1).max(300), replaced_by: z.number().int().positive().optional() }).strict()
export const PrClosed = z.object({ number: z.number(), title: z.string(), url: z.string() }).strict()
export type PrCloseBody = z.infer<typeof PrCloseBody>
export type PrClosed = z.infer<typeof PrClosed>
/** 앱 저장소의 PR에 댓글 달기 (pr_comment, 서버 prComment.ts): body = 카드에 그대로 보이고 그대로 올라가는 글 */
export const PrCommentBody = z.object({ number: z.number().int().positive(), body: z.string().trim().min(1).max(10_000) }).strict()
export const PrCommented = z.object({ number: z.number(), url: z.string() }).strict()
export type PrCommentBody = z.infer<typeof PrCommentBody>
export type PrCommented = z.infer<typeof PrCommented>

// ---------- 피드백 맡기기: 피드백 하나를 앱 고치기 대화에 넘기고, 그 대화가 처리 기록을 앱을 거쳐 적는다 ----------

/** POST /feedback/hand-off: 에이전트 차례인 피드백 하나를 새 앱 고치기 대화에 맡긴다 (한 번에 하나) */
export const HandOffBody = z.object({
  key: z.string().min(1).optional(),
  /** 묶어 맡기기 (11/19): 같은 화면의 수정끼리, 질문 · 제안끼리 한 대화에 */
  keys: z.array(z.string().min(1)).min(1).max(5).optional(),
}).strict().refine((b) => !!b.key || !!b.keys?.length, { message: 'key or keys' })
/** 처리 기록에 적을 state (status.yaml과 같은 값) */
const ANSWER_STATES = ['반영', '거절', '확인 필요', '답변', '동의', '나중에', '보류'] as const
/**
 * 대화가 맡은 피드백의 처리 기록 (에이전트의 MCP feedback_answer). 앱이 status.yaml에 YAML로 적는다.
 * 수정 요청 · 진행 · 논의로 다시 처리하면 앱이 그 전 처리(전후 그림까지)를 revised로 옮기고 rework를 적는다(miss · lesson은 그 revised에).
 * after = 고친 뒤 화면: 그 PR의 CI가 찍은 그림 이름(shots의 파일 이름, .png 없이). 앱이 받아 그림 폴더에 두고 pictures: [전, 후], 남길 때 그림이 없으면 [후]. state 없이 보내면 지금 처리에 붙인다 (12/28).
 * replies = 답 없는 코멘트에 단 답 (to = 그 코멘트의 at). state 없이 replies만 보내면 처리는 그대로 두고 답만 더한다.
 * verdict = 사용자가 이 대화에서 말한 판정 (verdictNote = 그 말). 피드백 화면에서 고른 것처럼 reviews.yaml에 적고, state가 함께 오면 판정을 먼저 적는다 (11/20).
 * mockups = 이 대화 작업 폴더 mockups/의 시안 이름 (확장자 없이도). 앱이 그림과 같은 이름의 .html을 피드백 그림 폴더에 옮겨 적는다:
 * state가 있으면 새 처리에, 없으면 지금 처리에 붙는다. replies[].mockups는 그 답에.
 */
const MockupNames = z.array(z.string().regex(/^[\w.-]+$/).max(120)).max(12)
/**
 * 보고서의 명세 칸 (12/2 PR1b, 규약 4절): done_when = 완료 조건(확인 가능한 문장 한 줄씩. pr = PR에서 통과, app = 지금 앱에 들어가 앱에서 확인함:
 * true면 앱이 지금 시각을 적는다. user = 에이전트가 확인할 수 없어 사용자가 앱에서 볼 조건, 12/28), scope = 바꾼다 · 바꾸지 않는다, target = 대상(화면 주소 · data-ui · 파일), verify = 확인 방법.
 * state와 함께면 새 판에, state 없이 보내면 지금 판의 그 칸만 고친다(판 번호는 그대로)
 */
const SpecArgs = {
  done_when: z.array(z.object({ text: z.string().trim().min(1).max(500), pr: z.boolean().optional(), app: z.union([z.literal(true), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)]).optional(), user: z.boolean().optional() }).strict()).max(20).optional(),
  scope: z.object({ change: z.array(z.string().trim().min(1).max(300)).max(20), keep: z.array(z.string().trim().min(1).max(300)).max(20) }).strict().optional(),
  target: z.string().trim().min(1).max(1000).optional(),
  verify: z.string().trim().min(1).max(1000).optional(),
}
const specSent = (b: { done_when?: unknown; scope?: unknown; target?: unknown; verify?: unknown }) => !!(b.done_when || b.scope || b.target || b.verify)
/** 남은 일이 다른 PR을 기다림 (명세 145): 새 처리(state)와 함께, 물음(ask) 없이. 열려 있는 PR인지는 서버가 본다 */
const WaitArg = { waits_pr: z.number().int().positive().optional() }
const waitOk = (b: { waits_pr?: number | undefined; state?: string | undefined; ask?: string | undefined }) => !b.waits_pr || (!!b.state && !b.ask)
const WAIT_NEEDS = { message: 'waits_pr goes with a new handling (state and note) and without ask: a question to the user is not waiting for a PR' }
export const FeedbackAnswerBody = z.object({
  /** 묶어 맡긴 대화에서 어느 항목의 기록인지 (하나만 맡았으면 없어도 됨) */
  key: z.string().optional(),
  state: z.enum(ANSWER_STATES).optional(),
  note: z.string().trim().min(1).max(4000).optional(),
  understood: z.string().trim().max(2000).optional(),
  cause: z.string().trim().max(2000).optional(),
  clean: z.string().trim().max(2000).optional(),
  ask: z.string().trim().max(1000).optional(),
  miss: z.enum(FEEDBACK_MISSES).optional(),
  lesson: z.string().trim().max(500).optional(),
  after: z.string().regex(/^[\w-]+$/).max(80).optional(),
  /** 다른 대화의 PR이 이미 고쳤을 때 그 PR 번호 (12/26): state 반영과 함께만, after 없이. 이 대화의 PR 대신 commit "#n"으로 적는다 */
  pr: z.number().int().positive().optional(),
  mockups: MockupNames.optional(),
  replies: z.array(z.object({ to: z.string().min(1), note: z.string().trim().min(1).max(4000), mockups: MockupNames.optional() }).strict()).max(20).optional(),
  /** 쓰지 않게 된 시안을 이 항목의 피드백 답(지금 · revised · replies)에서 뗀다 (11/24). 그림 · 원문 · 판정 · 코멘트는 그대로 */
  dropMockups: MockupNames.optional(),
  verdict: z.enum(FEEDBACK_VERDICTS).optional(),
  verdictNote: z.string().trim().max(4000).optional(),
  ...WaitArg,
  ...SpecArgs,
}).strict().refine(waitOk, WAIT_NEEDS).refine((b) => b.state ? !!b.note : !!b.replies?.length || !!b.mockups?.length || !!b.dropMockups?.length || !!b.verdict || !!b.after || specSent(b), { message: 'state needs note; without state send replies, mockups, dropMockups, verdict, after or spec fields (done_when, scope, target, verify)' })
  .refine((b) => !b.pr || (b.state === '반영' && !b.after), { message: 'pr goes only with state 반영 and without after (after is a picture of this conversation\'s own pull request)' })
  .refine((b) => !b.pr || b.pr !== b.waits_pr, { message: 'pr is a merged pull request that fixed this; waits_pr is another one that is still open' })
/** later = 결과로 적은 다른 대화의 PR 번호: 합쳐졌지만 도는 앱에 아직 없어, 앱에 들어온 뒤에야 app(✓)을 받는다 (12/26). dropped = 새 처리가 통과 표시를 뗀 완료 조건 수 (12/28) */
export const FeedbackAnswered = z.object({ key: z.string(), state: z.string().optional(), verdict: z.string().optional(), pictures: z.array(z.string()).optional(), later: z.number().optional(), dropped: z.number().optional(),replies: z.number() }).strict()
/**
 * 앱 밖 에이전트(pnpm mcp로 붙은 터미널 세션 등)의 피드백 처리 (12/1 사용자 결정 「자주 쓰는 피드백 일은 셸 명령 대신 MCP 도구로」).
 * 대화에 묶이지 않아 key가 꼭 있고, me = 맡는 이름(handoff.yaml, pnpm agent:feedback --me와 같은 이름). 판정 · 시안 · 고친 뒤 그림은
 * 대화의 도구(/api/agent-chats/:id/feedback/answer)에만 있다: 사용자의 판정은 그 대화나 피드백 화면에서만 적힌다
 */
const AgentName = z.string().trim().min(1).max(60).regex(/^[\w.@-]+$/)
export const AgentFeedbackTakeBody = z.object({ key: z.string().min(1), me: AgentName }).strict()
export const AgentFeedbackTaken = z.object({ key: z.string(), by: z.string(), until: z.string().optional(), shared: z.boolean() }).strict()
/**
 * POST /agent-feedback/release: 앱 밖 에이전트가 맡음을 푼다 (MCP feedback_release, 12/8 #926 · pnpm agent:feedback --release와 같다).
 * key가 있으면 그 항목만, 없으면 이 이름(me)의 맡음을 모두. released = 푼 수, shared = 개인 저장소에 올렸다
 */
export const AgentFeedbackReleaseBody = z.object({ key: z.string().min(1).optional(), me: AgentName }).strict()
export const AgentFeedbackReleased = z.object({ released: z.number(), shared: z.boolean() }).strict()
export const AgentFeedbackAnswerBody = z.object({
  key: z.string().min(1),
  me: AgentName,
  state: z.enum(ANSWER_STATES).optional(),
  note: z.string().trim().min(1).max(4000).optional(),
  understood: z.string().trim().max(2000).optional(),
  cause: z.string().trim().max(2000).optional(),
  clean: z.string().trim().max(2000).optional(),
  ask: z.string().trim().max(1000).optional(),
  miss: z.enum(FEEDBACK_MISSES).optional(),
  lesson: z.string().trim().max(500).optional(),
  /** 고친 PR 번호: state 반영이면 commit "#n"으로 적는다 */
  pr: z.number().int().positive().optional(),
  replies: z.array(z.object({ to: z.string().min(1), note: z.string().trim().min(1).max(4000) }).strict()).max(20).optional(),
  ...WaitArg,
  ...SpecArgs,
}).strict().refine(waitOk, WAIT_NEEDS).refine((b) => b.state ? !!b.note : !!b.replies?.length || specSent(b), { message: 'state needs note; without state send replies or spec fields (done_when, scope, target, verify)' })
export type AgentFeedbackTakeBody = z.infer<typeof AgentFeedbackTakeBody>
export type AgentFeedbackTaken = z.infer<typeof AgentFeedbackTaken>
export type AgentFeedbackReleaseBody = z.infer<typeof AgentFeedbackReleaseBody>
export type AgentFeedbackReleased = z.infer<typeof AgentFeedbackReleased>
export type AgentFeedbackAnswerBody = z.infer<typeof AgentFeedbackAnswerBody>

export type ChatKind = (typeof CHAT_KINDS)[number]
export type ImageIn = z.infer<typeof ImageIn>
export type ChatSettings = z.infer<typeof ChatSettings>
export type ChatMessageBody = z.input<typeof ChatMessageBody>
export type SideBody = z.infer<typeof SideBody>
export type ReviewBody = z.infer<typeof ReviewBody>
export type ChatMode = (typeof CHAT_MODES)[number]
export type AgentKind = z.infer<typeof AgentId>
export type BuiltinAgent = (typeof AGENT_KINDS)[number]
export type Unqueued = z.infer<typeof Unqueued>
export type Rewound = z.infer<typeof Rewound>
export type ChatEffort = (typeof CHAT_EFFORTS)[number]
export type AttachKind = (typeof ATTACH_KINDS)[number]
export type ChatWrite = (typeof CHAT_WRITE)[number]
export type ChatState = (typeof CHAT_STATES)[number]
export type AskAnswer = (typeof ASK_ANSWERS)[number]
export type AskAnswerBody = z.infer<typeof AskAnswerBody>
export type MockupAskBody = z.infer<typeof MockupAskBody>
export type MockupAsked = z.infer<typeof MockupAsked>
export type MockupState = z.infer<typeof MockupState>
export type NewChatBody = z.input<typeof NewChatBody>
export type AppSubmitBody = z.infer<typeof AppSubmitBody>
export type AppSubmitted = z.infer<typeof AppSubmitted>
export type AppSynced = z.infer<typeof AppSynced>
export type AppChecks = z.infer<typeof AppChecks>
export type AppMerged = z.infer<typeof AppMerged>
export type HandOffBody = z.infer<typeof HandOffBody>
export type FeedbackAnswerBody = z.infer<typeof FeedbackAnswerBody>
export type FeedbackAnswered = z.infer<typeof FeedbackAnswered>

// ---------- 중앙 대화 (11/16 "중앙 에이전트") ----------

/** 중앙이 여는 하위 대화의 역할: 앱 고치기 · 프로젝트 작성 · 피드백 처리 */
export const CENTRAL_ROLES = ['app', 'project', 'feedback'] as const
/**
 * 중앙 대화 아래의 하위 대화 한 줄: report = 마지막 에이전트 글 (줄임).
 * ask = 기다리는 허락 · 계획 카드 (중앙이 chat_answer로 답한다). critical = 사용자에게 남길 까닭 (있으면 중앙은 답하지 못한다).
 * ci = PR 검사 (1분마다 tickCentral이 본다), todos = 할 일 목록의 끝낸 수 / 모두 (작업 현황 줄, 11/19)
 */
export const CentralKid = z.object({
  /** wait: plan · mockup은 사용자만 답하는 카드 (11/30, 중앙의 chat_answer는 거절) */
  id: z.string(), rid: z.string(), title: z.string(), state: z.enum(CHAT_STATES), wait: z.enum(['plan', 'ask', 'mockup']).optional(),
  ask: z.object({ id: z.string(), critical: z.string().optional() }).strict().optional(),
  pr: z.object({ number: z.number(), url: z.string() }).strict().optional(), merged: z.string().optional(),
  feedback: z.string().optional(), bundle: z.array(z.string()).optional(), archived: z.boolean(), summary: z.string().optional(), report: z.string().optional(), reported: z.boolean().optional(), updated: z.string(),
  ci: z.enum(['pending', 'failed', 'passed']).optional(), todos: z.object({ done: z.number(), total: z.number() }).strict().optional(),
  /** 지금 오류가 비정상 종료면 이 대화가 비정상 종료된 횟수 (11/20) */
  crashes: z.number().optional(),
  /** 다른 앱을 고치는 앱 고치기 (scope.app, 11/20) */
  app: z.string().optional(),
  /** 보고 없이 끝나 앱이 한 번 다시 부탁한 차례도 보고 없이 끝남 (11/30): 작업 현황에 무채색 태그 「보고 없음」 */
  noReport: z.boolean().optional(),
}).strict()
// ---------- 중앙 방 (11/20 사용자 결정, 시안 https://claude.ai/artifact/1e4G2p1cQjgVNSSAZ9RFHr) ----------

/** 방의 권한: read 요약(부르면 접힌 요약) · talk 답변과 제안(부르면 답하고 앱 개선을 피드백 카드로 제안, 12/26) · edit 수정(하위 대화 · 파일 · PR, 한 명 = 방장) */
export const ROOM_PERMS = ['read', 'talk', 'edit'] as const
/** 사용자 말고 방에 둘 수 있는 수 (§7-3). 서버가 초대를 막고, 화면이 초대 버튼과 「나 빼고 n명까지」 글에 쓴다 */
export const ROOM_MAX = 4
/** model · effort = 방에서 부를 때 쓰는 모델 · 노력 (없으면 그 에이전트의 기본, 12/26). 방장의 값은 여기가 아니라 중앙 대화의 설정이다 */
export const RoomMember = z.object({ agent: AgentId, perm: z.enum(ROOM_PERMS), by: z.enum(['user', 'host']), reason: z.string().optional(), at: z.string(), model: ChatModel.optional(), effort: z.enum(CHAT_EFFORTS).optional() }).strict()
/** 방 규칙: hostInvite = 방장이 초대해도 됨(read · talk까지), defaultPerm = 새로 들어올 때 권한, callMax = 방장이 한 번에 부르는 수.
 *  @모두는 늘 서로의 답을 가린 채 동시에 답한다(독립). 서로의 답을 따지는 일은 토론 대화가 맡는다 (11/20 토론 대화가 「독립 | 토론」 고르기를 바꿈) */
export const RoomRules = z.object({ hostInvite: z.boolean(), defaultPerm: z.enum(['read', 'talk']), callMax: z.number().int().min(1).max(3) }).strict()
/** 토론 대화의 기록에 남는 방식: independent = 중앙의 @모두(비판 없음), debate = 토론 대화 */
export const ROOM_MODES = ['independent', 'debate'] as const
/**
 * 토론 기록 한 줄 (11/20): @모두 · 여럿을 부른 차례와 끝낸 토론마다. flipped = 나중에 틀린 것으로 드러남 (사용자가 표시).
 * 토론이면 chat = 토론 대화 id, asks = 사회자가 물은 차례 수(12/29 전의 토론은 rounds = 비판 차례 수), changed = 입장을 바꾼 수, line = 정리의 고른 안
 */
export const VerdictEntry = z.object({ at: z.string(), q: z.string(), mode: z.enum(ROOM_MODES), votes: z.array(z.object({ agent: AgentId, v: z.enum(ROOM_VERDICTS) }).strict()), flipped: z.boolean(),
  chat: z.string().optional(), rounds: z.number().int().optional(), asks: z.number().int().optional(), changed: z.number().int().optional(), line: z.string().optional() }).strict()
/** 토론을 열 때의 기본값: 에이전트마다 마지막에 고른 모델 · 생각, 사회자, 사회자가 묻는 차례의 한도 (토론에서 바꾸면 여기도 바뀐다). rounds · skip은 12/29 전에 저장한 값이라 읽기만 하고 쓰지 않는다 */
export const DebateDefaults = z.object({ seats: z.array(DebateSeat), judge: DebateSeat, asks: z.number().int().min(0).max(DEBATE_ASKS_MAX).default(DEBATE_ASKS), rounds: z.number().int().optional(), skip: z.boolean().optional() }).strict()
export const DEBATE_DEFAULT: DebateDefaults = { seats: [], judge: { agent: 'claude-code', model: 'opus', effort: 'medium' }, asks: DEBATE_ASKS }
/** 방: host = 방장(수정을 가진 사람), members = 방장 포함 (사용자 말고 4명까지), asking = 지금 답하는 사람, log = 토론 기록(최근 것부터, total · flipped는 전체 수), debate = 토론 기본값 */
export const RoomState = z.object({ host: AgentId, members: z.array(RoomMember), rules: RoomRules, asking: z.array(AgentId),
  log: z.object({ total: z.number(), flipped: z.number(), recent: z.array(VerdictEntry) }).strict(), debate: DebateDefaults.default(DEBATE_DEFAULT) }).strict()
export const VerdictFlipBody = z.object({ at: z.string(), flipped: z.boolean() }).strict()
/** 토론 대화의 rid (중앙 대화와 따로, 11/20 「중앙에 붙이지 않고 따로 연다」) */
export const DEBATE_RID = '_debate'
/** POST /agent-debate (사용자) · /agent-debate/host (방장 debate_open): 토론 열기. agents가 없으면 방장 말고 방 사람 모두 */
export const DebateOpenBody = z.object({ q: z.string().trim().min(1).max(8000), agents: z.array(AgentId).max(4).optional() }).strict()
export const DebateOpened = z.object({ id: z.string() }).strict()
/** POST /agent-debate/:id/settings: 사회자가 묻는 차례의 한도 · 참가자(모델 · 생각) · 사회자. 고른 값은 다음 토론의 기본이 된다 */
export const DebateSettingsBody = z.object({ asks: z.number().int().min(0).max(DEBATE_ASKS_MAX).optional(), seats: z.array(DebateSeat).min(2).max(4).optional(), judge: DebateSeat.optional() }).strict()
export const RoomInviteBody = z.object({ agent: AgentId, perm: z.enum(ROOM_PERMS).optional(), reason: z.string().trim().max(200).optional() }).strict()
export const RoomPermBody = z.object({ agent: AgentId, perm: z.enum(ROOM_PERMS) }).strict()
/** POST /agent-room/model: 참가자의 모델 · 노력 (보낸 칸만 바꾼다. model default = 그 에이전트의 기본) */
export const RoomModelBody = z.object({ agent: AgentId, model: ChatModel.optional(), effort: z.enum(CHAT_EFFORTS).optional() }).strict()
export const RoomAgentBody =z.object({ agent: AgentId }).strict()
export const RoomRulesBody = RoomRules.partial().strict()
/** POST /agent-room/host/ask: 방장이 방 사람 하나에게 묻는다 (room_ask) */
export const RoomAskBody = z.object({ agent: AgentId, question: z.string().trim().min(1).max(8000) }).strict()
export const RoomAnswer = z.object({ answer: z.string() }).strict()
export type RoomPerm = (typeof ROOM_PERMS)[number]
export type RoomMember = z.infer<typeof RoomMember>
export type RoomRules = z.infer<typeof RoomRules>
export type RoomState = z.infer<typeof RoomState>
export type VerdictEntry = z.infer<typeof VerdictEntry>
export type DebateDefaults = z.infer<typeof DebateDefaults>
export type DebateSettingsBody = z.infer<typeof DebateSettingsBody>
export type DebateOpened = z.infer<typeof DebateOpened>
export type DebateOpenBody = z.infer<typeof DebateOpenBody>
export type RoomAnswer = z.infer<typeof RoomAnswer>

/**
 * GET /agent-central: 중앙 대화 id (아직 없으면 없음)와 하위 대화.
 * held = 자리를 기다리는 앱 고치기 (at = 맡긴 때)
 */
export const CentralState = z.object({
  id: z.string().optional(), kids: z.array(CentralKid), app: z.boolean(),
  /** 이 컴퓨터에서 고칠 수 있는 다른 앱 (chat_open app, 11/20) */
  apps: z.array(OtherApp).optional(),
  held: z.array(z.object({ title: z.string(), at: z.string().optional() }).strict()).optional(),
  /** 중앙 방 (11/20) */
  room: RoomState.optional(),
}).strict()
/** POST /agent-central/messages: 중앙에게 말하기 (중앙이 없으면 연다) */
export const CentralMessageBody = z.object({
  ...message,
  tour: z.object({
    visited: z.array(z.enum(['#/', '#/start', '#/library', '#/papers', '#/library/study', '#/agent', '#/review'])).max(7).optional(),
    current: z.string().max(40), hasProject: z.boolean(), available: z.boolean(), practiced: z.boolean(),
    id: z.string().max(150).optional(),
  }).strict().optional(),
  /** 중앙을 처음 열 때만: 에이전트 · 모델 · 생각 깊이 · 계정 (11/20 시안 5절). 열린 뒤에는 입력란 메뉴로 바꾼다 */
  start: z.object({ agent: AgentId, model: ChatModel, effort: z.enum(CHAT_EFFORTS), account: z.string().min(1).max(40) }).partial().strict().optional(),
}).strict().refine(hasContent, EMPTY)
/** POST /agent-central/open: 중앙이 하위 대화를 연다. project = 프로젝트 작성, feedback = 피드백 키, task = 맡길 일 (사용자 원문을 그대로 붙인다) */
export const CentralOpenBody = z.object({
  role: z.enum(CENTRAL_ROLES), title: z.string().trim().min(1).max(60), task: z.string().trim().min(1).max(20000),
  project: z.string().optional(), feedback: z.string().optional(),
  /** 옛 중앙의 여러 키 (11/19 묶어 맡기기). 12/2부터 피드백 하나에 대화 하나라 키가 둘 이상이면 거절한다 (옛 중앙의 부름이 깨지지 않게 칸은 둔다) */
  feedbacks: z.array(z.string()).max(5).optional(),
  /** 앱 고치기만: 앱 버그 · 앱이 멈춘 때 메모리 · 줄과 상관없이 바로 연다 (한 번에 하나, 11/19) */
  urgent: z.boolean().optional(),
  /** 앱 고치기만: 고칠 다른 앱 (ChatList.apps의 id). 없으면 이 앱 (11/20) */
  app: z.string().regex(/^[a-z][\w-]{0,30}$/).optional(),
  /** 앱 고치기만: 고칠 것으로 보이는 파일 (저장소 기준, 11/30). 열린 대화와 겹치면 열지 않고, 첫 지시에 3일 안에 합친 PR(12/27)과 그 파일의 소개 절 요약을 붙인다 */
  files: z.array(z.string().trim().min(1).max(300)).max(40).optional(),
  /** 열린 대화와의 겹침을 사용자에게 물은 뒤 그래도 연다 (11/30) */
  overlapOk: z.boolean().optional(),
  /** 중앙의 작업 목록에서 맡기는 줄의 id (12/27, 명세 127): 앱이 연 대화를 그 줄에 잇는다. 자리를 기다리면 열릴 때 잇는다 */
  work: z.string().trim().min(1).max(20).optional(),
  /** 앱 고치기 · 프로젝트 작성만: 사용자가 지시한 에이전트 · 모델 · 노력 (12/28). 피드백은 앞서 맡은 대화에 이어 보낼 수 있어 받지 않는다 */
  ...OPEN_PICK,
}).strict()
export const CentralSendBody = z.object({ id: z.string(), text: z.string().trim().min(1).max(20000) }).strict()
export const CentralCloseBody = z.object({ id: z.string(), summary: z.string().trim().min(1).max(2000) }).strict()
/**
 * POST /agent-central/archive: 중앙이 하위 대화가 아닌 대화도 보관함에 넣는다 (chat_archive, 11/20 사용자 "대화를 여는 권한도 있으니 닫을 권한도").
 * 일하는 중이 아닌 것만, 보관만 (지우기는 사용자만, 11/20 "지우는 것은 너가 하는 권한이 있으면 안되"). 다른 컴퓨터의 대화는 보관 요청을 개인 저장소로 넘기고 그 컴퓨터가 다음 맞추기 때 보관한다 (machine).
 * POST /agent-central/unarchive: 같은 몸으로 보관함에서 꺼낸다 (chat_unarchive, 끝난 대화 복구)
 */
export const CentralArchiveBody = z.object({ id: z.string(), reason: z.string().trim().min(1).max(300) }).strict()
export const CentralArchived = z.object({ id: z.string(), title: z.string(), machine: z.string().optional() }).strict()
/** POST /agent-central/priority: 자리를 기다리는 앱 고치기(held)의 여는 순서를 바꾼다 (chat_priority, 11/20). title = 기다리는 일의 제목(정확히, 아니면 한 개만 맞는 일부), to = 새 순서 (1 = 맨 앞) */
export const CentralPriorityBody = z.object({ title: z.string().trim().min(1).max(60), to: z.number().int().min(1).default(1), reason: z.string().trim().min(1).max(300) }).strict()
/** 바꾼 뒤의 기다리는 순서 (제목, 맨 앞이 다음에 열린다) */
export const CentralHeldOrder = z.object({ held: z.array(z.string()) }).strict()
/** POST /agent-central/answer: 중앙이 하위 대화의 허락 · 계획 카드에 답한다 (크리티컬한 것은 409, 사용자에게 남긴다) */
export const CentralAnswerBody = z.object({ id: z.string(), ask: z.string(), answer: z.enum(['allow', 'deny']), note: z.string().trim().max(2000).optional() }).strict()
export const CentralKidOne = z.object({ kid: CentralKid }).strict()
/**
 * POST /agent-central/help: 대화가 중앙에게 중재를 청한다 (central_help, 11/19 사용자 "대화중에 다른 영역 · 앱 버그가 발생하면 중앙에 중재를 요청").
 * 고칠 수 없는 다른 프로젝트 · 개념노트의 일이나 앱 버그. 중앙 대화가 없으면 새 중앙을 열고 그 요청을 첫 말로 넘긴다 (12/1 사용자 결정 (가)).
 * 답에는 받은 중앙의 상태를 싣는다 (12/1 (나)): opened = 이 요청으로 새로 엶, state = 쉼(idle, 곧 깨움) · 일하는 중(working) · 사용자 답 기다림(waiting) · 줄 섬(queued),
 * ahead = 그 요청 앞에 있는 사용자의 말 수, together = 같은 깨우기에 함께 실린 다른 대화 수, restart = 새 버전으로 다시 시작하기를 기다리는 중, mine = 요청한 대화가 그 중앙의 하위 대화(중앙이 답을 보낼 수 있음)
 */
export const CentralHelpBody = z.object({ chat: z.string(), text: z.string().trim().min(1).max(4000) }).strict()
export const CentralHelped = z.object({
  central: z.string(), opened: z.boolean().optional(), state: z.enum(['idle', 'working', 'waiting', 'queued']),
  ahead: z.number().int().nonnegative(), together: z.number().int().nonnegative(), restart: z.boolean().optional(), mine: z.boolean(),
}).strict()
/** POST /agent-central/open: 연 하위 대화, 또는 앱 고치기 자리가 차서 기다리게 둔 순서 (held, 1부터. 자리가 나면 앱이 연다). near = 같은 파일을 고치는 다른 일 (막지 않고 알림, 12/27), unseen = 그런 일을 찾지 못했지만 다 보지도 못했을 때 보지 못한 것. 둘 가운데 하나만 온다. merged = 같은 파일을 3일 안에 바꾼 합친 PR의 줄들 (막지 않고 알림, 12/27) */
export const CentralOpened = z.object({ kid: CentralKid.optional(), held: z.number().optional(), merged: z.string().optional(), near: z.string().optional(), unseen: z.string().optional() }).strict()
/** GET /agent-central/feedback: 에이전트 차례인 피드백 (pnpm agent:feedback --peek와 같은 계산). taken = 다른 컴퓨터 · 클라우드 루틴이 맡음, chat = 이미 맡은 이 앱의 대화, group = 옛 묶음 번호 (11/19, 12/2부터 적지 않음: 피드백 하나에 대화 하나) */
export const CentralFeedback = z.object({
  items: z.array(z.object({ key: z.string(), kind: z.string().optional(), target: z.string(), text: z.string(), reasons: z.array(z.string()), taken: z.boolean(), by: z.string().optional(), chat: z.string().optional(), group: z.number().optional() }).strict()),
}).strict()
export type CentralFeedback = z.infer<typeof CentralFeedback>
export type CentralKid = z.infer<typeof CentralKid>
export type CentralState = z.infer<typeof CentralState>
export type CentralOpenBody = z.infer<typeof CentralOpenBody>
export type CentralMessageBody = z.infer<typeof CentralMessageBody>
export type CentralKidOne = z.infer<typeof CentralKidOne>
export type CentralHelped = z.infer<typeof CentralHelped>
export type CentralArchived = z.infer<typeof CentralArchived>
export type CentralPriorityBody = z.infer<typeof CentralPriorityBody>
export type CentralHeldOrder = z.infer<typeof CentralHeldOrder>
export type CentralOpened = z.infer<typeof CentralOpened>
export type CentralAnswerBody = z.infer<typeof CentralAnswerBody>

/** GET · POST /agent-central/memo: 중앙 메모 (11/16 시안 §6 · §9 ⑤): 사용자가 정한 오래 갈 사실. where = personal(개인 저장소, 두 맥이 함께) · local(이 컴퓨터만) */
export const CentralMemo = z.object({ text: z.string(), where: z.enum(['personal', 'local']), updated: z.string().optional() }).strict()
export const CentralMemoBody = z.object({ text: z.string().max(4000) }).strict()
export type CentralMemo = z.infer<typeof CentralMemo>

/**
 * 의도 장부 (11/23): 사용자의 말 그대로 · 날짜 · 출처 대화. 더하기만, 바뀐 결정은 옛 항목에 superseded(대체됨, by = 새 항목 번호). GET · POST /agent-central/decisions.
 * 끝냄 (11/30): 새 규칙 없이 더는 기준이 아닌 결정은 끝낸 사용자의 말을 ends(끝낸 항목 번호)로 더하고, 옛 항목에 ended(by = 그 말의 번호)가 붙는다.
 * 대체됨 · 끝남 항목과 끝낸 말(ends)은 중앙이 보는 장부에서 빠진다
 */
const LedgerMark = z.object({ date: z.string(), by: z.number().int() }).strict()
export const CentralDecision = z.object({ n: z.number().int(), words: z.string(), date: z.string(), source: z.string(), superseded: LedgerMark.optional(), ended: LedgerMark.optional(), ends: z.number().int().optional() }).strict()
export const CentralDecisions = z.object({ items: z.array(CentralDecision), where: z.enum(['personal', 'local']) }).strict()
export const CentralDecisionBody = z.object({ words: z.string().trim().min(1).max(2000), source: z.string().trim().min(1).max(100), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), replaces: z.number().int().min(1).optional(), ends: z.number().int().min(1).optional() }).strict()
  .refine((b) => b.replaces === undefined || b.ends === undefined, { message: 'replaces and ends do not go together' })
/** POST /agent-central/review: 앱 고치기 대화의 PR을 깊이 검토 (chat_review). hold = 검토 동안 합치지 않기. POST /agent-central/hold: 검토 중인 PR의 보류를 걸거나 푼다 (pr_hold) */
export const CentralReviewBody = z.object({ id: z.string(), focus: z.string().trim().max(1000).optional(), hold: z.boolean().optional() }).strict()
export const CentralReviewStarted = z.object({ id: z.string(), files: z.number().int(), held: z.boolean() }).strict()
export const CentralHoldBody = z.object({ id: z.string(), on: z.boolean(), reason: z.string().trim().max(300).optional() }).strict()
export const CentralHold = z.object({ id: z.string(), held: z.boolean() }).strict()
export type CentralDecision = z.infer<typeof CentralDecision>
export type CentralDecisions = z.infer<typeof CentralDecisions>
export type CentralDecisionBody = z.infer<typeof CentralDecisionBody>
export type CentralReviewBody = z.infer<typeof CentralReviewBody>
export type CentralReviewStarted = z.infer<typeof CentralReviewStarted>
export type CentralHold = z.infer<typeof CentralHold>

// ---------- 시안 (11/19 "시안을 화면에서 바로") ----------

/** GET /agent-mockups/:dir: 앱 고치기 대화 작업 폴더의 mockups/ 안 파일 이름 (그림 · html · css) */
export const MockupFiles = z.object({ files: z.array(z.string()) }).strict()
export type MockupFiles = z.infer<typeof MockupFiles>

// ---------- 앱 밖에서 이어 보기 (11/30 「이 대화」 기본정보의 바깥 단추) ----------

/** POST /agent-chats/:id/reveal (작업 폴더를 Finder에서) · /agent-chats/:id/terminal (맥 터미널에서 그 세션을 claude --resume으로 이어 하기) */
export const ChatOutside = z.object({ ok: z.literal(true) }).strict()
export type ChatOutside = z.infer<typeof ChatOutside>

// ---------- 중앙 대화 새로 시작 (11/30 사용자 결정) ----------

/** GET /agent-central/fresh: 지금 중앙의 id와 넘길 요약 초안 (하위 대화 · 결정 · 내 차례 · 하던 일) */
export const CentralFreshDraft = z.object({ id: z.string(), text: z.string() }).strict()
/** POST /agent-central/fresh: 사용자가 고친 요약을 첫 말로 새 중앙을 열고, 하위 대화를 옮긴 뒤 옛 중앙(from)을 보관한다. 답은 새 중앙 (ChatOne) */
export const CentralFreshBody = z.object({ from: z.string().min(1), text: z.string().trim().min(1).max(20000) }).strict()
/** POST /agent-chats/:id/main-fresh: 사용자가 고친 요약을 첫 말로 새 주 대화를 열고 옛 주 대화(:id)를 보관한다 (GET은 같은 모양의 초안, CentralFreshDraft) */
export const MainFreshBody = z.object({ text: z.string().trim().min(1).max(20000) }).strict()
export type MainFreshBody = z.infer<typeof MainFreshBody>
export type CentralFreshDraft = z.infer<typeof CentralFreshDraft>
export type CentralFreshBody = z.infer<typeof CentralFreshBody>
