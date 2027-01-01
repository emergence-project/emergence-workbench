/**
 * 중앙이 카드로 제안할 수 있는 설정의 목록 (명세 139). 설정마다 이름 · 자리 · 지금 값과 고를 값을 읽는 법 · 저장하는 요청을 한 곳에 적는다.
 * 카드를 여는 서버(agentSettingCard.ts)와 저장하는 화면(apps/web/src/settingCard.ts)이 같은 줄을 쓴다.
 * - 저장은 설정 화면과 같은 요청이다. 값 검사와 앱 비밀번호는 그 라우트의 것을 그대로 쓴다.
 * - 비밀 값과 로그인은 screenOnly로 적는다: 카드는 설정 화면만 연다. 이메일과 로그인 주소도 여기로 옮기지 않는다.
 * 화면 번들에 zod가 들어가지 않게 계약에서는 타입만 가져온다
 */
import { CHAT_PICK_MAX, COMPACT_DEFAULTS, COMPACT_PCTS, compactPctOf, FEEDBACK_HELPERS, FEEDBACK_MERGES, FEEDBACK_MINUTES, FEEDBACK_PICKS, INSTRUCTION_HOURS, INSTRUCTION_MODES, KIND_EFFORTS, narrowStarts, outsideCap, readsTerminal, reviewersOf, SCREEN_EVERY, trustChoices, trustOfPerm, type AgentTrust, type ReviewAgent } from './agent-settings.js'
import { CHAT_ENVS, type ChatEnv } from './agent-kinds.js'
import type { ChatAgents, ChatModels } from './contract/agentChatsItems.js'
import type { AccountKind, ClaudeAccounts } from './contract/claudeAccounts.js'
import type { MultiDevice } from './contract/devices.js'
import type { PluginRow, PluginsView } from './contract/plugins.js'
import type { AgentSettings, AgentSettingsBody, AiKeyView, CodexStatus, SettingsView, SyncSettingsBody, SyncSettingsView } from './contract/settings.js'
import { MADE_KEYS, type MadeKey } from './output-formats.js'
import { LATER_IN_PUBLIC, PLUGIN_ID } from './plugins/manifest.js'
import { AUTO_WORDS, EFFORT_WORDS, ENV_WORDS, madeWords, MERGE_WORDS, MODE_WORDS, OFF_WORDS, ON_WORDS, PICK_WORDS, TRUST_WORDS, UI_WORDS, wordOf, type SettingWords } from './setting-words.js'
import { RESTART_EVERY, SYNC_PRESETS, syncEveryLabel, type RestartEvery, type SyncKind } from './sync-settings.js'
import { UI_OPTIONS } from './ui-settings.js'

export type { SettingWords }
/** 이 브라우저에만 저장하는 알림 셋 (apps/web/src/AlertSettings.tsx) */
export interface BrowserAlerts { chats: boolean; feedback: boolean; sound: boolean }
/** 고를 수 있는 값 하나 */
export interface SettingChoice {
  value: string
  label: SettingWords
  /** 고르는 데 도움이 되는 사실 (에이전트에게) */
  note?: SettingWords
  /** 「추가 설명」 끝에 붙는 안심할 사실 */
  fine?: SettingWords
  /** 따로 밝힐 위험. 카드가 경고 아이콘과 함께 보인다 */
  warns: SettingWords[]
  /** 카드로 바꾸지 않고 설정 화면을 여는 값의 까닭: password = 앱 비밀번호가 든다 (명세 140) · setup = 켜기 전에 설치한다 */
  screen?: 'password' | 'setup'
}
/** name · effect = 읽은 응답에 적힌 이름과 설명 (확장). 없으면 목록의 것 */
export interface SettingNow { value: string; choices: SettingChoice[]; name?: SettingWords; effect?: SettingWords }
/** 지금 값을 읽는 곳. 이름마다 설정 화면이 읽는 응답 하나 (GET /api/<이름>). browser만 서버에 없고 그 브라우저가 안다 */
export interface SettingSources {
  'claude-accounts': ClaudeAccounts; 'codex-accounts': ClaudeAccounts; plugins: PluginsView
  settings: SettingsView; 'settings/agents': AgentSettings; 'settings/sync': SyncSettingsView; 'settings/ai-key': AiKeyView; 'settings/codex': CodexStatus
  'multi-device': MultiDevice; 'agent-chats/models': ChatModels; 'agent-chats/agents': ChatAgents; browser: BrowserAlerts
}
export type SettingSource = keyof SettingSources
/** url이 BROWSER_SAVE이면 요청을 보내지 않고 그 브라우저에 적는다 */
export interface SettingSave { method: 'POST' | 'PUT'; url: string; body: Record<string, unknown> }
export const BROWSER_SAVE = 'browser'
/**
 * 목록의 설정을 저장하는 길. 사용자의 화면에서 온 요청만 받는다 (서버 agentSettingCard.ts guardSettingSaves):
 * 에이전트는 카드로 제안만 한다. 목록에 새 길이 생기면 setting-list.test.ts가 여기에 적으라고 알린다
 */
export const SETTING_SAVES: readonly string[] = ['PUT /api/settings', 'PUT /api/settings/agents', 'PUT /api/settings/sync', 'PUT /api/settings/ai-key/use', 'PUT /api/multi-device', 'PUT /api/plugins/:id', 'POST /api/claude-accounts/roles', 'POST /api/codex-accounts/roles']

interface SettingBase {
  key: string
  name: SettingWords
  /** 설정 화면의 자리 (카드 맨 위 링크) */
  place: SettingWords
  page: `#/${'settings' | 'account'}${string}`
  /** 값을 바꾸면 달라지는 것. 화면만 여는 설정이면 그 까닭 */
  effect: SettingWords
}
export interface CardSetting extends SettingBase {
  /** 읽을 응답. 첫째가 값이 있는 곳이다 */
  sources: readonly [SettingSource, ...SettingSource[]]
  /**
   * 카드를 누르는 화면의 컴퓨터에 있는 값 (화면 모양 · 알림 · 그 컴퓨터의 피드백 돕기). 중앙이 다른 컴퓨터에서 돌면 지금 값을 모른다.
   * 없으면 중앙이 도는 컴퓨터의 값이다
   */
  mine?: true
  /** 관리자 앱에서만 보이는 설정 (서버 adminApp.ts) */
  admin?: true
  /** 읽은 것에 그 응답이나 그 줄(확장)이 없으면 undefined */
  read(got: Partial<SettingSources>): SettingNow | undefined
  save(value: string): SettingSave
}
export interface ScreenSetting extends SettingBase { screenOnly: true }
export type AppSetting = CardSetting | ScreenSetting

/** 중앙이 「기본을 따름」을 고른 값 (contract/claudeAccounts.ts KIND_ACCOUNT, 시험이 같은지 본다) */
export const FOLLOW_DEFAULT = 'kind'
/** 고르지 않았을 때의 Claude 모델 (contract/agentChatsItems.ts CLAUDE_START_MODEL, 시험이 같은지 본다) */
export const START_MODEL = 'opus'

const same = (s: string): SettingWords => ({ ko: s, en: s })

function accountChoice(a: ClaudeAccounts['accounts'][number]): SettingChoice {
  const used = [a.limits?.five && { ko: `5시간 ${Math.round(a.limits.five.used)}%`, en: `5 hours ${Math.round(a.limits.five.used)}%` }, a.limits?.week && { ko: `이번 주 ${Math.round(a.limits.week.used)}%`, en: `this week ${Math.round(a.limits.week.used)}%` }].filter((x) => x !== undefined)
  const warns: SettingWords[] = []
  if (a.cost) warns.push({ ko: `돈이 들 수 있습니다: ${a.cost}`, en: `This may cost money: ${a.cost}` })
  if (!a.login) warns.push({ ko: '이 계정은 로그인되어 있지 않습니다. 로그인하기 전에는 대화가 돌지 않습니다.', en: 'This account is not signed in. Conversations cannot run on it until you sign in.' })
  return {
    value: a.id, label: same(a.plan ? `${a.name} · ${a.plan}` : a.name), warns,
    ...(used.length > 0 && { note: { ko: `쓴 한도: ${used.map((x) => x.ko).join(' · ')}`, en: `limits used: ${used.map((x) => x.en).join(' · ')}` } }),
    ...(a.cost ? { screen: 'password' as const } : a.login && { fine: { ko: '추가 요금은 없습니다.', en: 'There is no extra charge.' } }),
  }
}

const AGENT_DEFAULTS = { place: { ko: '설정 › 에이전트 › 대화 기본 설정', en: 'Settings › Agents › Conversation defaults' }, page: '#/settings/agents/conversation' } as const
const AGENT_ACCOUNTS = { place: { ko: '설정 › 에이전트 › 에이전트 계정', en: 'Settings › Agents › Agent accounts' }, page: '#/settings/agents/accounts' } as const

const baseAccount = (kind: AccountKind, name: string, effect: SettingWords): CardSetting => ({
  key: `${kind}-default-account`, name: { ko: `${name} 기본 계정`, en: `${name} default account` }, ...AGENT_DEFAULTS, effect,
  sources: [`${kind}-accounts`],
  read: (got) => { const s = got[`${kind}-accounts`]; return s && { value: s.base, choices: s.accounts.map(accountChoice) } },
  save: (id) => ({ method: 'POST', url: `/api/${kind}-accounts/roles`, body: { role: 'base', id } }),
})

// ---------- 값의 위험 ----------
const WIDER: SettingWords = { ko: '권한이 넓어집니다. 에이전트가 묻지 않고 하는 일이 늘어납니다.', en: 'This widens permissions: agents do more without asking.' }
const UNASKED: SettingWords = { ko: '묻지 않고 하는 일이 늘어납니다. 계정의 한도도 더 씁니다.', en: 'More is done without asking, and more of the account limits is used.' }
const choice = (value: string, label: SettingWords, warn?: SettingWords | false): SettingChoice => ({ value, label, warns: warn ? [warn] : [] })
const onOff = (warnOn?: SettingWords): SettingChoice[] => [choice('on', ON_WORDS, warnOn), choice('off', OFF_WORDS)]
const sw = (on: boolean) => on ? 'on' : 'off'

const place = (ko: string, en: string, page: SettingBase['page']) => ({ place: { ko: `설정 › ${ko}`, en: `Settings › ${en}` }, page })
const DISPLAY = place('화면', 'Display', '#/settings/screen'), EDITOR = place('문서', 'Documents', '#/settings/editor'), FORMATS = place('작업물', 'Outputs', '#/settings/formats')
const ALERTS = place('알림', 'Notifications', '#/settings/alerts'), SYNC = place('동기화', 'Sync', '#/settings/sync'), UPDATE = place('앱 기본정보', 'About this app', '#/settings/update')
const DEVICES = place('여러 기기로 쓰기', 'Use on several devices', '#/settings/devices'), LIBRARY = place('라이브러리', 'Library', '#/settings/library'), BACKUP = place('백업', 'Backup', '#/settings/backup')
const PERMISSIONS = place('에이전트 › 권한과 자동화 범위', 'Agents › Permissions and automation', '#/settings/agents/permissions')

// ---------- 화면 설정 (ui) ----------
/** 모양은 누르는 화면의 컴퓨터의 값이고, 만드는 형식은 대화가 도는 컴퓨터의 값이다 */
function uiSetting(k: keyof typeof UI_OPTIONS, name: SettingWords, at: Pick<SettingBase, 'place' | 'page'>, effect: SettingWords, mine = true): CardSetting {
  const made = MADE_KEYS.find((x): x is MadeKey => x === k)
  const list: readonly (string | number)[] = UI_OPTIONS[k]
  return {
    key: k, name, ...at, effect, sources: ['settings'], ...(mine && { mine: true }),
    read: ({ settings }) => settings && { value: String(settings.ui[k]), choices: list.map((v) => choice(String(v), made ? madeWords(made, String(v)) : wordOf(UI_WORDS[k], v))) },
    save: (value) => ({ method: 'PUT', url: '/api/settings', body: { ui: { [k]: list.find((v) => String(v) === value) } } }),
  }
}
const LOOK: SettingWords = { ko: '앱 전체의 모양이 바로 바뀝니다. 연구 파일은 그대로입니다.', en: 'The look of the whole app changes at once. Research files do not change.' }
const TYPING: SettingWords = { ko: 'LaTeX 편집기의 글자만 바뀝니다.', en: 'Only the text in the LaTeX editor changes.' }
const MADE: SettingWords = { ko: '에이전트가 다음부터 만드는 작업물의 형식입니다. 이미 만든 것은 그대로입니다.', en: 'The format of outputs agents make from now on. Existing outputs do not change.' }
const UI_SETTINGS: CardSetting[] = [
  uiSetting('language', { ko: '언어', en: 'Language' }, DISPLAY, { ko: '화면의 언어가 바뀌고 이 화면을 다시 엽니다.', en: 'The screen language changes and this screen reloads.' }),
  uiSetting('theme', { ko: '테마', en: 'Theme' }, DISPLAY, LOOK),
  uiSetting('fontSize', { ko: '글자 크기', en: 'Font size' }, DISPLAY, LOOK),
  uiSetting('density', { ko: '화면 밀도', en: 'Density' }, DISPLAY, LOOK),
  uiSetting('accent', { ko: '강조 색', en: 'Accent color' }, DISPLAY, LOOK),
  uiSetting('highlightColor', { ko: '하이라이트 처음 색', en: 'Default highlight color' }, DISPLAY, { ko: '고른 글 메뉴에서 처음 고르는 색입니다.', en: 'The color first picked in the selection menu.' }),
  uiSetting('partRadius', { ko: '부품의 모서리', en: 'Component corners' }, DISPLAY, LOOK),
  uiSetting('partHeight', { ko: '버튼 높이', en: 'Button height' }, DISPLAY, LOOK),
  uiSetting('partOn', { ko: '켜짐 표시', en: 'On state' }, DISPLAY, LOOK),
  uiSetting('linkWeight', { ko: '글자 버튼 굵기', en: 'Text button weight' }, DISPLAY, LOOK),
  uiSetting('linkUnderline', { ko: '글자 버튼 밑줄', en: 'Text button underline' }, DISPLAY, LOOK),
  uiSetting('editorFont', { ko: '편집기 글꼴', en: 'Editor font' }, EDITOR, TYPING),
  uiSetting('editorSize', { ko: '편집기 글자 크기', en: 'Editor font size' }, EDITOR, TYPING),
  uiSetting('editorLineHeight', { ko: '편집기 줄 간격', en: 'Editor line spacing' }, EDITOR, TYPING),
  uiSetting('makeReport', { ko: '보고서 형식', en: 'Report format' }, FORMATS, MADE, false),
  uiSetting('makeTable', { ko: '표 형식', en: 'Table format' }, FORMATS, MADE, false),
  uiSetting('makeFigure', { ko: '그림 형식', en: 'Figure format' }, FORMATS, MADE, false),
  uiSetting('makeSlides', { ko: '슬라이드 형식', en: 'Slide format' }, FORMATS, MADE, false),
]

// ---------- 에이전트 설정 ----------
type AgentPatch = Extract<AgentSettingsBody, object>
/** 서버와 맞춘 컴퓨터가 서버의 값을 읽지 못했으면(shared) 값을 지어내지 않는다 */
const agentSetting = (o: SettingBase & { more?: SettingSource[]; mine?: true; admin?: true; shared?: 'sync' | 'always'; now(s: AgentSettings, got: Partial<SettingSources>): { value: string; choices: SettingChoice[] } | undefined; patch(value: string): AgentPatch }): CardSetting => {
  const { more = [], shared, now, patch, ...rest } = o
  return {
    ...rest, sources: ['settings/agents', ...more],
    read: (got) => {
      const s = got['settings/agents']
      return !s || (s.place?.error && (shared === 'always' || (shared === 'sync' && s.sync === 'on'))) ? undefined : now(s, got)
    },
    save: (value) => ({ method: 'PUT', url: '/api/settings/agents', body: { ...patch(value) } }),
  }
}
const modes = INSTRUCTION_MODES.map((m) => choice(m, MODE_WORDS[m], m !== 'manual' && UNASKED))
const modeOf = (v: string) => INSTRUCTION_MODES.find((m) => m === v) ?? 'manual'
const hours = INSTRUCTION_HOURS.map((h) => choice(h, same(h)))
const pct = (central: boolean): CardSetting => agentSetting({
  key: central ? 'compact-central' : 'compact-other', name: central ? { ko: '자동 압축 기준 · 중앙 대화', en: 'Auto-compact · Central' } : { ko: '자동 압축 기준 · 그 밖의 대화', en: 'Auto-compact · Other conversations' }, ...PERMISSIONS, shared: 'sync',
  effect: { ko: '대화가 모델 창의 이만큼 차면 앞 내용을 요약해 이어 갑니다. 높일수록 한 차례가 비싸집니다.', en: 'A conversation summarizes its earlier turns when this share of the model window is full. Higher costs more per turn.' },
  now: (s) => ({ value: String(compactPctOf(s.limits, central)), choices: COMPACT_PCTS.map((p) => choice(String(p), same(`${p}%`))) }),
  patch: (v) => ({ limits: { [central ? 'compactCentralPct' : 'compactOtherPct']: Number(v) === COMPACT_DEFAULTS[central ? 'central' : 'other'] ? null : Number(v) } }),
})
const freeStart = (env: Exclude<ChatEnv, 'central'>): CardSetting => agentSetting({
  key: `start-free-${env}`, name: { ko: `묻지 않게 바꾸기 · ${ENV_WORDS[env].ko}`, en: `Stop asking · ${ENV_WORDS[env].en}` }, ...AGENT_DEFAULTS, shared: 'sync',
  effect: { ko: '켜면 이 환경의 새 대화가 「자동」으로 시작하고, 끄면 전에 고른 권한으로 시작합니다.', en: 'When on, new conversations here start at Auto. When off, they start at the permission chosen before.' },
  // 좁게 시작하는 옛 값이 없으면 이미 「자동」이라 고를 것이 없다
  now: (s) => {
    const iso = s.place && s.sync !== 'on' ? s.place.here : s.isolation
    const narrow = narrowStarts({ per: s.per, kinds: s.kinds, ...(s.start && { start: s.start }) }, iso)[env].length > 0
    return { value: sw(!narrow || !!s.free?.includes(env)), choices: narrow ? onOff(WIDER) : [] }
  },
  patch: (v) => ({ free: { [env]: v === 'on' } }),
})
const readTerminal = (env: ChatEnv): CardSetting => agentSetting({
  key: `terminal-${env}`, name: { ko: `터미널 출력 읽기 · ${ENV_WORDS[env].ko}`, en: `Read the terminal · ${ENV_WORDS[env].en}` },
  ...place('에이전트 › 환경', 'Agents › Environments', `#/settings/agents/environments/${env}`),
  effect: { ko: '이 환경의 대화가 프로젝트 터미널의 최근 출력을 읽습니다. 다음 지시부터 바뀝니다.', en: "Conversations here can read the latest output of the project's terminal. Applies from your next message." },
  now: (s) => ({ value: sw(readsTerminal(s, env)), choices: onOff(WIDER) }),
  patch: (v) => ({ terminalOff: { [env]: v !== 'on' } }),
})
const feedbackSetting = <T extends string>(key: 'feedback' | 'merge', name: SettingWords, effect: SettingWords, list: readonly T[], words: Readonly<Record<T, SettingWords>>, warned: readonly T[], patch: (v: T | undefined) => AgentPatch): CardSetting => agentSetting({
  key: `feedback-${key === 'merge' ? 'merge' : 'pick'}`, name, ...PERMISSIONS, effect, shared: 'always', admin: true,
  now: (s) => ({ value: s[key], choices: list.map((v) => choice(v, words[v], warned.includes(v) && UNASKED)) }),
  patch: (v) => patch(list.find((x) => x === v)),
})
/** 셋까지는 모든 묶음을, 넘으면 하나씩과 모두를 고르게 한다. 지금 고른 묶음은 늘 있다 */
function reviewerSets(list: readonly string[], now: readonly string[]): string[][] {
  const all = list.length <= 3 ? list.reduce<string[][]>((sets, a) => [...sets, ...sets.map((x) => [...x, a])], [[]]) : [[], ...list.map((a) => [a]), [...list]]
  const id = (x: readonly string[]) => [...x].sort().join('+')
  return all.some((x) => id(x) === id(now)) ? all : [...all, [...now]]
}
const reviewerKey = (x: readonly string[]) => [...x].sort().join('+') || 'none'
const isReviewer = (v: string): v is ReviewAgent => v !== 'none' && v !== ''
const capTrust = (v: string): AgentTrust => (['read', 'ask', 'plan', 'edit', 'auto'] as const).find((x) => x === v) ?? 'ask'

const AGENT_SETTINGS: CardSetting[] = [
  agentSetting({
    key: 'default-agent', name: { ko: '새 대화의 기본 에이전트', en: 'Default agent for new conversations' }, ...AGENT_DEFAULTS, more: ['agent-chats/agents'],
    effect: { ko: '에이전트를 고르지 않은 새 대화가 이 에이전트로 시작합니다. 열린 대화는 그대로입니다.', en: 'New conversations without a picked agent start with this one. Open conversations do not change.' },
    now: (s, got) => {
      const list = got['agent-chats/agents']?.agents, now = s.agent ?? 'claude-code'
      if (!list) return undefined
      const ready = list.filter((a) => !a.existingOnly && a.installed && a.login !== false)
      const cur = list.find((a) => a.id === now)
      return { value: now, choices: [...(ready.some((a) => a.id === now) ? [] : [choice(now, same(cur?.name ?? now))]), ...ready.map((a) => choice(a.id, same(a.name)))] }
    },
    patch: (v) => ({ ...(isReviewer(v) && { agent: v }) }),
  }),
  agentSetting({
    key: 'next-actions', name: { ko: '다음 행동 제안', en: 'Suggest next steps' }, ...AGENT_DEFAULTS,
    effect: { ko: '켜면 에이전트가 답변과 함께 다음 질문을 제안합니다.', en: 'When on, the agent suggests follow-up questions with its reply.' },
    now: (s) => ({ value: sw(s.nextActions !== false), choices: onOff() }), patch: (v) => ({ nextActions: v === 'on' }),
  }),
  freeStart('project'), freeStart('app'),
  agentSetting({
    key: 'default-model', name: { ko: '기본 모델', en: 'Default model' }, ...AGENT_DEFAULTS, shared: 'sync', more: ['agent-chats/models'],
    effect: { ko: '새 Claude 대화가 이 모델로 시작합니다. 기본 노력은 「보통」으로 돌아갑니다.', en: 'New Claude conversations start with this model. The default effort goes back to Medium.' },
    now: (s, got) => {
      const models = got['agent-chats/models']?.models.filter((m) => m.value !== 'default')
      if (!models) return undefined
      const now = s.kinds.base.model ?? START_MODEL
      return { value: now, choices: [...(models.some((m) => m.value === now) ? [] : [choice(now, same(now))]), ...models.map((m) => choice(m.value, same(m.name)))] }
    },
    patch: (v) => ({ kinds: { base: { model: v, effort: null } } }),
  }),
  agentSetting({
    key: 'default-effort', name: { ko: '기본 노력', en: 'Default effort' }, ...AGENT_DEFAULTS, shared: 'sync', more: ['agent-chats/models'],
    effect: { ko: '새 Claude 대화가 이 노력으로 시작합니다. 높일수록 한도를 더 씁니다.', en: 'New Claude conversations start at this effort. Higher uses more of the limits.' },
    now: (s, got) => {
      const model = got['agent-chats/models']?.models.find((m) => m.value === (s.kinds.base.model ?? START_MODEL))
      if (!got['agent-chats/models']) return undefined
      const list = model ? KIND_EFFORTS.filter((e) => model.efforts?.includes(e)) : KIND_EFFORTS
      return { value: s.kinds.base.effort ?? 'medium', choices: list.map((e) => choice(e, EFFORT_WORDS[e])) }
    },
    patch: (v) => { const effort = KIND_EFFORTS.find((e) => e === v); return { kinds: { base: { ...(effort && { effort }) } } } },
  }),
  agentSetting({
    key: 'outside-permission', name: { ko: '격리가 없는 대화의 권한', en: 'Permission without isolation' }, ...PERMISSIONS, shared: 'sync',
    effect: { ko: 'Codex · Gemini의 새 대화가 이보다 넓게 시작하지 않습니다.', en: 'New Codex and Gemini conversations never start wider than this.' },
    now: (s) => { const now = trustOfPerm(outsideCap(s.per)); return { value: now, choices: trustChoices({ claude: false, now }).map((v) => choice(v, TRUST_WORDS[v], (v === 'auto' || v === 'edit') && WIDER)) } },
    patch: (v) => { const trust = capTrust(v); return { per: { codex: { trust, auto: null }, gemini: { trust, auto: null } } } },
  }),
  ...CHAT_ENVS.map(readTerminal),
  agentSetting({
    key: 'questions', name: { ko: '질문 처리', en: 'Questions' }, ...PERMISSIONS, effect: { ko: '기록의 질문에 Claude가 언제 답할지 정합니다.', en: 'When Claude answers questions in records.' },
    now: (s) => ({ value: s.questions, choices: modes }), patch: (v) => ({ questions: modeOf(v) }),
  }),
  agentSetting({
    key: 'instructions', name: { ko: '지시 처리', en: 'Instructions' }, ...PERMISSIONS, effect: { ko: '기록의 지시를 Claude가 언제 할지 정합니다.', en: 'When Claude carries out instructions in records.' },
    now: (s) => ({ value: s.instructions, choices: modes }), patch: (v) => ({ instructions: modeOf(v) }),
  }),
  agentSetting({
    key: 'answers-at', name: { ko: '질문 · 지시를 처리하는 시각', en: 'Time for questions and instructions' }, ...PERMISSIONS, effect: { ko: '「하루 한 번」으로 고른 것을 이 시각에 합니다.', en: 'What is set to once a day runs at this time.' },
    now: (s) => ({ value: s.at, choices: hours }), patch: (at) => ({ at }),
  }),
  agentSetting({
    key: 'server-sync', name: { ko: '서버와 맞춤', en: 'Match the server' }, ...AGENT_DEFAULTS, mine: true,
    effect: { ko: '켜면 시작 권한 · 모델 · 노력과 권한과 자동화 범위가 서버의 값으로 바뀌고, 고치면 서버에 적힙니다. 서버를 정한 컴퓨터에서만 듣습니다.', en: 'When on, the starting permission, model, effort and Permissions and automation become the server\'s values, and changes are saved on the server. Applies only where a server is set.' },
    now: (s) => ({ value: sw(s.sync === 'on'), choices: onOff({ ko: '이 컴퓨터의 값이 서버의 값으로 바뀝니다.', en: 'The values of this computer are replaced with the server\'s.' }) }), patch: (v) => ({ sync: v === 'on' ? 'on' : 'off' }),
  }),
  agentSetting({
    key: 'review', name: { ko: '자동 검토', en: 'Automatic review' }, ...PERMISSIONS, shared: 'sync', effect: { ko: '켜면 파일을 고친 차례마다 다른 에이전트가 검토합니다.', en: 'When on, another agent reviews each turn that edited files.' },
    now: (s) => ({ value: sw(s.review === 'edits'), choices: onOff(UNASKED) }), patch: (v) => ({ review: v === 'on' ? 'edits' : 'off' }),
  }),
  agentSetting({
    key: 'reviewers', name: { ko: '검토자', en: 'Reviewers' }, ...PERMISSIONS, shared: 'sync', more: ['agent-chats/agents'], effect: { ko: '자동 검토를 이 에이전트들이 합니다. 일한 에이전트는 그때마다 빠집니다.', en: 'These agents do the automatic reviews. The agent that did the work is left out each time.' },
    now: (s, got) => {
      const list = got['agent-chats/agents']?.agents, now = reviewersOf(s)
      if (!list) return undefined
      const ids = list.filter((a) => !a.existingOnly && a.installed && a.login !== false).map((a) => a.id)
      const nameOf = (id: string) => list.find((a) => a.id === id)?.name ?? id
      return { value: reviewerKey(now), choices: reviewerSets(ids, now).map((x) => choice(reviewerKey(x), x.length ? same(x.map(nameOf).join(' · ')) : { ko: '없음', en: 'None' })) }
    },
    patch: (v) => ({ reviewBy: v.split('+').filter(isReviewer) }),
  }),
  feedbackSetting('feedback', { ko: '피드백 맡기기', en: 'Feedback hand off' }, { ko: '에이전트 차례인 앱 피드백을 Claude가 언제 맡을지 정합니다.', en: 'When Claude takes app feedback that is the agent\'s turn.' }, FEEDBACK_PICKS, PICK_WORDS, ['instant'], (feedback) => ({ ...(feedback && { feedback }) })),
  feedbackSetting('merge', { ko: '피드백 합치기', en: 'Feedback merge' }, { ko: '피드백을 맡은 대화의 PR을 언제 합칠지 정합니다.', en: 'When the pull request of a feedback conversation is merged.' }, FEEDBACK_MERGES, MERGE_WORDS, ['green'], (merge) => ({ ...(merge && { merge }) })),
  agentSetting({
    key: 'feedback-minutes', name: { ko: '피드백의 한 차례 한도', en: 'Feedback time limit per turn' }, ...PERMISSIONS, shared: 'always', admin: true, effect: { ko: '피드백 처리 대화가 한 차례에 이 시간을 넘으면 멈춥니다.', en: 'A feedback conversation stops when one turn runs past this.' },
    now: (s) => ({ value: String(s.minutes), choices: FEEDBACK_MINUTES.map((m) => choice(String(m), { ko: `${m}분`, en: `${m} min` })) }), patch: (v) => ({ minutes: Number(v) }),
  }),
  agentSetting({
    key: 'screen-every', name: { ko: '에이전트 제안 검수', en: 'Agent proposal screening' }, ...PERMISSIONS, shared: 'always', admin: true, effect: { ko: '에이전트가 낸 앱 제안을 검수하는 대화를 이 간격으로 엽니다.', en: 'Opens a conversation that screens the app proposals of agents at this interval.' },
    now: (s) => ({ value: String(s.screenEvery), choices: SCREEN_EVERY.map((n) => choice(String(n), n ? { ko: `${n}시간마다`, en: `Every ${n} h` } : PICK_WORDS.off, n > 0 && UNASKED)) }), patch: (v) => ({ screenEvery: Number(v) }),
  }),
  ...(['sleepFrom', 'sleepTo'] as const).map((k) => agentSetting({
    key: k === 'sleepFrom' ? 'screen-sleep-from' : 'screen-sleep-to', name: k === 'sleepFrom' ? { ko: '검수 수면시간의 시작', en: 'Screening sleep hours start' } : { ko: '검수 수면시간의 끝', en: 'Screening sleep hours end' }, ...PERMISSIONS, shared: 'always', admin: true,
    effect: { ko: '수면시간에는 검수를 저절로 열지 않습니다.', en: 'No screening opens by itself in the sleep hours.' }, now: (s) => ({ value: s[k], choices: hours }), patch: (v) => ({ [k]: v }),
  })),
  agentSetting({
    key: 'feedback-helper', name: { ko: '피드백 돕기', en: 'Help with feedback' }, ...DEVICES, mine: true, admin: true, effect: { ko: '서버의 자리가 차면 넘치는 피드백을 이 컴퓨터가 이만큼까지 맡습니다. 서버를 쓰는 컴퓨터에서만 듣습니다.', en: 'When the server is full, this computer takes up to this many feedback items. Applies only on a computer that uses a server.' },
    now: (s) => ({ value: String(s.helper), choices: FEEDBACK_HELPERS.map((n) => choice(String(n), n ? { ko: `한 번에 ${n}개`, en: `${n} at once` } : PICK_WORDS.off, n > 0 && UNASKED)) }), patch: (v) => ({ helper: Number(v) }),
  }),
  agentSetting({
    key: 'chats-at-once', name: { ko: '동시 실행 수', en: 'Conversations at once' }, ...PERMISSIONS, shared: 'sync', effect: { ko: '이 수까지만 함께 돌고, 넘치는 대화는 줄을 섭니다. 자동은 메모리와 CPU에 여유가 있는 만큼입니다.', en: 'At most this many run together; the rest wait in line. Automatic uses what memory and CPU allow.' },
    now: (s) => {
      const cap = s.chatCap ?? CHAT_PICK_MAX, now = s.limits?.chats, list = Array.from({ length: cap }, (_, i) => i + 1)
      return { value: now ? String(now) : 'auto', choices: [choice('auto', AUTO_WORDS), ...[...list, ...(now && now > cap ? [now] : [])].map((n) => choice(String(n), same(String(n))))] }
    },
    patch: (v) => ({ limits: { chats: v === 'auto' ? null : Number(v) } }),
  }),
  pct(true), pct(false),
  agentSetting({
    key: 'dev-report', name: { ko: '개발 기간 보고 규칙', en: 'Development-period reports' }, ...place('관리자 · 개발자', 'Admin and developer', '#/settings/admin'), admin: true,
    effect: { ko: '켜면 앱 안 에이전트가 일하다 본 앱의 문제를 답 끝에 알립니다.', en: 'When on, agents in the app list the app problems they noticed at the end of a reply.' },
    now: (s) => ({ value: sw(s.devReport !== 'off'), choices: onOff() }), patch: (v) => ({ devReport: v === 'on' ? 'on' : 'off' }),
  }),
]

// ---------- 동기화 · 업데이트 ----------
const syncSave = (body: SyncSettingsBody): SettingSave => ({ method: 'PUT', url: '/api/settings/sync', body: { ...body } })
const everyWords = (sec: number, after: boolean): SettingWords => after ? { ko: `자동 · ${syncEveryLabel(sec)} 뒤`, en: `Auto · after ${syncEveryLabel(sec, false)}` } : { ko: `자동 · ${syncEveryLabel(sec)}마다`, en: `Auto · every ${syncEveryLabel(sec, false)}` }
/** 수동이거나 자동의 간격 하나. 간격을 직접 적는 것은 화면에서 한다. 이 앱에서 하지 않는 일이면 값이 없다 */
const syncSetting = (kind: SyncKind, key: string, name: SettingWords, at: Pick<SettingBase, 'place' | 'page'>, effect: SettingWords): CardSetting => ({
  key, name, ...at, effect, sources: ['settings/sync'],
  read: (got) => {
    const s = got['settings/sync'], c = s?.[kind]
    if (!s || !c) return undefined
    const list: number[] = [...SYNC_PRESETS[kind]], every = list.includes(c.every) ? list : [...list, c.every]
    return { value: c.mode === 'manual' ? 'manual' : String(c.every), choices: s.available[kind] ? [choice('manual', { ko: '수동', en: 'Manual' }), ...every.map((n) => choice(String(n), everyWords(n, kind === 'publish')))] : [] }
  },
  save: (v) => syncSave({ [kind]: v === 'manual' ? { mode: 'manual' } : { mode: 'auto', every: Number(v) } }),
})
const restartWords = (x: RestartEvery): SettingWords => x === 0 ? { ko: '준비되면 바로', en: 'As soon as ready' } : x === 'idle' ? { ko: '쉴 때만', en: 'Only when idle' } : { ko: `${syncEveryLabel(x)}마다`, en: `Every ${syncEveryLabel(x, false)}` }
const SYNC_SETTINGS: CardSetting[] = [
  syncSetting('publish', 'sync-publish', { ko: '기록 올리기', en: 'Push records' }, SYNC, { ko: '기록을 쓰고 이 시간 뒤에 GitHub에 올립니다.', en: 'Pushes records to GitHub after this time.' }),
  syncSetting('pull', 'sync-pull', { ko: '연구 저장소 · 라이브러리 받기', en: 'Pull research repositories and the library' }, SYNC, { ko: 'GitHub의 변경을 이 간격마다 받습니다.', en: 'Pulls changes from GitHub at this interval.' }),
  syncSetting('update', 'app-update', { ko: '앱 업데이트 확인', en: 'Check for app updates' }, UPDATE, { ko: '자동이면 새 버전을 받아 두고, 수동이면 알리기만 합니다.', en: 'Auto downloads new versions. Manual only notifies you.' }),
  {
    key: 'app-restart', name: { ko: '일하는 중에 새 버전으로 바꾸기', en: 'Switch to a new version while working' }, ...UPDATE, sources: ['settings/sync'],
    effect: { ko: '쉬고 있으면 바로, 일하는 중이면 이 간격마다 새 버전으로 바꿉니다.', en: 'Switches at once when idle, and at this interval while working.' },
    read: (got) => { const s = got['settings/sync']; return s && { value: String(s.restart), choices: s.available.update && s.update.mode === 'auto' ? RESTART_EVERY.map((x) => choice(String(x), restartWords(x))) : [] } },
    save: (v) => { const restart = RESTART_EVERY.find((x) => String(x) === v); return syncSave({ ...(restart !== undefined && { restart }) }) },
  },
  {
    key: 'agent-keeper', name: { ko: '업데이트 중 작업 유지', en: 'Keep agents working through updates' }, ...UPDATE, sources: ['settings/sync'],
    effect: { ko: '앱을 업데이트하거나 다시 시작해도 에이전트가 하던 일을 계속합니다. 켜면 그 뒤에 여는 대화부터, 끄면 하던 차례를 마친 뒤부터 적용됩니다.', en: 'Agents carry on with what they were doing when you update or restart the app. Turning on applies to conversations opened afterwards. Turning off applies after the current turn.' },
    read: (got) => { const k = got['settings/sync']?.keeper; return k && { value: sw(k.on), choices: k.no ? [] : onOff() } },
    save: (v) => syncSave({ keeper: v === 'on' }),
  },
]

// ---------- 질문에 답할 AI · 여러 기기 · 알림 ----------
const PAID: SettingWords = { ko: '이 키로 물은 만큼 돈을 냅니다.', en: 'You pay for what is asked with this key.' }
const alertSetting = (k: keyof BrowserAlerts, key: string, name: SettingWords, effect: SettingWords, admin = false): CardSetting => ({
  key, name, ...ALERTS, effect, sources: ['browser'], mine: true, ...(admin && { admin: true }),
  read: ({ browser }) => browser && { value: sw(browser[k]), choices: onOff() },
  save: (v) => ({ method: 'PUT', url: BROWSER_SAVE, body: { [k]: v === 'on' } }),
})
const OTHER_SETTINGS: CardSetting[] = [
  {
    key: 'answer-ai', name: { ko: '질문에 답할 AI', en: 'AI for questions' }, ...AGENT_ACCOUNTS, sources: ['settings/ai-key', 'settings/codex'],
    effect: { ko: '논문 · 노트의 질문에 이 AI가 답합니다.', en: 'This AI answers questions on papers and notes.' },
    read: (got) => {
      const s = got['settings/ai-key'], codex = got['settings/codex']
      if (!s || !codex) return undefined
      const now = s.key?.provider, paid = (v: 'claude' | 'gemini', name: string): SettingChoice[] => s.saved[v] || now === v ? [{ value: v, label: same(name), warns: [PAID], screen: 'password' }] : []
      return { value: now ?? 'computer', choices: [choice('computer', { ko: '이 컴퓨터의 Claude', en: 'Claude on this computer' }), ...((codex.installed && codex.login) || now === 'chatgpt' ? [choice('chatgpt', { ko: 'Codex · ChatGPT 계정', en: 'Codex · ChatGPT account' })] : []), ...paid('gemini', 'Gemini API'), ...paid('claude', 'Claude API')] }
    },
    save: (v) => ({ method: 'PUT', url: '/api/settings/ai-key/use', body: { provider: v === 'computer' ? null : v } }),
  },
  {
    key: 'multi-device', name: { ko: '여러 기기로 쓰기', en: 'Use on several devices' }, ...DEVICES, sources: ['multi-device'],
    effect: { ko: '켜면 서버 정하기, 기기 목록, 폰에서 보기가 생깁니다. 대화와 기록은 그대로입니다.', en: 'Turning it on adds choosing a server, the device list and On your phone. Conversations and records do not change.' },
    // 서버를 정했거나 폰에서 보기가 켜져 있으면 끌 수 없다
    read: (got) => { const s = got['multi-device']; return s && { value: sw(s.on), choices: onOff().filter((x) => x.value === 'on' || !s.on || !s.locked) } },
    save: (v) => ({ method: 'PUT', url: '/api/multi-device', body: { on: v === 'on' } }),
  },
  {
    key: 'stay-awake', name: { ko: '전원에 연결되어 있으면 잠자지 않기', en: 'Stay awake on power' }, ...DEVICES, sources: ['multi-device'],
    effect: { ko: '이 앱이 도는 맥이 서버이거나 폰에서 보기를 켰을 때 듣습니다. 화면은 꺼집니다.', en: 'Applies when the Mac running this app is the server or On your phone is on. The screen still turns off.' },
    read: (got) => { const s = got['multi-device']; return s && { value: sw(!!s.awake), choices: s.awake === undefined ? [] : onOff() } },
    save: (v) => ({ method: 'PUT', url: '/api/multi-device', body: { awake: v === 'on' } }),
  },
  alertSetting('chats', 'alert-chats', { ko: '대화 알림', en: 'Conversation alerts' }, { ko: '에이전트가 답을 마치거나 나를 기다리면 맥 알림을 띄웁니다.', en: 'A Mac notification when an agent finishes or waits for you.' }),
  alertSetting('feedback', 'alert-feedback', { ko: '피드백 알림', en: 'Feedback alerts' }, { ko: '피드백이 새로 「확인 필요」가 되면 맥 알림을 띄웁니다.', en: 'A Mac notification when feedback newly needs your review.' }, true),
  alertSetting('sound', 'alert-sound', { ko: '소리', en: 'Sound' }, { ko: '대화가 나를 기다리면 짧은 소리를 냅니다.', en: 'A short sound when a conversation waits for you.' }),
]

// ---------- 화면만 여는 설정 (명세 139의 둘째 표) ----------
const openOnly = (key: string, name: SettingWords, at: Pick<SettingBase, 'place' | 'page'>, effect: SettingWords): ScreenSetting => ({ key, name, ...at, effect, screenOnly: true })
const SIGN_IN: SettingWords = { ko: '로그인은 에이전트가 다루지 않습니다. 설정 화면에서 직접 합니다.', en: 'Agents do not handle sign-ins. You do this on the settings screen.' }
const WHERE: SettingWords = { ko: '자료가 놓이는 자리가 바뀝니다. 설정 화면이 폴더를 확인합니다.', en: 'This changes where your data is kept. The settings screen checks the folder.' }
const REACH: SettingWords = { ko: '앱에 닿는 길이나 앱이 돌리는 프로그램이 바뀝니다. 설정 화면에서 확인하며 합니다.', en: 'This changes how the app is reached or what it runs. You confirm it on the settings screen.' }
const ONCE: SettingWords = { ko: '값이 아니라 한 번 하는 일입니다. 설정 화면에서 누릅니다.', en: 'This is an action, not a value. You press it on the settings screen.' }
const LAYOUT: SettingWords = { ko: '값 하나가 아니라 글이나 배치입니다. 화면에서 보며 고칩니다.', en: 'This is text or a layout, not one value. You edit it on the screen.' }
const SCREEN_SETTINGS: ScreenSetting[] = [
  openOnly('outside-accounts', { ko: '구글 · GitHub 계정 연결과 끊기', en: 'Connecting and disconnecting Google and GitHub' }, { place: { ko: '계정', en: 'Account' }, page: '#/account' }, SIGN_IN),
  openOnly('data-places', { ko: '라이브러리와 PDF 폴더', en: 'Library and PDF folders' }, LIBRARY, WHERE),
  openOnly('personal-repo', { ko: '개인 저장소', en: 'Personal repository' }, BACKUP, WHERE),
  openOnly('work-folder', { ko: '작업 폴더', en: 'Work folder' }, UPDATE, WHERE),
  openOnly('devices', { ko: '서버로 쓸 컴퓨터 · 다른 기기 로그아웃', en: 'The server computer, signing out other devices' }, DEVICES, WHERE),
  openOnly('phone', { ko: '폰에서 보기', en: 'On your phone' }, { ...DEVICES, page: '#/settings/phone' }, REACH),
  openOnly('app-isolation', { ko: '앱 개발 대화의 격리', en: 'Isolation for app development' }, AGENT_DEFAULTS, REACH),
  openOnly('agent-tools', { ko: 'MCP 서버 · 연결한 에이전트 · 상태 알리기', en: 'MCP servers, connected agents, status reports' }, place('에이전트 › 도구와 연결', 'Agents › Tools and connections', '#/settings/agents/tools'), REACH),
  openOnly('environment-access', { ko: '환경의 폴더와 사이트', en: 'Folders and sites of an environment' }, place('에이전트 › 환경', 'Agents › Environments', '#/settings/agents/environments'), { ko: '대화가 폴더나 사이트를 청하는 카드가 따로 있습니다.', en: 'Conversations ask for a folder or a site on their own card.' }),
  openOnly('common-rules', { ko: '공통 규칙', en: 'Common rules' }, place('에이전트 › 공통 규칙', 'Agents › Common rules', '#/settings/agents/rules'), { ko: '공통 규칙은 지침 제안 카드로 제안합니다.', en: 'Common rules are proposed on the guide card.' }),
  openOnly('update-now', { ko: '앱 업데이트 · 다시 켜기', en: 'Updating and restarting the app' }, UPDATE, ONCE),
  openOnly('backup', { ko: '백업', en: 'Backup' }, BACKUP, ONCE),
  openOnly('storage', { ko: '저장 공간 정리', en: 'Tidying storage' }, place('저장 공간', 'Storage', '#/settings/storage'), ONCE),
  openOnly('documents', { ko: 'TeX 설치 · LaTeX 서식 · 저자 정보', en: 'TeX installation, LaTeX templates, author details' }, place('문서', 'Documents', '#/settings/latex'), LAYOUT),
]

/** 확장의 켜기 · 끄기는 여기 없다: 확장마다 extensionSettings가 만든다 */
export const APP_SETTINGS: readonly AppSetting[] = [
  baseAccount('claude', 'Claude', {
    ko: '계정을 직접 고르지 않은 Claude 대화가 다음 차례부터 이 계정을 씁니다. 중앙은 「중앙이 쓸 계정」을 따릅니다.',
    en: 'Claude conversations without a picked account use this account from their next turn. Central follows "Account for Central".',
  }),
  baseAccount('codex', 'Codex', {
    ko: '계정을 직접 고르지 않은 Codex 대화가 다음 차례부터 이 계정을 씁니다.',
    en: 'Codex conversations without a picked account use this account from their next turn.',
  }),
  {
    key: 'central-account', name: { ko: '중앙이 쓸 계정', en: 'Account for Central' }, ...AGENT_DEFAULTS, sources: ['claude-accounts'],
    effect: { ko: '중앙 대화가 다음 차례부터 이 계정을 씁니다. 다른 대화는 그대로입니다.', en: 'Central uses this account from its next turn. Other conversations do not change.' },
    read: (got) => {
      const s = got['claude-accounts']
      if (!s) return undefined
      const choices = s.accounts.map(accountChoice), base = choices.find((x) => x.value === s.base)
      const follow: SettingChoice = { ...(base ?? { warns: [] }), value: FOLLOW_DEFAULT, label: { ko: '기본을 따름', en: 'Default' } }
      return { value: s.unset?.includes('central') ? FOLLOW_DEFAULT : s.roles.central ?? s.base, choices: [follow, ...choices] }
    },
    save: (id) => ({ method: 'POST', url: '/api/claude-accounts/roles', body: { role: 'central', id } }),
  },
  {
    key: 'agent-sign-in', name: { ko: '에이전트 계정 추가 · 로그인 · 제거', en: 'Adding, signing in and removing agent accounts' }, ...AGENT_ACCOUNTS, screenOnly: true,
    effect: { ko: '로그인은 에이전트가 다루지 않습니다. 설정 화면에서 직접 합니다.', en: 'Agents do not handle sign-ins. You do this on the settings screen.' },
  },
  {
    key: 'next-accounts', name: { ko: '이어서 할 계정', en: 'Accounts to continue on' }, ...AGENT_DEFAULTS, screenOnly: true,
    effect: { ko: '어느 계정을 얼마나 쓸지는 설정 화면에서 앱 비밀번호를 넣어 정합니다.', en: 'You set which accounts to use, and how far, on the settings screen with the app password.' },
  },
  ...AGENT_SETTINGS, ...OTHER_SETTINGS, ...UI_SETTINGS, ...SYNC_SETTINGS, ...SCREEN_SETTINGS,
]

const EXTENSION = 'extension:'
const sentence = (s: string) => /[.!?]$/.test(s) ? s : `${s}.`

/**
 * 확장 하나의 켜기 · 끄기. 확장의 이름을 여기 적지 않는다: 이름 · 설명 · 위험은 그 확장의 이름표에서 온 응답(GET /api/plugins)의 것이다.
 * 켤 수 없거나(공개판) 끌 수 없는(다른 확장이 씀) 확장에는 그 값이 없다
 */
function extensionSetting(id: string): CardSetting {
  const read = (view: PluginsView, p: PluginRow): SettingNow => {
    const more = p.requires.flatMap((x) => view.plugins.filter((q) => q.id === x && !q.installed))
    const on: SettingChoice = {
      value: 'on', label: { ko: '켜짐', en: 'On' }, ...(p.setup && { screen: 'setup' }),
      warns: [...p.risks ?? [], ...(more.length > 0 ? [{ ko: `함께 켜집니다: ${more.map((q) => q.name.ko).join(', ')}`, en: `Also turned on: ${more.map((q) => q.name.en).join(', ')}` }] : [])],
    }
    const off: SettingChoice = { value: 'off', label: { ko: '꺼짐', en: 'Off' }, warns: [], fine: { ko: '꺼도 연구 파일은 남습니다.', en: 'Research files stay when it is off.' } }
    const canOn = p.installed || !view.later || !LATER_IN_PUBLIC.includes(p.id), canOff = !p.installed || p.requiredBy.length === 0
    return { value: p.installed ? 'on' : 'off', choices: [...(canOn ? [on] : []), ...(canOff ? [off] : [])], name: p.name, effect: { ko: sentence(p.summary.ko), en: sentence(p.summary.en) } }
  }
  return {
    key: `${EXTENSION}${id}`, name: same(id), place: { ko: '설정 › 확장 기능', en: 'Settings › Extensions' }, page: `#/settings/features/${id}`, effect: same(''), sources: ['plugins'],
    read: ({ plugins }) => { const row = plugins?.plugins.find((p) => p.id === id); return plugins && row && read(plugins, row) },
    save: (value) => ({ method: 'PUT', url: `/api/plugins/${id}`, body: { installed: value === 'on' } }),
  }
}
/** 지금 앱에 있는 확장마다 설정 하나 */
export const extensionSettings = (view: PluginsView): CardSetting[] => view.plugins.map((p) => extensionSetting(p.id))

export function settingOf(key: string): AppSetting | undefined {
  const id = key.startsWith(EXTENSION) ? key.slice(EXTENSION.length) : undefined
  return id === undefined ? APP_SETTINGS.find((s) => s.key === key) : PLUGIN_ID.test(id) ? extensionSetting(id) : undefined
}
export const isScreenOnly = (s: AppSetting): s is ScreenSetting => 'screenOnly' in s
