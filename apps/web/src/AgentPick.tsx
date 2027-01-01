// 에이전트 대화의 에이전트 · 모델 고르기 (AgentChats.tsx에서 나눔, 10/30 "Codex · Gemini 연결", 시안 https://claude.ai/artifact/3NBbEmtfj3LYnw4J2ypr4u)
// 대화를 시작할 때 Claude · Codex · Gemini 중 하나를 고르고, 시작한 대화는 그 에이전트로 고정한다 (세션이 에이전트마다 따로라서)
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { accountKindOf, AGENT_TRUSTS, andAuto, convKindOf, kindIsolated, kindStart, kindVia, permOf, type AgentTrust, type ConvKind, type KindChat } from '@rw/core'
import type { AgentSettings } from '@rw/core/contract/settings'
import type { ProjectChatStart } from '@rw/core/contract/research'
import { agentChatsApi, APP_RID, devicesApi, CLAUDE_START_MODEL, type AccountRole, type AgentKind, type ChatEffort, type ChatModel, type ClaudeAccounts, type ModelChoice, type NewChatBody } from './api'
import { agentSettingsQuery } from './agentSettingsQuery'
import { t } from './i18n'
import { AgentLogo } from './agentLogos'
import { qk } from './queries'
import { obj, store, str } from './store'
import { KIND_ACCOUNT, ROLE, useAgentAccounts } from './ClaudeAccountsSettings'
import type { Settings } from './ChatComposer'
import { settingsOf } from './chatTrust'
import { agentOf, isClaude } from './agentKind'
import { knownModel } from './modelLines'

export const AGENT_KINDS: AgentKind[] = ['claude-code', 'codex', 'gemini']
export const AGENT_NAME: Record<AgentKind, string> = { 'claude-code': 'Claude', codex: 'Codex', gemini: 'Gemini CLI' }
const AGENT_CLASS: Record<string, string> = { 'claude-code': 'cc', codex: 'cx', gemini: 'gm' }
/** 더하지 않아도 있는 Google의 에이전트 (12/30 사용자 결정). 사용자가 더하던 때의 id 그대로라 그 대화를 잇는다 */
export const ANTIGRAVITY: AgentKind = 'x-Antigravity'
/**
 * 새 일(새 대화 · 방 초대 · 토론 · 검토)에 권할 에이전트 (12/30 사용자 결정): 그 컴퓨터의 목록에서 새 일을 받지 않는 것(API 키 없는 Gemini CLI)만 뺀다.
 * 목록을 아직 못 받았으면 기본 제공 셋. keep = 이미 고른 것이라 빠지지 않는 것
 */
export function agentsForNew(kinds: readonly { id: AgentKind; existingOnly?: boolean }[] | undefined, keep?: AgentKind): AgentKind[] {
  return kinds?.filter((k) => !k.existingOnly || k.id === keep).map((k) => k.id) ?? [...new Set<AgentKind>(['claude-code', 'codex', ANTIGRAVITY, ...(keep ? [keep] : [])])]
}
/** 에이전트 이름: 기본 제공 셋, 사용자가 더한 것은 그 이름 */
export const agentName = (a: AgentKind): string => AGENT_NAME[a] ?? a.replace(/^x-/, '')

/** 에이전트 이름 표: 로고와 이름 (11/9 사용자 "에이전트별 아이콘으로", 디자인 문서 2절) */
export function AgentChip({ agent }: { agent: string }) {
  const a = agentOf(agent)
  return <span className={`ag-chip logo ${AGENT_CLASS[a] ?? 'cu'}`}><AgentLogo agent={a} />{agentName(a)}</span>
}

const BASIC_EFFORTS: ChatEffort[] = ['low', 'medium', 'high']
/** 맥의 Claude Code에게 모델을 묻지 못했을 때 (별칭 넷). Codex · Gemini는 기본 하나 */
const FALLBACK_MODELS: ModelChoice[] = [
  { value: 'opus', name: 'Opus', desc: '', efforts: BASIC_EFFORTS },
  { value: 'sonnet', name: 'Sonnet', desc: '', efforts: BASIC_EFFORTS },
  { value: 'haiku', name: 'Haiku', desc: '', efforts: BASIC_EFFORTS },
]
const FALLBACK_OTHER: ModelChoice[] = [{ value: 'default', name: t('기본 모델', 'Default model'), desc: '', efforts: [] }]

/**
 * 에이전트 · 모델 목록을 어느 컴퓨터에 묻는가 (12/30): 설치 · 로그인 · 더한 에이전트는 컴퓨터마다라, 대화가 도는 컴퓨터의 것을 보인다.
 * here = 「이 컴퓨터」에서 도는 대화나 이 컴퓨터의 설정. 서버를 쓰지 않으면 어느 쪽이든 이 컴퓨터라 한 번만 읽는다.
 * server = 서버에 묻는 때의 서버 이름.
 * 어디서 도는지 아직 모르면 이 컴퓨터의 것은 이 컴퓨터에 묻는다: 그냥 물으면 서버가 답해, 이 컴퓨터의 설정에 서버의 목록과 삭제 단추가 잠깐 나왔다 (12/30 검토)
 */
export function useAgentPlace(here = false): { here: boolean; server?: string } {
  const p = useQuery({ queryKey: qk.chatPlace, queryFn: devicesApi.chatPlace, refetchInterval: 60_000 }).data
  if (!p) return { here }
  if (!p.remote) return { here: false }
  return here ? { here: true } : { here: false, server: p.server?.label ?? p.server?.machine ?? t('서버', 'Server') }
}
/** 고를 수 있는 모델: 그 에이전트가 아는 것 (Claude는 버전까지, 예: Opus 5.5 · Opus 5) */
export function useModels(agent?: string, onHere = false): ModelChoice[] {
  const a = agentOf(agent), { here } = useAgentPlace(onHere)
  const got = useQuery({ queryKey: qk.agentModels(a, here), queryFn: () => agentChatsApi.models(a, here), staleTime: (q) => (q.state.data?.length ? 30 * 60_000 : 30_000) }).data
  return got?.length ? got : a === 'claude-code' ? FALLBACK_MODELS : FALLBACK_OTHER
}
/** 설정 › 에이전트 (에이전트마다 시작 권한 · 자동 허용 · 하는 일, 저절로 검토, 11/9) */
export function useAgentPrefs() {
  return useQuery(agentSettingsQuery).data
}
/** 대화를 맡길 수 있는 에이전트: 새 대화가 도는 컴퓨터(서버)의 것. onHere = 이 컴퓨터의 것 (이 컴퓨터에서 도는 대화 · 이 컴퓨터의 설정) */
export function useAgentKinds(onHere = false) {
  const { here } = useAgentPlace(onHere)
  return useQuery({ queryKey: here ? qk.agentKindsHere : qk.agentKinds, queryFn: () => agentChatsApi.agents(here), staleTime: 5 * 60_000 }).data
}
/**
 * 아무도 에이전트를 고르지 않은 새 대화가 처음 값(Claude) 대신 시작할 에이전트. 고른 에이전트에는 쓰지 않는다 (useChatSettings).
 * - 고른 것이 이 컴퓨터에 없으면: 깔리고 로그인한 첫째(로그인을 모르면 깔린 첫째).
 * - 깔렸지만 로그인하지 않았으면(12/12, 명세 85): 로그인한 것이 확실한 다른 에이전트가 있을 때만 그것으로. 예: Claude는 앱에 딸려 오지만 로그인하지 않았고 Gemini 키만 넣은 컴퓨터.
 * 목록을 아직 못 받았거나 바꿀 것이 없으면 undefined
 */
export function readyAgent(now: string, all: { id: AgentKind; installed: boolean; login?: boolean; existingOnly?: boolean }[] | undefined): AgentKind | undefined {
  if (!all) return undefined
  const mine = all.find((k) => k.id === agentOf(now)), kinds = all.filter((k) => !k.existingOnly)
  if (!mine) return undefined
  if (mine.installed && mine.login === false) return kinds.find((k) => k.id !== mine.id && k.installed && k.login === true)?.id
  if (mine.installed) return undefined
  const pick = kinds.find((k) => k.installed && k.login === true) ?? kinds.find((k) => k.installed && k.login !== false) ?? kinds.find((k) => k.installed)
  return pick && pick.id !== mine.id ? pick.id : undefined
}
/** 이 브라우저가 기억하는 입력란의 에이전트 (없으면 undefined: 설정 › 대화 기본 설정의 기본 에이전트를 따른다) */
export const AGENT_PICK_KEY = 'rw-agent-settings'
export const rememberAgent = (a: AgentKind) => store.set(AGENT_PICK_KEY, { agent: a })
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
 * 12월부터는 gpt-6.3-astra[ultra] 꼴로도 보낸다(12/23). opus[1m]처럼 깊이가 아닌 대괄호는 나누지 않는다.
 * Claude처럼 깊이를 따로 받는 모델은 variants가 없다.
 */
export type ModelFamily = { base: string; name: string; variants: { suffix: string; value: ChatModel }[] }
const BRACKET = /^(.+)\[(minimal|low|medium|high|xhigh|max|ultra)\]$/
const baseOf = (v: string) => {
  const [, base, suffix] = BRACKET.exec(v) ?? []
  if (base && suffix) return { base, suffix }
  const i = v.lastIndexOf('/')
  return i > 0 ? { base: v.slice(0, i), suffix: v.slice(i + 1) } : { base: v, suffix: '' }
}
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
  const { base, suffix } = baseOf(knownModel(value, list))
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
export const effortsOf = (value: ChatModel, list: ModelChoice[]): ChatEffort[] => { const id = knownModel(value, list), m = list.find((x) => x.value === id); return m ? m.efforts ?? [] : BASIC_EFFORTS }

/** 에이전트를 바꿀 때 함께 바꾸는 것: 모델 · 생각 깊이는 기본으로, 계획은 Claude만 되니 묻기로 */
export const agentSwitch = (a: AgentKind, trust: Settings['trust']): Partial<Settings> => ({ agent: a, model: a === 'claude-code' ? CLAUDE_START_MODEL : 'default', effort: 'medium', ...(a !== 'claude-code' && trust === 'plan' && { trust: 'ask' as const }) })

/** 새 대화의 처음 값이 쓰는 설정 (대화가 도는 컴퓨터의 값): 격리가 없는 대화의 권한(per)과 새 대화의 값(kinds) */
export function useStartKinds(): Pick<AgentSettings, 'per' | 'kinds' | 'free' | 'start'> | undefined {
  const s = useAgentPrefs()
  const theirs = s?.place?.theirs
  return theirs ? { per: theirs.per, kinds: theirs.kinds ?? s.kinds, ...(theirs.kinds ? { ...(theirs.free && { free: theirs.free }), ...(theirs.start && { start: theirs.start }) } : { ...(s.free && { free: s.free }), ...(s.start && { start: s.start }) }) } : s
}
/**
 * 새 대화가 OS 격리 안에서 돌 것을 아는가 (명세 138): 그 종류의 격리가 켜져 있고 띄울 수 있는 Claude 대화만 안다.
 * 모르면(Codex는 열어 봐야 안다, 「이 맥」에서 도는데 받은 값이 서버의 것) undefined: 입력란은 「묻기」도 보인다
 */
export function startIsolated(s: Pick<AgentSettings, 'isolation' | 'place'> | undefined, kind: ConvKind, agent: string, here: boolean): true | undefined {
  if (!s?.isolation || !isClaude(agent) || (here && !!s.place)) return undefined
  return s.isolation.ready && !s.isolation.unproven && s.isolation.kinds[kind] === 'on' ? true : undefined
}
/**
 * 열린 대화가 OS 격리 안에서 도는 것을 아는가: 세션을 연 적이 있으면 그때 적힌 값(chat.isolated)이고,
 * 아직 없으면(만든 직후, 이 칸이 생기기 전에 만든 대화) 새 대화와 같은 판정을 쓴다. 메뉴가 넷으로 보이다가 한 번 돈 뒤 셋으로 줄지 않게.
 * 어디서 도는지 모르면(서버가 따로 있음) 모르는 것으로 본다: 입력란은 「묻기」도 보인다
 */
export function chatIsolated(chat: KindChat & { agent: string; isolated?: boolean }, s: Pick<AgentSettings, 'isolation' | 'place'> | undefined): true | undefined {
  if (chat.isolated !== undefined) return chat.isolated || undefined
  return startIsolated(s, convKindOf(chat), chat.agent, true)
}
/**
 * 프로젝트에 정해 둔 시작 값 가운데 이 에이전트로 여는 대화에 쓰는 것 (서버 withProjectStart와 같은 규칙):
 * 모델 · 노력은 같은 에이전트일 때만. 계획은 Claude만 된다. Codex · Gemini는 앱의 시작 권한(app)보다 넓게 시작하지 않는다
 */
export function projectStart(own: ProjectChatStart | undefined, agent: string, app: AgentTrust | undefined): Pick<ProjectChatStart, 'trust' | 'model' | 'effort'> {
  if (!own) return {}
  const mine = agentOf(agent) === (own.agent ?? 'claude-code'), claude = isClaude(agent)
  const trust = own.trust === 'plan' && !claude ? 'ask' : own.trust
  const wide = !claude && !!trust && !!app && AGENT_TRUSTS.indexOf(trust) > AGENT_TRUSTS.indexOf(app)
  return { ...(trust && !wide && { trust }), ...(mine && own.model && { model: own.model }), ...(mine && own.effort && { effort: own.effort }) }
}
/** 새 대화에서 사용자가 손댄 칸 (12/1): 이것만 보낸다 */
export type Picked = Partial<Pick<Settings, 'trust' | 'model' | 'effort'>>
/**
 * 새 대화의 설정 (권한 · 모델 · 생각 깊이 · 에이전트). kind = 이 입력란이 여는 대화 종류 (프로젝트 대화 · 앱 고치기).
 * 보이는 값은 설정 › 대화 기본 설정의 값이고(서버를 쓰면 서버의 값), 입력란에서 바꾼 칸만 직접 고른 것으로 보낸다(body).
 * 12/1 전에는 설정 값을 입력란에 한 번 심고 늘 보내서 서버가 「직접 고름」을 가를 수 없었고, 모델 · 노력은 이 브라우저의 마지막 값이 셋째 출처였다.
 * 에이전트만 이 브라우저에 기억한다. 기억한 것이 없으면 설정 › 대화 기본 설정의 기본 에이전트(12/12, 명세 85), 그것도 없으면 Claude.
 * first = 기억한 것보다 먼저 볼 에이전트 (작업 머리말의 agent, 명세 108).
 * own = 그 프로젝트에 정해 둔 시작 값 (명세 171). 직접 고른 것보다 뒤, 앱의 값보다 앞이고, 보내지 않는다: 서버가 같은 값을 채운다(agentStartTrust.ts withProjectStart)
 * 아무도 고르지 않았고 Claude를 쓸 수 없으면 쓸 수 있는 것으로 시작한다(readyAgent, 11/8: 설치 파일로 깐 앱에는 Claude가 없고 Codex만 있을 수 있다).
 * 고른 에이전트는 대화가 도는 컴퓨터에 없어도 바꾸지 않는다: 모델 단추의 점과 메뉴가 까닭을 보인다 (12/30 사용자 「특정 기기에 없는 에이전트를 다른 에이전트로 임의 변경하지 않는다」)
 */
export function useChatSettings(kind: ConvKind, here = false, first?: AgentKind, own?: ProjectChatStart): [Settings, (s: Partial<Settings>) => void, Omit<NewChatBody, 'rid' | 'text'>] {
  const [kept] = useState<string | undefined>(() => store.get<string | undefined>(AGENT_PICK_KEY, undefined, (v) => str(obj(v)?.agent)))
  const [hand, setAgent] = useState<string>()
  const [picked, setPicked] = useState<Picked>({})
  // 시작 값이 다른 프로젝트로 바꾸면 손댄 것을 풀고 그 프로젝트의 값으로 다시 시작한다
  const ownKey = JSON.stringify(own ?? {}), [seen, setSeen] = useState(ownKey)
  if (seen !== ownKey) { setSeen(ownKey); setAgent(undefined); setPicked({}) }
  // 보이는 값 = 그 대화가 도는 컴퓨터의 값: 서버에서 돌면 서버 값(theirs), 「이 맥」이면 이 맥 값(맞춘 맥은 서버 값과 같게 맞춰 둔다, routes/settings.ts)
  const server = useStartKinds(), mine = useAgentPrefs()
  const kinds = useAgentKinds(here)
  const agent = hand ?? first ?? own?.agent ?? kept ?? mine?.agent ?? readyAgent('claude-code', kinds) ?? 'claude-code'
  const start = here ? mine : server
  const per = start?.per
  const pickAgent = (a: string) => { setAgent(a); setPicked({}); rememberAgent(agentOf(a)) }
  // Codex · Gemini는 「기본 모델」 대신 그 에이전트가 지금 쓰는 모델을 보인다 (11/20). 보내지는 않는다
  const models = useModels(agent, here)
  const resolved = models.find((m) => m.value === 'default')?.resolved
  // 새 설치의 처음 권한은 대화가 도는 컴퓨터의 격리로 정한다 (서버를 쓰는 맥의 「이 맥」 대화는 이 맥의 격리)
  const iso = here && mine?.place ? mine.place.here : mine?.isolation
  const ks = start && kindStart(start, kind, agent, kind === 'app' ? APP_RID : undefined, kindIsolated(iso, kind))
  const claude = isClaude(agent)
  const isolated = startIsolated(mine, kind, agent, here)
  const project = projectStart(own, agent, ks?.trust)
  const shown: Settings = {
    agent, ...(isolated && { isolated }),
    trust: picked.trust ?? project.trust ?? ks?.trust ?? (claude ? 'auto' : 'ask'),
    model: picked.model ?? project.model ?? (claude ? ks?.model ?? CLAUDE_START_MODEL : resolved && models.some((m) => m.value === resolved) ? resolved : 'default'),
    effort: picked.effort ?? project.effort ?? ks?.effort ?? 'medium',
  }
  const id = agentOf(agent)
  const pref = id === 'claude-code' || id === 'codex' || id === 'gemini' ? per?.[id] : undefined
  // 자동 허용: 고른 권한이면 그 에이전트 권한과 같을 때 거기서 고친 값(기본값보다 좁은 칸만, 명세 138), 아니면 종류의 한 벌. 「읽기만」에는 넓히는 자동 허용을 보내지 않는다 (12/1 검토)
  const auto = picked.trust ? (picked.trust !== 'read' && pref?.auto && picked.trust === pref.trust ? andAuto(permOf(pref.trust).auto, pref.auto) : undefined) : ks?.auto
  const change = (s: Partial<Settings>) => {
    if (s.agent && s.agent !== agent) return pickAgent(s.agent)
    if (s.agent) { setAgent(s.agent); rememberAgent(agentOf(s.agent)) }
    setPicked((p) => ({ ...p, ...(s.trust && { trust: s.trust }), ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }) }))
  }
  return [{ ...shown, ...(auto && { auto }) }, change, newChatBody({ picked, shown: { ...shown, ...(auto && { auto }) } })]
}

/**
 * 새 대화 요청에 실을 권한 · 모델 · 노력: 입력란에서 바꾼 칸만(나머지는 그 대화가 도는 컴퓨터가 종류 값으로). 「이 맥」(here) 대화도 같다:
 * 그 대화는 이 맥 서버가 이 맥 값으로 정하고, 입력란도 이 맥 값을 보인다(useChatSettings, 12/1 재검토).
 * 고른 「읽기만」에는 자동 허용을 싣지 않는다 (서버도 읽기만은 넓히지 않는다)
 */
export function newChatBody({ picked, shown }: { picked: Picked; shown: Settings }): Omit<NewChatBody, 'rid' | 'text'> {
  return { ...(picked.trust && settingsOf(picked.trust)), ...(picked.trust && shown.auto && { auto: shown.auto }), ...(picked.model && { model: shown.model }), ...(picked.effort && { effort: shown.effort }), ...(!isClaude(shown.agent) && { agent: agentOf(shown.agent) }) }
}

/** 대화의 종류 (서버 claudeAccounts.ts roleOf와 같은 convKindOf) */
export const accountRoleOf = (c: KindChat): AccountRole => accountKindOf(convKindOf(c))
/** 그 대화가 따르는 계정: 기본 계정, 중앙은 고른 계정 (옛 계정을 그대로 쓰는 동안은 그 종류의 것. 고르지 않은 하위 · 기록은 맡은 일 · 프로젝트 대화의 계정, 서버 claudeAccounts.ts kindAccount와 같다) */
export const kindAccountOf = (book: ClaudeAccounts, role: AccountRole, rid: string): string => {
  const via = book.unset?.includes(role) ? kindVia(role, { rid }) : undefined
  return (via ? book.roles[via] : book.roles[role]) ?? book.base
}

/**
 * 새 대화의 계정 (11/20 "계정 변경도 할 수 있게"): 고르지 않으면 기본 계정(설정 › 에이전트)을 따르고,
 * 입력란 모델 메뉴의 계정에서 고른 것만 이 새 대화에 보낸다(picked). 「설정을 따름」을 고르면 고른 것을 푼다. 나머지 설정은 change로
 */
export function useNewChatAccount(agent: string, role: AccountRole, change: (s: Partial<Settings>) => void, onHere = false) {
  const { here } = useAgentPlace(onHere), book = useAgentAccounts(agent === 'codex' ? 'codex' : 'claude', true, here).data
  const [acct, setAcct] = useState<{ agent: string; id: string }>()
  const picked = acct?.agent === agent ? acct.id : undefined
  const account = picked ?? (book ? kindAccountOf(book, role, role === 'app' ? APP_RID : '') : undefined)
  const onSettings = (s: Partial<Settings>) => { const { account: a, ...rest } = s; if (a) setAcct(a === KIND_ACCOUNT ? undefined : { agent, id: a }); if (Object.keys(rest).length) change(rest) }
  return { picked, shown: { ...(account && { account }), accountBy: picked ? 'pick' as const : 'kind' as const, accountRole: role }, onSettings }
}

/**
 * 중앙을 처음 열 때의 에이전트 · 모델 · 노력 · 계정 (중앙 시작 · 사이드바 입력란). 에이전트는 고르지 않고 새 대화의 기본 에이전트(명세 85)를 따른다:
 * 전에는 늘 Claude로 보이고 열려, Codex만 연결한 사람은 첫 중앙 대화를 쓸 수 없었다. body = 보낼 것: 바꾼 칸과, Claude가 아닐 때만 에이전트
 */
export function useCentralStart(): { settings: Settings; onSettings(s: Partial<Settings>): void; body: { agent?: AgentKind; model?: string; effort?: ChatEffort; account?: string } } {
  const [start, setStart] = useState<{ model?: string; effort?: ChatEffort }>({})
  const kinds = useStartKinds(), here = useAgentKinds(), agent = agentOf(useAgentPrefs()?.agent ?? readyAgent('claude-code', here) ?? 'claude-code')
  const shown = kinds ? kindStart(kinds, 'central', agent) : undefined
  const acc = useNewChatAccount(agent, 'central', (s) => setStart((o) => ({ ...o, ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }) })))
  return {
    settings: { trust: 'read', agent, model: start.model ?? shown?.model ?? (isClaude(agent) ? CLAUDE_START_MODEL : 'default'), effort: start.effort ?? shown?.effort ?? 'medium', ...acc.shown },
    onSettings: acc.onSettings,
    body: { ...(!isClaude(agent) && { agent }), ...start, ...(acc.picked && { account: acc.picked }) },
  }
}

/**
 * 입력란의 계정 (12/1 피드백 「지금 어떤 대화가 어떤 계정으로 도는지는 알아야」): 이 대화가 도는 계정의 이름(name, 모델 단추에 늘 보인다)과
 * 그것이 직접 고른 것인지 설정을 따른 것인지. 계정이 하나뿐이거나 계정이 없는 에이전트(Gemini)면 undefined
 */
export function useComposerAccount(settings: Settings, rid: string, onHere = false) {
  const { here } = useAgentPlace(onHere), claude = useAgentAccounts('claude', true, here).data, codex = useAgentAccounts('codex', true, here).data
  const book = settings.agent === 'codex' ? codex : claude
  if (settings.account === undefined || !(isClaude(settings.agent) || settings.agent === 'codex') || !book || book.accounts.length < 2) return undefined
  const role = settings.accountRole ?? accountRoleOf({ rid })
  const nameOf = (id: string | undefined) => book.accounts.find((a) => a.id === id)?.name
  const follows = settings.accountBy !== 'pick'
  const name = nameOf(settings.account)
  // 중앙이 쓸 계정을 따로 골랐거나 옛 계정을 그대로 쓰는 동안만 종류의 이름, 아니면 「기본」
  const roleName = book.unset && (book.unset.includes(role) || !book.old?.held && role !== 'central') ? t('기본', 'Default') : ROLE[role]()[0]
  return {
    name, follows, id: settings.account, 
    // 로그인이 만료된 계정도 지금 도는 계정이면 남긴다: 둘뿐일 때 메뉴가 사라져 다른 계정으로 바꾸지 못하지 않게
    accounts: book.accounts.filter((a) => a.login || a.id === settings.account),
    /** 「설정을 따름」 줄 아래 흐린 글: 어느 설정이고 그 계정이 무엇인지 */
    kind: `${roleName} · ${nameOf(kindAccountOf(book, role, rid)) ?? ''}`,
    tip: name ? (follows ? t(` · 계정: ${name} (${roleName} 설정을 따름)`, ` · account: ${name} (follows the ${roleName} setting)`) : t(` · 계정: ${name} (이 대화에서 직접 고름)`, ` · account: ${name} (picked for this conversation)`)) : '',
  }
}
