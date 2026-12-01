// 에이전트 대화의 에이전트 · 모델 고르기 (AgentChats.tsx에서 나눔, 10/30 "Codex · Gemini 연결", 시안 https://claude.ai/artifact/3NBbEmtfj3LYnw4J2ypr4u)
// 대화를 시작할 때 Claude · Codex · Gemini 중 하나를 고르고, 시작한 대화는 그 에이전트로 고정한다 (세션이 에이전트마다 따로라서)
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { convKindOf, kindStart, kindVia, type ConvKind, type KindChat } from '@rw/core'
import type { AgentSettings } from '@rw/core/contract/settings'
import { agentChatsApi, api, APP_RID, CLAUDE_START_MODEL, type AccountRole, type AgentKind, type ChatEffort, type ChatModel, type ChatMode, type ClaudeAccounts, type ModelChoice, type NewChatBody } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { AgentLogo } from './agentLogos'
import { qk } from './queries'
import { store } from './store'
import { accountLabel, KIND_ACCOUNT, ROLE, useAgentAccounts } from './ClaudeAccountsSettings'
import { settingsOf, type Settings } from './ChatComposer'

export const AGENT_KINDS: AgentKind[] = ['claude-code', 'codex', 'gemini']
export const AGENT_NAME: Record<AgentKind, string> = { 'claude-code': 'Claude', codex: 'Codex', gemini: 'Gemini' }
const AGENT_CLASS: Record<AgentKind, string> = { 'claude-code': 'cc', codex: 'cx', gemini: 'gm' }
/** 저장된 값이 모르는 에이전트면 Claude */
export const agentOf = (v: string | undefined): AgentKind => (v === 'codex' || v === 'gemini' ? v : 'claude-code')
/** Claude만 되는 것 (계획 · 되돌리기 · 탐색 하위 에이전트 · 맥락 막대) */
export const isClaude = (v: string | undefined) => agentOf(v) === 'claude-code'

/** 에이전트 이름 표: 로고와 이름 (11/9 사용자 "에이전트별 아이콘으로", 디자인 문서 2절) */
export function AgentChip({ agent }: { agent: string }) {
  const a = agentOf(agent)
  return <span className={`ag-chip logo ${AGENT_CLASS[a]}`}><AgentLogo agent={a} />{AGENT_NAME[a]}</span>
}

const BASIC_EFFORTS: ChatEffort[] = ['low', 'medium', 'high']
/** 맥의 Claude Code에게 모델을 묻지 못했을 때 (별칭 넷). Codex · Gemini는 기본 하나 */
const FALLBACK_MODELS: ModelChoice[] = [
  { value: 'opus', name: 'Opus', desc: '', efforts: BASIC_EFFORTS },
  { value: 'sonnet', name: 'Sonnet', desc: '', efforts: BASIC_EFFORTS },
  { value: 'haiku', name: 'Haiku', desc: '', efforts: BASIC_EFFORTS },
]
const FALLBACK_OTHER: ModelChoice[] = [{ value: 'default', name: t('기본 모델', 'Default model'), desc: '', efforts: [] }]

/** 고를 수 있는 모델: 그 에이전트가 아는 것 (Claude는 버전까지, 예: Opus 5.5 · Opus 5) */
export function useModels(agent?: string): ModelChoice[] {
  const a = agentOf(agent)
  const got = useQuery({ queryKey: qk.agentModels(a), queryFn: () => agentChatsApi.models(a), staleTime: 30 * 60_000 }).data
  return got?.length ? got : a === 'claude-code' ? FALLBACK_MODELS : FALLBACK_OTHER
}
/** 설정 › 에이전트 (에이전트마다 시작 권한 · 자동 허용 · 하는 일, 저절로 검토, 11/9) */
export function useAgentPrefs() {
  return useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 }).data
}
/**
 * 새 대화의 처음 값으로 쓸 에이전트마다 설정 (12/1 규칙 「대화가 도는 컴퓨터의 값」): 서버를 쓰는 맥이면 서버의 값(서버와 맞추지 않았어도).
 * 서버에 닿지 않으면 이 맥의 값
 */
export function useStartPrefs() {
  const s = useAgentPrefs()
  return s?.place?.theirs?.per ?? s?.per
}
/** 이 맥에서 대화를 맡길 수 있는 에이전트 */
export function useAgentKinds() {
  return useQuery({ queryKey: qk.agentKinds, queryFn: agentChatsApi.agents, staleTime: 5 * 60_000 }).data
}
/**
 * 고른 에이전트를 바꿔야 하면 바꿀 에이전트: 고른 것이 이 컴퓨터에 없을 때만, 깔리고 로그인한 첫째(로그인을 모르면 깔린 첫째).
 * 목록을 아직 못 받았거나 바꿀 것이 없으면 undefined
 */
export function readyAgent(now: string, kinds: { id: AgentKind; installed: boolean; login?: boolean }[] | undefined, reviewOnly: (a: AgentKind) => boolean = () => false): AgentKind | undefined {
  if (!kinds) return undefined
  const usable = kinds.filter((k) => !reviewOnly(k.id))
  if (usable.find((k) => k.id === agentOf(now))?.installed !== false && !reviewOnly(agentOf(now))) return undefined
  const pick = usable.find((k) => k.installed && k.login !== false) ?? usable.find((k) => k.installed)
  return pick && pick.id !== agentOf(now) ? pick.id : undefined
}
/** 모델 이름: 기본은 실제로 도는 모델을 붙여 "기본 (Opus 5.5)", 목록에 없는 id는 그대로 */
export function modelName(value: ChatModel, list: ModelChoice[]): string {
  const m = list.find((x) => x.value === value)
  if (value !== 'default') return m?.name ?? value
  const real = m?.resolved && list.find((x) => x.value !== 'default' && x.resolved === m.resolved)?.name
  return real ? t(`기본 (${real})`, `Default (${real})`) : t('기본 모델', 'Default model')
}
/**
 * 모델과 생각 깊이 나누기 (11/9 11:07 피드백 "모델과 노력을 구분하고, 모델을 고른 뒤 노력을"):
 * Codex 연결부는 모델마다 생각 깊이를 붙인 id(gpt-6-astra/ultra, 이름 "GPT-6 Astra (ultra)")를 따로 보낸다. 앞부분을 모델로, 뒤를 그 모델의 깊이로 묶는다.
 * Claude처럼 깊이를 따로 받는 모델은 variants가 없다.
 */
export type ModelFamily = { base: string; name: string; variants: { suffix: string; value: ChatModel }[] }
const baseOf = (v: string) => { const i = v.lastIndexOf('/'); return i > 0 ? { base: v.slice(0, i), suffix: v.slice(i + 1) } : { base: v, suffix: '' } }
const bareName = (name: string, suffix: string) => { const tail = ` (${suffix})`; return suffix && name.toLowerCase().endsWith(tail.toLowerCase()) ? name.slice(0, -tail.length) : name }
export function modelFamilies(list: ModelChoice[]): ModelFamily[] {
  const out: ModelFamily[] = []
  for (const m of list) {
    const { base, suffix } = m.value === 'default' ? { base: 'default', suffix: '' } : baseOf(m.value)
    const f = out.find((x) => x.base === base)
    if (f) { if (suffix) f.variants.push({ suffix, value: m.value }); continue }
    out.push({ base, name: bareName(m.name, suffix), variants: suffix ? [{ suffix, value: m.value }] : [] })
  }
  return out
}
/** 지금 모델의 묶음과 그 깊이. 기본 모델은 실제로 도는 모델(resolved)의 묶음 */
export function familyOf(value: ChatModel, list: ModelChoice[]): { family?: ModelFamily; suffix: string; real?: ModelFamily } {
  const fams = modelFamilies(list)
  if (value === 'default') {
    const resolved = list.find((x) => x.value === 'default')?.resolved
    const r = resolved ? baseOf(resolved) : undefined
    return { family: fams.find((f) => f.base === 'default'), suffix: r?.suffix ?? '', real: r && fams.find((f) => f.base === r.base) }
  }
  const { base, suffix } = baseOf(value)
  return { family: fams.find((f) => f.base === base), suffix }
}
/** 묶음을 고를 때: 지금 깊이가 그 묶음에 있으면 그대로, 없으면 medium, 그것도 없으면 첫째 */
export function pickFamily(f: ModelFamily, suffix: string): ChatModel {
  if (!f.variants.length) return f.base
  return (f.variants.find((v) => v.suffix === suffix) ?? f.variants.find((v) => v.suffix === 'medium') ?? f.variants[0]!).value
}
/** 모델 이름 (깊이 없이): 기본은 "기본 (GPT-6 Astra)" */
export function familyName(value: ChatModel, list: ModelChoice[]): string {
  const { family, real } = familyOf(value, list)
  if (value === 'default') return real ? t(`기본 (${real.name})`, `Default (${real.name})`) : modelName(value, list)
  return family?.name ?? modelName(value, list)
}

/** 모델을 바꿀 때: 새 모델이 지금 생각 깊이를 받지 않으면 보통(없으면 첫째)으로 */
export const fitEffort = (now: ChatEffort, efforts: ChatEffort[]): { effort?: ChatEffort } => (!efforts.length || efforts.includes(now) ? {} : { effort: efforts.includes('medium') ? 'medium' : efforts[0]! })
/** 그 모델이 받는 생각 깊이 (목록에 없는 모델은 기본 셋, 받지 않으면 빈 목록) */
export const effortsOf = (value: ChatModel, list: ModelChoice[]): ChatEffort[] => { const m = list.find((x) => x.value === value); return m ? m.efforts ?? [] : BASIC_EFFORTS }

/**
 * 모델 메뉴 맨 위의 에이전트 줄. fixed = 이미 시작한 대화 (바꾸지 못하고 새 대화에서 고른다).
 * 깔리지 않은 에이전트는 흐리게 「설치 안 됨」 (설정 › 에이전트에 깔 명령)
 */
export function AgentChoices({ agent, fixed, onPick }: { agent: string; fixed?: boolean; onPick(a: AgentKind): void }) {
  const kinds = useAgentKinds()
  const per = useStartPrefs()
  const now = agentOf(agent)
  const shown = fixed ? [now] : AGENT_KINDS
  return <>
    <div className="ac-pop-h">{t('에이전트', 'Agent')}</div>
    {shown.map((a) => {
      const k = kinds?.find((x) => x.id === a)
      const missing = !!k && !k.installed
      // 설정 › 에이전트에서 하는 일을 「검토」로 둔 에이전트는 새 대화를 맡지 않는다 (11/9)
      const review = !fixed && per?.[a]?.role === 'review'
      return (
        <button key={a} role="menuitemradio" aria-checked={now === a} className={now === a ? 'on' : ''} disabled={missing || review || (fixed && now !== a)} data-ui="에이전트 고르기" onClick={() => onPick(a)}>
          <span className="ac-pop-check" aria-hidden>{now === a ? Icon.check : null}</span><AgentChip agent={a} />
          {missing ? <span className="muted ac-key">{t('설치 안 됨', 'Not installed')}</span> : review && <span className="muted ac-key">{t('검토만', 'Review only')}</span>}
        </button>
      )
    })}
    {fixed && <div className="muted ac-pop-note">{t('다른 에이전트는 새 대화에서', 'Pick another agent in a new conversation')}</div>}
  </>
}

/** 에이전트를 바꿀 때 함께 바꾸는 것: 모델 · 생각 깊이는 기본으로, 계획은 Claude만 되니 묻기로 */
export const agentSwitch = (a: AgentKind, trust: Settings['trust']): Partial<Settings> => ({ agent: a, model: a === 'claude-code' ? CLAUDE_START_MODEL : 'default', effort: 'medium', ...(a !== 'claude-code' && trust === 'plan' && { trust: 'ask' as const }) })

const SETTINGS_KEY = 'rw-agent-settings'
/** 새 대화의 처음 값이 쓰는 설정 (대화가 도는 컴퓨터의 값): 에이전트 상한(per)과 대화 종류별 값(kinds) */
export function useStartKinds(): Pick<AgentSettings, 'per' | 'kinds'> | undefined {
  const s = useAgentPrefs()
  const theirs = s?.place?.theirs
  return theirs ? { per: theirs.per, kinds: theirs.kinds ?? s.kinds } : s
}
/** 새 대화에서 사용자가 손댄 칸 (12/1): 이것만 보낸다 */
export type Picked = Partial<Pick<Settings, 'trust' | 'model' | 'effort'>>
/**
 * 새 대화의 설정 (권한 · 모델 · 생각 깊이 · 에이전트). kind = 이 입력란이 여는 대화 종류 (프로젝트 대화 · 앱 고치기).
 * 보이는 값은 설정 › 대화 종류별 설정의 그 종류 값이고(서버를 쓰면 서버의 값), 입력란에서 바꾼 칸만 직접 고른 것으로 보낸다(body).
 * 12/1 전에는 설정 값을 입력란에 한 번 심고 늘 보내서 서버가 「직접 고름」을 가를 수 없었고, 모델 · 노력은 이 브라우저의 마지막 값이 셋째 출처였다.
 * 에이전트만 이 브라우저에 기억한다. 고른 에이전트가 이 컴퓨터에 없으면 깔리고 로그인한 첫째로 (11/8: 설치 파일로 깐 앱에는 Claude가 없고 Codex만 있을 수 있다)
 */
export function useChatSettings(kind: ConvKind, here = false): [Settings, (s: Partial<Settings>) => void, Omit<NewChatBody, 'rid' | 'text'>] {
  const [agent, setAgent] = useState<string>(() => store.get<Partial<Settings>>(SETTINGS_KEY, {}).agent ?? 'claude-code')
  const [picked, setPicked] = useState<Picked>({})
  const start = useStartKinds()
  const per = start?.per
  const ready = readyAgent(agent, useAgentKinds(), (a) => per?.[a]?.role === 'review')
  const pickAgent = (a: string) => { setAgent(a); setPicked({}); store.set(SETTINGS_KEY, { agent: a }) }
  useEffect(() => { if (ready) { setAgent(ready); setPicked({}) } }, [ready])
  // Codex · Gemini는 「기본 모델」 대신 그 에이전트가 지금 쓰는 모델을 보인다 (11/20). 보내지는 않는다
  const models = useModels(agent)
  const resolved = models.find((m) => m.value === 'default')?.resolved
  const ks = start && kindStart(start, kind, agent)
  const claude = isClaude(agent)
  const shown: Settings = {
    agent,
    trust: picked.trust ?? ks?.trust ?? (claude ? 'auto' : 'ask'),
    model: picked.model ?? (claude ? ks?.model ?? CLAUDE_START_MODEL : resolved && models.some((m) => m.value === resolved) ? resolved : 'default'),
    effort: picked.effort ?? ks?.effort ?? 'medium',
  }
  const pref = per?.[agentOf(agent)]
  // 자동 허용: 고른 권한이면 그 에이전트 권한과 같을 때 거기서 고친 값(main과 같음), 아니면 종류의 한 벌. 「읽기만」에는 넓히는 자동 허용을 보내지 않는다 (12/1 검토)
  const auto = picked.trust ? (picked.trust !== 'read' && pref?.auto && picked.trust === pref.trust ? pref.auto : undefined) : ks?.auto
  const change = (s: Partial<Settings>) => {
    if (s.agent && s.agent !== agent) return pickAgent(s.agent)
    setPicked((p) => ({ ...p, ...(s.trust && { trust: s.trust }), ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }) }))
  }
  return [{ ...shown, ...(auto && { auto }) }, change, newChatBody({ picked, here, ks, shown: { ...shown, ...(auto && { auto }) } })]
}

/**
 * 새 대화 요청에 실을 권한 · 모델 · 노력: 입력란에서 바꾼 칸만(나머지는 서버가 종류 값으로).
 * 「이 맥」(here)에서 도는 대화는 서버의 종류 값이 아니라 이 맥 설정으로 정해지므로, 보인 값을 그대로 보낸다 (12/1 검토: 보이는 값 = 쓰이는 값).
 * 「읽기만」을 고르면 자동 허용을 싣지 않는다 (서버도 읽기만은 넓히지 않는다)
 */
export function newChatBody({ picked, here, ks, shown }: { picked: Picked; here: boolean; ks?: { write: 'read' | 'notes'; mode: ChatMode }; shown: Settings }): Omit<NewChatBody, 'rid' | 'text'> {
  const perm = picked.trust ? settingsOf(picked.trust) : here && ks ? { write: ks.write, mode: ks.mode } : {}
  // 고른 「읽기만」이면 자동 허용은 없다(useChatSettings). here의 읽기만에 실린 좁은 자동 허용은 서버가 읽기만의 기본값보다 넓히지 않고 받는다
  const auto = shown.auto && (picked.trust || here) ? { auto: shown.auto } : {}
  return { ...perm, ...auto, ...((picked.model || here) && { model: shown.model }), ...((picked.effort || here) && { effort: shown.effort }), ...(!isClaude(shown.agent) && { agent: agentOf(shown.agent) }) }
}

/** 대화의 종류 = 설정 › 대화 종류별 설정의 줄 (서버 claudeAccounts.ts roleOf와 같은 convKindOf) */
export const accountRoleOf = (c: KindChat): AccountRole => convKindOf(c)
/** 그 종류가 쓰는 계정 (고르지 않은 하위 · 기록은 맡은 일 · 프로젝트 대화의 계정, 서버 claudeAccounts.ts kindAccount와 같다) */
export const kindAccountOf = (book: ClaudeAccounts, role: AccountRole, rid: string): string => {
  const via = book.unset?.includes(role) ? kindVia(role, { rid }) : undefined
  return (via ? book.roles[via] : book.roles[role]) ?? book.base
}

/**
 * 새 대화의 계정 (11/20 "계정 변경도 할 수 있게"): 고르지 않으면 그 대화 종류의 계정(설정 › 에이전트)을 따르고,
 * 입력란 모델 메뉴의 계정에서 고른 것만 이 새 대화에 보낸다(picked). 「설정을 따름」을 고르면 고른 것을 푼다. 나머지 설정은 change로
 */
export function useNewChatAccount(agent: string, role: AccountRole, change: (s: Partial<Settings>) => void) {
  const book = useAgentAccounts(agent === 'codex' ? 'codex' : 'claude').data
  const [acct, setAcct] = useState<{ agent: string; id: string }>()
  const picked = acct?.agent === agent ? acct.id : undefined
  const account = picked ?? (book ? kindAccountOf(book, role, role === 'app' ? APP_RID : '') : undefined)
  const onSettings = (s: Partial<Settings>) => { const { account: a, ...rest } = s; if (a) setAcct(a === KIND_ACCOUNT ? undefined : { agent, id: a }); if (Object.keys(rest).length) change(rest) }
  return { picked, shown: { ...(account && { account }), accountBy: picked ? 'pick' as const : 'kind' as const, accountRole: role }, onSettings }
}

/**
 * 입력란의 계정 (12/1 피드백 「지금 어떤 대화가 어떤 계정으로 도는지는 알아야」): 이 대화가 도는 계정의 이름(name, 모델 단추에 늘 보인다)과
 * 그것이 직접 고른 것인지 대화 종류별 계정을 따른 것인지. 계정이 하나뿐이거나 계정이 없는 에이전트(Gemini)면 undefined
 */
export function useComposerAccount(settings: Settings, rid: string) {
  const claude = useAgentAccounts('claude').data, codex = useAgentAccounts('codex').data
  const book = settings.agent === 'codex' ? codex : claude
  if (settings.account === undefined || !(isClaude(settings.agent) || settings.agent === 'codex') || !book || book.accounts.length < 2) return undefined
  const role = settings.accountRole ?? accountRoleOf({ rid })
  const nameOf = (id: string | undefined) => book.accounts.find((a) => a.id === id)?.name
  const follows = settings.accountBy !== 'pick'
  const name = nameOf(settings.account), roleName = ROLE[role]()[0]
  return {
    name, follows, id: settings.account, accounts: book.accounts.filter((a) => a.login),
    /** 「설정을 따름」 줄 아래 흐린 글: 어느 종류의 설정이고 그 계정이 무엇인지 */
    kind: `${roleName} · ${nameOf(kindAccountOf(book, role, rid)) ?? ''}`,
    tip: name ? (follows ? t(` · 계정: ${name} (${roleName} 설정을 따름)`, ` · account: ${name} (follows the ${roleName} setting)`) : t(` · 계정: ${name} (이 대화에서 직접 고름)`, ` · account: ${name} (picked for this conversation)`)) : '',
  }
}

/** 모델 메뉴 아래 계정 고르기: 맨 위는 대화 종류별 계정을 따름, 그 아래는 이 대화만 쓸 계정. 다음 차례부터, 계정이 달라지면 일하는 중에는 서버가 막는다 */
export function AccountChoices({ a, onPick }: { a: NonNullable<ReturnType<typeof useComposerAccount>>; onPick(id: string): void }) {
  if (a.accounts.length < 2) return null
  return <>
    <div className="ac-pop-h">{t('계정', 'Account')}</div>
    <button role="menuitemradio" aria-checked={a.follows} className={a.follows ? 'on' : ''} data-ui="계정 설정 따름" onClick={() => onPick(a.follows ? '' : KIND_ACCOUNT)}><span className="ac-pop-check" aria-hidden>{a.follows ? Icon.check : null}</span><span className="ac-pop-what"><span>{t('설정을 따름', 'Follow settings')}</span><span className="muted">{a.kind}</span></span></button>
    {a.accounts.map((x) => {
      const on = !a.follows && a.id === x.id
      return <button key={x.id} role="menuitemradio" aria-checked={on} className={on ? 'on' : ''} data-ui="계정 직접 고르기" onClick={() => onPick(on ? '' : x.id)}><span className="ac-pop-check" aria-hidden>{on ? Icon.check : null}</span>{accountLabel(x)}</button>
    })}
  </>
}
