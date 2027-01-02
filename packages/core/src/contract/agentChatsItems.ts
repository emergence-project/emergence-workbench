/** 에이전트 대화 계약의 바탕: 대화 · 항목 · 범위 · 모델 · 목록 줄의 모양 (agentChats.ts에서 나눔, agentChats.ts가 모두 다시 내보낸다) */
import { z } from 'zod'
import { AGENT_KINDS, AgentId, CUSTOM_AGENT_NAME } from './agentIds.js'
import { TalkFrom, TalkLine, TurnsCard } from './agentTalk.js'
import { CommentMark } from './commentMark.js'
import { ConfirmCard } from './agentConfirm.js'
import { GuideCard } from './agentGuideCard.js'
import { InfoCard } from './projectInfoCard.js'
import { ScreenCard } from './screenCard.js'
import { TaskCard } from './taskCard.js'
import { CanonCard } from './canon.js'
import { TopicCard } from './topicCard.js'
import { StudyCard } from './studyCard.js'
import { MovedLine } from './agentMove.js'
import { EnvCard } from './envAsk.js'
import { AcceptCard } from './acceptCard.js'
import { OutsideCard } from './outsideCard.js'
import { SettingCard } from './agentSettingCard.js'
import { AccountCard } from './accountCard.js'
import { ChatChecks } from './agentCi.js'
import { ACCOUNT_ROLES, ClaudeAccountRow } from './claudeAccounts.js'
import { ContextBreakdown } from './agentContext.js'
import { ChatCloud } from './agentCloud.js'
export * from './agentContext.js'

/** /usage 카드의 계정 한 줄: 이름 · 요금제 · 맡은 대화 종류 · 이 대화의 계정인가 · 한도 (못 읽었으면 없음) */
export const UsageRow = z.object({
  name: z.string(),
  plan: z.string().optional(),
  roles: z.array(z.enum(ACCOUNT_ROLES)),
  here: z.boolean().optional(),
  limits: ClaudeAccountRow.shape.limits,
}).strict()
export type UsageRow = z.infer<typeof UsageRow>

/** 대화가 고칠 수 있는 단계. read = 읽기만(계산은 허락받고 돌림), notes = 노트 · 기록을 앱 MCP로 고침 */
export const CHAT_WRITE = ['read', 'notes'] as const
/**
 * 대화의 범위: 프로젝트 전체 · 주제 하나 · 노트 하나 (범위 밖은 읽기만, 고치기는 막는다).
 * app = 앱 자체 고치기 (2단계, 10/21 "앱 안 대화 + CI가 시험"): 앱 저장소의 따로 둔 작업 폴더에서 파일만 고치고,
 * 커밋 · PR · CI 결과는 앱이 한다(에이전트는 명령을 돌리지 않는다). rid는 APP_RID
 */
// 'all' = 모든 프로젝트를 읽고, 다른 프로젝트 · 개념노트를 고칠 때는 한 번씩 묻는다 (10/31). 이제 중앙 대화와 옛 대화만 쓴다:
// 새 대화는 project에 고른 프로젝트(also)를 더한다 (11/19 사용자 결정 "고른 프로젝트만 고치고 나머지는 읽기만"). topic · note는 옛 대화용
export const CHAT_SCOPES = ['project', 'all', 'topic', 'note', 'app'] as const
/** 새 차례를 시작하지 않고 줄 세운 까닭 (서버 appMemory.ts): memory · cpu = 이 컴퓨터의 여유가 모자람, limit = 사용자가 고른 동시 실행 수, cap = 이 컴퓨터의 안전 상한 */
export const QUEUE_WHYS = ['memory', 'cpu', 'limit', 'cap'] as const
export type QueueWhy = (typeof QUEUE_WHYS)[number]
/** 앱 고치기 대화의 rid (연구 프로젝트 id와 겹치지 않는다) */
export const APP_RID = '_app'
/** Claude 대화가 처음 쓰는 모델 (11/20 사용자 "기본 모델을 두기보다 대화에서 설정하고 변경하게"). 「기본 모델」은 계정마다 달라 크레딧이 드는 모델로 풀린 적이 있다 */
export const CLAUDE_START_MODEL = 'opus'
/** 대화의 모델: Claude는 「기본 모델」 없이 정한 모델로 (옛 값도). Codex · Gemini는 그 에이전트의 기본을 받는다 */
export const startModel = (agent: string, m?: string): string => (agent === 'claude-code' && (!m || m === 'default') ? CLAUDE_START_MODEL : m ?? 'default')
/**
 * 중앙 대화의 rid (11/16 사용자 결정 "중앙 에이전트", 시안 https://claude.ai/artifact/9x2Bud4dVQyYkS6RhdnbAG): 맥에 하나.
 * 읽기만 하고, 일은 하위 대화(앱 고치기 · 프로젝트 작성 · 피드백)를 열어 맡긴다 (agentCentral.ts)
 */
export const CENTRAL_RID = '_central'
/**
 * running 도는 중 · waiting 허락을 기다림(사용자 차례) · queued 동시 실행 수가 차서 기다림 ·
 * idle 한 차례 끝남(이어서 지시할 수 있음) · stopped 멈춤 · error 실패
 */
export const CHAT_STATES = ['running', 'waiting', 'queued', 'idle', 'stopped', 'error'] as const
export const ASK_ANSWERS = ['allow', 'always', 'deny'] as const
/**
 * 얼마나 맡길지 (10/21 "에이전트 창 구조"): ask 수동(노트 고치기도 하나씩 묻는다) ·
 * plan 계획 먼저(계획을 승인하기 전에는 읽기만, 승인 뒤 범위 안 노트는 묻지 않고) · edit 고치기 바로(범위 안 노트는 묻지 않고).
 * 명령 · 웹 · 범위 밖은 어느 모드든 묻거나 막는다.
 * auto 자동(11/23 "클로드 자동 모드처럼"): edit에 더해 읽기(어디든, 비밀이 든 곳 빼고) · 실행 · 웹을 묻지 않고, 크리티컬한 일만 한 번 묻는다
 */
export const CHAT_MODES = ['ask', 'plan', 'edit', 'auto'] as const
/**
 * 명령이 하는 일 (10/28 사용자 결정 "권한을 명령 대신 하는 일로", 시안 4절): 앱이 명령의 첫 낱말과 경로로 판정하고, 모르면 run.
 * read 읽기(프로젝트와 등록한 폴더 안) · edit 편집 · delete 삭제 · run 실행 · web 웹 보기 · outside 외부(폴더 밖 쓰기 · 올리기 · 설치)
 */
export const CHAT_KINDS = ['read', 'edit', 'delete', 'run', 'web', 'outside'] as const
/** 허락 카드가 크리티컬(사용자만 답함)인 까닭 (apps/server/src/critical.ts의 key). none = 「외부」 카드지만 작업 폴더 밖 읽기 · 임시 폴더 쓰기뿐이라 중앙이 답한다(apps/server/src/agentOutside.ts) (11/30 사용자 결정 「네트워크만 크리티컬」). 없으면 옛 카드라 does로 가른다 */
export const ASK_CRITICAL = ['merge', 'restart', 'delete', 'outside', 'notes', 'money', 'git', 'none'] as const
/** 「자동 허용」 토글이 있는 일. 편집은 모드(edit = 켬)가 정하고, 삭제 · 외부는 늘 묻는다 */
export const ChatAuto = z.object({ read: z.boolean().optional(), run: z.boolean().optional(), web: z.boolean().optional() }).strict()
/** 모델: default = 그 에이전트의 기본값. 별칭(opus · sonnet …) 말고도 맥의 에이전트가 아는 모델 id(claude-opus-5, gpt-5-codex/high 등)를 쓴다 (GET /agent-chats/models) */
export const ChatModel = z.string().regex(/^[a-z][a-z0-9._:/\-[\]]{0,79}$/i)
export { AGENT_KINDS, AgentId, CUSTOM_AGENT_NAME, CustomAgentId } from './agentIds.js'
/** 생각 깊이 (xhigh · max는 그것을 받는 모델만) */
export const CHAT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
/** 지시에 붙이는 것: 노트 · 주제 · 파일 · 고른 글 · 문헌 · 기록 · 커넥터 · 화면 요소 (ref는 화면 주소, text는 부위 이름과 글자) · 터미널 출력 · 지금 화면 (ref는 화면 주소, text는 화면 한 줄) · 올린 파일 (ref는 서버 chatUploads.ts가 정하고, text는 종류와 크기) */
export const ATTACH_KINDS = ['note', 'topic', 'file', 'selection', 'paper', 'record', 'connector', 'element', 'terminal', 'screen', 'upload'] as const
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const
export const TODO_STATES = ['pending', 'in_progress', 'completed'] as const

export const ChatScope = z.object({
  kind: z.enum(CHAT_SCOPES),
  /** topic이면 주제 id, note면 노트 파일(저장소 기준 경로) */
  target: z.string().optional(),
  /** project일 때 함께 고칠 수 있는 다른 프로젝트 id (새 대화에서 여럿 고름). 그 밖의 프로젝트 · 개념노트는 읽기만 */
  also: z.array(z.string().min(1).max(200)).max(20).optional(),
  /** app일 때 고칠 다른 앱 (OTHER_APPS의 id, 예: qcad). 없으면 이 앱 (11/20) */
  app: z.string().regex(/^[a-z][\w-]{0,30}$/).optional(),
}).strict()

/** 지시에 붙인 것 하나. ref = 노트 파일 · 주제 id · 파일 경로 · 문헌 키 · 기록 id, text = 고른 글 */
export const Attach = z.object({
  kind: z.enum(ATTACH_KINDS),
  ref: z.string().max(400),
  label: z.string().max(200),
  text: z.string().max(4000).optional(),
  /** 고른 글에 딸린 사용자의 말 (12/26 「대화에 첨부」): 고른 글과 한 덩어리로 간다 */
  note: z.string().max(4000).optional(),
  /** 사용자가 고르지 않고 앱이 붙인 지금 보는 문서: 에이전트에게 필요할 때만 읽으라고 알린다 (12/25) */
  onScreen: z.boolean().optional(),
  /** 댓글로 고른 영역의 그림 (12/28, 서버 chatUploads.ts의 ref): 사용자가 대화에서 보는 것이고 에이전트에게 가는 글에는 없다 */
  crop: z.string().max(300).optional(),
}).strict()

/** 맡길 내용 카드(12/23–12/26)로 보낸 작업 내용 (지난 대화의 첫 지시에만 남아 있다. 새로 붙이지 않는다): 그때 보낸 1절 · 참고 자료 · 전달하지 못했던 의견. 화면은 접힌 카드로 */
export const HandedTask = z.object({ id: z.string(), title: z.string(), plan: z.string(), references: z.array(z.string()), opinions: z.array(z.object({ id: z.string(), text: z.string() }).strict()).optional() }).strict()
export type HandedTask = z.infer<typeof HandedTask>

export const Todo = z.object({ text: z.string(), state: z.enum(TODO_STATES) }).strict()

/** 노트 고침 한 번의 바뀐 곳 (보이려고 줄인 앞뒤 글) */
export const EditPart = z.object({ old: z.string(), new: z.string() }).strict()

/** 대화의 한 줄 */
/** 방 사람의 판정 (11/20 2단계): yes 맞음 · no 틀림 · unsure 모름. prev = 토론에서 앞 차례의 판정 (바뀌었을 때만) */
export const ROOM_VERDICTS = ['yes', 'no', 'unsure'] as const
export type RoomVerdict = (typeof ROOM_VERDICTS)[number]
/** 토론 단계: answer 각자 답(서로 못 봄) · ask 사회자의 물음 · reply 그 물음의 답 · sum 정리(투표 안 함). critique 서로 비판 · revise 고친 답은 12/29 전의 정해진 네 단계(11/20)에만 있다 */
export const DEBATE_STAGES = ['answer', 'critique', 'revise', 'ask', 'reply', 'sum'] as const
/** 사회자가 묻는 차례의 처음 한도와 가장 큰 한도 (12/29 명세 168) */
export const DEBATE_ASKS = 2
export const DEBATE_ASKS_MAX = 4
export type DebateStage = (typeof DEBATE_STAGES)[number]
/**
 * 허락 카드를 물은 뒤 바뀐 것 (앱이 다시 켜진 뒤 남은 카드에만, 11/28): files = 커밋하지 않은 고침이 달라진 파일(지금 HEAD에 견준 줄 수),
 * commits = 그 사이 브랜치가 움직인 커밋 수, main = main에 새로 생긴 커밋 수, ci = PR 검사가 바뀜, error = 셀 수 없음
 */
export const AskSince = z.object({
  files: z.array(z.object({ file: z.string(), added: z.number(), removed: z.number() }).strict()),
  commits: z.number(), main: z.number(),
  ci: z.object({ from: z.string().optional(), to: z.string().optional() }).strict().optional(),
  /** 목록에 적지 않은 파일 수 (많이 바뀐 순으로 50개까지만 적는다) · many = 너무 많아(2,000개 넘음) 세지 않음 */
  more: z.number().optional(), many: z.boolean().optional(),
  error: z.string().optional(),
}).strict()
export type AskSince = z.infer<typeof AskSince>
/** 무거운 카드가 지울 것 하나 (heavyFacts.ts): path = 저장소 안 경로, dir = 폴더, files = 폴더 안 파일 수(1000에서 멈춤), title = 노트 제목 */
export const AskTarget = z.object({ path: z.string().max(1000), dir: z.literal(true).optional(), files: z.number().int().min(0).optional(), title: z.string().max(300).optional() }).strict()
export type AskTarget = z.infer<typeof AskTarget>

/**
 * 시안 카드의 내용 (11/30): files = 보일 시안(작업 폴더 mockups/ 안의 경로, 그림 · html), options = 고를 안의 이름(A · B …, 하나 이하면 「진행」 한 버튼),
 * q = 카드의 물음 (없으면 「어느 시안으로 만들까요?」)
 */
export const MockupCard = z.object({ files: z.array(z.string()), options: z.array(z.string()), q: z.string().optional() }).strict()
/**
 * 질문 카드 (12/13 사용자 「(가) 방법」, 피드백 12/10 09:52): 에이전트의 AskUserQuestion을 허락 카드의 코드 상자 대신 질문 · 선택지 단추로 그린다.
 * multi = 여럿 고르기. 사용자만 답하고(중앙은 답하지 못함), 고른 답은 도구의 답(answers)으로 에이전트에게 간다 (서버 agentChatsRun.ts)
 */
export const AskQuestion = z.object({ question: z.string(), header: z.string().optional(), options: z.array(z.object({ label: z.string(), description: z.string().optional() }).strict()), multi: z.boolean().optional() }).strict()
export type AskQuestion = z.infer<typeof AskQuestion>
export type MockupCard = z.infer<typeof MockupCard>

/** 피드백 카드의 글: 유형 · 위치 · 본문 (피드백 모드에서 남기는 것과 같은 칸). 유형은 contract/feedback.ts의 FEEDBACK_PICKABLE_KINDS와 같다 (피드백의 울타리 밖이라 여기 다시 적는다. 시험이 견준다) */
export const FEEDBACK_CARD_KINDS = ['수정', '질문', '제안'] as const
export const FeedbackCardText = z.object({ kind: z.enum(FEEDBACK_CARD_KINDS), target: z.string(), text: z.string() }).strict()
export type FeedbackCardText = z.infer<typeof FeedbackCardText>
/** 프로젝트 제안 카드의 글 (12/14 피드백 14:38): 제목 · 만들 곳(그 안에 제목 이름의 폴더) · 목표 한 문장(선택). 끝난 조건은 두지 않는다 (12/15 사용자 「연구는 끝을 정해 두지 않는다」) */
export const ProjectCardText = z.object({ title: z.string(), parent: z.string(), goal: z.string().optional() }).strict()
export type ProjectCardText = z.infer<typeof ProjectCardText>
/** 프로젝트로 보내기 카드의 글 (12/15 사용자 결정): 받을 프로젝트(rid · 그때의 이름)와 넘길 글, 왜 넘기는지 한 줄 */
export const SendCardText = z.object({ rid: z.string(), title: z.string(), text: z.string(), why: z.string().optional() }).strict()
export type SendCardText = z.infer<typeof SendCardText>

export const ChatItem = z.discriminatedUnion('kind', [
  /**
   * queued = 일하는 중에 보내 다음 차례에 읽을 지시, auto = 사용자가 아니라 앱이 보낸 말: 중앙 대화를 깨운 알림 (하위 대화가 끝남 · CI 실패 · PR 합쳐짐, 11/18), 하위 대화에 보고를 한 번 다시 부탁함 (11/30). 화면은 흐린 한 줄로.
   * mid = 일하는 중에 보내 그 차례에 섞여 읽힌 지시 (차례를 열지 않음, 11/30),
   * nudge = 그 보고 부탁 (11/30, 사용자 말로 넘기지 않는다), resumed = 앱이 다시 켜져 멈춘 차례를 잇는 말 (보고 부탁 차례를 이은 것도 부탁한 차례로 센다),
   * relayed = 중앙 대화가 하위 대화에 보낸 말 (chat_send · chat_open의 지시, 11/30 사용자 결정): 사용자 말풍선을 왼쪽에 「중앙이 전함」으로, 에이전트에게는 「[중앙이 전함]」을 붙여 사용자의 승인이 아니라고 넘긴다,
   * from = 다른 대화가 전한 말 (명세 111, contract/agentTalk.ts). relayed와 함께 있다,
   * task = 이 말과 함께 맡긴 작업
   */
  z.object({ kind: z.literal('user'), at: z.string(), text: z.string(), task: HandedTask.optional(), attach: z.array(Attach).optional(), images: z.number().optional(), imageNames: z.array(z.string()).optional(), /** 붙인 그림마다 그 대화에 남긴 파일 (서버 chatUploads.ts의 ref, 명세 186 PR 5). 없으면 이름만 보인다 */ pics: z.array(z.string()).optional(), queued: z.boolean().optional(), point: z.string().optional(), auto: z.boolean().optional(), mid: z.boolean().optional(), nudge: z.boolean().optional(), resumed: z.boolean().optional(), relayed: z.boolean().optional(), from: TalkFrom.optional(), /** 앱 밖 에이전트가 전한 말 (명세 195): 그 이름. relayed와 함께 있다 */ outside: z.string().optional(), /** 「수정 검토」의 댓글로 온 말 (12/28) */ comment: CommentMark.optional(), /** 기록 카드에서 쓴 말 (12/28) */ record: z.boolean().optional() }).strict(),
  z.object({ kind: z.literal('text'), at: z.string(), text: z.string(), questions: z.array(AskQuestion).min(1).max(3).optional(), nextActions: z.array(z.string().max(100)).max(3).optional(), sub: z.boolean().optional() }).strict(),
  /**
   * 에이전트가 쓴 도구 한 번. outside = 범위 밖을 읽음, sub = 서브에이전트가 씀.
   * done = 결과가 돌아왔나 (실행기가 호출 id를 줄 때만 적는다: false로 시작해 결과가 오면 true. 없으면 모름, 옛 대화 · 11/30 agentInterrupted.ts),
   * call = 그 호출의 id (카드 · 막은 일의 call과 짝),
   * command · output · failed = 격리 안에서 묻지 않고 돈 셸 명령의 전체 글(요약이 줄였을 때)과 결과 끝부분 · 실패 (명세 134, agentBoxedLog.ts)
   */
  z.object({ kind: z.literal('step'), at: z.string(), tool: z.string(), summary: z.string(), outside: z.boolean().optional(), sub: z.boolean().optional(), done: z.boolean().optional(), call: z.string().optional(), command: z.string().optional(), output: z.string().optional(), failed: z.boolean().optional() }).strict(),
  /**
   * 허락 카드. answer가 없으면 기다리는 중. plan이 있으면 계획 승인 카드(허락 = 이대로 하기).
   * note = 거절하며 에이전트에게 한 말(아니요, 이렇게 바꿔서…), mode = 계획을 승인하며 고른 맡기는 정도,
   * expired = 답하기 전에 멈추거나 앱이 다시 켜져 닫힘(answer는 deny), by = central: 사용자 대신 중앙 대화가 답함 (크리티컬하지 않은 것만, 11/18)
   */
  // does = 명령이 하는 일, once = 「늘」 없이 한 번씩 (삭제 · 외부)
  // restored = 앱이 다시 켜진 뒤에도 남은 카드(at = 다시 켜진 때), since = 물은 뒤 바뀐 것 (11/28, agentAskRestore.ts), sub = 하위 에이전트가 물음, call = 물은 호출의 id (단계 줄의 call, 11/30)
  // replaced = 더 뒤의 계획 카드가 대신해 답 없이 닫힌 계획 카드(expired와 함께, 계획 카드는 하나만 답할 수 있다, 11/30)
  // left = 사용자를 기다리지 않고 남겨 둔 카드(expired와 함께): 한도 때문에 다른 에이전트가 잇는 동안 물은 것이고, 앞 에이전트가 돌아와 잇는다 (명세 137, agentHandOver.ts)
  // targets = 무거운 카드가 지울 것을 사실로 (heavyFacts.ts, 12/25 할 일 99: 파일 이름 · 경로 · 폴더의 파일 수 · 노트 제목. 서버가 지울 것을 빠짐없이 읽었을 때만 있고, 있으면 문장 대신 「n개 삭제」 버튼 한 번으로 허락한다, 12/25 사용자 결정. 클라이언트는 쓰지 못한다)
  // told = 에이전트가 적은 명령 설명 (Bash 의 description, 참고로만 보인다)
  // untilMerge = 보호 경로 카드: 이 대화의 PR을 합칠 때까지 그 파일을 허락할 수 있다(answer always, 12/27 사용자 결정). 옛 화면은 once만 보고 한 번 허락만 보인다
  // heavy = 되돌릴 수 없는 일이라 문장을 쳐서 허락하는 카드의 대상(12/9, 할 일 31, ask-heavy.ts · 서버 critical.ts heavyOf), typed = 사용자가 친 그 문장(허락 줄에 남는다)
  // mockup이 있으면 시안 카드 (mockup_ask, 11/30 사용자 결정): 사용자만 답하고(중앙의 chat_answer는 거절), choice = 고른 안의 번호(0부터, 허락일 때), answeredAt = 답한 때, delivered = 그 답이 에이전트에게 갔음(도구의 답이나 새 말로, 꼭 한 번)
  z.object({ kind: z.literal('ask'), at: z.string(), id: z.string(), tool: z.string(), summary: z.string(), plan: z.string().optional(), mockup: MockupCard.optional(), questions: z.array(AskQuestion).optional(), picked: z.record(z.string(), z.string()).optional(), choice: z.number().int().optional(), answeredAt: z.string().optional(), delivered: z.boolean().optional(), answer: z.enum(ASK_ANSWERS).optional(), note: z.string().optional(), mode: z.enum(CHAT_MODES).optional(), expired: z.boolean().optional(), replaced: z.literal(true).optional(), does: z.enum(CHAT_KINDS).optional(), once: z.boolean().optional(), untilMerge: z.literal(true).optional(), critical: z.enum(ASK_CRITICAL).optional(), by: z.literal('central').optional(), restored: z.object({ at: z.string() }).strict().optional(), since: AskSince.optional(), sub: z.boolean().optional(), call: z.string().optional(), heavy: z.object({ ko: z.string(), en: z.string() }).strict().optional(), targets: z.array(AskTarget).max(20).optional(), told: z.string().max(400).optional(), typed: z.string().optional(), left: z.literal(true).optional() }).strict(),
  /**
   * 피드백 카드 (12/1 사용자 결정 「중앙이 피드백을 올리기 전에 그 대화에서 카드로 묻기」, 서버 agentFeedbackCard.ts): 중앙 대화가 feedback_add로 남기려는 글.
   * 허락 카드(ask)가 아니다: 차례가 끝나도 · 멈춰도 · 앱이 다시 켜져도 닫히지 않고, 사용자가 화면에서 답할 때만 닫힌다(중앙의 도구는 답하지 못한다).
   * 답하기 전에는 목록 줄(ChatRow)에 새 값을 싣지 않고 있는 칸으로 알린다: asks = true와 waiting { kind: question } (옛 버전 기기의 화면 · 목록 합치기가 모르는 값에 깨지지 않게, 서버 agentChatsBase.ts rowOf).
   * answer가 없으면 기다리는 중이고 피드백 파일에는 아무것도 없다. filed = 사용자가 「올리기」를 누름(key = 올라간 항목의 키, edited = 고쳐서 올림, fb는 올라간 글), dropped = 올리지 않음
   */
  z.object({ kind: z.literal('feedback'), at: z.string(), id: z.string(), fb: FeedbackCardText, answer: z.enum(['filed', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), key: z.string().optional(), edited: z.boolean().optional(), revised: z.boolean().optional(), /** 카드를 제안한 방 참가자 (12/26, 서버 roomSuggest.ts). 없으면 그 대화의 에이전트 */ by: AgentId.optional() }).strict(),
  /**
   * 프로젝트 제안 카드 (12/14 피드백 14:38, 서버 agentProjectCard.ts): 중앙이 project_propose로 연다. 사용자만 답한다.
   * made = 만들기(rid = 만든 프로젝트, kid = 이어서 연 프로젝트 대화, edited = 고쳐서 만듦), dropped = 만들지 않기, withdrawn = 중앙이 거둠
   */
  z.object({ kind: z.literal('project'), at: z.string(), id: z.string(), proj: ProjectCardText, answer: z.enum(['made', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), rid: z.string().optional(), kid: z.string().optional(), edited: z.boolean().optional() }).strict(),
  /**
   * 프로젝트로 보내기 카드 (12/15 사용자 결정, 서버 agentSendCard.ts): 중앙이 project_send로 연다. 사용자만 답한다.
   * 대화에서 나온 일이 다른 프로젝트의 것이면 그 프로젝트의 새 대화로 넘긴다. 기록이 필요하면 받은 대화가 만든다(보내는 쪽은 넘기기만).
   * sent = 보냄(kid = 연 프로젝트 대화, edited = 고쳐서 보냄), dropped = 보내지 않기, withdrawn = 중앙이 거둠
   */
  z.object({ kind: z.literal('send'), at: z.string(), id: z.string(), send: SendCardText, answer: z.enum(['sent', 'dropped', 'withdrawn']).optional(), answeredAt: z.string().optional(), kid: z.string().optional(), into: z.boolean().optional(), edited: z.boolean().optional() }).strict(),
  /** 다른 대화에 보낸 말 한 줄과, 대화끼리 쓰는 차례를 다 썼을 때의 카드 (명세 111, contract/agentTalk.ts) */
  TalkLine,
  TurnsCard,
  /** 확정 카드 「확정할까요?」 (명세 95, contract/agentConfirm.ts) */
  ConfirmCard,
  /** 지침 제안 카드 「지침을 바꿀까요?」 (명세 126, contract/agentGuideCard.ts) */
  GuideCard,
  /** 프로젝트 정보 제안 카드 「프로젝트 정보를 바꿀까요?」 (12/23, contract/projectInfoCard.ts) */
  InfoCard,
  /** 주제 제안 카드 「주제를 바꿀까요?」 (12/26, contract/topicCard.ts) */
  TopicCard,
  /** 정본 후보 카드 「정본으로 옮길까요?」 (명세 156, contract/canon.ts) */
  CanonCard,
  /** 작업 제안 카드 「작업을 만들까요?」 (12/26, contract/taskCard.ts) */
  TaskCard,
  /** 공부 주제의 초안 · 목차 조율 (명세 181 PR 2, contract/studyCard.ts) */
  StudyCard,
  /** 에이전트가 부품으로 조립한 카드 (명세 176, contract/screenCard.ts) */
  ScreenCard,
  /** 에이전트가 옮긴 노트와 「되돌리기」 (12/28, contract/agentMove.ts) */
  MovedLine,
  /** 폴더 · 사이트를 청하는 카드 (명세 138, contract/envAsk.ts) */
  EnvCard,
  /** 돈이 드는 계정으로 바꾸자는 카드 (명세 140, contract/accountCard.ts) */
  AccountCard,
  /**
   * 검토나 토론을 해 보자는 카드 (명세 168, contract/proposeCard.ts): by = 검토자나 참가자, q = 토론의 물음.
   * answer: started 시작함 · refused 하지 않기 · withdrawn 새 제안이나 일을 이은 대화 때문에 닫음. 없으면 기다리는 중. told = 「하지 않기」를 대화에 전했다, spoke = 답한 뒤에 사용자가 입력란에서 말했다
   */
  z.object({ kind: z.literal('propose'), at: z.string(), id: z.string(), what: z.enum(['review', 'debate']), why: z.string(), by: z.array(AgentId), q: z.string().optional(),
    answer: z.enum(['started', 'refused', 'withdrawn']).optional(), answeredAt: z.string().optional(), told: z.literal(true).optional(), spoke: z.literal(true).optional() }).strict(),
  /** 받기 카드 「피드백으로 받을까요?」 (12/27, contract/acceptCard.ts) */
  AcceptCard,
  /** 앱 밖 에이전트의 말로 시작하는 일의 허락 카드 (명세 195, contract/outsideCard.ts) */
  OutsideCard,
  /** 설정 제안 카드 「설정을 변경할까요?」 (명세 139, contract/agentSettingCard.ts) */
  SettingCard,
  /** 할 일 목록 (한 차례에 하나, 바뀌면 그 자리에서 고친다) */
  z.object({ kind: z.literal('todos'), at: z.string(), todos: z.array(Todo) }).strict(),
  /**
   * 노트 고침 (note_edit를 허락한 때). 되돌리기는 수정 검토에서.
   * via = command: 앱 고치기 대화가 고치기 도구 대신 명령(sed · 스크립트 등)으로 바꾼 파일. 차례가 끝날 때 작업 폴더의 git diff에서 찾는다.
   * small = 작은 실수만 고침 (명세 136 5): 대화에 줄을 두지 않는다. 제안으로 남았을 때만 보인다
   */
  z.object({ kind: z.literal('edit'), at: z.string(), file: z.string(), parts: z.array(EditPart), added: z.number(), removed: z.number(), reason: z.string().optional(), via: z.literal('command').optional(), small: z.literal(true).optional() }).strict(),
  /** 앱이 막은 일 (범위 밖 고치기, 다른 대화가 잡은 파일 등). sub = 하위 에이전트의 호출, call = 막은 호출의 id (11/30) */
  z.object({ kind: z.literal('blocked'), at: z.string(), tool: z.string(), reason: z.string(), sub: z.boolean().optional(), call: z.string().optional() }).strict(),
  /** 중앙 대화가 사용자 허락으로 우회해 돌린 명령 (11/20): how = 한 번 · 이 대화에서 늘 */
  z.object({ kind: z.literal('bypass'), at: z.string(), command: z.string(), how: z.enum(['once', 'always']) }).strict(),
  /**
   * 차례 끝. cost = 쓴 토큰을 API 요금으로 친 값(구독 로그인이면 청구되지 않음), tokens = 이 차례에 넣고(in, 캐시 포함) 낸(out) 토큰,
   * context = 마지막 요청의 맥락 크기와 그 모델의 맥락 창, breakdown = Claude Code가 어림한 항목별 몫 (12/2, Claude 대화만. 대화의 마지막 것만 남긴다)
   */
  // cost = SDK total_cost_usd (그 에이전트를 연 뒤의 누적), spent = 이 차례에 늘어난 몫 (11/30, 서버 agentSpend.ts)
  z.object({ kind: z.literal('result'), at: z.string(), ok: z.boolean(), cost: z.number().optional(), spent: z.number().optional(), seconds: z.number().optional(), tokens: z.object({ in: z.number(), out: z.number() }).strict().optional(), context: z.object({ used: z.number(), window: z.number(), compactAt: z.number().optional() }).strict().optional(), breakdown: ContextBreakdown.optional() }).strict(),
  /**
   * 앱이 다시 켜지며 끊긴 명령 (11/30 피드백 「앱 다시 시작 · 반영 대기」): 돌던 차례의 끝에 결과 없이 남은 명령 하나에 한 줄.
   * tool = 도구(Bash · app_submit …), command = 명령 머리. 결과는 모른다 (agentInterrupted.ts)
   */
  z.object({ kind: z.literal('interrupted'), at: z.string(), tool: z.string(), command: z.string() }).strict(),
  /** crash = Claude Code 프로세스가 비정상으로 끝남 (사용자가 멈춘 것 밖, 11/20). 같은 대화의 이력으로 세어 중앙에게 알린다 */
  z.object({ kind: z.literal('error'), at: z.string(), text: z.string(), crash: z.boolean().optional() }).strict(),
  /**
   * 설정의 시작 권한을 좁혀 이 대화의 권한도 좁힘 (12/1 사용자 결정 「시작 권한은 좁아질 때만 열린 대화도 따라감」, 서버 agentTrustNarrow.ts).
   * trust · from = 좁힌 뒤 · 전의 권한 이름, off = 꺼진 자동 허용 칸. 화면은 옅은 한 줄로
   */
  z.object({ kind: z.literal('narrowed'), at: z.string(), trust: z.enum(['read', 'ask', 'plan', 'edit', 'auto']), from: z.enum(['read', 'ask', 'plan', 'edit', 'auto']), off: z.array(z.enum(['read', 'run', 'web'])).optional() }).strict(),
  /**
   * 에이전트 프로그램의 알림 (12/28 피드백: 다시 열 때의 모델 경고가 답변 첫 줄에 붙었다): 답변 글이 아니라 옅은 한 줄. 서버 agentAcp.ts가 낸다.
   * warn = 경고 (없으면 알려 주는 말)
   */
  z.object({ kind: z.literal('notice'), at: z.string(), text: z.string(), warn: z.literal(true).optional() }).strict(),
  /** 앞 내용을 요약해 이어 감 (Claude Code의 맥락 줄이기). auto = 맥락이 커져 저절로, before · after = 줄이기 전후 맥락 토큰 */
  z.object({ kind: z.literal('compact'), at: z.string(), auto: z.boolean(), before: z.number(), after: z.number().optional() }).strict(),
  /** 에이전트가 생각한 것의 요약 (Claude Code의 생각 보기, 접어서 보인다) */
  z.object({ kind: z.literal('think'), at: z.string(), text: z.string() }).strict(),
  /**
   * 곁 질문 (Claude Code의 /btw): 하던 일을 멈추지 않고 작은 모델이 이 대화의 요약만 보고 답한다. 에이전트의 맥락에는 들어가지 않는다.
   * answer가 없고 error도 없으면 답을 기다리는 중
   */
  z.object({ kind: z.literal('side'), at: z.string(), q: z.string(), answer: z.string().optional(), error: z.string().optional() }).strict(),
  /**
   * /usage (11/30 사용자 승인 시안): 앱이 직접 받아 계정마다 5시간 · 주간 사용량을 읽어 보인다. 에이전트에게 보내지 않는다(차례 · 토큰을 쓰지 않음).
   * rows가 없고 error도 없으면 읽는 중. 읽은 때의 값을 그대로 남긴다. agent = Codex 대화의 카드라 Codex 계정이다 (12/28, 없으면 Claude 계정)
   */
  z.object({ kind: z.literal('usage'), at: z.string(), agent: z.literal('codex').optional(), rows: z.array(UsageRow).optional(), error: z.string().optional() }).strict(),
  /**
   * 다른 에이전트의 검토 (11/9 "Claude가 쓰고 Codex가 검토", 명세 168부터 일한 에이전트가 아니면 누구나): 읽기만 하는 검토자가 고친 곳 · 요청 · 마지막 답을 읽고 남긴 글.
   * edits = 본 고친 곳 수, text가 없고 error도 없으면 검토하는 중. auto = 저절로 검토. 넘기기 전에는 대화 에이전트의 맥락에 들지 않는다.
   * reports = 주 대화의 검토가 함께 읽은 하위 대화의 보고 수, textOnly = 격리된 대화라 파일을 열지 않고 받은 글만 읽음 (명세 168)
   */
  z.object({ kind: z.literal('review'), at: z.string(), by: AgentId, edits: z.number(), reports: z.number().int().min(1).optional(), textOnly: z.boolean().optional(), text: z.string().optional(), error: z.string().optional(), seconds: z.number().optional(), auto: z.boolean().optional() }).strict(),
  /**
   * 중앙 방 사람의 답 (11/20 사용자 결정 "중앙 = 여럿이 말하는 방"): 사용자가 @이름 · @모두로 부르거나 방장이 room_ask로 물었을 때.
   * q = 방장이 물은 말 (from host), fold = 읽기만 사람의 접힌 요약. text가 없고 error도 없으면 답하는 중
   */
  z.object({ kind: z.literal('member'), at: z.string(), by: AgentId, q: z.string().optional(), from: z.literal('host').optional(), fold: z.boolean().optional(), text: z.string().optional(), error: z.string().optional(), seconds: z.number().optional(), verdict: z.enum(ROOM_VERDICTS).optional(), prev: z.enum(ROOM_VERDICTS).optional(),
    /** 이 답의 모델 (12/26): used = 실행 프로그램이 알린 것(알리지 않으면 없음), set = 부를 때의 설정(기본 모델이면 default). 옛 답은 둘 다 없다 */
    used: z.object({ model: z.string(), effort: z.string().optional() }).strict().optional(), set: z.object({ model: ChatModel, effort: z.enum(CHAT_EFFORTS).optional() }).strict().optional(),
    /** 토론 대화에서만 (11/20 「토론 · Debate」): stage = 단계, label = 이름을 가린 이름(A · B …), bare = 새 근거 없이 판정을 바꿈(ask에서는 사회자의 답이 정해진 꼴이 아니라 바로 정리함), round = 몇 번째 물음, votes · changed = 정리 줄의 마지막 판정들과 입장을 바꾼 수 */
    stage: z.enum(DEBATE_STAGES).optional(), round: z.number().int().optional(), label: z.string().optional(), bare: z.boolean().optional(), votes: z.array(z.enum(ROOM_VERDICTS)).optional(), changed: z.number().int().optional() }).strict(),
  /** 방이 바뀜: 초대 · 내보내기 · 권한 · 방 규칙. by = 사용자 · 방장, reason = 방장이 초대한 까닭 한 줄 */
  /** 부른 대화에 남는 토론 한 줄 (/토론 · 방장의 debate_open): chat = 토론 대화 id, state = 도는 중 · 정리 끝(끝내기 대기) · 끝남(보관함), line = 정리의 첫 줄.
   * 중앙이 아닌 대화에서 부르면(명세 168) said = 사용자가 쓴 말 그대로(그 대화의 에이전트에게 가지 않아 user 줄로 두지 않는다), sum = 끝낸 토론의 정리(「넘기기」가 입력란에 넣는다) */
  z.object({ kind: z.literal('debate'), at: z.string(), chat: z.string(), q: z.string(), by: z.enum(['user', 'host']), state: z.enum(['running', 'done', 'ended']), votes: z.array(z.enum(ROOM_VERDICTS)).optional(), changed: z.number().int().optional(), line: z.string().optional(), said: z.string().optional(), sum: z.string().optional() }).strict(),
  z.object({ kind: z.literal('room'), at: z.string(), act: z.enum(['invite', 'remove', 'perm', 'rules']), agent: AgentId.optional(), perm: z.enum(['read', 'talk', 'edit']).optional(), prev: z.enum(['read', 'talk', 'edit']).optional(), by: z.enum(['user', 'host']), reason: z.string().optional() }).strict(),
])

/** Codex 대화를 격리하지 못한 까닭 (서버 codexBox.ts): 시험하지 않은 버전 · 작업 폴더의 Codex 설정 · git 설정에 적힌 로그인 · 끌 수 없는 다른 MCP 서버 · 막히는 것을 확인하지 못함 */
export const Unboxed = z.enum(['version', 'config', 'login', 'mcp', 'check'])
export type Unboxed = z.infer<typeof Unboxed>

const Reported = z.enum(['done', 'unable']).optional()
/** run-check(독립 검산) = 그 작업의 그 실행을 다시 돌린다. review(증명 검토) = 그 주장의 증명(3절 전체나 part 제목의 글)에서 반론을 찾는다. meaning(뜻 점검, 기계 검증 확장) = 그 이름표의 블록이 검증한 것과 같은 뜻인지 본다. reported: done = 결과를 적음, unable = 검산 불가 · 판단 불가 */
export const ChatAsked = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('run-check'), task: z.string(), run: z.string(), reported: Reported }),
  z.object({ kind: z.literal('review'), task: z.string(), claim: z.string(), part: z.string().optional(), reported: Reported }),
  z.object({ kind: z.literal('meaning'), label: z.string(), reported: Reported }),
  // 프로젝트 제안을 거르는 대화 (명세 164)
  z.object({ kind: z.literal('proposals'), reported: Reported }),
])
export type ChatAsked = z.infer<typeof ChatAsked>

/** 토론 자리 하나: 에이전트와 그 모델 · 생각 수준 (없으면 그 에이전트의 기본) */
export const DebateSeat = z.object({ agent: AgentId, model: ChatModel.optional(), effort: z.enum(CHAT_EFFORTS).optional() }).strict()
/**
 * 토론 대화 (11/20 사용자 결정, 12/29 명세 168로 사회자가 조율):
 * q = 물음, seats = 참가자, judge = 사회자이자 정리(투표 안 함), asks = 사회자가 묻는 차례의 한도(0에서 4), rounds · skip = 12/29 전에 네 단계로 돈 토론의 설정(있으면 화면이 네 단계로 보인다),
 * step = 지금 단계(done = 정리 끝, 끝내기나 더 묻기를 기다림), round = 지금 묻는 차례, central = 연 중앙 대화, by = 연 쪽, ended = 끝낸 때,
 * from = 중앙이 아닌 대화에서 열었으면 그 대화, brought = 그때 그 대화에서 가져온 글(요청 · 고친 곳 · 마지막 답, 명세 168)
 */
export const Debate = z.object({
  q: z.string(), seats: z.array(DebateSeat), judge: DebateSeat, asks: z.number().int().min(0).max(DEBATE_ASKS_MAX).optional(), rounds: z.number().int().min(0).max(2).optional(), skip: z.boolean().optional(),
  step: z.enum([...DEBATE_STAGES, 'done']), round: z.number().int(), central: z.string().optional(), by: z.enum(['user', 'host']), ended: z.string().optional(),
  from: z.object({ id: z.string(), title: z.string(), rid: z.string() }).strict().optional(), brought: z.string().optional(),
}).strict()
/** 대화를 처음 연 것 (12/28 피드백): user = 사용자가 화면에서, app = 앱이 저절로(맡긴 명세면 그 명세), chat = 프로젝트의 주 대화. 피드백 · 기록 · 중앙은 feedback · record · parent 칸이 말한다 */
export const OpenedBy = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('user') }),
  z.object({ kind: z.literal('app'), spec: z.string().optional() }),
  z.object({ kind: z.literal('chat'), id: z.string(), title: z.string() }),
])
export type OpenedBy = z.infer<typeof OpenedBy>
export const ChatRow = z.object({
  id: z.string(),
  rid: z.string(),
  title: z.string(),
  agent: z.string(),
  scope: ChatScope,
  write: z.enum(CHAT_WRITE),
  state: z.enum(CHAT_STATES),
  mode: z.enum(CHAT_MODES),
  model: ChatModel,
  effort: z.enum(CHAT_EFFORTS),
  /** 이 대화가 도는 Claude · Codex 계정 (설정 › 에이전트의 더한 계정 id). 없으면 이 컴퓨터에 로그인한 계정 (11/16 "계정 둘") */
  account: z.string().optional(),
  /** 그 계정이 어디서 왔나 (12/1): pick = 이 대화에서 직접 고름, kind = 대화 종류별 계정을 따름(설정을 바꾸면 다음 차례부터 따라간다). 없으면 그 전에 만든 대화 */
  accountBy: z.enum(['pick', 'kind']).optional(),
  /**
   * 시작 권한(write · mode)과 모델 · 노력이 어디서 왔나 (12/1, accountBy와 같은 모양): pick = 만들 때나 그 뒤에 이 대화에서 직접 고름,
   * kind = 만들 때 설정 › 대화 종류별 설정의 값을 받음. 없으면 그 전에 만든 대화
   */
  modeBy: z.enum(['pick', 'kind']).optional(),
  modelBy: z.enum(['pick', 'kind']).optional(),
  /** 권한 토글을 하나씩 바꿨으면 그 값 (없으면 권한 이름의 기본값, 화면은 「직접 정함」) */
  auto: ChatAuto.optional(),
  /** 이 대화가 지금 고치는 중인 파일 (저장소 기준 경로). 다른 대화는 쓰지 못한다 */
  claims: z.array(z.string()),
  /** 기록에서 부른 대화: 마지막 답이 고치는 일이라고 판단함. 기록의 답 아래에 「고치게 하기」를 보인다 (11/21) */
  needsEdit: z.boolean().optional(),
  /** 이 대화가 쓴 기록 가운데 사용자가 단 글의 답을 기다리는 것 (12/28, 서버 agentOriginAsks.ts). waiting = 줄 서 있어 아직 읽지 않았다 */
  originAsks: z.array(z.object({ rid: z.string(), target: z.string(), id: z.string(), waiting: z.literal(true).optional() })).optional(),
  /** 마지막으로 연 에이전트가 OS 격리 안에서 도는가 (명세 138). false면 화면에 「격리 없음」을 보인다. 없으면 아직 열지 않았다. 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  isolated: z.boolean().optional(),
  /** Codex 대화를 격리하지 못한 까닭. 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  unboxed: Unboxed.optional(),
  /** 앱이 일 하나만 시켜 연 대화 (명세 110, 서버 agentAsked.ts): 무엇을 시켰고 보고를 받았는지. 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  asked: ChatAsked.optional(),
  /** 이 대화가 고친 파일 (수정 검토로 간다) */
  changed: z.array(z.string()),
  /** 노트 고침에서 더하고 뺀 줄 수 (목록 · 머리의 +n −n) */
  added: z.number(),
  removed: z.number(),
  /** 사용자 차례일 때 무엇을 기다리는지: 계획 승인 · 허락 · 시안 (다른 컴퓨터에 올리는 줄에서는 뺀다: 옛 버전이 모르는 값으로 대화를 통째로 못 읽지 않게, agentShare.ts) */
  wait: z.enum(['plan', 'ask', 'mockup']).optional(),
  /**
   * 사용자 차례인 대화가 기다리는 것의 첫 줄 (11/30 화면 결정 5 C: 목록 줄 아래 옅은 한 줄): ask = 허락 카드의 명령 · 요약, plan = 계획의 첫 줄,
   * question = 에이전트가 묻고 끝낸 글의 끝 문단. 상태 이름은 그대로 두고 무엇을 해야 하는지만 보인다
   */
  waiting: z.object({ kind: z.enum(['ask', 'plan', 'mockup', 'question']), text: z.string() }).strict().optional(),
  /** 기다리는 것이 카드가 아니라 글의 물음이다: 글로 답하면 된다 (「내 차례」 카드의 답하기, 2027-01-01). 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  byText: z.literal(true).optional(),
  /** 보관함에 넣은 대화 (목록에서 숨김, 지우지 않음) */
  archived: z.boolean(),
  /** 일하는 중에 「끝나면 보관」으로 고른 대화 (할 일 101). 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  archiveLater: z.boolean().optional(),
  /** 프로젝트의 주 대화 (12/15 사용자): 프로젝트마다 하나, 이름은 프로젝트 이름. 목록 맨 위에 고정하고 저절로 보관하지 않으며, 보내기 카드가 기본으로 받는다 */
  main: z.boolean().optional(),
  /** 아직 열어 보지 않은 주 대화 (12/15 사용자 「주 대화를 처음 열 때」): 앱이 만들어만 두고, 사용자가 처음 열면 기본 점검을 시작한다 */
  unopened: z.boolean().optional(),
  /** 새로 시작으로 물러난 옛 주 대화 (12/15 사용자 「중앙 대화와 동일하게」): 보관함에서 읽기만 하고 꺼내지 않는다 */
  oldMain: z.boolean().optional(),
  /** 앱 고치기 대화: 작업 폴더의 브랜치와 연 PR */
  branch: z.string().optional(),
  pr: z.object({ number: z.number(), url: z.string() }).strict().optional(),
  /** 지금 맡은 명세의 경로 (작업 설명의 끝나지 않은 작업이 가리키는 명세가 하나일 때, 명세 133 PR 4): 목록의 줄 · 제목 옆 */
  spec: z.string().optional(),
  /** 앱 고치기 대화가 맡은 피드백 (status.yaml · reviews.yaml의 키). 피드백 하나에 대화 하나 (12/2). bundle은 옛 묶음 대화(11/19 ~ 12/2)의 모든 키 */
  feedback: z.string().optional(),
  bundle: z.array(z.string()).optional(),
  /** 피드백 대화를 같은 항목에 다시 맡긴 시각 (코멘트마다 새 대화를 열지 않고 이어 쓴다, 11/20) */
  handed: z.string().optional(),
  /** 하던 일을 넘겨받은 다른 에이전트의 대화 id (명세 137, 서버 agentHandOver.ts): 작업 폴더와 PR도 그 대화에 있다. 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  handedTo: z.string().optional(),
  /** 기록의 질문 · 지시가 연 대화 (10/28 시안 QHNCb6oYYUN4FtFLkqh2bJ: 기록에는 결과만, 대화는 에이전트 탭에) */
  record: z.object({ target: z.string(), id: z.string() }).strict().optional(),
  /** 「수정 검토」의 댓글로 시작한 대화 (12/28): 이름 옆의 「댓글」 태그. 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  comment: z.boolean().optional(),
  /** 에이전트 제안을 검수하는 대화 (12/2, 앱이 설정의 검수 시각마다 연다. 읽기만, 대화 종류 「피드백 검수」) */
  screen: z.boolean().optional(),
  /** 중앙 대화가 연 하위 대화면 중앙 대화 id, 중앙이 닫으며 남긴 결과 요약 (11/16) */
  parent: z.string().optional(),
  /** 처음 연 것. 없으면 모른다 (12/28 전의 대화). 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  openedBy: OpenedBy.optional(),
  summary: z.string().optional(),
  /** 일하는 중이면 이번 차례를 연 내 지시의 시각 (기록의 「Claude가 답을 쓰는 중 · 0:18」) */
  since: z.string().optional(),
  /** 앱이 그 PR을 합친 커밋, 그리고 그 커밋이 지금 도는 앱에 들어왔는지 (상단바 "#n 반영됨") */
  merged: z.string().optional(),
  shipped: z.boolean().optional(),
  /**
   * 차례가 끝나도 에이전트를 잠시 열어 둔다(Claude Code처럼): live = 열려 있음(다음 지시를 바로 받고, 일하는 중에 보낸 말도 그 차례에 섞어 읽는다),
   * tasks = 뒤에서 도는 명령 수(끝나면 에이전트가 저절로 이어서 일한다), compacting = 앞 내용을 요약하는 중
   */
  live: z.boolean().optional(),
  tasks: z.number().optional(),
  /** 끝난 차례의 마지막 글이 사용자에게 묻는 말: 답할 때까지 내 차례(답 기다림)이고 저절로 보관하지 않는다 (11/24, chat-asks.ts) */
  asks: z.boolean().optional(),
  /** 오류로 멈춘 대화를 사용자가 직접 풀어야 하면 무엇을: login = 로그인 (할 일 104). 이것만 내 차례로 센다. 다른 컴퓨터에 올리는 줄에서는 뺀다 */
  fix: z.enum(['login']).optional(),
  compacting: z.boolean().optional(),
  /** 에이전트가 지금 쓰는 중인 글 (다 쓰면 대화 줄이 되고 지워진다. 기록에는 남기지 않는다) */
  draft: z.string().optional(),
  /** 줄 선(queued) 대화의 차례: 1 = 다음에 시작 (대화 목록 「대기」 묶음, 11/20 시안 1절) */
  queue: z.number().int().positive().optional(),
  /** 줄 선 까닭 (12/26). 다시 시작을 기다리는 것이면 없다 */
  queueWhy: z.enum(QUEUE_WHYS).optional(),
  /** 다른 컴퓨터에서 돌린 대화면 그 컴퓨터 이름 (개인 저장소로 받아 읽기만, 「이 맥에서 이어 하기」로 이 컴퓨터의 새 대화가 된다, 11/20) */
  machine: z.string().optional(),
  /** 서버(설정 › 기기 관리)가 있는 컴퓨터에서, 서버가 아니라 이 컴퓨터에서 도는 대화 (목록의 「이 맥」 태그, 11/20) */
  local: z.boolean().optional(),
  /** 토론 대화면 그 진행 (11/20) */
  debate: Debate.optional(),
  /** 클라우드에 맡긴 대화면 그 진행 (12/27, agentCloud.ts) */
  cloud: ChatCloud.optional(),
  created: z.string(),
  updated: z.string(),
}).strict()

/** always = 이 대화에서 늘 허락한 것(보일 이름), todos = 마지막 할 일 목록 */
/** trimmed = 오래되어 잘린 앞 줄 수 (대화는 마지막 400줄만 둔다). older = 그 가운데 저장해 두어 펼쳐 볼 수 있는 줄 수 (12/26부터 잘린 것, GET /agent-chats/:id/older). cutCompacts = 잘린 앞줄에 있던 압축 수 (저장한 줄만): 전체 압축 횟수 = 이 수 + items의 압축 */
/**
 * 대화의 백그라운드 일 하나 (11/30 피드백 「백그라운드 작업이 무엇인지 보이게」, 안 A): 하위 에이전트(Agent 도구) · 뒤에서 도는 명령 · 모니터.
 * 서버가 Claude Agent SDK의 task_started · task_updated · task_progress · task_notification · background_tasks_changed에서 만든다 (apps/server/src/agentJobs.ts).
 * id = SDK의 task_id. state: running 도는 중 · waiting 허락 카드를 기다림(ask = 입력란 위 그 카드) · done 끝남 · failed 실패 · stopped 멈춤(사용자 · 앱이 닫음).
 * summary = 끝난 일의 결과 한 줄(돌 때는 진행 한 줄이 오면 그것), command = 명령의 첫 줄, stoppable = 오른쪽 ×로 그 일만 멈출 수 있음
 */
export const ChatJob = z.object({
  id: z.string(),
  kind: z.enum(['agent', 'shell', 'monitor', 'other']),
  title: z.string(),
  agentType: z.string().optional(),
  command: z.string().optional(),
  state: z.enum(['running', 'waiting', 'done', 'failed', 'stopped']),
  started: z.string(),
  ended: z.string().optional(),
  summary: z.string().optional(),
  ask: z.object({ id: z.string(), tool: z.string(), text: z.string() }).strict().optional(),
  stoppable: z.boolean().optional(),
}).strict()

/** jobs = 백그라운드 일 (오른쪽 사이드바 작업 현황 「백그라운드 n」, 시작한 차례대로) */
export const Chat = ChatRow.extend({ items: z.array(ChatItem), always: z.array(z.string()), todos: z.array(Todo), trimmed: z.number().optional(), older: z.number().optional(), cutCompacts: z.number().optional(), jobs: z.array(ChatJob).optional(), checks: ChatChecks.optional() }).strict()

/** GET /agent-chats?rid= */
/** app = 이 맥에서 앱 고치기 대화를 열 수 있는지 (앱 저장소가 있을 때) */
/** handOff = 피드백을 맡길 수 있는지 (앱 저장소 · 피드백 폴더가 있고 설정 › 에이전트에서 끄지 않음) */
/** 이 컴퓨터에서 앱 고치기 대화로 고칠 수 있는 다른 앱 (저장소를 받아 둔 것만, 11/20) */
export const OtherApp = z.object({ id: z.string(), name: z.string() }).strict()
/** locked = 앱 저장소(owner/name)에 올릴 권한이 없어 앱 고치기를 끈 앱 (12/12, 설정 › 에이전트에 까닭을 보인다) */
/** archive = part=live로 물었을 때만: 보관한 대화 전체의 지문 (chats에는 보관한 대화가 없다. 서버 agentChatsList.ts) */
export const ChatList = z.object({ chats: z.array(ChatRow), archive: z.string().optional(), limit: z.number(), app: z.boolean(), apps: z.array(OtherApp).optional(), handOff: z.boolean(), locked: z.string().optional() }).strict()
/**
 * GET /agent-chats/models: 맥의 Claude Code가 고를 수 있게 하는 모델 (Claude Code를 못 띄우면 빈 목록, 화면은 별칭 넷으로).
 * resolved = 실제 모델 id (default · opus 같은 별칭이 무엇인지), efforts = 받는 생각 깊이 (없으면 생각 깊이를 고르지 않는다)
 */
export const ModelChoice = z.object({ value: ChatModel, name: z.string(), desc: z.string(), resolved: z.string().optional(), efforts: z.array(z.enum(CHAT_EFFORTS)).optional() }).strict()
export const ChatModels = z.object({ models: z.array(ModelChoice) }).strict()
/**
 * POST /agent-chats/models/update: 모델 메뉴의 「새 모델 확인」. 대화를 돌리는 Claude Code를 업데이트한다 (화면만 부른다).
 * state: done = 확인을 마침 · running = 아직 받는 중 · app = 공식 설치가 없어 앱에 든 것을 씀(앱을 업데이트해야 새것이 된다). version = 지금 쓰는 버전, changed = 이번에 바뀌었나
 */
export const ClaudeUpdated = z.object({ state: z.enum(['done', 'running', 'app']), version: z.string().optional(), changed: z.boolean() }).strict()
export type ClaudeUpdated = z.infer<typeof ClaudeUpdated>
/**
 * GET /agent-chats/agents: 이 맥에서 대화를 맡길 수 있는 에이전트. installed = 실행 파일을 찾음(version), login = 로그인한 흔적이 있음(모르면 없음),
 * install = 깔 때 쓸 명령 (없을 때 화면이 보인다), bundled = 앱에 든 연결부를 쓴다 (설치 파일로 깐 앱의 Codex: 깔 명령 대신 「ChatGPT로 연결」),
 * email · plan = 로그인한 계정과 요금제 (그 에이전트가 적어 둔 로그인 정보에서, 모르면 없음. 11/9)
 * key = 그 에이전트가 앱에 넣은 API 키로 돈다 (Gemini, 12/12)
 * custom = 사용자가 더한 에이전트 (12/14), command = 띄우는 명령 한 줄(보이기만), checked = 마지막 「연결 확인」(ok 연결됨 · login 로그인 필요 · error 실패)
 */
export const AcpCheck = z.object({ at: z.string(), state: z.enum(['ok', 'login', 'error']), error: z.string().optional() }).strict()
export const ChatAgents = z.object({
  agents: z.array(z.object({ id: AgentId, name: z.string(), installed: z.boolean(), version: z.string().optional(), login: z.boolean().optional(), install: z.string().optional(), bundled: z.boolean().optional(), key: z.literal(true).optional(), email: z.string().optional(), plan: z.string().optional(),
    /** 더하지 않아도 있는 ACP 에이전트 · 새 일에는 권하지 않고 이미 있는 대화만 잇는 에이전트 (키 없는 Gemini CLI) */
    builtin: z.literal(true).optional(), existingOnly: z.literal(true).optional(),
    custom: z.literal(true).optional(), command: z.string().optional(), checked: AcpCheck.optional() }).strict()),
}).strict()
/** 설정 › 에이전트 › 에이전트 계정: 사람이 더하는 ACP 에이전트. 앱이 아는 목록(KNOWN_ACP)의 이름만 받고, 명령 · 인자는 서버가 그 목록에서 정한다 (12/17 사용자: 직접 입력 칸 없이) */
export const AcpAgentAddBody = z.object({ name: z.string().regex(CUSTOM_AGENT_NAME) }).strict()
/** 이 컴퓨터에서 찾은, 아직 더하지 않은 알려진 ACP CLI (추가 창의 「이 컴퓨터에서 찾음」) */
export const AcpAgentFound = z.object({ supported: z.array(z.string()), found: z.array(z.object({ name: z.string(), command: z.string(), args: z.array(z.string()) }).strict()) }).strict()
export type AcpCheck = z.infer<typeof AcpCheck>
export type AcpAgentAddBody = z.infer<typeof AcpAgentAddBody>
export type AcpAgentFound = z.infer<typeof AcpAgentFound>
/**
 * GET /agent-chats/extras?rid=&agent=: 맥의 Claude Code에 있는 스킬(~/.claude/skills)과 커넥터(~/.claude.json의 MCP 서버). / 메뉴 · @ 메뉴에 보인다.
 * rid를 주면 그 대화가 받는 저장소 스킬(작업 폴더의 .claude/skills)도 repo: true로 함께 (12/5 할 일 32). 이름이 같으면 사용자 스킬만
 * agent가 Claude가 아니면 그 에이전트가 스스로 읽는 작업 폴더의 .agents/skills만이고 커넥터는 없다 (12/29)
 * 커넥터는 이름과 방식만 (명령 · 주소 · 키는 보내지 않는다)
 */
export const ChatExtras = z.object({
  skills: z.array(z.object({ name: z.string(), description: z.string(), repo: z.boolean().optional() }).strict()),
  connectors: z.array(z.object({ name: z.string(), type: z.enum(['stdio', 'http', 'sse']) }).strict()),
}).strict()
/** GET /agent-chats/:id · POST 들의 응답 */
export const ChatOne = z.object({ chat: Chat }).strict()
/** GET /agent-chats/find?q=: 글에 그 말이 든 대화와 그 줄 (text = 찾은 말의 앞뒤 한 줄). 화면만 부른다 */
export const ChatFindQuery = z.object({ q: z.string().trim().min(1).max(200) })
export const ChatHit = z.object({ id: z.string(), text: z.string() }).strict()
export const ChatFound = z.object({ hits: z.array(ChatHit) }).strict()
/** GET /agent-chats/:id/older: 긴 대화에서 잘려 따로 저장한 앞줄. 화면만 부른다 */
export const ChatOlder = z.object({ items: z.array(ChatItem) }).strict()
/** GET /agent-work: 도는 대화와 잡은 파일 (화면 · MCP · STATUS가 같은 것을 본다) */
/** DELETE /agent-chats/:id */
export const ChatDeleted = z.object({ ok: z.literal(true) }).strict()
export const WorkState = z.object({
  chats: z.array(z.object({ id: z.string(), rid: z.string(), title: z.string(), state: z.enum(CHAT_STATES), scope: ChatScope, claims: z.array(z.string()) }).strict()),
}).strict()

export type ChatScope = z.infer<typeof ChatScope>
export type ChatAuto = z.infer<typeof ChatAuto>
export type Attach = z.infer<typeof Attach>
export type Todo = z.infer<typeof Todo>
export type ChatModel = z.infer<typeof ChatModel>
export type ModelChoice = z.infer<typeof ModelChoice>
export type ChatModels = z.infer<typeof ChatModels>
export type ChatAgents = z.infer<typeof ChatAgents>
export type ChatExtras = z.infer<typeof ChatExtras>
export type ChatItem = z.infer<typeof ChatItem>
export type ChatRow = z.infer<typeof ChatRow>
export type Chat = z.infer<typeof Chat>
export type ChatJob = z.infer<typeof ChatJob>
export type ChatList = z.infer<typeof ChatList>
export type OtherApp = z.infer<typeof OtherApp>
export type ChatOne = z.infer<typeof ChatOne>
export type ChatHit = z.infer<typeof ChatHit>
export type ChatFound = z.infer<typeof ChatFound>
export type ChatOlder = z.infer<typeof ChatOlder>
export type ChatDeleted = z.infer<typeof ChatDeleted>
export type WorkState = z.infer<typeof WorkState>
export type DebateSeat = z.infer<typeof DebateSeat>
export type Debate = z.infer<typeof Debate>
