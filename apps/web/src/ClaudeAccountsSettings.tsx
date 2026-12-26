// 에이전트 계정(Claude · Codex)의 함께 쓰는 것: 목록 읽기 · 대화의 계정 · 대화 종류 이름 · 한도 막대 (11/16 사용자 "pro 계정을 주로 답변용으로", 11/20 Codex도).
// 화면은 설정 › 에이전트 › 계정과 기기관리의 기기별 계정 표(AgentAccountTable.tsx, 12/1 시안 「에이전트 설정 탭 넷」)와 대화 기본 설정의 기본 계정(AgentDefaults.tsx)
import { useQuery } from '@tanstack/react-query'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type AccountRole, type ClaudeAccountRow, type ClaudeAccounts, type LimitWindow } from './api'
import type { ConvKind } from '@rw/core'
import { isClaude } from './agentKind'
import { t } from './i18n'
import { qk } from './queries'

/** 서버 계약(contract/claudeAccounts.ts)과 같은 값. 화면 번들에 zod를 넣지 않으려고 값은 여기 다시 적는다 */
export const DEFAULT_ACCOUNT = 'default'
/** 대화의 계정 고르기에서 「대화 종류의 설정을 따름」 (직접 고른 것을 푼다) */
export const KIND_ACCOUNT = 'kind'
export const ACCOUNT_ROLES: readonly AccountRole[] = ['central', 'feedback', 'app', 'project']

export const ROLE: Record<ConvKind, () => [string, string]> = {
  central: () => [t('중앙', 'Central'), t('맨 위 「중앙」 대화: 묻는 말에 답하고 하위 대화를 엽니다', 'The Central conversation at the top: answers and opens sub-conversations')],
  feedback: () => [t('피드백 처리', 'Feedback'), t('피드백 하위 대화와 「에이전트에게 맡기기」', 'Feedback sub-conversations and Hand to agent')],
  app: () => [t('앱 고치기', 'App fixes'), t('앱을 고쳐 PR을 여는 대화', 'Conversations that fix the app and open a pull request')],
  project: () => [t('프로젝트 대화', 'Project conversations'), t('프로젝트 · 지식 라이브러리의 대화', 'Conversations in projects and the knowledge library')],
  sub: () => [t('하위 대화', 'Sub-conversations'), t('중앙이 맡긴 앱 고치기 · 프로젝트 대화', 'App and project conversations that Central opens')],
  record: () => [t('기록', 'Records'), t('기록의 지시 · 질문을 맡은 대화', 'Conversations that take an instruction or question from records')],
  screen: () => [t('피드백 검수', 'Feedback screening'), t('에이전트 제안을 모아 거르는 대화 (하루 한 번, 읽기만)', 'The conversation that screens agent proposals (once a day, read only)')],
}

/** 계정 이름 (이 컴퓨터 계정은 「이 컴퓨터」, 요금제가 보이면 함께) */
export const accountLabel = (a: ClaudeAccountRow) => a.plan ? `${a.name} · ${a.plan}` : a.name

export const ACCOUNT_API = { claude: claudeAccountsApi, codex: codexAccountsApi }
export const ACCOUNT_KEY = { claude: qk.claudeAccounts, codex: qk.codexAccounts }
/** 그 목록의 캐시 키 (here = 서버를 쓰는 맥의 이 맥 목록) */
export const accountKey = (kind: AccountKind, here = false) => here ? [...ACCOUNT_KEY[kind], 'here'] : ACCOUNT_KEY[kind]

/**
 * 계정 목록. 서버를 쓰는 맥은 서버의 목록(place가 붙음, 대화가 서버에서 돈다, 12/1), here면 이 맥의 목록
 */
export function useAgentAccounts(kind: AccountKind, enabled = true, here = false) {
  return useQuery({ queryKey: accountKey(kind, here), queryFn: () => ACCOUNT_API[kind].get(here), enabled, refetchInterval: (q) => q.state.data?.accounts.some((a) => a.signing && !a.signing.error) ? 2000 : false })
}
/**
 * 대화가 쓰는 계정 (대화 머리 둘째 줄 끝, 11/30 화면 결정 2c A). 대화에 계정이 없으면 이 컴퓨터 계정.
 * 계정이 없는 에이전트(Gemini) · 다른 컴퓨터에서 돈 대화 · 계정 목록을 못 읽음 · 지운 계정이면 없음(머리에서 숨김)
 */
export function useChatAccount(c: { agent: string; account?: string; machine?: string; local?: boolean }): ClaudeAccountRow | undefined {
  const kind: AccountKind | undefined = isClaude(c.agent) ? 'claude' : c.agent === 'codex' ? 'codex' : undefined
  const on = !!kind && !c.machine
  // 「이 맥」에서 도는 대화는 이 맥의 계정 (서버를 쓰는 맥, 12/1)
  const q = useAgentAccounts(kind ?? 'claude', on, !!c.local)
  return on ? q.data?.accounts.find((a) => a.id === (c.account ?? DEFAULT_ACCOUNT)) : undefined
}

/** 그 계정이 쓰이는 곳 (읽기만): 기본 · 중앙. 기본을 따르는 종류는 적지 않는다 (옛 계정을 그대로 쓰는 동안만 그 종류도 보인다, 명세 138) */
export const usesOf = (s: ClaudeAccounts, id: string) => [
  ...(s.base === id ? [t('기본', 'Default')] : []),
  ...ACCOUNT_ROLES.filter((r) => !s.unset?.includes(r) && (s.roles[r] ?? s.base) === id).map((r) => ROLE[r]()[0]),
]

/** 한도 막대 하나: 쓴 % · 80%를 넘으면 주의 색 */
export function LimitBar({ name, w }: { name: string; w: LimitWindow }) {
  return (
    <span className="acct-limit" data-ui="한도 막대">
      <span className="acct-limit-name">{name}</span>
      <span className={`acct-meter${w.used > 80 ? ' high' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={w.used} aria-label={name}><i style={{ width: `${Math.min(100, w.used)}%` }} /></span>
      <span className="acct-limit-num">{Math.round(w.used)}%</span>
    </span>
  )
}

/** 다시 차는 시각: 11/24 09:00 (24시간, 브라우저 언어와 상관없이) */
export const when = (iso: string) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}` }

/**
 * 이번 주 값은 있는데 5시간 값이 없는 Claude 계정 (12/2 피드백 「5시간 막대가 왜 없나」: 계정에 따라 Claude의 /usage가 five_hour를 null로 준다).
 * 막대를 숨기지 않고 그 자리에 흐린 한 줄을 둔다: 앱이 숨긴 것이 아니라 Claude 쪽에서 오지 않은 값이다
 */
export const fiveMissing = (l: ClaudeAccountRow['limits'], kind: string = 'claude') => kind === 'claude' && !!l?.week && !l.five
export const fiveMissingText = () => t('5시간 — Claude가 알려 주지 않음', '5 hours — not reported by Claude')

/** 5시간 · 이번 주 한도 (그 계정으로 마지막에 돈 때의 값). 못 읽으면 「아직 모름」. kind = 그 계정의 에이전트 (Claude만 빈 5시간 자리를 알린다) */
export function Limits({ l, kind = 'claude', one }: { l: ClaudeAccountRow['limits']; kind?: AccountKind
  /** 막대 하나 (12/8 기기별 계정 표): 5시간 · 이번 주 가운데 높은 쪽만 막대로, 다른 하나와 다시 차는 시각은 아래 한 줄 */
  one?: boolean }) {
  if (!l || (!l.five && !l.week)) return <span className="acct-limits muted" data-ui="한도">{t('한도: 아직 모름', 'Limits: not known yet')}</span>
  if (one) {
    const fiveTop = !!l.five && (!l.week || l.five.used >= l.week.used)
    const top = (fiveTop ? l.five : l.week)!
    const other = fiveTop ? l.week : l.five
    const name = fiveTop ? t('5시간', '5 hours') : t('이번 주', 'This week')
    const sub = [
      other ? `${fiveTop ? t('이번 주', 'This week') : t('5시간', '5 hours')} ${Math.round(other.used)}%` : fiveMissing(l, kind) ? fiveMissingText() : undefined,
      top.resetsAt ? t(`${name} 한도는 ${when(top.resetsAt)}에 다시 참`, `${name} limit resets ${when(top.resetsAt)}`) : undefined,
    ].filter(Boolean).join(' · ')
    return (<>
      <span className="acct-limits" data-ui="한도"><LimitBar name={name} w={top} /></span>
      {sub && <span className="ag-cell-sub" data-ui="한도 둘째 줄">{sub}</span>}
    </>)
  }
  return (
    <span className="acct-limits" data-ui="한도">
      {l.five && <LimitBar name={t('5시간', '5 hours')} w={l.five} />}
      {fiveMissing(l, kind) && <span className="acct-limit muted" data-ui="알리지 않은 한도">{fiveMissingText()}</span>}
      {l.week && <LimitBar name={t('이번 주', 'This week')} w={l.week} />}
      {l.week?.resetsAt && <span className="muted acct-limit-reset">{t(`이번 주 한도는 ${when(l.week.resetsAt)}에 다시 참`, `Weekly limit resets ${when(l.week.resetsAt)}`)}</span>}
    </span>
  )
}
