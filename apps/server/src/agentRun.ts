// 에이전트 실행기의 입출력 (실제는 agentRunner.ts의 Claude Agent SDK, 테스트는 가짜). agentChats.ts에서 옮김 (11/20, 구조 래칫)
import type { ChatEffort, ChatMode, ChatModel, ChatWrite, ContextBreakdown, ImageIn, ModelChoice, Unboxed } from '@rw/core/contract/agentChats'
import type { Inbox } from './agentInbox.js'
import type { Limits } from './agentLimits.js'
import type { JobPatch } from './agentJobs.js'
import type { UUID } from 'node:crypto'
import type { ChatFolders, Wall } from './envFolders.js'
import type { Keeper, Stuck } from './agentKeeper.js'
import type { KeepState, Shape } from './agentKeep.js'

/** note = 허락한 호출이 끝난 뒤 에이전트에게 건넬 말 (Claude 대화만, agentRunner.ts allowedHook) */
/** input = 도구에 넘길 고친 입력 (질문 카드의 답 answers를 붙인 AskUserQuestion) */
export type ToolDecision = { allow: true; note?: string; input?: Record<string, unknown> } | { allow: false; message: string }

/**
 * 앱이 다시 켜져도 사는 에이전트 (명세 162): 백그라운드 실행기 아래에서 띄운다. attach = 새로 띄우지 않고 도는 것에 다시 붙는다 (첫 지시도 보내지 않는다).
 * guide = 받는 지침의 글 (새 버전과 견준다). opened = 붙었다: 그 백그라운드 실행기, 연 때의 모양, 적어 둘 실행기의 상태
 */
/** 붙은 백그라운드 실행기에서 대화 쪽이 쓰는 것 */
/** caught = 다시 붙었을 때, 꺼진 사이의 사건을 대화가 다 처리했다. 그 전에는 무엇이 도는지 모른다. old = 옛 버전의 실행기다: 하던 일이 끝나면 새로 연다 */
export type Kept = Pick<Keeper, 'id' | 'ack' | 'restBase' | 'detach' | 'old'> & { caught?: Promise<void> }
export interface KeeperUse {
  root: string; guide: string
  attach?: { id: string; from: number; part?: number; state?: KeepState; jobs: { id: string; tool?: string }[] }
  opened: (k: Kept, shape: Shape, state: () => KeepState, from?: number) => void
  /** 다시 붙으려는 실행기가 살아 있는데 답하지 않아 기다린다(true) · 기다려도 붙을 수 없다(true와 까닭) · 기다리다 붙었다(false) (agentKeeper.ts attachKeeper) */
  waiting?: (on: boolean, stuck?: Stuck) => void
  /** 지금 상태를 대화 파일에 적는다: 요청을 보내기 앞에 */
  save: () => void
}

export interface RunInput {
  prompt: string
  keeper?: KeeperUse
  /** 붙여 넣은 그림 (이번 지시에만) */
  images?: ImageIn[]
  /** plan이면 계획을 승인할 때까지 SDK의 계획 모드로 시작한다 */
  mode: ChatMode
  model: ChatModel
  effort: ChatEffort
  /** 이어서 지시할 때: 앞 차례의 세션 */
  sessionId?: string
  cwd: string
  /** 저장소 스킬(.claude/skills/)을 받을 저장소 (12/4 D1). 중앙 · 토론방은 작업 폴더가 앱 저장소라도 앱 개발 스킬을 받지 않게 비운다 */
  skillsRepo?: string
  /** 읽어도 묻지 않는 폴더 (공용 라이브러리) */
  extraDirs: string[]
  /** 환경의 폴더 (명세 138). 맥의 격리가 걸리면 extraDirs 대신 이것만 읽고, 아니면 쓰지 않는다. lent = 파일 도구로 고칠 연구 프로젝트의 자리가 있다 (agentLent.ts) */
  folders?: ChatFolders; lent?: boolean
  /** 격리된 Codex 대화가 열 접속 (envNet.ts openNet). Claude 대화는 접속마다 판정이 본다 */
  net?: import('./envNet.js').OpenNet
  /** 폴더 · 사이트를 청하는 도구(env_request)가 없는 대화 (agentAskedTools.ts) */
  noAsk?: boolean
  /** 이 세션에 마지막으로 준 격리 안내 (Codex): 다시 이을 때 달라졌으면 실행기가 다음 지시 앞에 알린다 */
  lastBox?: string
  /** 쓰는 프로젝트 대화: 격리가 실제로 걸리면 파일 쓰기 도구를 준다 (명세 136, 판정은 agentResearchWrite.ts) */
  fileWrites?: boolean
  /** 대화를 열 때 주는 짧은 안내 (범위 · 단계 · 다른 대화가 잡은 파일) */
  brief: string
  write: ChatWrite
  /** 앱 고치기 대화: 그 대화 id (앱 MCP에 app_submit · app_checks를 붙이고, 파일 고치기 도구와 명령을 연다). central = 중앙 대화 (chat_* 도구). chat = 중앙이 아닌 대화의 id (central_help로 중앙에게 중재를 청한다, 11/19) */
  appChat?: string; central?: boolean; chat?: string
  /** 자동 압축 창 (토큰, CLAUDE_CODE_AUTO_COMPACT_WINDOW로 넘김. 설정 › 앱이 정하는 값의 %에서 agentCompact.ts가 계산, 12/2). 없으면 앱의 처음 값 (agentRunner.ts AUTO_COMPACT_WINDOW) */
  compactWindow?: number
  /** 바깥 MCP 서버(~/.claude.json)를 이 대화에 붙일지 (설정 › 대화가 쓰는 도구, 12/2 agentMcp.ts). 없으면 모두 */
  connectors?: (name: string) => boolean
  /** 에이전트 프로세스에 더할 환경 변수 (앱 고치기 대화: 화면 그림 포트 등) */
  env?: Record<string, string>
  /** 자동 요약 뒤 맥락에 다시 붙일 과제 · 결정 (agentAnchor.ts). 요약이 끝날 때 불러 그때의 대화 파일에서 만든다. 없으면 붙이지 않는다 */
  anchor?: () => string | undefined
  /**
   * 이어서 보낼 지시 (Claude Code처럼 차례가 끝나도 에이전트를 열어 둔다). 실행기는 첫 지시 뒤 여기서 오는 지시를 그대로 넘기고,
   * 닫히면(앱이 오래 쉬거나 설정이 바뀜) 하던 차례를 끝낸 뒤 끝난다. 읽지 않고 끝내는 실행기(예제 · 시험)면 남은 지시를 앱이 다음 실행에 넘긴다
   */
  inbox?: Inbox<Turn>
  /** 되돌리기 뒤: sessionId의 이 메시지까지만 이어 새 세션으로 가른다 (그 뒤 대화는 버린다) */
  resumeAt?: string
  /** 실행기가 하던 차례만 끊는 손잡이를 넘긴다 (Claude Code의 Esc). true = 끊겼고 기다리는 지시도 없음 */
  /** unread = 실행기가 가져갔지만 에이전트가 아직 읽지 않은 지시 (닫힐 때 「다음에 보냄」으로 되돌린다) */
  /** stopTask = 백그라운드 일 하나만 멈추기 (SDK의 stopTask, 끝나면 그 일의 job 사건이 stopped로 온다) */
  /** later = 그 말은 도는 차례에서 읽히지 않는다 (Gemini 등, acpSteer.ts): 앱이 「다음에 보냄」으로 두었다가 차례가 끝나면 넘긴다 */
  control?: (c: { interrupt(): Promise<boolean>; unread?: () => Turn[]; later?: (x: Turn) => boolean; stopTask?: (id: string) => Promise<void> }) => void
  /**
   * from.job = 하위 에이전트 안에서 물은 허락이면 그 백그라운드 일의 id (작업 현황의 「백그라운드」 줄에 허락 기다림으로 보인다),
   * from.call = 그 도구 호출의 id (tool 사건의 id와 같다): 카드 · 막은 일이 어느 단계 줄의 것인지 (판정에는 쓰지 않는다, agentInterrupted.ts)
   */
  canUseTool: (tool: string, input: Record<string, unknown>, from?: { job?: string; call?: string }) => Promise<ToolDecision>
  /** 실행기가 이 차례의 명령에 OS 격리를 걸었는지 알린다 (agentSandbox.ts). 부르지 않는 실행기(Codex · Gemini의 ACP)의 대화는 격리 밖으로 본다 (판정: agentLoopback appCallOf) */
  /** on = 격리 설정을 넣음, up = 못 띄우면 명령이 실패하게 넘김(failIfUnavailable): 둘 다 참이면 격리 안의 명령을 묻지 않는다 (agentSandbox boxedBash) */
  /** wall = 환경의 폴더로 세운 벽 (명세 138): 파일 도구도 그 안만 읽는다. 세우지 않았으면 없음 */
  /** shut = 그 격리가 쓰기를 막는 자리 (sandboxFor의 filesystem.denyWrite): 프로젝트 대화의 쓰기 도구가 같은 자리를 막는다. 알리지 않으면 쓰기 도구를 열지 않는다 (agentResearchWrite.ts) */
  onSandbox?: (on: boolean, up?: boolean, wall?: Wall, shut?: readonly string[]) => void
  /** 격리가 막은 일 하나 (envBlocked.ts): 프로그램 이름과 자리만 */
  onBlocked?: (program: string, place: string) => void
  /** 차례마다 그 차례에 쓴 모델 (ACP 답에 적혀 있을 때만, agentAcp.ts usedModel) */
  onModel?: OnModel
  signal: AbortSignal
}

export interface SubBy { call: string; model?: string }
/** n = 이 사건까지 처리하면 백그라운드 실행기의 이 줄까지 처리한 것이다 (명세 162) */
export type RunEvent = RunEventBody & { n?: number }
type RunEventBody =
  /** box = 격리된 Codex 대화에 준 격리 안내. unboxed = Codex 대화를 격리하지 못한 까닭 */
  | { type: 'session'; id: string; box?: string; unboxed?: Unboxed }
  /** by = 하위 에이전트의 것이면 그것을 띄운 도구 호출과 답한 모델 (reviewerModel.ts noteSub) */
  | { type: 'text'; text: string; sub?: boolean; by?: SubBy }
  /** id = 그 도구 호출의 id (실행기가 주면): 결과가 오면 toolDone이 같은 id로 온다 */
  | { type: 'tool'; tool: string; input: Record<string, unknown>; sub?: boolean; id?: string; by?: SubBy }
  /** 도구 호출 하나의 결과가 돌아옴 (성공 · 실패 · 거절 모두). 앱이 다시 켜질 때 결과 없이 끊긴 명령을 가린다 (agentInterrupted.ts) */
  /** text = 결과의 글, failed = 실패나 거절 (실행기가 주면, agentBoxedLog.ts) */
  | { type: 'toolDone'; id: string; text?: string; failed?: boolean }
  | { type: 'result'; ok: boolean; cost?: number; spent?: number; seconds?: number; error?: string; tokens?: { in: number; out: number }; context?: { used: number; window: number; compactAt?: number }; breakdown?: ContextBreakdown }
  /** 앞 내용을 요약함 (자동 · /compact) */
  | { type: 'compact'; auto: boolean; before: number; after?: number }
  /** 요약하는 중 */
  | { type: 'status'; compacting: boolean }
  /** 에이전트 프로그램의 알림 (답변이 아니다, agentAcp.ts) */
  | { type: 'notice'; text: string; warn?: true; /** 고른 모델을 적용하지 못했다 (방 · 토론은 이때 답을 받지 않는다, agentReviewers.ts) */ model?: true }
  /** 뒤에서 도는 명령 수가 바뀜 */
  | { type: 'tasks'; count: number }
  /** 백그라운드 일(하위 에이전트 · 뒤에서 도는 명령 · 모니터) 하나가 시작 · 바뀜 · 끝남 (agentJobs.ts) */
  | { type: 'job'; id: string; patch: JobPatch }
  /** 쓰는 중인 글 조각 (주 에이전트, 다 쓰면 text가 온다) */
  | { type: 'delta'; text: string }
  /** 생각한 것의 요약 */
  | { type: 'think'; text: string }
  /** 주 에이전트의 메시지 하나가 끝남 (되돌리기: 다음 지시 앞에서 대화를 가를 자리) */
  | { type: 'mark'; uuid: string }

/** 지시 하나 (글과 붙인 그림). apart = 읽지 못하고 돌아와도 홀로 한 차례 (agentPrompts.ts turnOf) */
export type Turn = { prompt: string; images?: ImageIn[]; apart?: true; /** 에이전트에 넘길 때의 번호: 다시 붙은 앱이 이미 간 지시를 가린다 (명세 162) */ uuid?: UUID }

/**
 * 실행기. models = 고를 수 있는 모델 (맥의 Claude Code에게 묻는다, 모르면 없음),
 * side = 곁 질문 하나에 작은 모델이 도구 없이 답한다 (prompt에 대화 요약과 질문이 다 들어 있다),
 * usage = 계정 하나(env의 계정 폴더)의 5시간 · 주간 한도를 Claude Code에게 묻는다 (/usage, 토큰을 쓰지 않음)
 */
export type AgentRunner = ((input: RunInput) => AsyncIterable<RunEvent>) & { models?: () => Promise<ModelChoice[]>; side?: (o: OneShot) => Promise<string>; review?: (o: OneShot) => Promise<string>; usage?: (env: Record<string, string>) => Promise<Limits | undefined> }
/** 한 번 묻기: model · effort = 토론 자리의 모델 · 생각 수준 (없으면 실행기의 기본) */ export type OneShot = { env?: Record<string, string>; prompt: string; cwd: string; model?: string; effort?: ChatEffort; onModel?: OnModel; /** 멈추면 그 실행의 프로세스도 끝낸다 (12/29) */ signal?: AbortSignal }
/** 실행 프로그램이 그 답에 쓴 모델을 알린다 (12/26). 고른 값을 되돌려 보내지 않는다: 프로그램이 알리지 않으면 부르지 않는다 */
export type OnModel = (used: { model: string; effort?: string }) => void
