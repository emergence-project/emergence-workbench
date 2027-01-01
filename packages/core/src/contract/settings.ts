/**
 * 화면 설정 API의 계약 (앱 설정 config.yaml의 ui:, 서버 routes/settings.ts · 화면 api/settings.ts).
 * 고를 수 있는 값은 @rw/core의 UI_OPTIONS 하나에서 온다.
 */
import { z } from 'zod'
import { UI_OPTIONS, type UiPatch, type UiSettings as UiSettingsType } from '../ui-settings.js'
import { GRID_MAX_H, layoutCols, LAYOUT_WIDGETS, WIDGET_AMOUNTS, WIDGET_PERIODS, WIDGET_VIEWS, type LayoutKind } from '../home-layout.js'
import { AGENT_PREF_KINDS, AGENT_ROLES, AGENT_TRUSTS, CHAT_PICK_MAX, COMPACT_PCTS, KIND_EFFORTS, FEEDBACK_HELPERS, FEEDBACK_MERGES, FEEDBACK_MINUTES, FEEDBACK_PICKS, INSTRUCTION_HOURS, INSTRUCTION_MODES, REVIEW_MODES, SCREEN_EVERY, SERVER_SYNCS, type AgentPrefKind, type AgentRole, type AgentTrust, type KindEffort, type KindRow } from '../agent-settings.js'
import { CHAT_ENVS, CONV_KINDS, type ChatEnv } from '../agent-kinds.js'
import { RESTART_EVERY, SYNC_MODES } from '../sync-settings.js'
import { AgentId } from './agentChatsItems.js'
import { MY_GUIDE_IDS } from '../guide.js'

type Key = keyof typeof UI_OPTIONS
const choice = <K extends Key>(k: K) =>
  z.custom<(typeof UI_OPTIONS)[K][number]>((v) => (UI_OPTIONS[k] as readonly unknown[]).includes(v), { message: `Expected one of ${UI_OPTIONS[k].join(', ')}` })

/** 위젯 하나의 자리 (home-layout.ts): 그 화면 종류가 아는 id, 격자 안의 칸 · 줄, 고르기 값 */
const widgetPlace = <K extends LayoutKind>(kind: K) => z.object({
  id: z.enum(LAYOUT_WIDGETS[kind]),
  x: z.number().int().min(0).max(layoutCols(kind) - 1),
  y: z.number().int().min(0),
  w: z.number().int().min(1).max(layoutCols(kind)),
  h: z.number().int().min(1).max(GRID_MAX_H),
  period: z.enum(WIDGET_PERIODS).optional(),
  amount: z.union([z.literal('fit'), z.literal(WIDGET_AMOUNTS.filter((a) => a !== 'fit'))]).optional(),
  view: z.enum(WIDGET_VIEWS).optional(),
}).strict().refine((p) => p.x + p.w <= layoutCols(kind), { message: `x + w must be at most ${layoutCols(kind)}` })
const widgetList = <K extends LayoutKind>(kind: K) => z.array(widgetPlace(kind)).refine((list) => new Set(list.map((p) => p.id)).size === list.length, { message: 'Widget ids must be unique' })
/** 첫 화면 배치: 화면 종류마다 위젯 목록 (없는 종류는 기본 배치) */
export const ScreenLayouts = z.object({
  project: widgetList('project').optional(),
  projectWide: widgetList('projectWide').optional(),
  knowledge: widgetList('knowledge').optional(),
  papers: widgetList('papers').optional(),
  figures: widgetList('figures').optional(),
  home: widgetList('home').optional(),
}).strict()

export const UiSettings = z.object({
  language: choice('language'),
  theme: choice('theme'),
  fontSize: choice('fontSize'),
  density: choice('density'),
  accent: choice('accent'),
  highlightColor: choice('highlightColor'),
  editorFont: choice('editorFont'),
  editorSize: choice('editorSize'),
  editorLineHeight: choice('editorLineHeight'),
  partRadius: choice('partRadius'),
  partHeight: choice('partHeight'),
  partOn: choice('partOn'),
  linkWeight: choice('linkWeight'),
  linkUnderline: choice('linkUnderline'),
  makeReport: choice('makeReport'),
  makeTable: choice('makeTable'),
  makeFigure: choice('makeFigure'),
  makeSlides: choice('makeSlides'),
  layouts: ScreenLayouts.optional(),
  /** 배치를 저장할 때 알던 위젯 (12/8) */
  layoutKnown: z.object({ project: z.array(z.string()).optional(), projectWide: z.array(z.string()).optional(), knowledge: z.array(z.string()).optional(), papers: z.array(z.string()).optional(), figures: z.array(z.string()).optional(), home: z.array(z.string()).optional() }).strict().optional(),
}).strict() satisfies z.ZodType<UiSettingsType>

/** GET · PUT /settings */
export const SettingsView = z.object({ ui: UiSettings }).strict()

/** GET /settings/made-note: 앱 밖의 에이전트 입구가 도구 설명에 넣을, 에이전트가 만드는 형식의 문장 (명세 163, 서버 madeNote.ts) */
export const MadeNoteView = z.object({ note: z.string() }).strict()
export type MadeNoteView = z.infer<typeof MadeNoteView>

// ---------- 요청 ----------
/** 바꿀 것만 보낸다. 고를 수 없는 값과 모르는 칸은 서버(normalizeUi)가 무시한다 (예전 설정·다른 버전의 화면과 부딪히지 않게). 배치는 고친 종류만 layoutPatch로 (12/7) */
export const SettingsBody = z.object({ ui: z.custom<UiPatch>((v) => !!v && typeof v === 'object' && !Array.isArray(v), { message: 'Expected an object' }) })

/** GET · PUT /settings/agents (설정 › 에이전트) */
const AgentPref = z.object({ trust: z.enum(AGENT_TRUSTS), auto: z.object({ read: z.boolean(), run: z.boolean(), web: z.boolean() }).strict().optional(), role: z.enum(AGENT_ROLES) }).strict()
/** 대화 종류 한 줄의 시작 권한 · 모델 · 노력 (12/1). 없는 칸은 기본 줄을 따른다 */
const KindPref = z.object({ trust: z.enum(AGENT_TRUSTS).optional(), model: z.string().optional(), effort: z.enum(KIND_EFFORTS).optional() }).strict()
const KindPrefs = z.object({ base: KindPref.extend({ trust: z.enum(AGENT_TRUSTS) }), central: KindPref, project: KindPref, sub: KindPref, feedback: KindPref, screen: KindPref, app: KindPref, record: KindPref }).strict()
/**
 * 대화 종류마다 OS 격리 (보기만, 12/1): on = 격리 안에서 돎, off = 밖에서 돎(앱 고치기 · 중앙 · 피드백), follow = 맡은 일을 따름(하위 대화).
 * ready = 이 컴퓨터가 격리를 띄울 수 있나, why = 못 띄우는 까닭. Claude 대화만이다 (Codex · Gemini는 판정만)
 */
export const Isolation = z.object({ ready: z.boolean(), /** 격리를 띄우는 프로그램은 있으나 실제로 막는지 시험하지 않은 운영체제(리눅스): 시작 권한은 격리가 없는 것으로 본다 */ unproven: z.literal(true).optional(), why: z.string().optional(), kinds: z.record(z.enum(CONV_KINDS), z.enum(['on', 'off', 'follow'])) }).strict()
const CompactPct = z.custom<number>((v) => COMPACT_PCTS.some((p) => p === v), { message: 'Expected a compact percent' })
/** 자동 압축 기준 (12/2): 모델 창 전체의 %, 중앙 대화 · 그 밖의 대화. 옛 토큰 창 한 값 compact는 읽을 때 두 칸으로 옮겨져 응답에는 없다 */
const Limits = z.object({ chats: z.number().int().min(1).max(CHAT_PICK_MAX).optional(), compactCentralPct: CompactPct.optional(), compactOtherPct: CompactPct.optional() }).strict()
export const AgentSettings = z.object({
  instructions: z.enum(INSTRUCTION_MODES),
  /** 질문을 언제 하나 (10/29, 지시와 따로) */
  questions: z.enum(INSTRUCTION_MODES),
  at: z.custom<string>((v) => INSTRUCTION_HOURS.includes(v as string), { message: 'Expected HH:00' }),
  /** 앱 피드백 맡기기 (2단계 다): 언제 맡기나 · 언제 합치나 · 한 차례 한도(분) */
  feedback: z.enum(FEEDBACK_PICKS),
  merge: z.enum(FEEDBACK_MERGES),
  minutes: z.custom<number>((v) => (FEEDBACK_MINUTES as readonly unknown[]).includes(v), { message: 'Expected 10, 20, 30 or 60' }),
  /** 에이전트 제안의 검수를 저절로 여는 반복주기(시간, 0 = 끔)와, 열지 않는 수면시간 (12/28) */
  screenEvery: z.custom<number>((v) => SCREEN_EVERY.some((n) => n === v), { message: 'Expected 0, 2, 3, 4, 6, 8, 12 or 24' }),
  sleepFrom: z.custom<string>((v) => INSTRUCTION_HOURS.some((h) => h === v), { message: 'Expected HH:00' }),
  sleepTo: z.custom<string>((v) => INSTRUCTION_HOURS.some((h) => h === v), { message: 'Expected HH:00' }),
  /** 피드백 돕기 (11/23): 서버가 넘칠 때 이 맥이 한 번에 맡는 수, 0 = 끔. 이 맥의 값 (서버로 보내지 않는다) */
  helper: z.custom<number>((v) => (FEEDBACK_HELPERS as readonly unknown[]).includes(v), { message: 'Expected 0 to 3' }),
  /** 에이전트마다 새 대화의 시작 권한 · 자동 허용 · 하는 일 (11/9) */
  per: z.record(z.enum(AGENT_PREF_KINDS), AgentPref),
  /** 저절로 검토 (11/9) */
  review: z.enum(REVIEW_MODES),
  /** 자동 검토의 검토자 (명세 168). 없으면 per의 role을 따른다 */
  reviewBy: z.array(AgentId).optional(),
  /** 새 대화의 시작 권한 · 모델 · 노력. 모델 · 노력은 기본 줄만 쓰고, 다른 줄은 옛 값이다 (agent-settings.ts kindStart). 서버와 맞춘 맥은 서버의 값 */
  kinds: KindPrefs,
  /** 「묻지 않게 바꾸기」를 누른 환경 (명세 138 PR 3, agent-settings.ts kindStart). 서버와 맞춘 맥은 서버의 값 */
  free: z.array(z.enum(CHAT_ENVS)).optional(),
  /** 새 설치에서 시작 권한을 정하지 않은 동안: 격리되면 자동, 아니면 묻기 (12/26, kindStart). 서버와 맞춘 맥은 서버의 값 */
  start: z.literal('isolation').optional(),
  /** 에이전트가 먼저 제안하기를 켠 프로젝트 (명세 164). 서버와 맞춘 맥은 서버의 값 */
  proposals: z.array(z.string()).optional(),
  /** 하나로 합친 설정의 안내를 보았다 (명세 138). 이 컴퓨터의 값 */
  nextActions: z.boolean().optional(),
  mergeSeen: z.literal(true).optional(),
  /** 앱이 정하는 값 (12/2): 동시 실행 수 · 자동 압축 기준(모델 창의 %, 중앙 · 그 밖). 없는 칸은 앱이 정함. 서버와 맞춘 맥은 서버의 값 */
  limits: Limits.optional(),
  /** 앱이 정한 동시 실행 수 (보기만, 대화가 도는 컴퓨터가 크기로 계산함, 서버 appMemory.ts chatCap) */
  chatCap: z.number().int().positive().optional(),
  /** 대화 종류마다 격리 (보기만, 대화가 도는 컴퓨터가 계산함) */
  isolation: Isolation.optional(),
  /** 서버와 맞추나 (12/1): on이면 per · review · kinds도 서버의 값, off면 이 맥 값, 없으면 아직 묻지 않음. 이 맥의 값 */
  sync: z.enum(SERVER_SYNCS).optional(),
  /** 새 대화의 기본 에이전트 (12/12, 명세 85). 이 컴퓨터의 값 */
  agent: AgentId.optional(),
  /** 개발 기간 보고 규칙을 끈 때만 'off' (12/12, 설정 › 관리자 · 개발자). 이 컴퓨터의 값 */
  devReport: z.literal('off').optional(),
  /** 에이전트가 터미널 출력을 읽는 것(terminal_read)을 끈 환경 (명세 138, 설정 › 에이전트 › 환경 › 도구). 이 컴퓨터의 값 */
  terminalOff: z.array(z.enum(CHAT_ENVS)).optional(),
  /** 앞 버전이 읽는 값: 한 환경에서라도 껐으면 'off' */
  terminalRead: z.literal('off').optional(),
  /**
   * 서버로 정한 컴퓨터가 따로 있으면 (11/20): 피드백 맡기기 · 합치기 · 한도는 그 서버의 값. error = 서버의 값을 읽지 못함 (그때 그 칸은 이 맥의 값이고 바꿀 수 없다).
   * failed = 읽지 못한 까닭 (12/28, error와 함께만): unreachable은 서버의 앱에 닿지 못함, answered는 닿았지만 오류로 답함. 옛 버전은 보내지 않는다
   * theirs = 서버의 시작 권한 · 자동 허용 · 하는 일 · 자동 검토 (12/1): 서버에서 도는 새 대화가 쓰는 값, 맞추지 않았을 때 다른지 보이는 데 쓴다
   */
  place: z.object({ server: z.string(), error: z.string().optional(), failed: z.enum(['unreachable', 'answered']).optional(), theirs: z.object({ per: z.record(z.enum(AGENT_PREF_KINDS), AgentPref), review: z.enum(REVIEW_MODES), reviewBy: z.array(AgentId).optional(), kinds: KindPrefs.optional(), free: z.array(z.enum(CHAT_ENVS)).optional(), start: z.literal('isolation').optional(), limits: Limits.optional(), proposals: z.array(z.string()).optional() }).strict().optional(), /** 이 컴퓨터의 격리 (「이 맥」에서 도는 대화용. isolation은 서버의 것) */ here: Isolation.optional() }).strict().optional(),
  /** 저장의 결과로만 (12/1): 이번 변경으로 시작 권한이 좁아지는 열린 대화 수 (쉬는 대화는 바로, 도는 대화는 다음 차례부터, 서버 agentTrustNarrow.ts). 0이면 없음 */
  narrowed: z.number().int().positive().optional(),
}).strict()
/** 바꿀 것만 보낸다. 고를 수 없는 값은 서버(normalizeAgentSettings)가 무시한다 */
/** per는 바꾼 에이전트 · 칸만, auto: null은 권한 이름의 기본값으로 (normalizePrefs) */
type AgentPrefPatch = { trust?: AgentTrust; auto?: { read: boolean; run: boolean; web: boolean } | null; role?: AgentRole }
/** kinds는 바꾼 줄 · 칸만, null은 그 칸을 지워 기본 줄을 따름 (normalizeKinds) */
type KindPatch = { trust?: AgentTrust | null; model?: string | null; effort?: KindEffort | null }
/** limits는 바꾼 칸만, null은 지워 앱이 정함. compact는 옛 버전의 토큰 창 한 값(두 칸 모두의 %로 옮겨짐) */
type LimitsPatch = { chats?: number | null; compactCentralPct?: number | null; compactOtherPct?: number | null; compact?: number | null }
/** devReport: 'on'은 적힌 'off'를 지워 다시 켠다 (12/12). free는 환경마다 켬 · 끔 (normalizeFree). terminalOff도 환경마다이고, terminalRead는 앞 버전 화면이 보내는 스위치 하나다 (normalizeTerminal) */
export const AgentSettingsBody = z.custom<Partial<Omit<z.infer<typeof AgentSettings>, 'per' | 'place' | 'kinds' | 'free' | 'isolation' | 'limits' | 'chatCap' | 'devReport' | 'terminalRead' | 'terminalOff' | 'start' | 'mergeSeen' | 'reviewBy' | 'proposals'>> & { reviewBy?: z.infer<typeof AgentId>[] | null; per?: Partial<Record<AgentPrefKind, AgentPrefPatch>>; kinds?: Partial<Record<KindRow, KindPatch>>; free?: Partial<Record<ChatEnv, boolean>>; limits?: LimitsPatch; devReport?: 'on' | 'off'; terminalRead?: 'on' | 'off'; terminalOff?: Partial<Record<ChatEnv, boolean>>; start?: 'isolation' | null; mergeSeen?: boolean; proposals?: string[] | Record<string, boolean> }>((v) => !!v && typeof v === 'object' && !Array.isArray(v), { message: 'Expected an object' })

/** GET · PUT /settings/sync (설정 › 동기화, 10/19). 지금 쓰는 값(저장 안 한 칸은 앱을 켤 때 정한 값)과, 이 앱에서 그 일을 하는지 */
const SyncChoice = z.object({ mode: z.enum(SYNC_MODES), every: z.number().int().positive() }).strict()
export const SyncSettingsView = z.object({
  publish: SyncChoice, pull: SyncChoice, update: SyncChoice,
  /** 일하는 중에 새 버전으로 다시 켜는 간격 (초, 0 = 준비되면 바로, idle = 쉴 때만. 명세 162) */
  restart: z.literal(RESTART_EVERY),
  /** 개발용 예제 모드 · 개인 저장소 없음 · 앱 사본이 아님 등으로 그 일을 하지 않으면 false */
  available: z.object({ publish: z.boolean(), pull: z.boolean(), update: z.boolean() }).strict(),
  /** 앱이 다시 켜져도 에이전트 이어 가기 (명세 162, agentKeeper.ts). no = 이 앱에서 쓸 수 없는 까닭: 윈도우 · 예제 모드 · 서비스로 돌지 않음 · 설정 폴더의 경로가 너무 긺 */
  keeper: z.object({ on: z.boolean(), no: z.enum(['windows', 'sample', 'dev', 'path']).optional() }).strict(),
}).strict()
/** 바꿀 칸만 보낸다. 고를 수 없는 값은 서버(normalizeSyncSettings)가 무시한다 */
export const SyncSettingsBody = z.custom<Partial<Record<'publish' | 'pull' | 'update', { mode?: string; every?: number }>> & { restart?: number | string; keeper?: boolean }>((v) => !!v && typeof v === 'object' && !Array.isArray(v), { message: 'Expected an object' })
export type SyncSettingsView = z.infer<typeof SyncSettingsView>
export type SyncSettingsBody = z.input<typeof SyncSettingsBody>
export type AgentSettings = z.infer<typeof AgentSettings>
export type Isolation = z.infer<typeof Isolation>
export type AgentSettingsBody = z.input<typeof AgentSettingsBody>
export type SettingsView = z.infer<typeof SettingsView>
export type SettingsBody = z.input<typeof SettingsBody>

// ---------- 설정 › 에이전트 › 공통 규칙 (서버 routes/commonRules.ts, 2026-10-18 사용자 승인 시안) ----------

/** GET · PUT /settings/common-rules: 연구 공통 규칙 파일 하나 (개인 저장소 사본의 rules/research.md) */
export const CommonRulesView = z.object({
  /** 화면에 보일 자리 (홈은 ~) */
  file: z.string(),
  exists: z.boolean(),
  /** 머리말의 status (accepted · in-review · draft …). 없으면 null */
  status: z.string().nullable(),
  /** 머리말의 updated */
  updated: z.string().nullable(),
  /** 번호 붙은 규칙 줄 수 */
  count: z.number(),
  /** 절 제목 (## …) */
  sections: z.array(z.string()),
  /** 입력란에 둘 글: 머리말을 뗀 본문 */
  body: z.string(),
  /** 파일 전체의 hash (고칠 때 baseHash) */
  hash: z.string(),
  /** 고친 것이 아직 GitHub에 없다 (올리지 못함) */
  unpublished: z.boolean(),
}).strict()
export const CommonRulesBody = z.object({ body: z.string().max(200_000), baseHash: z.string() }).strict()
/** PUT의 답: 저장한 뒤의 모습과 올리기 결과 (올리지 않는 모드면 published: null) */
export const CommonRulesSaved = z.object({
  view: CommonRulesView,
  published: z.object({ pushed: z.boolean(), message: z.string() }).strict().nullable(),
}).strict()

export type CommonRulesView = z.infer<typeof CommonRulesView>
export type CommonRulesBody = z.infer<typeof CommonRulesBody>
export type CommonRulesSaved = z.infer<typeof CommonRulesSaved>

// ---------- 앱에 든 지침을 내 글로 (명세 157, 서버 routes/myGuides.ts) ----------
/** use = 사용자가 고른 글, using = 지금 대화가 받는 글. problem = 내 글을 골랐지만 비었거나 읽지 못해 앱의 글을 보내는 까닭. changed = 내 글을 고친 뒤 앱의 원래 글이 바뀜 */
export const MyGuideState = z.object({ use: z.enum(['mine', 'app']), using: z.enum(['mine', 'app']), problem: z.enum(['empty', 'unreadable']).nullable(), changed: z.boolean() }).strict()
export const MyGuideView = z.object({
  id: z.enum(MY_GUIDE_IDS),
  /** 정본의 자리 (앱 저장소 기준) */
  source: z.string(),
  /** 앱의 글과 그 hash (저장할 때 appHash) */
  app: z.string(),
  appHash: z.string(),
  /** 내 글. 아직 바꾸지 않았으면 null */
  mine: MyGuideState.extend({ body: z.string(), updated: z.string().nullable(), unpublished: z.boolean() }).strict().nullable(),
  /** 내 글 파일의 자리(홈은 ~)와 hash (고칠 때 baseHash). 파일이 없어도 있다 */
  file: z.string(),
  hash: z.string(),
}).strict()
/** GET /settings/my-guides */
export const MyGuides = z.object({ guides: z.array(MyGuideView) }).strict()
/** PUT /settings/my-guides/:id: 내 글로 저장한다. appHash = 고칠 때 본 앱의 글 */
export const MyGuideBody = z.object({ body: z.string().max(200_000), baseHash: z.string(), appHash: z.string().regex(/^[0-9a-f]{16}$/) }).strict()
/** POST /settings/my-guides/:id/use: 앱의 글로 되돌리거나 내 글을 다시 고른다. 내 글의 파일은 남는다. appHash = 사용자가 본 앱의 글: 바뀌었다는 띠를 닫으면 적는다 */
export const MyGuideUseBody = z.object({ use: z.enum(['mine', 'app']), baseHash: z.string(), appHash: z.string().regex(/^[0-9a-f]{16}$/).optional() }).strict()
export const MyGuideSaved = z.object({ guide: MyGuideView, published: z.object({ pushed: z.boolean(), message: z.string() }).strict().nullable() }).strict()

export type MyGuideState = z.infer<typeof MyGuideState>
export type MyGuideView = z.infer<typeof MyGuideView>
export type MyGuides = z.infer<typeof MyGuides>
export type MyGuideSaved = z.infer<typeof MyGuideSaved>

/**
 * GET /settings/ai-key · PUT /settings/ai-key(키 넣기) · DELETE /settings/ai-key/:provider(키 지우기): 앱이 직접 묻는 AI의 키 (설정 › 에이전트 › 계정, 서버 aiKey.ts).
 * PUT /settings/ai-key/use: 질문에 답할 AI 고르기 (설정 › 에이전트). null이면 이 컴퓨터의 claude 명령.
 * 키는 받기만 하고 돌려주지 않는다: 고른 AI와 쓰는 모델, 넣어 둔 키마다 끝 네 자만.
 */
export const AI_PROVIDERS = ['claude', 'gemini', 'chatgpt'] as const
export const KEY_PROVIDERS = ['claude', 'gemini'] as const
export const AiKeyView = z.object({
  key: z.object({ provider: z.enum(AI_PROVIDERS), model: z.string(), hint: z.string() }).strict().nullable(),
  saved: z.object({ claude: z.string().nullable(), gemini: z.string().nullable() }).strict(),
}).strict()
/** 키 넣기 (ChatGPT는 키 없이 Codex 로그인: 설정 › 에이전트 › 계정의 Codex 「이 컴퓨터」 줄) */
export const AiKeyBody = z.object({ provider: z.enum(KEY_PROVIDERS), key: z.string().trim().min(8).max(400) }).strict()
export const AiUseBody = z.object({ provider: z.enum(AI_PROVIDERS).nullable() }).strict()
/**
 * GET /settings/codex · POST /settings/codex/install · POST /settings/codex/login: ChatGPT로 답하게 하는 Codex (서버 codexCli.ts).
 * 받기 · 로그인은 오래 걸려 바로 돌려주고, 화면이 busy가 빌 때까지 GET으로 본다.
 */
export const CodexStatus = z.object({
  installed: z.boolean(), version: z.string().nullable(), login: z.boolean(),
  busy: z.object({ step: z.enum(['install', 'login']), received: z.number(), total: z.number() }).strict().nullable(),
  error: z.string().nullable(),
}).strict()
export type CodexStatus = z.infer<typeof CodexStatus>
export type AiKeyView = z.infer<typeof AiKeyView>
export type AiKeyBody = z.infer<typeof AiKeyBody>
export type AiUseBody = z.infer<typeof AiUseBody>
