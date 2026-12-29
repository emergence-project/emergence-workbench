import { AGENT_TRUSTS, kindIsolated, kindStart, trustChoices, type AgentTrust } from '@rw/core'
import type { ProjectChatStart } from '@rw/core/contract/research'
import { agentOf, isClaude } from './agentKind'
import { AgentLogo } from './agentLogos'
import { agentName, familyName, projectStart, startIsolated, useAgentPrefs, useModels, useStartKinds } from './AgentPick'
import { CLAUDE_START_MODEL } from './api'
import type { Settings } from './ChatComposer'
import { t } from './i18n'
import { ModelMenu, useEfforts } from './ModelPick'
import { PopButton } from './parts/PopButton'
import { SetRow } from './parts/SetRow'
import { TRUST_NAME, TrustMenu } from './TrustMenu'

const TRUST = (v: AgentTrust): ProjectChatStart['trust'] => (v === 'edit' ? undefined : v)
const AGENT = (v: string): ProjectChatStart['agent'] => (v === 'claude-code' || v === 'codex' || v === 'gemini' ? v : undefined)

/**
 * 이 프로젝트의 새 대화가 시작하는 값 두 줄 (명세 171 고급 설정): 에이전트 · 모델 · 노력과 대화 권한. 메뉴는 대화 입력란의 것과 같다(ModelMenu · TrustMenu).
 * 고르지 않은 칸은 앱의 대화 기본 설정을 따르고 「앱 기본 (…)」으로 보인다. 새 프로젝트 창과 프로젝트 수정 창이 함께 쓴다
 */
export function ProjectStartRows({ value, disabled, onChange }: { value: ProjectChatStart; disabled?: boolean; onChange(next: ProjectChatStart): void }) {
  const start = useStartKinds(), mine = useAgentPrefs()
  const agent = value.agent ?? AGENT(mine?.agent ?? '') ?? 'claude-code', claude = isClaude(agent)
  const models = useModels(agent)
  const app = start && kindStart(start, 'project', agent, undefined, kindIsolated(mine?.isolation, 'project'))
  const isolated = startIsolated(mine, 'project', agent, false)
  const appTrust = app?.trust ?? (claude ? 'auto' : 'ask')
  const own = projectStart({ ...value, agent }, agent, appTrust)
  const resolved = models.find((m) => m.value === 'default')?.resolved
  const settings: Settings = {
    agent, ...(isolated && { isolated }), trust: own.trust ?? appTrust,
    model: own.model ?? (claude ? app?.model ?? CLAUDE_START_MODEL : resolved && models.some((m) => m.value === resolved) ? resolved : 'default'),
    effort: own.effort ?? app?.effort ?? 'medium',
  }
  const { now } = useEfforts(settings)
  const model = familyName(settings.model, models), what = now ? `${model} · ${now}` : model
  const picked = !!(value.agent || value.model || value.effort)
  const change = (s: Partial<Settings>) => {
    const { trust } = value
    // 에이전트를 바꾸면 그 에이전트가 하지 못하는 권한은 함께 푼다
    if (s.agent && s.agent !== agent) return onChange({ agent: AGENT(agentOf(s.agent)), ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }), ...(trust === 'read' && { trust }) })
    onChange({ ...value, agent, model: s.model ?? value.model ?? settings.model, effort: s.effort ?? value.effort ?? settings.effort })
  }
  const label = picked ? what : t(`앱 기본 (${what})`, `App default (${what})`)
  return <>
    <SetRow ui="새 대화의 에이전트" name={t('에이전트 · 모델 · 노력', 'Agent · model · effort')} desc={t('이 프로젝트의 새 대화가 시작하는 값', 'What new conversations of this project start with')}>
      <PopButton chip down ui="새 대화의 모델 고르기" disabled={disabled} tip={t(`에이전트 · 모델 · 노력: ${agentName(agent)} · ${what}`, `Agent · model · effort: ${agentName(agent)} · ${what}`)}
        label={<><AgentLogo agent={agent} /><span className="pop-chip-t">{label}</span></>}>
        {(close) => <ModelMenu settings={settings} account={undefined} onSettings={change} onReset={picked ? () => onChange(value.trust ? { trust: value.trust } : {}) : undefined} close={close} />}
      </PopButton>
    </SetRow>
    <SetRow ui="새 대화의 권한" name={t('대화 권한', 'Permissions')} desc={t('묻지 않고 하는 범위. 늘 묻는 일은 그대로 묻습니다', 'What runs without asking. Things that always ask still ask')}>
      <PopButton chip down wide ui="새 대화의 권한 고르기" disabled={disabled} tip={t(`권한: ${TRUST_NAME[settings.trust]}`, `Permissions: ${TRUST_NAME[settings.trust]}`)}
        label={<span className="pop-chip-t">{own.trust ? TRUST_NAME[own.trust] : t(`앱 기본 (${TRUST_NAME[appTrust]})`, `App default (${TRUST_NAME[appTrust]})`)}</span>}>
        {(close) => <TrustMenu list={trustChoices({ isolated, claude })} now={settings.trust} close={close}
          blocked={(v) => (!claude && AGENT_TRUSTS.indexOf(v) > AGENT_TRUSTS.indexOf(appTrust) ? t(`설정 › 대화 기본 설정의 ${agentName(agent)} 권한보다 넓어 고를 수 없습니다`, `Wider than the ${agentName(agent)} permission in Settings › Conversation defaults`) : undefined)}
          onPick={(v) => onChange({ ...value, trust: TRUST(v) })} onReset={value.trust ? () => { const { trust: _, ...rest } = value; onChange(rest) } : undefined} />}
      </PopButton>
    </SetRow>
  </>
}
