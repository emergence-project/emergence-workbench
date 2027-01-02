import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import type { ClaudeUpdated } from '@rw/core/contract/agentChats'
import { agentChatsApi, type AgentKind, type ChatEffort, type ModelChoice } from './api'
import { qk } from './queries'
import type { Settings } from './ChatComposer'
import { AgentChip, agentName, agentsForNew, agentSwitch, effortsOf, familyName, familyOf, fitEffort, modelFamilies, pickFamily, readyAgent, useAgentKinds, useAgentPlace, useComposerAccount, useModels, type ModelFamily } from './AgentPick'
import { latestModels } from './modelLines'
import { agentOf } from './agentKind'
import { AgentLogo } from './agentLogos'
import { troubleForNew, troubleIn, TROUBLE_NAME, troubleRoute } from './agentTrouble'
import { accountLabel, KIND_ACCOUNT } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { PopButton } from './parts/PopButton'
import { Segmented } from './parts/Segmented'
import { href, type Route } from './router'

export const EFFORT_NAME: Record<ChatEffort, string> = { low: t('노력 낮음', 'Low effort'), medium: t('노력 보통', 'Medium effort'), high: t('노력 높음', 'High effort'), xhigh: t('노력 더 높음', 'Extra-high effort'), max: t('노력 최대', 'Max effort') }
/** Codex 모델 id 뒤의 깊이 이름 (모르는 깊이는 그대로) */
export const effortLabel = (suffix: string) => Object.entries(EFFORT_NAME).find(([k]) => k === suffix)?.[1] ?? (suffix ? t(`노력 ${suffix}`, `Effort ${suffix}`) : t('노력 기본', 'Default effort'))
/** 「노력」 단과 알약에 쓰는 짧은 이름 */
const EFFORT_SHORT: Record<ChatEffort, string> = { low: t('낮음', 'Low'), medium: t('보통', 'Medium'), high: t('높음', 'High'), xhigh: t('더 높음', 'Extra high'), max: t('최대', 'Max') }
const effortShort = (suffix: string) => Object.entries(EFFORT_SHORT).find(([k]) => k === suffix)?.[1] ?? (suffix || t('기본', 'Default'))

type Pick = (s: Partial<Settings>) => void
type Account = ReturnType<typeof useComposerAccount>
/** 지금 도는 계정의 로그인이 풀렸는지 (풀려도 지금 계정은 목록에 남는다) */
const signedOut = (a: Account) => !!a?.accounts.some((x) => x.id === a.id && !x.login)

/** 지금 고른 모델이 받는 노력. Claude는 effort 칸, Codex는 모델 id 뒤의 깊이(gpt-…/high): 기본 모델이면 실제로 도는 모델의 깊이를 고르면 그 모델로 바뀐다 */
export function useEfforts(settings: Settings, here = false) {
  const models = useModels(settings.agent, here)
  const fam = familyOf(settings.model, models)
  const variants = (fam.family?.variants.length ? fam.family : fam.real)?.variants ?? []
  const deep = variants.length > 1
  const list: { key: string; name: string; on: boolean; pick: Partial<Settings> }[] = deep
    ? variants.map((v) => ({ key: v.value, name: effortShort(v.suffix), on: v.suffix === fam.suffix, pick: { model: v.value } }))
    : effortsOf(settings.model, models).map((m) => ({ key: m, name: EFFORT_SHORT[m], on: settings.effort === m, pick: { effort: m } }))
  return { models, fam, list, now: !list.length ? '' : deep ? effortShort(fam.suffix) : EFFORT_SHORT[settings.effort] }
}

function Choice({ on, ui, disabled, onClick, children }: { on: boolean; ui?: string; disabled?: boolean; onClick(): void; children: ReactNode }) {
  return <button role="menuitemradio" aria-checked={on} className={on ? 'on' : ''} disabled={disabled} data-ui={ui} onClick={onClick}><span className="ac-pop-check" aria-hidden>{on ? Icon.check : null}</span>{children}</button>
}

/**
 * 에이전트 · 모델 · 노력을 한 번에 고르는 알약과 메뉴 (12/23 피드백 「모델 선택창을 깔끔하게」, 할 일 118). 대화 입력란(ChatComposer.tsx)과 작업을 새 대화에 맡기는 창(TaskStart.tsx)이 같은 것을 쓴다 (명세 108).
 * 왼쪽 단을 고르면 오른쪽 단이 바뀌고, 고른 뒤에도 열려 있다(바깥 누르기 · Esc로 닫음). fixed = 이미 시작한 대화라 에이전트는 바꾸지 못한다. here = 서버가 아니라 이 컴퓨터에서 도는 대화 (목록이 컴퓨터마다다)
 */
export function ModelPick({ settings, rid, fixed, here = false, onSettings, sheet, trust }: { settings: Settings; rid: string; fixed?: boolean; here?: boolean; onSettings: Pick; /** 폰의 대화 입력란: 메뉴 대신 시트로 (2027-01-02 시안 phone-composer) */ sheet?: boolean; /** 그 시트에 함께 두는 권한: 지금 권한은 알약 안의 아이콘으로 늘 보인다 */ trust?: { icon: ReactNode; name: string; part(close: () => void): ReactNode } }) {
  const { models, now } = useEfforts(settings, here)
  const account = useComposerAccount(settings, rid, here)
  const agent = agentOf(settings.agent)
  const kinds = useAgentKinds(here)
  const bad = signedOut(account) || !!(fixed ? troubleIn : troubleForNew)(kinds, agent)
  const model = familyName(settings.model, models)
  const what = now ? `${model} · ${now}` : model
  return (
    <PopButton pill ui="모델 고르기" tip={t(`에이전트 · 모델 · 노력: ${agentName(agent)} · ${what}`, `Agent · model · effort: ${agentName(agent)} · ${what}`) + (account?.tip ?? '')}
      sheet={!sheet ? undefined : trust ? t('모델과 권한', 'Model and permissions') : t('모델', 'Model')}
      label={<><AgentLogo agent={agent} /><span className="ac-pop-text">{what}</span>{account?.name && <span className="ac-pop-acct muted" data-ui="입력란 계정">{account.name}</span>}{trust && <span className="ac-pop-ico" role="img" data-ui="입력란 권한" aria-label={t(`권한: ${trust.name}`, `Permissions: ${trust.name}`)}>{trust.icon}</span>}{bad && <span className="turn-dot" role="img" aria-label={t('설정이 덜 됨', 'Setup needed')} />}<span aria-hidden>▾</span></>}>
      {(close) => <ModelMenu settings={settings} account={account} fixed={fixed} here={here} onSettings={onSettings} close={close} sheet={sheet} trust={trust?.part(close)} />}
    </PopButton>
  )
}

/** 방 참가자 한 명의 모델 · 노력 알약 (12/26, CentralRoom.tsx 「참가와 권한」): 에이전트는 그 줄이 정하므로 로고 · 계정 없이 모델 · 노력만 보이고 고른다 */
export function MemberModelPick({ settings, onSettings, called, held }: { settings: Settings; onSettings: Pick; /** 입력란에서 부른 칩 (12/31, CallChips): 로고와 이름도 보이고 위로 연다 */ called?: string; held?: { open: boolean; set(open: boolean): void } }) {
  const { models, fam, now } = useEfforts(settings)
  const model = familyName(settings.model, models)
  // 목록을 아직 모르는 모델이면 노력을 지어내지 않는다 (이름에 깊이가 붙어 보인다)
  const what = now && fam.family ? `${model} · ${now}` : model
  if (called) return (
    <PopButton pill ui="부른 사람 모델" held={held} tip={t(`${called}의 모델 · 노력: ${what}`, `Model · effort of ${called}: ${what}`)} label={<><AgentLogo agent={agentOf(settings.agent)} /><span className="ac-pop-text">{called} · {what}</span><span aria-hidden>▾</span></>}>
      {(close) => <ModelMenu settings={settings} account={undefined} noAgent onSettings={onSettings} close={close} />}
    </PopButton>
  )
  return (
    <PopButton pill down ui="방 사람 모델" tip={t(`모델 · 노력: ${what}`, `Model · effort: ${what}`)} label={<><span className="ac-pop-text">{what}</span><span aria-hidden>▾</span></>}>
      {(close) => <ModelMenu settings={settings} account={undefined} noAgent onSettings={onSettings} close={close} />}
    </PopButton>
  )
}

/** 모델 id와 노력을 한 줄로: 「GPT-6.3 Astra · 노력 높음」. 노력은 따로 온 것이 먼저, 없으면 id 뒤의 깊이 */
export function modelLine(value: string, effort: string | undefined, models: ModelChoice[]): string {
  const depth = effort ?? (value === 'default' ? '' : familyOf(value, models).suffix)
  return familyName(value, models) + (depth ? ` · ${effortLabel(depth)}` : '')
}

/** 「새 모델 확인」의 결과 한 줄 */
export function newModelsNote(r: ClaudeUpdated): string {
  const v = r.version ? `Claude Code ${r.version}` : 'Claude Code'
  if (r.state === 'running') return t('아직 받는 중입니다. 잠시 뒤 다시 누르세요', 'Still downloading. Press again in a moment')
  if (r.changed) return t(`${v}로 업데이트했습니다. 새로 여는 대화부터 씁니다`, `Updated to ${v}. New conversations use it`)
  if (r.state === 'app') return t(`앱에 든 ${v}를 씁니다. 앱을 업데이트하면 새 모델이 들어옵니다`, `Using ${v} inside the app. An app update brings new models`)
  return t(`최신입니다 (${v})`, `Up to date (${v})`)
}

/** 새 모델 확인 (1/1 피드백 「모델이 새로 나오면 쉽게 업데이트」): 모델 목록은 대화를 돌리는 Claude Code의 버전이 정하므로 그것을 업데이트하고 목록을 다시 묻는다 */
function NewModels({ here }: { here: boolean }) {
  const client = useQueryClient(), place = useAgentPlace(here)
  const run = useMutation({ mutationFn: () => agentChatsApi.updateModels(place.here), onSuccess: () => client.invalidateQueries({ queryKey: qk.agentModels('claude-code', place.here) }) })
  return <>
    <button className="muted" role="menuitem" disabled={run.isPending} data-ui="새 모델 확인" onClick={() => run.mutate()}><span className="ac-pop-check" aria-hidden>{Icon.update}</span>{run.isPending ? t('확인하는 중…', 'Checking…') : t('새 모델 확인', 'Check for new models')}</button>
    <div role="status">{run.data && !run.isPending && <div className="muted ac-pop-note">{newModelsNote(run.data)}</div>}{run.error && <div className="error-text ac-pop-note">{run.error.message}</div>}</div>
  </>
}

/** noAgent = 에이전트 단 없이 (에이전트가 이미 정해진 방 참가자). sheet = 폰의 시트: 한 단으로 쌓고, 노력은 나란히, 계정은 줄로. trust = 그 시트의 권한 묶음 */
export function ModelMenu({ settings, account, fixed, here = false, noAgent, onSettings, onReset, close, sheet, trust }: { sheet?: boolean; trust?: ReactNode; settings: Settings; account: Account; fixed?: boolean; here?: boolean; noAgent?: boolean; onSettings: Pick; /** 고른 것을 풀고 앱의 대화 기본 설정을 따르게 (프로젝트의 새 대화 값, StartRows.tsx) */ onReset?(): void; close(): void }) {
  const { models, fam, list } = useEfforts(settings, here)
  const kinds = useAgentKinds(here), { server } = useAgentPlace(here)
  const now = agentOf(settings.agent)
  // 쓸 수 없어 고르지 않은 에이전트: 고른 것은 그대로 두고 까닭만 아래 줄에 보인다
  const [asked, setAsked] = useState<AgentKind>()
  const troubleOf = (a: AgentKind) => (fixed ? troubleIn : troubleForNew)(kinds, a)
  const pickAgent = (a: AgentKind) => {
    // 로그인한 다른 에이전트가 있으면 로그인하지 않은 것은 깔리지 않은 것과 같이 다룬다
    if (troubleOf(a) && (troubleOf(a) === 'install' || readyAgent(a, kinds))) return setAsked(a)
    setAsked(undefined)
    if (a !== now) onSettings(agentSwitch(a, settings.trust))
    // 저절로 고른 것을 누르면 직접 고른 것이 된다: 도는 곳을 바꿔도 따라 바뀌지 않는다
    else if (!fixed) onSettings({ agent: a })
  }
  // 「기본 모델」은 고르지 않는다 (11/20): 정한 모델로 시작해 여기서 바꾼다. 목록을 받지 못한 에이전트만 그 하나를 보인다
  const all = modelFamilies(models), families = all.some((f) => f.base !== 'default') ? all.filter((f) => f.base !== 'default') : all
  const { latest, older } = latestModels(families)
  const [old, setOld] = useState(false)
  const modelRow = (f: ModelFamily) => {
    const value = pickFamily(f, fam.suffix)
    return <Choice key={f.base} on={fam.family?.base === f.base} onClick={() => { setAsked(undefined); onSettings({ model: value, ...fitEffort(settings.effort, effortsOf(value, models)) }) }}>{f.name}</Choice>
  }
  const about = asked ?? now
  const why = troubleOf(about)
  const fix: { text: string; to: Route; tip?: string } | undefined = !asked && signedOut(account)
    ? { text: t('로그인 풀림', 'Signed out'), to: troubleRoute(now, 'login') }
    : why && { text: `${agentName(about)} ${TROUBLE_NAME[why]}${server ? ` · ${server}` : ''}`, to: troubleRoute(about, why),
      // 서버의 목록은 이 컴퓨터의 설정에서 고치지 못한다: 링크로 보내면 이 컴퓨터에 더하고도 그대로다
      ...(why === 'absent' && server && { tip: t(`${server}의 앱에서 설정 › 에이전트 › 에이전트 계정에 추가하세요`, `Add it in the app on ${server}, under Settings › Agents › Agent accounts`) }) }
  // kind는 「대화 종류 · 계정」: 여기서는 계정 이름만
  const follow = t('설정을 따름', 'Follow settings') + (account ? account.kind.slice(account.kind.indexOf(' · ')) : '')
  const picked = account?.follows ? undefined : account?.accounts.find((x) => x.id === account.id)
  const to = href(fix?.to ?? { page: 'settings', part: 'agents', sub: 'accounts' })
  const accounts = (shut: () => void) => account && <>
    <Choice ui="계정 설정 따름" on={account.follows} onClick={() => { onSettings({ account: KIND_ACCOUNT }); shut() }}>{follow}</Choice>
    {account.accounts.map((x) => <Choice key={x.id} on={x === picked} onClick={() => { onSettings({ account: x.id }); shut() }}>{accountLabel(x)}</Choice>)}
  </>
  const many = !!account && account.accounts.length > 1
  return <>
    <div className={`mp-cols${noAgent ? ' two' : ''}`}>
      {/* 시작한 대화의 시트에는 바꿀 수 없는 에이전트 묶음을 두지 않는다: 알약의 로고가 말한다 */}
      {!noAgent && !(sheet && fixed) && <div role="group" aria-label={t('에이전트', 'Agent')}>
        <div className="ac-pop-h">{t('에이전트', 'Agent')}</div>
        {/* 서버가 알려 준 목록대로: 에이전트가 늘면 이 단만 길어진다. API 키 없는 Gemini CLI는 고른 때만 보인다 (agentsForNew) */}
        {agentsForNew(kinds, now).map((a) => {
          const w = fixed ? undefined : troubleOf(a)
          return <Choice key={a} ui="에이전트 고르기" on={now === a} disabled={fixed && now !== a} onClick={() => pickAgent(a)}><AgentChip agent={a} />{w && <span className="ac-key mp-why">{TROUBLE_NAME[w]}</span>}</Choice>
        })}
        {fixed && <div className="muted ac-pop-note">{t('다른 에이전트는 새 대화에서', 'Pick another agent in a new conversation')}</div>}
      </div>}
      {trust}
      <div role="group" aria-label={t('모델', 'Model')}>
        <div className="ac-pop-h">{t('모델', 'Model')}</div>
        {latest.map(modelRow)}
        {/* 이전 버전 (12/23 피드백): 접어 두되, 이 대화가 쓰는 것은 접혀 있어도 보인다 */}
        {!old && older.filter((f) => f.base === fam.family?.base).map(modelRow)}
        {older.length > 0 && <button className="muted" role="menuitem" aria-expanded={old} data-ui="이전 모델 버전" onClick={() => setOld(!old)}><span className="ac-pop-check" aria-hidden>{Icon.more}</span>{t(`이전 버전 ${older.length}`, `Older versions ${older.length}`)}</button>}
        {old && older.map(modelRow)}
        {now === 'claude-code' && <NewModels here={here} />}
      </div>
      <div role="group" aria-label={t('노력', 'Effort')} data-ui="생각 고르기">
        <div className="ac-pop-h">{t('노력', 'Effort')}</div>
        {sheet && list.length > 0
          ? <Segmented full>{list.map((o) => <button key={o.key} type="button" role="menuitemradio" aria-checked={o.on} className={o.on ? 'on' : ''} data-ui="생각 깊이 고르기" onClick={() => { setAsked(undefined); onSettings(o.pick) }}>{o.name}</button>)}</Segmented>
          : list.map((o) => <Choice key={o.key} ui="생각 깊이 고르기" on={o.on} onClick={() => { setAsked(undefined); onSettings(o.pick) }}>{o.name}</Choice>)}
        {!list.length && <div className="muted ac-pop-note">{t('이 모델은 노력을 고르지 않습니다', 'This model has no effort setting')}</div>}
      </div>
      {sheet && many && <div role="group" aria-label={t('계정', 'Account')} data-ui="계정 직접 고르기">
        <div className="ac-pop-h">{t('계정', 'Account')}</div>
        {accounts(() => {})}
      </div>}
    </div>
    <div className="mp-foot">
      {/* 계정 (11/16 "계정 전환을 쉽게", 12/1 설정을 따름 · 직접 고름): 이 대화만 다른 계정으로. 다음 차례부터, 계정이 달라지면 일하는 중에는 서버가 막는다 */}
      {many && !sheet && <>
        <span className="ac-pop-h">{t('계정', 'Account')}</span>
        {/* 단추 바로 위에 뜬다 (12/23 피드백: 브라우저 고르기는 아래로 떠 굴려야 했다). 고르면 이것만 닫히고 메뉴는 열려 있다 */}
        <PopButton pill ui="계정 직접 고르기" tip={t('이 대화의 계정', 'Account for this conversation')} label={<><span className="ac-pop-text">{picked ? accountLabel(picked) : follow}</span><span aria-hidden>▴</span></>}>
          {accounts}
        </PopButton>
      </>}
      <span className="sp" />
      {onReset && <TextButton sm data-ui="앱 기본으로" onClick={onReset}>{t('앱 기본으로', 'Use the app default')}</TextButton>}
      {fix && <span className="mp-why">{fix.tip ? <span data-tip={fix.tip}>{fix.text}</span> : <TextButton inherit href={to} onClick={close}>{fix.text}</TextButton>}</span>}
      <IconButton sm data-ui="에이전트 계정 관리" href={to} onClick={close} aria-label={t('에이전트 설정', 'Agent settings')} data-tip={t('설정 › 에이전트', 'Settings › Agents')}>{fix ? <span className="mp-why">{Icon.settings}</span> : Icon.settings}</IconButton>
    </div>
  </>
}
