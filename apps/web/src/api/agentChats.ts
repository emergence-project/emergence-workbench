// ---------- 에이전트 대화 (10/21): 서버 routes/agentChats.ts. 대화는 앱 설정 폴더에 있다 ----------
import { enc, json, req, send } from './http'
import { chatLists } from '../chatArchive'
import type { AcceptAnswerBody } from '@rw/core/contract/acceptCard'
import type { ConfirmAnswerBody } from '@rw/core/contract/agentConfirm'
import type { MovedUndoBody } from '@rw/core/contract/agentMove'
import type { SettingAnswerBody } from '@rw/core/contract/agentSettingCard'
import type { ScreenAnswerBody } from '@rw/core/contract/screenCard'
import type { StudyCardAnswerBody } from '@rw/core/contract/studyCard'
import type { TaskCardAnswerBody } from '@rw/core/contract/taskCard'
import type { CloudCardBody, CloudChoices, CloudSend } from '@rw/core/contract/agentCloud'
export type { CloudCardBody, CloudChoice, CloudKind, CloudSend } from '@rw/core/contract/agentCloud'

// 타입은 서버와 같은 계약에서 (packages/core/src/contract/agentChats.ts)
import type { ClaudeUpdated, AcpAgentAddBody, AcpAgentFound, AcpCheck, AgentKind, AskAnswer, Chat, ChatEffort, ChatModel, DebateOpened, DebateSettingsBody, CentralMemo, CentralMessageBody, RoomPerm, RoomRules, RoomState, CentralState, ChatAgents, ChatDeleted, ChatFileHave, ChatFileUp, ChatFound, ChatList, ChatMessageBody, ChatMode, ChatExtras, ChatModels, ChatOlder, ChatOne, ChatSettings, MockupFiles, NewChatBody, RecordDraft, Reviewer, Rewound, Unqueued, WorkState, ChatOutside, CentralFreshDraft, FeedbackCardText, ProjectCardText, MainEnsured } from '@rw/core/contract/agentChats'
export type { AgentKind, Reviewer, CentralKid, ChatJob, ContextBreakdown, ContextKey, ContextPart, ContextEntry, RoomMember, RoomPerm, RoomRules, RoomState, CentralMemo, CentralState, AskAnswer, Attach, AttachKind, Chat, ChatEffort, ChatItem, ChatMessageBody, ChatMode, ChatModel, ChatRow, ChatScope, ChatSettings, ChatState, ChatWrite, ImageIn, ModelChoice, NewChatBody, Todo, WorkState } from '@rw/core/contract/agentChats'
import type { ChatBoard } from '@rw/core/contract/agentBoard'
import type { ChatPrs } from '@rw/core/contract/chatPrs'
export type { BoardKid, ChatBoard } from '@rw/core/contract/agentBoard'
import type { WorkRank } from '@rw/core/contract/agentWork'
export type { WorkBoard, WorkRank, WorkRow, WorkSaid } from '@rw/core/contract/agentWork'

/** 앱 고치기 대화의 rid (계약의 APP_RID와 같은 값. 값을 가져오면 화면 번들에 zod가 들어가서 여기 다시 적는다) */
export const APP_RID = '_app'
/** Claude 대화가 처음 쓰는 모델 (계약의 CLAUDE_START_MODEL과 같은 값, 11/20 「기본 모델」 없앰) */
export const CLAUDE_START_MODEL = 'opus'
/** 중앙 대화의 rid (계약의 CENTRAL_RID, 11/16 "중앙 에이전트") */
export const CENTRAL_RID = '_central'
/** 토론 대화 (11/20, 서버 agentDebate.ts) */
export const DEBATE_RID = '_debate'

const base = '/api/agent-chats'
const one = (r: Response) => json<ChatOne>(r).then((x) => x.chat)
/** 파일을 올릴 곳: 이어 쓰는 대화의 id, 또는 새 대화를 이 컴퓨터에서 여는가 */
export interface UploadTo { chat?: string; here?: boolean }
const toOf = (to: UploadTo) => `${to.chat ? `&chat=${enc(to.chat)}` : ''}${to.here ? '&here=1' : ''}`
/** 시안 파일 하나의 주소 (그림 · 새 창) */
export const mockupUrl = (dir: string, file: string) => `/api/agent-mockups/${enc(dir)}/${enc(file)}`
/** 보낸 댓글의 영역 그림 (attachCrop.ts) */
export const cropUrl = (ref: string, chat?: string) => `${base}/files/crop?ref=${enc(ref)}${toOf({ chat })}`

/** 서버로 정한 컴퓨터의 목록을 고칠 때 (routes/chatPlace.ts가 넘긴다) */
const atServer = (server: boolean) => (server ? '?at=server' : '')
/** 보관한 대화는 따로 받아 둔다 (chatArchive.ts) */
export const chatListStore = chatLists(({ rid, also, part }) => req(`${base}?part=${part}${rid ? `&rid=${enc(rid)}${also ? '&also=1' : ''}` : ''}`).then((r) => json<ChatList>(r)))
export const agentChatsApi = {
  /** 앱 고치기 대화 작업 폴더의 mockups/ 파일 이름 (11/19 시안을 화면에서 바로). dir은 작업 폴더 이름(대화 id) */
  mockups: (dir: string) => req(`/api/agent-mockups/${enc(dir)}`).then((r) => json<MockupFiles>(r)),
  /** rid가 없으면 모든 프로젝트의 대화. also면 그 프로젝트를 함께 보는 대화(scope.also)도 (에이전트 칸, 명세 59) */
  list: (rid?: string, also = false) => chatListStore.list(rid, also),
  get: (id: string) => req(`${base}/${enc(id)}`).then(one),
  /** 긴 대화에서 잘린 앞줄 */
  older: (id: string) => req(`${base}/${enc(id)}/older`).then((r) => json<ChatOlder>(r)).then((x) => x.items),
  /** 대화가 만들었거나 말한 PR (서버 chatPrs.ts) */
  prs: (id: string) => req(`${base}/${enc(id)}/prs`).then((r) => json<ChatPrs>(r)),
  /** 글에 그 말이 든 대화와 그 줄 (보관함까지) */
  find: (q: string, signal?: AbortSignal) => req(`${base}/find?q=${enc(q)}`, { signal }).then((r) => json<ChatFound>(r)).then((x) => x.hits),
  /** 고를 수 있는 모델 (맥의 Claude Code가 아는 것, 못 물으면 빈 목록) */
  extras: (rid: string, agent: string, here = false) => req(`${base}/extras?rid=${enc(rid)}&agent=${enc(agent)}${here ? '&here=1' : ''}`).then((r) => json<ChatExtras>(r)),
  /** 그 에이전트가 고를 수 있게 하는 모델 (agent가 없으면 Claude). here = 서버가 아니라 이 컴퓨터의 것 */
  models: (agent = 'claude-code', here = false) => req(`${base}/models${agent !== 'claude-code' ? `?agent=${enc(agent)}${here ? '&here=1' : ''}` : here ? '?here=1' : ''}`).then((r) => json<ChatModels>(r)).then((x) => x.models),
  /** 「새 모델 확인」: 대화를 돌리는 Claude Code를 업데이트한다 */
  updateModels: (here = false) => req(`${base}/models/update${here ? '?here=1' : ''}`, send('POST', {})).then((r) => json<ClaudeUpdated>(r)),
  /** 대화를 맡길 수 있는 에이전트 (Claude · Codex · Gemini): 깔렸는지 · 로그인 · 깔 명령. here = 서버가 아니라 이 컴퓨터의 것 */
  agents: (here = false) => req(`${base}/agents${here ? '?here=1' : ''}`).then((r) => json<ChatAgents>(r)).then((x) => x.agents),
  create: (body: NewChatBody) => req(base, send('POST', body)).then(one),
  /** 고를 수 있는 클라우드 (명세 154). here = 이 컴퓨터에서 도는 대화의 것 */
  clouds: (here: boolean) => req(`${base}/cloud${here ? '?here=1' : ''}`).then((r) => json<CloudChoices>(r)),
  cloudCard: (id: string, body: CloudCardBody) => req(`${base}/${enc(id)}/cloud-card`, send('POST', body)).then(one),
  /** Enter를 기다리는 대화의 명령과 보낼 글 */
  cloudSend: (id: string) => req(`${base}/${enc(id)}/cloud-send`).then((r) => json<CloudSend>(r)),
  /** 입력란에 붙인 파일 하나를 대화가 도는 컴퓨터로 올린다 (12/26, chatFiles.ts) */
  upload: (file: File, to: UploadTo) => req(`${base}/files?name=${enc(file.name)}${toOf(to)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file }).then((r) => json<ChatFileUp>(r)),
  /** 댓글로 고른 영역의 그림 (attachCrop.ts) */
  uploadCrop: (jpeg: Blob, to: UploadTo) => req(`${base}/files/crop?${toOf(to).slice(1)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: jpeg }).then((r) => json<ChatFileUp>(r)),
  /** 전에 올린 파일(ref)이 지금 받을 컴퓨터에 있어 다시 쓸 수 있는가 */
  uploaded: (ref: string, to: UploadTo) => req(`${base}/files?ref=${enc(ref)}${toOf(to)}`).then((r) => json<ChatFileHave>(r)).then((x) => x.have),
  /** 기기의 에이전트 (12/14): 사람이 더하고 지우고 연결을 확인한다. server = 서버의 목록을. found = 그 컴퓨터에서 찾은 알려진 ACP CLI */
  acpFound: (server = false) => req(`/api/acp-agents/found${atServer(server)}`).then((r) => json<AcpAgentFound>(r)),
  acpAdd: (body: AcpAgentAddBody, server = false) => req(`/api/acp-agents${atServer(server)}`, send('POST', body)).then((r) => json<{ ok: true }>(r)),
  acpRemove: (id: string, server = false) => req(`/api/acp-agents/${enc(id)}${atServer(server)}`, { method: 'DELETE' }).then((r) => json<{ ok: true }>(r)),
  acpCheck: (id: string, server = false) => req(`/api/acp-agents/${enc(id)}/check${atServer(server)}`, send('POST', {})).then((r) => json<AcpCheck>(r)),
  /** 중앙 대화 id와 하위 대화 (11/16) */
  central: () => req('/api/agent-central').then((r) => json<CentralState>(r)),
  /** 그 대화가 관리하는 대화 (작업 현황, 12/23) */
  board: (id: string) => req(`${base}/${enc(id)}/board`).then((r) => json<ChatBoard>(r)),
  /** 작업 설명의 차례를 사용자가 정한다 (12/24 명세 127): 작업 id를 볼 차례대로. 고친 작업 현황을 돌려준다 */
  workOrder: (id: string, order: string[]) => req(`${base}/${enc(id)}/work-order`, send('POST', { order })).then((r) => json<ChatBoard>(r)),
  /** 작업 하나의 순위를 사용자가 정한다 (2027-01-01): 에이전트는 이 순위를 덮지 못한다 */
  workRank: (id: string, item: string, rank: WorkRank) => req(`${base}/${enc(id)}/work-order`, send('POST', { id: item, rank })).then((r) => json<ChatBoard>(r)),
  /** 중앙 새로 시작 (11/30): 넘길 요약 초안, 그리고 고친 요약으로 새 중앙을 열고 옛 중앙(from)을 보관 */
  projectDraft: (id: string, title: string, summary: string) => req('/api/agent-central/project-draft', send('POST', { id, title, summary })).then(r => json<RecordDraft>(r)),
  freshDraft: () => req('/api/agent-central/fresh').then((r) => json<CentralFreshDraft>(r)),
  freshStart: (from: string, text: string) => req('/api/agent-central/fresh', send('POST', { from, text })).then(one),
  /** 중앙 메모: 사용자가 정한 오래 갈 사실 (11/16 시안 §6) */
  memo: () => req('/api/agent-central/memo').then((r) => json<CentralMemo>(r)),
  setMemo: (text: string) => req('/api/agent-central/memo', send('POST', { text })).then((r) => json<CentralMemo>(r)),
  /** 중앙 방 (11/20): 초대 · 권한 · 내보내기 · 방 규칙 */
  roomInvite: (agent: AgentKind, perm?: RoomPerm) => req('/api/agent-room/invite', send('POST', { agent, perm })).then((r) => json<RoomState>(r)),
  roomPerm: (agent: AgentKind, perm: RoomPerm) => req('/api/agent-room/perm', send('POST', { agent, perm })).then((r) => json<RoomState>(r)),
  /** 방 참가자의 모델 · 노력 (방장은 중앙 대화의 settings로 바꾼다) */
  roomModel: (agent: AgentKind, pick: { model?: ChatModel; effort?: ChatEffort }) => req('/api/agent-room/model', send('POST', { agent, ...pick })).then((r) => json<RoomState>(r)),
  roomRemove:(agent: AgentKind) => req('/api/agent-room/remove', send('POST', { agent })).then((r) => json<RoomState>(r)),
  /** 답하는 중인 참가자 멈추기 (12/29) */
  roomStop: (agent: AgentKind) => req('/api/agent-room/stop', send('POST', { agent })).then((r) => json<RoomState>(r)),
  roomRules: (rules: Partial<RoomRules>) => req('/api/agent-room/rules', send('POST', rules)).then((r) => json<RoomState>(r)),
  /** 토론 (11/20): 열기 · 설정(다음 토론의 기본이 됨) · 끝내기(기록 · 중앙 결론 · 보관함) */
  debateOpen: (q: string, agents?: AgentKind[]) => req('/api/agent-debate', send('POST', { q, ...(agents?.length && { agents }) })).then((r) => json<DebateOpened>(r)),
  debateSettings: (id: string, body: DebateSettingsBody) => req(`/api/agent-debate/${enc(id)}/settings`, send('POST', body)).then((r) => json<Chat>(r)),
  debateEnd: (id: string) => req(`/api/agent-debate/${enc(id)}/end`, send('POST', {})).then((r) => json<Chat>(r)),
  roomVerdictFlip: (at: string, flipped: boolean) => req('/api/agent-room/verdict', send('POST', { at, flipped })).then((r) => json<RoomState>(r)),
  /** 중앙에게 말하기 (중앙이 없으면 연다) */
  guide: (body: CentralMessageBody) => req('/api/agent-central/messages', send('POST', body)).then(one),
  talk: (text: string, view?: string, start?: CentralMessageBody['start'], attach?: CentralMessageBody['attach']) => req('/api/agent-central/messages', send('POST', { text, view, ...(start && { start }), ...(attach?.length && { attach }) })).then(one),
  /** 이어서 지시 (일하는 중이면 다음 차례에 읽는다) */
  send: (id: string, body: ChatMessageBody) => req(`${base}/${enc(id)}/messages`, send('POST', body)).then(one),
  /** 곁 질문 (하던 일을 멈추지 않고 작은 모델이 대화 요약만 보고 답한다) */
  side: (id: string, text: string) => req(`${base}/${enc(id)}/side`, send('POST', { text })).then(one),  /** 읽기만 하는 검토 (11/23: 고른 에이전트 각각이 따로 검토). by를 비우면 Codex */
  review: (id: string, by?: Reviewer[]) => req(`${base}/${enc(id)}/review`, send('POST', by ? { by } : {})).then(one),
  settings: (id: string, body: ChatSettings) => req(`${base}/${enc(id)}/settings`, send('POST', body)).then(one),
  forget: (id: string, label: string) => req(`${base}/${enc(id)}/forget`, send('POST', { label })).then(one),
  /** 허락 · 계획 카드에 답하기. 거절에는 할 말(note), 계획 승인에는 이어 갈 맡기는 정도(mode) */
  answer: (id: string, ask: string, answer: AskAnswer, more: { note?: string; mode?: ChatMode; choice?: number; typed?: string; answers?: Record<string, string> } = {}) => req(`${base}/${enc(id)}/answer`, send('POST', { ask, answer, ...more })).then(one),
  /** 피드백 카드에 답하기 (12/1): file = 올리기(edit가 있으면 고친 글 그대로), drop = 올리지 않기. 이때 처음 피드백 파일에 적힌다 */
  feedbackCard: (id: string, card: string, answer: 'file' | 'drop', edit?: FeedbackCardText) => req(`${base}/${enc(id)}/feedback-card`, send('POST', { card, answer, ...(edit && { edit }) })).then(one),
  /** 프로젝트 제안 카드 (12/14): made = 등록 창의 길로 만든 뒤 그 rid를 알린다 */
  projectCard: (id: string, card: string, answer: 'made' | 'drop', rid?: string, edit?: ProjectCardText) => req(`${base}/${enc(id)}/project-card`, send('POST', { card, answer, ...(rid && { rid }), ...(edit && { edit }) })).then(one),
  /** 프로젝트로 보내기 카드에 답한다 (12/15). edit = 받을 곳 · 글을 고쳐 보냄 */
  sendCard: (id: string, card: string, answer: 'send' | 'drop', edit?: { rid: string; text: string }, to?: string) => req(`${base}/${enc(id)}/send-card`, send('POST', { card, answer, ...(edit && { edit }), ...(to && { to }) })).then(one),
  /** 대화끼리 차례를 다 쓴 카드에 답한다 (명세 111) */
  turnsCard: (id: string, card: string, answer: 'more' | 'stop') => req(`${base}/${enc(id)}/turns`, send('POST', { card, answer })).then(one),
  /** 확정 카드에 답한다 (명세 95). typed = 공개 저장소에서 친 문장, note = 고쳐 달라는 말 */
  confirmCard: (id: string, card: string, answer: ConfirmAnswerBody['answer'], more: { typed?: string; note?: string } = {}) => req(`${base}/${enc(id)}/confirm-card`, send('POST', { card, answer, ...more })).then(one),
  /** 프로젝트 정보 제안 카드에 답한다 (12/23). changed = 화면이 저장을 마친 뒤, edited = 수정 창에서 제안과 다르게 저장 */
  envCard: (id: string, card: string, answer: 'chat' | 'always' | 'denied') => req(`${base}/${enc(id)}/env-card`, send('POST', { card, answer })).then(one),
  /** 돈이 드는 계정 카드에 답한다 (명세 140). note = 거절 이유, account = 제안과 다른 계정 */
  proposeCard: (id: string, card: string, answer: 'start' | 'refuse') => req(`${base}/${enc(id)}/review-card`, send('POST', { card, answer })).then(one),
  accountCard: (id: string, card: string, answer: 'switch' | 'refuse' | 'cancel', more: { note?: string; account?: string } = {}) => req(`${base}/${enc(id)}/account-card`, send('POST', { card, answer, ...more })).then(one),
  /** 검수 대화의 받기 카드에 답한다 (12/27) */
  acceptCard: (id: string, b: AcceptAnswerBody) => req(`${base}/${enc(id)}/accept-card`, send('POST', b)).then(one),
  /** say = 의견만(note가 있어야 한다). note는 다른 답과도 함께 간다 (12/28) */
  infoCard: (id: string, card: string, answer: 'changed' | 'drop' | 'say', edited = false, note?: string) => req(`${base}/${enc(id)}/info-card`, send('POST', { card, answer, ...(edited && { edited }), ...(note && { note }) })).then(one),
  /** 주제 제안 카드에 답한다 (12/26). 뜻은 infoCard와 같다 */
  topicCard: (id: string, card: string, answer: 'changed' | 'drop', edited = false) => req(`${base}/${enc(id)}/topic-card`, send('POST', { card, answer, ...(edited && { edited }) })).then(one),
  /** 작업 제안 카드에 답한다 (12/26). create면 서버가 작업을 만든다 (draft = 고친 값) */
  studyCard: (id: string, body: StudyCardAnswerBody) => req(`${base}/${enc(id)}/study-card`, send('POST', body)).then(one),
  taskCard: (id: string, body: TaskCardAnswerBody) => req(`${base}/${enc(id)}/task-card`, send('POST', body)).then(one),
  /** 설정 제안 카드에 답한다 (명세 139). changed = 화면이 저장을 마친 뒤(before = 바꾸기 바로 전의 값), opened = 설정 화면을 엶 */
  settingCard: (id: string, card: string, answer: SettingAnswerBody['answer'], before?: SettingAnswerBody['before']) => req(`${base}/${enc(id)}/setting-card`, send('POST', { card, answer, ...(before && { before }) })).then(one),
  /** 조립한 카드의 문제에 답한다 (명세 176) */
  screenCard: (id: string, body: ScreenAnswerBody) => req(`${base}/${enc(id)}/screen-card`, send('POST', body)).then(one),
  /** 에이전트가 옮긴 노트를 되돌린다 (12/28). skipped = 그사이 바뀌어 그대로 둔 노트 */
  undoMoved: (id: string, line: string) => req(`${base}/${enc(id)}/moved-undo`, send('POST', { line } satisfies MovedUndoBody)).then((r) => json<{ chat: Chat; skipped: string[] }>(r)),
  /** 도는 동안 보내 기다리는 지시 하나 빼기 */
  unqueue: (id: string, index: number, at: string) => req(`${base}/${enc(id)}/unqueue`, send('POST', { index, at })).then((r) => json<Unqueued>(r)),
  /** 되돌리기: 내 지시(point) 하나와 그 뒤를 지운다. 지운 지시의 글이 돌아온다 */
  rewind: (id: string, point: string) => req(`${base}/${enc(id)}/rewind`, send('POST', { point })).then((r) => json<Rewound>(r)),
  /** 오류 · 멈춤 · 앱 재시작 뒤 이어 하기 */
  resume: (id: string) => req(`${base}/${enc(id)}/resume`, send('POST', {})).then(one),
  /** 다른 컴퓨터의 대화를 이 컴퓨터에서 이어 하기 (새 대화, 이미 이어 왔으면 그 대화) */
  continueHere: (id: string) => req(`${base}/${enc(id)}/continue-here`, send('POST', {})).then(one),
  rename: (id: string, title: string) => req(`${base}/${enc(id)}/title`, send('POST', { title })).then(one),
  /** 기록으로 남기기: 대화에서 기록 초안 (10/28) */
  recordDraft: (id: string, place: string) => req(`${base}/${enc(id)}/record-draft`, send('POST', { place })).then((r) => json<RecordDraft>(r)),
  /** 프로젝트를 처음 열 때: 주 대화가 없으면 만든다 (돌리지는 않는다) */
  ensureMain: (rid: string) => req(`${base}/main`, send('POST', { rid })).then((r) => json<MainEnsured>(r)),
  /** 「에이전트와 만들기」 (명세 171): 주 대화를 열어 인터뷰를 시작한다 */
  interviewMain: (rid: string, context?: string) => req(`${base}/main`, send('POST', { rid, interview: true, context })).then((r) => json<MainEnsured>(r)),
  /** 아직 열어 보지 않은 주 대화를 처음 열 때: 인터뷰나 기본 점검을 시작한다 */
  openMain: (id: string) => req(`${base}/${enc(id)}/open-main`, send('POST', {})).then(one),
  /** 주 대화 새로 시작 (중앙과 같은 창): 넘길 요약 초안, 그리고 고친 요약으로 새 주 대화를 열고 이 주 대화는 보관 */
  freshMainDraft: (id: string) => req(`${base}/${enc(id)}/main-fresh`).then((r) => json<CentralFreshDraft>(r)),
  freshMain: (id: string, text: string) => req(`${base}/${enc(id)}/main-fresh`, send('POST', { text })).then(one),
  /** 프로젝트의 주 대화로 정하거나 푼다 */
  archive: (id: string, archived: boolean) => req(`${base}/${enc(id)}/archive`, send('POST', { archived })).then(one),
  /** 끝나면 보관 (일하는 중이 아니면 바로 보관) · 그 표시 지우기 */
  archiveWhenDone: (id: string, on: boolean) => req(`${base}/${enc(id)}/archive`, send('POST', { archived: on, whenDone: true })).then(one),
  stop: (id: string) => req(`${base}/${enc(id)}/stop`, send('POST', {})).then(one),
  /** 백그라운드 일 하나만 멈추기 (작업 현황 「백그라운드」 줄의 ×) */
  stopJob: (id: string, job: string) => req(`${base}/${enc(id)}/jobs/${enc(job)}/stop`, send('POST', {})).then(one),
  remove: (id: string) => req(`${base}/${enc(id)}`, { method: 'DELETE' }).then((r) => json<ChatDeleted>(r)),
  work: () => req('/api/agent-work').then((r) => json<WorkState>(r)),
  /** 앱 밖에서 이어 보기 (11/30): 작업 폴더를 Finder에서 · 맥 터미널에서 그 세션을 claude --resume으로. 이 컴퓨터의 화면만 */
  reveal: (id: string) => req(`${base}/${enc(id)}/reveal`, send('POST', {})).then((r) => json<ChatOutside>(r)),
  terminal: (id: string) => req(`${base}/${enc(id)}/terminal`, send('POST', {})).then((r) => json<ChatOutside>(r)),
  /** 피드백 하나를 새 앱 고치기 대화에 맡긴다 (같은 항목은 한 대화만) */
  handOff: (key: string) => req('/api/feedback/hand-off', send('POST', { key })).then(one),
}
