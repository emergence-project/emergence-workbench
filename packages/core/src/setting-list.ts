/**
 * 중앙이 카드로 제안할 수 있는 설정의 목록 (명세 139). 설정마다 이름 · 자리 · 지금 값과 고를 값을 읽는 법 · 저장하는 요청을 한 곳에 적는다.
 * 카드를 여는 서버(agentSettingCard.ts)와 저장하는 화면(apps/web/src/settingCard.ts)이 같은 줄을 쓴다.
 * - 저장은 설정 화면과 같은 요청이다. 값 검사와 앱 비밀번호는 그 라우트의 것을 그대로 쓴다.
 * - 비밀 값과 로그인은 screenOnly로 적는다: 카드는 설정 화면만 연다. 이메일과 로그인 주소도 여기로 옮기지 않는다.
 * 화면 번들에 zod가 들어가지 않게 계약에서는 타입만 가져온다
 */
import type { AccountKind, ClaudeAccounts } from './contract/claudeAccounts.js'

export interface SettingWords { ko: string; en: string }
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
  /** 앱 비밀번호가 드는 값: 카드로 바꾸지 않고 설정 화면을 연다 (명세 140) */
  screen?: true
}
export interface SettingNow { value: string; choices: SettingChoice[] }
/** 지금 값을 읽는 곳. 이름마다 설정 화면이 읽는 응답 하나 */
export interface SettingSources { 'claude-accounts': ClaudeAccounts; 'codex-accounts': ClaudeAccounts }
export type SettingSource = keyof SettingSources
export interface SettingSave { method: 'POST' | 'PUT'; url: string; body: Record<string, unknown> }

interface SettingBase {
  key: string
  name: SettingWords
  /** 설정 화면의 자리 (카드 맨 위 링크) */
  place: SettingWords
  page: `#/settings${string}`
  /** 값을 바꾸면 달라지는 것. 화면만 여는 설정이면 그 까닭 */
  effect: SettingWords
}
export interface CardSetting extends SettingBase {
  source: SettingSource
  /** 읽은 것에 그 응답이 없으면 undefined */
  read(got: Partial<SettingSources>): SettingNow | undefined
  save(value: string): SettingSave
}
export interface ScreenSetting extends SettingBase { screenOnly: true }
export type AppSetting = CardSetting | ScreenSetting

/** 중앙이 「기본을 따름」을 고른 값 (contract/claudeAccounts.ts KIND_ACCOUNT, 시험이 같은지 본다) */
export const FOLLOW_DEFAULT = 'kind'

const same = (s: string): SettingWords => ({ ko: s, en: s })

function accountChoice(a: ClaudeAccounts['accounts'][number]): SettingChoice {
  const used = [a.limits?.five && { ko: `5시간 ${Math.round(a.limits.five.used)}%`, en: `5 hours ${Math.round(a.limits.five.used)}%` }, a.limits?.week && { ko: `이번 주 ${Math.round(a.limits.week.used)}%`, en: `this week ${Math.round(a.limits.week.used)}%` }].filter((x) => x !== undefined)
  const warns: SettingWords[] = []
  if (a.cost) warns.push({ ko: `돈이 들 수 있습니다: ${a.cost}`, en: `This may cost money: ${a.cost}` })
  if (!a.login) warns.push({ ko: '이 계정은 로그인되어 있지 않습니다. 로그인하기 전에는 대화가 돌지 않습니다.', en: 'This account is not signed in. Conversations cannot run on it until you sign in.' })
  return {
    value: a.id, label: same(a.plan ? `${a.name} · ${a.plan}` : a.name), warns,
    ...(used.length > 0 && { note: { ko: `쓴 한도: ${used.map((x) => x.ko).join(' · ')}`, en: `limits used: ${used.map((x) => x.en).join(' · ')}` } }),
    ...(a.cost ? { screen: true as const } : a.login && { fine: { ko: '추가 요금은 없습니다.', en: 'There is no extra charge.' } }),
  }
}

const AGENT_DEFAULTS = { place: { ko: '설정 › 에이전트 › 대화 기본 설정', en: 'Settings › Agents › Conversation defaults' }, page: '#/settings/agents/conversation' } as const
const AGENT_ACCOUNTS = { place: { ko: '설정 › 에이전트 › 에이전트 계정과 기기관리', en: 'Settings › Agents › Agent accounts and devices' }, page: '#/settings/agents/accounts' } as const

const baseAccount = (kind: AccountKind, name: string, effect: SettingWords): CardSetting => ({
  key: `${kind}-default-account`, name: { ko: `${name} 기본 계정`, en: `${name} default account` }, ...AGENT_DEFAULTS, effect,
  source: `${kind}-accounts`,
  read: (got) => { const s = got[`${kind}-accounts`]; return s && { value: s.base, choices: s.accounts.map(accountChoice) } },
  save: (id) => ({ method: 'POST', url: `/api/${kind}-accounts/roles`, body: { role: 'base', id } }),
})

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
    key: 'central-account', name: { ko: '중앙이 쓸 계정', en: 'Account for Central' }, ...AGENT_ACCOUNTS, source: 'claude-accounts',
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
    key: 'next-accounts', name: { ko: '이어서 할 계정', en: 'Accounts to continue on' }, ...AGENT_ACCOUNTS, screenOnly: true,
    effect: { ko: '어느 계정을 얼마나 쓸지는 설정 화면에서 앱 비밀번호를 넣어 정합니다.', en: 'You set which accounts to use, and how far, on the settings screen with the app password.' },
  },
]

export const settingOf = (key: string): AppSetting | undefined => APP_SETTINGS.find((s) => s.key === key)
export const isScreenOnly = (s: AppSetting): s is ScreenSetting => 'screenOnly' in s
