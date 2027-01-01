/**
 * 에이전트 설정 (설정 › 에이전트). 앱 설정 파일(config.yaml)의 `agents:`에 저장한다.
 * instructions: 기록의 지시를 누가 언제 하는지 (10/16 사용자 결정 "설정에서 조절할 수 있게 하자").
 * questions: 기록의 질문을 누가 언제 하는지 (10/28 23:07 피드백 "질문 따로 지시 따로"). 값은 instructions와 같은 셋이고, 저장된 값이 없으면 instructions를 이어받는다.
 *   manual  = 맥의 Claude가 하지 않는다. 에이전트 세션이 MCP record_list로 집어 간다 (10/15까지의 동작)
 *   instant = 지시를 남기면 맥의 Claude가 바로 한다
 *   daily   = 하루 한 번 at 시각에 대기 중인 지시를 모아 한다
 * 맥의 Claude는 한 번에 하나씩 차례로 돈다 (여러 개가 함께 떠 메모리를 다 쓰지 않게).
 */
import { CHAT_ENVS, CONV_KINDS, envOf, KIND_RIDS, type ChatEnv, type ConvKind } from './agent-kinds.js'
import { presetAuto, type ChatAutoValues } from './chat-auto.js'

export const INSTRUCTION_MODES = ['manual', 'instant', 'daily'] as const
export type InstructionMode = (typeof INSTRUCTION_MODES)[number]

/** 하루 한 번 할 때 고를 수 있는 시각 (정시) */
export const INSTRUCTION_HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)

/**
 * 앱 피드백을 이 맥의 앱 고치기 대화가 맡는 방법 (2단계 다, 10/21 "앱 안 대화 + CI가 시험").
 * feedback: off = 맡기지 않음(버튼도 없음) · manual = 피드백 화면의 「에이전트에게 맡기기」로만 · instant = 에이전트 차례가 생기면 앱이 바로 맡김 (한 번에 하나)
 * merge: green = 맡은 대화의 PR이 CI 초록이면 앱이 합침 · approved = 사용자가 그 답을 승인한 뒤에 합침 · never = 합치지 않음(사용자가 합침)
 * minutes: 한 차례 한도. 넘으면 멈춘다. CI가 빨가면 실패 기록을 대화에 다시 보내 고치게 하고, 두 번까지만.
 */
export const FEEDBACK_PICKS = ['off', 'manual', 'instant'] as const
export type FeedbackPick = (typeof FEEDBACK_PICKS)[number]
export const FEEDBACK_MERGES = ['green', 'approved', 'never'] as const
export type FeedbackMerge = (typeof FEEDBACK_MERGES)[number]
export const FEEDBACK_MINUTES = [10, 20, 30, 60] as const
/** 에이전트 제안의 검수를 앱이 저절로 여는 반복주기 (시간, 12/28 하루 검수 횟수를 대신함). 0 = 끔, 처음 값 6. 시각의 계산은 screen-schedule.ts. 서버를 정했으면 서버의 값 */
export const SCREEN_EVERY = [0, 2, 3, 4, 6, 8, 12, 24] as const
/**
 * 피드백 돕기 (11/23 피드백 "이 맥에서도 에이전트가 피드백을 처리하게", 안 A): 서버가 아닌 맥이 서버의 자리가 찼을 때 넘치는 피드백을
 * 한 번에 몇 개까지 맡을지. 0 = 돕지 않음. 이 맥의 값이라 서버로 보내지 않는다 (맡길지는 서버가 정한다, deviceServer.ts의 DeviceHub)
 */
export const FEEDBACK_HELPERS = [0, 1, 2, 3] as const

/**
 * 에이전트마다 (11/9 사용자 결정 "Claude가 쓰고 Codex가 검토", 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 2절).
 * trust = 새 대화의 시작 권한(대화 안에서 바꾼 것은 그 대화에만), auto = 시작할 때 자동 허용(읽기 · 실행 · 웹 보기, 없으면 권한 이름의 기본값 presetAuto),
 * role = 하는 일: write 새 대화를 맡음 · review 검토만(새 대화의 에이전트 줄에 없음) · both. 검토는 Codex만 하고, 검토로 불리면 늘 읽기 전용
 */
export const AGENT_TRUSTS = ['read', 'ask', 'plan', 'edit', 'auto'] as const
export type AgentTrust = (typeof AGENT_TRUSTS)[number]
export const AGENT_ROLES = ['write', 'review', 'both'] as const
export type AgentRole = (typeof AGENT_ROLES)[number]
export const AGENT_PREF_KINDS = ['claude-code', 'codex', 'gemini'] as const
export type AgentPrefKind = (typeof AGENT_PREF_KINDS)[number]
/** 새 대화의 기본 에이전트가 될 수 있는 것: 앱이 기본 제공하는 것 (12/30부터 Antigravity도) */
export const DEFAULT_AGENT_KINDS = [...AGENT_PREF_KINDS, 'x-Antigravity'] as const
export type DefaultAgentKind = (typeof DEFAULT_AGENT_KINDS)[number]
export const isDefaultAgent = (v: unknown): v is DefaultAgentKind => has(DEFAULT_AGENT_KINDS, v)
export interface AgentPref { trust: AgentTrust; auto?: { read: boolean; run: boolean; web: boolean }; role: AgentRole }
/** 검토를 맡을 수 있는 에이전트: 기본 제공 셋과 사용자가 더한 것 (x-이름, 명세 168) */
export type ReviewAgent = AgentPrefKind | `x-${string}`
const isReviewAgent = (v: unknown): v is ReviewAgent => has(AGENT_PREF_KINDS, v) || (typeof v === 'string' && /^x-[A-Za-z][A-Za-z0-9]{0,23}$/.test(v))
const REVIEW_BY_MAX = 20
/**
 * 자동 검토의 검토자: 고른 목록(reviewBy, 명세 168). 고른 적이 없으면 옛 값대로 Codex · Gemini 가운데 하는 일(role)이 검토 · 둘 다인 것 (12/1).
 * 일한 에이전트는 검토를 부를 때 뺀다 (서버 agentReviewers.ts)
 */
export const reviewersOf = (s: { per?: Partial<Record<AgentPrefKind, Pick<AgentPref, 'role'>>>; reviewBy?: readonly ReviewAgent[] | undefined }): ReviewAgent[] =>
  s.reviewBy ? [...s.reviewBy] : (['codex', 'gemini'] as const).filter((a) => (s.per?.[a]?.role ?? 'both') !== 'write')
/** 저절로 검토: off = 「검토하기」를 누를 때만 · edits = 에이전트가 파일을 고친 차례가 끝날 때마다 */
export const REVIEW_MODES = ['off', 'edits'] as const
export type ReviewMode = (typeof REVIEW_MODES)[number]
/**
 * 서버를 쓰는 맥의 권한 설정을 서버와 맞추나 (12/1 사용자 결정 「다르면 맞추자고 묻고, 통일을 권함」, 시안 E8eUvtr1hE7hxxUf9vXzQz 3절):
 * on = 시작 권한 · 자동 허용 · 하는 일 · 자동 검토가 서버 값이고 여기서 고치면 서버에 적힘, off = 이 맥 값(이 맥에서 도는 대화에만), 없음 = 아직 묻지 않음
 */
export const SERVER_SYNCS = ['on', 'off'] as const
export type ServerSync = (typeof SERVER_SYNCS)[number]
/**
 * 개발 기간 보고 규칙 (12/12 사용자 결정 「관리자같은 경우에 해당 기능을 끄거나 켤 수 있게 설정에 관리자/개발자 권한 탭을 두자」):
 * 관리자 앱의 앱 안 에이전트가 .agents/rules/dev-period.md를 받나. 처음은 켬이라 끈 때만 'off'가 적힌다. 'on'을 보내면 지운다
 */
export const DEV_REPORTS = ['on', 'off'] as const
export type DevReport = (typeof DEV_REPORTS)[number]

export interface AgentSettings {
  instructions: InstructionMode
  questions: InstructionMode
  at: string
  feedback: FeedbackPick
  merge: FeedbackMerge
  minutes: number
  /** 에이전트 제안의 검수를 저절로 여는 반복주기 (SCREEN_EVERY, 시간, 0 = 끔) */
  screenEvery: number
  /** 검수를 저절로 열지 않는 수면시간의 시작과 끝 (HH:00). 끝나는 때부터 반복주기를 센다. 둘이 같으면 수면시간 없음 */
  sleepFrom: string
  sleepTo: string
  /** 피드백 돕기: 서버가 넘칠 때 이 맥이 한 번에 맡는 수 (0 = 끔) */
  helper: number
  per: Record<AgentPrefKind, AgentPref>
  review: ReviewMode
  /** 자동 검토의 검토자 (명세 168). 없으면 per의 role을 따른다 (reviewersOf). 빈 목록 = 검토자 없음 */
  reviewBy?: ReviewAgent[]
  /** 대화 종류마다 새 대화의 시작 권한 · 모델 · 노력 (12/1, agent-kinds.ts). 서버 값 (서버와 맞춘 맥은 서버에 적힘) */
  kinds: KindPrefs
  /**
   * 「묻지 않게 바꾸기」를 누른 환경 (명세 138 PR 3). 그 환경의 새 대화는 옛 시작 권한(kinds의 trust)을 따르지 않고 「자동」으로 시작한다.
   * 옛 값은 지우지 않는다: 앞 버전은 이 칸을 모르고 kinds를 그대로 읽는다. 서버 값 (서버와 맞춘 맥은 서버에 적힘)
   */
  free?: ChatEnv[]
  /**
   * 새 설치의 표식 (12/26 사용자 결정): 사용자가 시작 권한을 정하지 않은 동안, 격리되어 도는 새 대화는 「자동」, 아니면 「묻기」로 시작한다 (kindStart).
   * 처음 켤 때 한 번 적고(registryConfig.ts markFirstRun), 사용자가 시작 권한을 저장하면 지운다. 저장된 kinds · per는 「묻기」라, 이 칸을 모르는 앞 버전은 좁은 쪽으로 읽는다. 서버 값
   */
  start?: 'isolation'
  nextActions?: boolean
  /** 에이전트가 먼저 제안하기를 켠 프로젝트의 id (명세 164). 처음에는 비어 있다. 서버 값 (서버와 맞춘 맥은 서버에 적힘) */
  proposals?: string[]
  /** 하나로 합친 설정의 안내(명세 138 「옛 설정을 옮긴다」 4)를 사용자가 보았다. 이 컴퓨터의 값 (서버로 보내지 않는다) */
  mergeSeen?: true
  /** 앱이 정하는 값 (12/2, 결정 8 C): 동시 실행 수 · 자동 압축 기준. 없으면 앱이 정함. 서버 값 (서버와 맞춘 맥은 서버에 적힘) */
  limits?: AgentLimits
  /** 이 맥의 값 (서버로 보내지 않는다) */
  sync?: ServerSync
  /** 새 대화의 기본 에이전트 (12/12, 명세 85). 입력란이 이 브라우저에서 고른 에이전트가 없을 때 이것으로 시작한다. 이 컴퓨터의 값 (서버로 보내지 않는다) */
  agent?: ReviewAgent
  /** 개발 기간 보고 규칙을 끈 때만 'off' (12/12, 설정 › 관리자 · 개발자). 이 컴퓨터의 값 (서버로 보내지 않는다) */
  devReport?: 'off'
  /** 터미널 출력 읽기를 끈 환경 (명세 138). 없으면 모두 켬. 이 컴퓨터의 값 */
  terminalOff?: ChatEnv[]
  /** 앞 버전이 읽는 값 (12/14): 한 환경에서라도 껐으면 'off'. 지금은 terminalOff를 본다 */
  terminalRead?: 'off'
}

/**
 * 앱이 정하는 값 (12/2, 시안 「에이전트 설정 탭 넷」 3절, 결정 8 C 「앱이 정하는 값도 고칠 수 있게」).
 * chats = 사용자가 고른 동시 실행 수 (없으면 자동: 메모리와 CPU에 여유가 있는 만큼, 서버 appMemory.ts chatRoom).
 * compactCentralPct · compactOtherPct = 자동 압축 기준 (모델 컨텍스트 창 전체의 %): 중앙 대화 · 그 밖의 대화 (12/2 사용자 결정 「대화 종류별로 나눔, 퍼센트로」, 시안 i-pct).
 * 12/2 첫 판의 토큰 창 한 값 compact는 읽을 때 두 칸의 %로 옮긴다 (normalizeLimits)
 */
export interface AgentLimits { chats?: number; compactCentralPct?: number; compactOtherPct?: number }
/** 동시 실행 수로 고를 수 있는 가장 큰 값 (12/26 「상한 올리는 것 가능하게 하자」, 전에는 8). 실제로는 컴퓨터마다의 안전 상한까지만 돈다 (서버 appMemory.ts chatCap) */
export const CHAT_PICK_MAX = 32
/** 자동 압축 기준으로 고를 수 있는 % (모델 창 전체 기준). 지금 Claude 모델은 창이 100만이라 10% = 약 10만 토큰 */
export const COMPACT_PCTS = [10, 15, 20, 30, 40, 50] as const
/**
 * 자동 압축 기준의 처음 값: 중앙 15% (12/2 사용자 결정) · 그 밖의 대화 40% (12/27 사용자 결정, 12/2에는 30%). 잰 값이 아니라 판단이다:
 * 중앙은 일이 자주 바뀌어 일찍 줄이고, 한 가지 일을 길게 하는 대화는 앞 맥락을 오래 둔다 (12/2 전에는 모든 대화가 창 20만 = 약 16.7만에서, 11/23)
 */
export const COMPACT_DEFAULTS = { central: 15, other: 40 } as const
/** 모델의 창을 아직 모를 때(첫 차례 전) 보는 값: 지금 Claude 모델(Opus · Sonnet · Haiku · Fable 5.x)은 모두 100만 */
export const MODEL_WINDOW_GUESS = 1_000_000
/** Claude Code는 응답 몫(약 2만)과 여유(약 1.3만)를 남기고 줄인다: 12만일 때 8.7만에서 줄었다 (11/23 대화 기록). 차례 끝 줄 · 「이 대화」 막대가 재는 선은 창에서 이만큼 뺀 값 */
export const COMPACT_RESERVE = 33_000
/** Claude Code가 받는 가장 작은 자동 압축 창 (CLAUDE_CODE_AUTO_COMPACT_WINDOW는 10만부터) */
export const COMPACT_WINDOW_MIN = 100_000
/** 창 크기 → 실제로 요약하는 맥락 크기 (모델의 창이 더 작으면 그 창에서) */
export const compactAtOf = (window: number, model?: number): number => Math.min(model ?? window, window) - COMPACT_RESERVE
/** 이 대화가 쓰는 자동 압축 기준 % (설정에 없으면 처음 값) */
export const compactPctOf = (limits: AgentLimits | undefined, central: boolean): number =>
  (central ? limits?.compactCentralPct : limits?.compactOtherPct) ?? COMPACT_DEFAULTS[central ? 'central' : 'other']
/**
 * % → Claude Code에 넘길 자동 압축 창 (CLAUDE_CODE_AUTO_COMPACT_WINDOW). Claude Code는 창에서 COMPACT_RESERVE를 남기고 줄이므로 그만큼 더해,
 * 모델 창의 정확히 그 %에서 요약하게 한다. 모델 창을 넘지 않고, Claude Code가 받는 가장 작은 값(10만)보다 작지 않다.
 * CLAUDE_AUTOCOMPACT_PCT_OVERRIDE는 쓰지 않는다: 그 %는 창 전체가 아니라 (자동 압축 창 − 응답 몫)의 %이고 기본 선보다 올리지 못한다 (Claude Code 2.1.322)
 */
export const compactWindowFor = (pct: number, model = MODEL_WINDOW_GUESS): number =>
  Math.min(model, Math.max(COMPACT_WINDOW_MIN, Math.round((pct / 100) * model) + COMPACT_RESERVE))
/** 12/2 첫 판의 토큰 창 (옛 설정 limits.compact로만 읽는다) */
const OLD_COMPACT_WINDOWS = [100_000, 150_000, 200_000, 300_000, 500_000] as const
/**
 * 옛 토큰 창 W → 가장 가까운 % (요약하던 선 W − 3.3만을 100만 창의 %로, 같은 거리면 높은 쪽): 직접 고른 맥의 요약하는 자리가 거의 그대로다.
 * 10만 → 10% · 15만 → 10% · 20만 → 15% · 30만 → 30% · 50만 → 50%
 */
export function pctFromOldWindow(window: number): number {
  const want = ((window - COMPACT_RESERVE) / MODEL_WINDOW_GUESS) * 100
  let best: number = COMPACT_PCTS[0]
  for (const p of COMPACT_PCTS) if (Math.abs(p - want) <= Math.abs(best - want)) best = p
  return best
}

const pctPick = (v: unknown): number | undefined => COMPACT_PCTS.find((x) => x === v)

/**
 * 바꾸기 몸 · 저장된 값의 limits: 칸이 null이면 지워 앱이 정하게, 없으면 지금 값을 둔다.
 * 옛 한 값 compact(토큰 창, 12/2 첫 판이나 옛 버전의 맥 · 서버가 보낸 것)는 두 칸 모두의 %로 옮긴다 (pctFromOldWindow): 사용자가 직접 고른 자리를 두 줄 모두 거의 그대로 둔다.
 * 고르지 않았으면 compact가 없으므로 지금 처음 값(COMPACT_DEFAULTS)이 된다
 */
function normalizeLimits(raw: unknown, base: AgentLimits | undefined): AgentLimits | undefined {
  const src: { chats?: unknown; compact?: unknown; compactCentralPct?: unknown; compactOtherPct?: unknown } = raw && typeof raw === 'object' ? raw : {}
  const out: AgentLimits = { ...base }
  if (src.chats === null) delete out.chats
  else if (typeof src.chats === 'number' && Number.isInteger(src.chats) && src.chats >= 1 && src.chats <= CHAT_PICK_MAX) out.chats = src.chats
  if (src.compact === null) { delete out.compactCentralPct; delete out.compactOtherPct }
  else { const w = OLD_COMPACT_WINDOWS.find((x) => x === src.compact); if (w) out.compactCentralPct = out.compactOtherPct = pctFromOldWindow(w) }
  for (const k of ['compactCentralPct', 'compactOtherPct'] as const) {
    if (src[k] === null) delete out[k]
    else { const p = pctPick(src[k]); if (p) out[k] = p }
  }
  return Object.keys(out).length ? out : undefined
}

/**
 * Claude는 자동(11/30 사용자 "스레드 기본 처리 권한은 자동으로", 그 전에는 편집 자동 수락), Codex · Gemini는 수동 (계획은 Claude만). 자동 허용은 권한 이름의 기본값. 설정 › 에이전트에서 저장한 값은 그대로 둔다.
 * 새 설치(12/13부터)의 Claude는 「묻기」다: agentSettingsAtInstall
 */
export const DEFAULT_AGENT_PREFS: Record<AgentPrefKind, AgentPref> = {
  'claude-code': { trust: 'auto', role: 'write' },
  codex: { trust: 'ask', role: 'both' },
  gemini: { trust: 'ask', role: 'both' },
}

export const DEFAULT_AGENT_SETTINGS: AgentSettings = { instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'manual', merge: 'green', minutes: 30, screenEvery: 6, sleepFrom: '00:00', sleepTo: '11:00', helper: 0, per: DEFAULT_AGENT_PREFS, review: 'off', kinds: defaultKinds(DEFAULT_AGENT_PREFS['claude-code'].trust) }

/** 저장된 값이나 요청 값을 믿지 않고, 고를 수 있는 값만 남긴다 */
export function normalizeAgentSettings(raw: unknown, current?: AgentSettings): AgentSettings {
  const base = current ?? DEFAULT_AGENT_SETTINGS
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const mode = (v: unknown): v is InstructionMode => (INSTRUCTION_MODES as readonly unknown[]).includes(v)
  const instructions = mode(src.instructions) ? src.instructions : base.instructions
  return {
    instructions,
    // 10/29 전 설정 파일에는 questions가 없다: 읽을 때(current 없음)는 instructions를 이어받고, 바꿀 때는 지금 값을 둔다
    questions: mode(src.questions) ? src.questions : current ? current.questions : instructions,
    at: INSTRUCTION_HOURS.includes(src.at as string) ? src.at as string : base.at,
    feedback: (FEEDBACK_PICKS as readonly unknown[]).includes(src.feedback) ? src.feedback as FeedbackPick : base.feedback,
    merge: (FEEDBACK_MERGES as readonly unknown[]).includes(src.merge) ? src.merge as FeedbackMerge : base.merge,
    minutes: (FEEDBACK_MINUTES as readonly unknown[]).includes(src.minutes) ? src.minutes as number : base.minutes,
    // 12/28 전의 하루 검수 횟수(screens)는 끔(0)만 이어받는다. 나머지 횟수는 처음 주기로 읽는다
    screenEvery: SCREEN_EVERY.find((n) => n === src.screenEvery) ?? (src.screens === 0 ? 0 : base.screenEvery),
    sleepFrom: INSTRUCTION_HOURS.find((h) => h === src.sleepFrom) ?? base.sleepFrom,
    sleepTo: INSTRUCTION_HOURS.find((h) => h === src.sleepTo) ?? base.sleepTo,
    helper: FEEDBACK_HELPERS.find((h) => h === src.helper) ?? base.helper ?? 0,
    per: normalizePrefs(src.per, base.per),
    review: has(REVIEW_MODES, src.review) ? src.review : base.review,
    ...((v) => v && { reviewBy: v })(src.reviewBy === null ? undefined : Array.isArray(src.reviewBy) ? [...new Set(src.reviewBy.filter(isReviewAgent))].slice(0, REVIEW_BY_MAX) : base.reviewBy),
    // 대화 종류별 (12/1): 옛 설정(칸 없음)을 읽을 때는 모든 종류가 옛 Claude 시작 권한을 따른다 (넓어지는 대화가 없게)
    kinds: normalizeKinds(src.kinds, current?.kinds ?? defaultKinds(normalizePrefs(src.per, DEFAULT_AGENT_PREFS)['claude-code'].trust)),
    ...((v) => v.length > 0 && { free: v })(normalizeFree(src.free, current?.free)),
    ...((v) => v.length > 0 && { proposals: v })(normalizeProposals(src.proposals, current?.proposals)),
    ...(startMark(src, base) && { start: 'isolation' as const }),
    ...((typeof src.nextActions === 'boolean' ? src.nextActions : base.nextActions) === false && { nextActions: false }),
    ...((typeof src.mergeSeen === 'boolean' ? src.mergeSeen : base.mergeSeen) && { mergeSeen: true as const }),
    ...((v) => v && { limits: v })(normalizeLimits(src.limits, base.limits)),
    ...((v) => v && { sync: v })(has(SERVER_SYNCS, src.sync) ? src.sync : base.sync),
    ...((v) => v && { agent: v })(isReviewAgent(src.agent) ? src.agent : base.agent),
    ...((v) => v === 'off' && { devReport: v })(has(DEV_REPORTS, src.devReport) ? src.devReport : base.devReport),
    ...((v) => v.length > 0 && { terminalOff: v, terminalRead: 'off' as const })(normalizeTerminal(src, current)),
  }
}

export const has = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v)
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})

/** 새 설치의 표식: 온 값이 먼저(null은 지움), 없으면 이번에 시작 권한을 정했을 때 지우고, 아니면 지금 값 */
function startMark(src: Record<string, unknown>, base: Pick<AgentSettings, 'start'>): boolean {
  if (src.start !== undefined) return src.start === 'isolation'
  return base.start === 'isolation' && rec(rec(src.per)['claude-code']).trust === undefined && rec(rec(src.kinds).base).trust === undefined
}

/**
 * 「묻지 않게 바꾸기」를 누른 환경. 저장된 값은 목록이고, 바꾸기 몸은 환경마다 켬 · 끔이다 (예: { project: true }). 중앙은 늘 읽기만이라 받지 않는다
 */
function normalizeFree(raw: unknown, base: readonly ChatEnv[] | undefined): ChatEnv[] {
  const on = new Set<ChatEnv>(base)
  if (Array.isArray(raw)) for (const e of CHAT_ENVS) { if (raw.includes(e)) on.add(e) }
  else for (const [k, v] of Object.entries(rec(raw))) { const e = CHAT_ENVS.find((x) => x === k); if (e && v === true) on.add(e); else if (e && v === false) on.delete(e) }
  on.delete('central')
  return CHAT_ENVS.filter((e) => on.has(e))
}

/** 제안을 켠 프로젝트. 목록이면 그대로 바꾸고, 바꾸기 몸은 프로젝트마다 켬 · 끔이다 (예: { 'my-project': true }) */
function normalizeProposals(raw: unknown, base: readonly string[] | undefined): string[] {
  if (Array.isArray(raw)) return [...new Set(raw.filter((id): id is string => typeof id === 'string' && !!id))].sort()
  const on = new Set(base)
  for (const [id, v] of Object.entries(rec(raw))) { if (v === true) on.add(id); else if (v === false) on.delete(id) }
  return [...on].sort()
}
/** 이 프로젝트에서 에이전트가 먼저 제안하나 (명세 164) */
export const proposalsOn = (s: Pick<AgentSettings, 'proposals'>, rid: string): boolean => !!s.proposals?.includes(rid)

/**
 * 터미널 출력 읽기를 끈 환경 (명세 138). 바꾸기 몸은 환경마다 끔 · 켬이고 (예: { project: true }), terminalRead는 앞 버전 화면의 스위치 하나라 모든 환경에 듣는다.
 * 저장된 값을 읽을 때 옛 terminalRead: 'off'는 모든 환경의 끔이다. 읽지 못하는 값도 모두 끈다
 */
function normalizeTerminal(src: Record<string, unknown>, current: AgentSettings | undefined): ChatEnv[] {
  const raw = src.terminalOff
  if (!current) {
    if (Array.isArray(raw) && raw.length) return raw.every((e) => has(CHAT_ENVS, e)) ? CHAT_ENVS.filter((e) => raw.includes(e)) : [...CHAT_ENVS]
    return (raw === undefined || Array.isArray(raw)) && (src.terminalRead === undefined || src.terminalRead === 'on') ? [] : [...CHAT_ENVS]
  }
  const off = new Set<ChatEnv>(src.terminalRead === 'off' ? CHAT_ENVS : src.terminalRead === 'on' ? [] : current.terminalOff)
  for (const [k, v] of Object.entries(rec(raw))) if (has(CHAT_ENVS, k)) { if (v === true) off.add(k); else if (v === false) off.delete(k) }
  return CHAT_ENVS.filter((e) => off.has(e))
}
/** 이 환경의 대화가 터미널 출력을 읽나 */
export const readsTerminal = (s: Pick<AgentSettings, 'terminalOff'>, env: ChatEnv): boolean => !s.terminalOff?.includes(env)

/**
 * 새 대화의 시작 권한 · 모델 · 노력. 기본(base) 하나를 모든 대화가 쓴다 (명세 138 「에이전트 설정을 줄이는 표」).
 * 종류마다의 줄은 12/1 설정에서 고른 옛 값이다. 지우지 않고 남겨 두며, 시작 권한(trust)만 옛 값이 넓어지지 않게 하는 데 쓴다. 모델 · 노력은 안내에만 쓴다 (droppedPicks).
 * 모델 · 노력은 Claude 기준이다 (Codex · Gemini 대화에는 쓰지 않는다)
 */
export const KIND_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type KindEffort = (typeof KIND_EFFORTS)[number]
export interface KindPref { trust?: AgentTrust; model?: string; effort?: KindEffort }
export type KindRow = 'base' | ConvKind
export const KIND_ROWS: readonly KindRow[] = ['base', ...CONV_KINDS]
export type KindPrefs = Record<KindRow, KindPref> & { base: KindPref & { trust: AgentTrust } }
/** 처음 값: 기본의 시작 권한만. 피드백 검수(12/2, 에이전트 제안)는 읽기만 */
export function defaultKinds(trust: AgentTrust): KindPrefs {
  return { base: { trust }, central: {}, project: {}, sub: {}, feedback: {}, screen: { trust: 'read' }, app: {}, record: {} }
}
/** 모델 이름 (contract의 ChatModel과 같은 꼴) */
const MODEL = /^[a-z][a-z0-9._:/\-[\]]{0,79}$/i
/** 바꾼 줄 · 칸만 와도 된다 (예: { project: { trust: 'ask' } }). null = 그 칸을 지워 기본 줄을 따름 (모델을 지우면 노력도) */
function normalizeKinds(raw: unknown, base: KindPrefs): KindPrefs {
  const src = rec(raw)
  const one = (k: KindRow): KindPref => {
    const b = base[k] ?? {}, v = rec(src[k])
    const pick = <T>(key: string, ok: (x: unknown) => x is T, was: T | undefined): T | undefined => (v[key] === null ? undefined : ok(v[key]) ? v[key] : was)
    const trust = k === 'central' ? undefined : pick('trust', (x): x is AgentTrust => has(AGENT_TRUSTS, x), b.trust)
    const model = pick('model', (x): x is string => typeof x === 'string' && MODEL.test(x), b.model)
    const effort = k === 'base' || model ? pick('effort', (x): x is KindEffort => has(KIND_EFFORTS, x), b.effort) : undefined
    return { ...(trust && { trust }), ...(model && { model }), ...(effort && { effort }) }
  }
  const b = one('base')
  return { base: { ...b, trust: b.trust ?? base.base.trust }, central: one('central'), project: one('project'), sub: one('sub'), feedback: one('feedback'), screen: one('screen'), app: one('app'), record: one('record') }
}

/** 시작 권한 한 벌: 쓰기(write) · 맡기는 정도(mode) · 자동 허용(읽기 · 실행 · 웹). 권한 이름 하나가 이 셋을 정한다 */
export type StartMode = 'ask' | 'plan' | 'edit' | 'auto'
export interface StartPerm { write: 'read' | 'notes'; mode: StartMode; auto: ChatAutoValues }
/** 권한 이름의 한 벌 (「읽기만」은 write read · mode 고치기 자동 수락, 자동 허용은 presetAuto). auto = 그 권한에 맞춰 고친 자동 허용 */
export const permOf = (t: AgentTrust, auto?: ChatAutoValues): StartPerm => {
  const write = t === 'read' ? 'read' : 'notes', mode = t === 'read' ? 'edit' : t
  return { write, mode, auto: auto ?? presetAuto(write, mode) }
}
const MODE_ORDER: readonly StartMode[] = ['ask', 'plan', 'edit', 'auto']
/**
 * 두 한 벌을 축마다 좁은 쪽으로 (12/1 검토): 쓰기 read < notes, 맡기는 정도 ask < plan < edit < auto, 자동 허용은 칸마다 꺼짐 < 켜짐.
 * 한 줄 순서(읽기만 < 묻기 < …)로 견주면 「읽기만」의 읽기 자동 허용이 「묻기」의 읽기 물음보다 넓어지는 일이 생긴다
 */
export function narrowest(a: StartPerm, b: StartPerm): StartPerm {
  return {
    write: a.write === 'read' || b.write === 'read' ? 'read' : 'notes',
    mode: MODE_ORDER.indexOf(a.mode) <= MODE_ORDER.indexOf(b.mode) ? a.mode : b.mode,
    auto: { read: a.auto.read && b.auto.read, run: a.auto.run && b.auto.run, web: a.auto.web && b.auto.web },
  }
}
/** 자동 허용 칸마다 좁은 쪽 */
export const andAuto = (a: ChatAutoValues, b: ChatAutoValues): ChatAutoValues => ({ read: a.read && b.read, run: a.run && b.run, web: a.web && b.web })
/** 한 벌을 화면의 권한 이름으로 (write read면 「읽기만」) */
export const trustOfPerm = (p: Pick<StartPerm, 'write' | 'mode'>): AgentTrust => (p.write === 'read' ? 'read' : p.mode)

/**
 * 그 종류의 대화가 도는 환경 (명세 138). 하위 대화는 맡은 일의 환경이라 rid로 가른다. rid를 모르면 undefined
 */
export function kindEnv(kind: ConvKind, rid?: string): ChatEnv | undefined {
  if (kind === 'central') return 'central'
  if (kind === 'app' || kind === 'feedback' || kind === 'screen') return 'app'
  if (kind === 'project' || kind === 'record') return 'project'
  return rid === undefined ? undefined : envOf(rid)
}

/** 고친 자동 허용은 그 권한의 기본값보다 좁은 칸만 듣는다 (명세 138: 「자동 허용 기본으로」 줄을 없앰. 옛 값이 넓히지 않는다) */
const ownPerm = (p: Pick<AgentPref, 'trust' | 'auto'>): StartPerm => {
  const preset = permOf(p.trust)
  return p.auto ? { ...preset, auto: andAuto(preset.auto, p.auto) } : preset
}

/**
 * 격리가 없는 대화의 권한 (명세 138): Codex · Gemini 대화는 이보다 넓게 시작하지 않는다. 설정은 하나이고 두 에이전트의 칸에 함께 적는다.
 * 옛 설정에서 두 칸이 다르면 축마다 좁은 쪽이다
 */
export function outsideCap(per: AgentSettings['per']): StartPerm {
  return narrowest(ownPerm(per.codex ?? { trust: 'ask' }), ownPerm(per.gemini ?? { trust: 'ask' }))
}

/** 이 종류의 Claude 대화가 격리되어 도나 (설정 응답의 isolation으로). 띄울 수 없거나 모르거나 시험하지 않았으면(unproven) 아니다 */
export function kindIsolated(iso: { ready: boolean; unproven?: true | undefined; kinds: Partial<Record<ConvKind, 'on' | 'off' | 'follow'>> } | undefined, kind: ConvKind, rid?: string): boolean {
  if (!iso?.ready || iso.unproven) return false
  const v = iso.kinds[kind]
  return v === 'on' || (v === 'follow' && rid !== undefined && envOf(rid) === 'project')
}

/** 시작 권한을 정하는 설정의 칸 */
export type StartSettings = Pick<AgentSettings, 'kinds' | 'per' | 'free' | 'start'>

/**
 * 그 종류의 새 대화가 시작할 값 (설정만 보고. 직접 고른 것은 만드는 쪽이 앞세운다, apps/server/src/agentStartTrust.ts).
 * 권한 (명세 138 PR 3): 종류마다 고르던 시작 권한은 설정에서 없앴다. 새 대화는 「자동」(auto)로 시작한다.
 * 다만 옛 설정에 더 좁은 값이 있으면 그 값을 그대로 따른다(옮긴 뒤 넓어지는 대화가 없게): 그 줄 → 기본 줄의 이름.
 * 새 설치(start)에서 사용자가 정한 것이 없으면, 격리되어 도는 대화(isolated)는 「자동」, 아니거나 모르면 「묻기」다 (12/26 사용자 결정).
 * 사용자가 그 환경에서 「묻지 않게 바꾸기」를 눌렀으면(free) 옛 값을 따르지 않고 「자동」이다. rid = 하위 대화의 환경을 가를 때 (없으면 옛 값을 따른다).
 * Claude는 그 이름이 Claude 에이전트 권한과 같으면 거기서 고친 자동 허용을 쓴다. 기본값보다 좁은 칸만 듣는다.
 * Codex · Gemini는 격리가 없는 대화의 권한(outsideCap)과 축마다 좁은 쪽, 사용자가 더한 에이전트는 「묻기」와, 계획은 묻기로. 중앙 · 피드백 검수는 고정 「읽기만」.
 * auto는 권한 이름의 기본값과 다를 때만 싣는다. model · effort: Claude만, 기본 하나
 */
export function kindStart(s: StartSettings, kind: ConvKind, agent: string, rid?: string, isolated?: boolean): { trust: AgentTrust; write: 'read' | 'notes'; mode: StartMode; auto?: ChatAutoValues; model?: string; effort?: KindEffort } {
  const row = s.kinds[kind] ?? {}, base = s.kinds.base
  const env = kindEnv(kind, rid)
  const freed = kind !== 'screen' && env !== undefined && env !== 'central' && !!s.free?.includes(env)
  const claude = agent === 'claude-code'
  const unset = s.start === 'isolation' && base.trust === 'ask' && claude && isolated === true ? 'auto' : base.trust
  const name: AgentTrust = kind === 'central' ? 'read' : freed ? 'auto' : row.trust ?? unset
  const own = s.per['claude-code']
  let p = claude && own?.trust === name ? ownPerm(own) : permOf(name)
  if (!claude) {
    // 사용자가 더한 에이전트(x-이름, 12/14)는 상한을 따로 두지 않고 「묻기」에서 시작한다
    p = narrowest(p, agent.startsWith('x-') ? permOf('ask') : outsideCap(s.per))
    if (p.mode === 'plan') p = { ...p, mode: 'ask' }
  }
  const preset = presetAuto(p.write, p.mode)
  const custom = p.auto.read !== preset.read || p.auto.run !== preset.run || p.auto.web !== preset.web
  const out = { trust: trustOfPerm(p), write: p.write, mode: p.mode, ...(custom && { auto: p.auto }) }
  return claude ? { ...out, ...(base.model && { model: base.model }), ...(base.effort && { effort: base.effort }) } : out
}

/**
 * 하나로 합치면서 쓰지 않게 된 옛 값 (명세 138 「옛 설정을 옮긴다」 4: 한 번 알린다). 지금 쓰는 값과 같으면 넣지 않는다.
 * kinds = 모델 · 노력이 기본과 다르던 종류, cap = Codex와 Gemini의 옛 상한이 달랐음(좁은 쪽을 쓴다), auto = 기본값보다 넓게 고친 자동 허용이 있음
 */
export function droppedPicks(s: Pick<AgentSettings, 'kinds' | 'per'>, first: string): { kinds: { kind: ConvKind; model: string; effort: KindEffort }[]; cap: boolean; auto: boolean } {
  const base = s.kinds.base, model = base.model ?? first, effort = base.effort ?? 'medium'
  const kinds = CONV_KINDS.flatMap((kind) => {
    const row = s.kinds[kind]
    const was = { kind, model: row?.model ?? model, effort: (row?.model && row.effort) || effort }
    return was.model !== model || was.effort !== effort ? [was] : []
  })
  const same = (a: StartPerm, b: StartPerm) => a.write === b.write && a.mode === b.mode && (['read', 'run', 'web'] as const).every((k) => a.auto[k] === b.auto[k])
  const wide = (p: AgentPref | undefined) => !!p?.auto && !same(ownPerm(p), permOf(p.trust, p.auto))
  return { kinds, cap: !same(ownPerm(s.per.codex ?? { trust: 'ask' }), ownPerm(s.per.gemini ?? { trust: 'ask' })), auto: AGENT_PREF_KINDS.some((k) => wide(s.per[k])) }
}

/**
 * 대화의 입력란에서 고르는 권한 (명세 138 Q2 「셋만 남기기」): 자동(auto) · 계획 먼저(plan) · 읽기만(read).
 * 격리가 없는 대화에는 「묻기」(ask)가 함께 보인다. 격리되었는지 모르면(isolated가 true가 아님) 없는 것으로 본다. 계획은 Claude만.
 * 옛 값(편집 자동, 격리된 대화의 묻기)은 저장된 그대로 읽힌다: 지금 값(now)이 목록에 없으면 끝에 붙여 보인다. 고르지 않으면 그 값으로 돈다
 */
export const PICK_TRUSTS = ['auto', 'plan', 'read'] as const
export function trustChoices(o: { isolated?: boolean; claude: boolean; now?: AgentTrust }): AgentTrust[] {
  const list: AgentTrust[] = ['auto', ...(o.isolated === true ? [] : ['ask' as const]), ...(o.claude ? ['plan' as const] : []), 'read']
  return o.now && !list.includes(o.now) ? [...list, o.now] : list
}

/**
 * 옛 설정 때문에 「자동」보다 좁게 시작하는 종류 (명세 138 「옛 설정을 옮긴다」): 환경마다 Claude 대화의 종류와 그 시작 권한.
 * 화면이 「묻지 않게 바꾸기」를 보일 환경을 정한다. 「묻지 않게 바꾸기」를 누른 환경과 중앙(늘 읽기만)은 비어 있다
 */
export function narrowStarts(s: StartSettings, iso?: Parameters<typeof kindIsolated>[0]): Record<Exclude<ChatEnv, 'central'>, { kind: ConvKind; trust: AgentTrust }[]> {
  const of = (kinds: ConvKind[], rid: string) => kinds
    .map((kind) => ({ kind, trust: kindStart(s, kind, 'claude-code', rid, kindIsolated(iso, kind, rid)).trust }))
    .filter((x) => x.trust !== 'auto')
  return { project: of(['project', 'sub', 'record'], ''), app: of(['app', 'sub', 'feedback'], KIND_RIDS.app) }
}

/**
 * 허락 카드 아래의 한 줄이 그 대화에서 하는 일 (명세 138 PR 3 검토): 'free' = 눌러서 그 환경을 푼다, 'settings' = 풀지 않고 대화 기본 설정으로 보낸다, 없음 = 줄이 없다.
 * 줄은 이 대화의 종류가 「자동」보다 좁게 시작할 때만 보인다(같은 환경의 다른 종류만 좁으면 보이지 않는다).
 * 카드의 줄에는 어느 종류가 바뀌는지 보이지 않으므로, 그 환경에 종류마다 따로 고른 좁은 값(kinds의 그 줄 trust)이 있으면 카드에서 풀지 않는다:
 * 이 PR 전의 같은 줄도 기본 줄만 바꾸고 따로 고른 줄은 그대로 두었다. 그런 환경은 종류와 옛 값을 적어 보이는 설정 화면의 「묻지 않게 바꾸기」로 푼다
 */
export function cardFree(s: StartSettings, kind: ConvKind, rid: string, iso?: Parameters<typeof kindIsolated>[0]): 'free' | 'settings' | undefined {
  const env = kindEnv(kind, rid)
  if (env === undefined || env === 'central' || kind === 'screen') return undefined
  if (kindStart(s, kind, 'claude-code', rid, kindIsolated(iso, kind, rid)).trust === 'auto') return undefined
  return narrowStarts(s, iso)[env].some((x) => s.kinds[x.kind]?.trust !== undefined) ? 'settings' : 'free'
}

/** 바꾼 칸만 와도 된다 (예: { codex: { role: 'review' } }). 계획은 Claude만, 검토는 Codex만, Claude는 쓰기만. auto: null이면 권한 이름의 기본값으로 */
function normalizePrefs(raw: unknown, base: Record<AgentPrefKind, AgentPref>): Record<AgentPrefKind, AgentPref> {
  const src = rec(raw)
  const one = (k: AgentPrefKind): AgentPref => {
    const b = base[k] ?? DEFAULT_AGENT_PREFS[k]
    const v = rec(src[k])
    const trust = has(AGENT_TRUSTS, v.trust) && (v.trust !== 'plan' || k === 'claude-code') ? v.trust : b.trust
    const role = k === 'claude-code' ? 'write' : has(AGENT_ROLES, v.role) ? v.role : b.role
    const a = rec(v.auto)
    const auto = v.auto === null ? undefined : typeof a.read === 'boolean' && typeof a.run === 'boolean' && typeof a.web === 'boolean' ? { read: a.read, run: a.run, web: a.web } : b.auto
    return { trust, role, ...(auto && { auto }) }
  }
  return { 'claude-code': one('claude-code'), codex: one('codex'), gemini: one('gemini') }
}

/**
 * 새 설치(설정 파일의 firstRun 표식)의 처음 시작 권한. Claude 시작 권한을 저장했으면 그대로 읽는다.
 * - 12/26부터 처음 켠 설치(start 표식): 격리되어 도는 대화는 「자동」, 아니면 「묻기」 (kindStart). 저장된 값은 「묻기」라 앞 버전은 좁게 읽는다
 * - 12/13 ~ 12/25에 처음 켠 설치(표식 없음): 그때 값 그대로. 사용자가 여는 대화는 「묻기」, 앱이 여는 대화(앱 고치기 · 피드백 처리 · 중앙의 하위 대화)는 「자동」
 * - firstRun이 없는 옛 설치: 그 전 처음 값(DEFAULT_AGENT_SETTINGS, 「자동」). 이미 쓰던 맥이 업데이트로 바뀌지 않게
 */
export function agentSettingsAtInstall(raw: unknown, newInstall: boolean): AgentSettings {
  const src = rec(raw), claude = rec(rec(src.per)['claude-code'])
  if (!newInstall || claude.trust !== undefined) return normalizeAgentSettings(raw)
  const per = { ...rec(src.per), 'claude-code': { ...claude, trust: 'ask' } }
  const opened = src.start === 'isolation' ? {} : { feedback: { trust: 'auto' }, app: { trust: 'auto' }, sub: { trust: 'auto' } }
  const kinds = src.kinds && typeof src.kinds === 'object' ? src.kinds : { ...defaultKinds('ask'), ...opened }
  return normalizeAgentSettings({ ...src, per, kinds })
}
