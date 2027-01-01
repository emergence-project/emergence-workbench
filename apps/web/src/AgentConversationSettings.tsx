// 설정 › 에이전트 › 대화 기본 설정 (12/1 시안 「에이전트 설정 탭 넷」 2절): 새 대화의 기본 에이전트(12/12, 명세 85) · 새 대화의 권한(명세 138, AgentStartPerm.tsx) · 정하는 차례 · 계정 · 모델 · 노력(서버 띠 + 기본값 하나, AgentDefaults.tsx) · 중앙이 쓸 계정과 이어서 할 계정(NextAccounts.tsx) · 중앙.
// 값은 「서버와 맞춤」을 켠 맥이면 서버의 값(고치면 서버에 적힘), 끄면 이 맥의 값
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { agentName, rememberAgent, useAgentKinds, useAgentPrefs } from './AgentPick'
import { agentOf } from './agentKind'
import { AgentLogo } from './agentLogos'
import { AgentDefaults } from './AgentDefaults'
import { AgentStartPerm } from './AgentStartPerm'
import { AppBoxRow } from './AppBoxRow'
import { locked, noteNarrowed } from './AgentPrefs'
import { ServerBand } from './AgentServerSync'
import { CentralMemoSettings } from './CentralMemoSettings'
import { t } from './i18n'
import { CentralAccount, NextAccounts } from './NextAccounts'
import { Select } from './parts/Select'
import { SetRow, Switch } from './parts/SetRow'
import { qk } from './queries'

export function AgentConversationPage({ onSaved }: { onSaved(message: string): void }) {
  const prefs = useAgentPrefs()
  const [savingActions, setSavingActions] = useState(false)
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  // 저장된 값을 돌려준다 (실패하면 없음): 「새 대화의 권한」이 보낸 것이 그대로 적혔는지 본다
  const save = (patch: AgentSettingsBody): Promise<AgentSettings | undefined> => {
    setErr(null)
    return api.saveAgentSettings(patch).then((v: AgentSettings) => { client.setQueryData(qk.agentSettings, v); noteNarrowed(v, onSaved); return v }).catch((e: Error) => { setErr(e.message); return undefined })
  }
  return (<>
    {prefs && <DefaultAgent s={prefs} save={save} />}
    {prefs && <SetRow ui="다음 행동 제안" name={t('다음 행동 제안', 'Suggest next steps')}
      desc={t('에이전트가 답변과 함께 다음 질문을 제안합니다. 꺼도 둘러보기 길잡이는 남습니다.', 'Ask the agent for follow-up questions with its reply. Tour navigation stays available when off.')}>
      <Switch label={t('다음 행동 제안', 'Suggest next steps')} on={prefs.nextActions !== false} disabled={savingActions}
        onChange={nextActions => { setSavingActions(true); void save({ nextActions }).finally(() => setSavingActions(false)) }} />
    </SetRow>}
    {prefs && <AgentStartPerm s={prefs} save={save} locked={locked(prefs)} />}
    <h3 className="set-h3">{t('정하는 차례', 'Which value wins')}</h3>
    <p className="set-desc ag-order" data-ui="정하는 차례">
      <b>{t('그 대화에서 직접 고름', 'Picked in that conversation')}</b> &gt; <b>{t('기본', 'Default')}</b>.{' '}
      {t('계정은 열린 대화도 다음 차례부터 따라갑니다. 모델 · 노력은 새 대화부터 듣습니다.', 'Accounts apply to open conversations from their next turn. Model and effort apply to new conversations.')}
    </p>
    <h3 className="set-h3">{t('계정 · 모델 · 노력', 'Account, model and effort')}</h3>
    {err && <p className="error-text">{err}</p>}
    {prefs && <ServerBand s={prefs} save={save} />}
    {prefs && <AgentDefaults s={prefs} save={save} locked={locked(prefs)} />}
    {prefs && <AppBoxRow s={prefs} />}
    <CentralAccount />
    <NextAccounts onSaved={onSaved} />
    <CentralMemoSettings onSaved={onSaved} />
  </>)
}


/**
 * 새 대화의 기본 에이전트 (12/12, 명세 85, 시안 「AI 연결 시작 준비 시안」). 깔리고 로그인한 에이전트만 고른다(로그인을 모르면 고를 수 있음).
 * 이 컴퓨터의 값이고, 고르면 이 브라우저의 입력란도 그것으로 시작한다(입력란에서 고른 것은 이 브라우저가 기억한다)
 */
export function DefaultAgent({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  const kinds = useAgentKinds()
  const now = agentOf(s.agent)
  const ready = (kinds ?? []).filter(k => !k.existingOnly && k.installed && k.login !== false).map(k => k.id)
  const shown = ready.includes(now) ? ready : [now, ...ready]
  const pick = (v: string) => { const a = agentOf(v); if (!ready.includes(a)) return; rememberAgent(a); save({ agent: a }) }
  return (
    <SetRow ui="기본 에이전트" name={t('새 대화의 기본 에이전트', 'Default agent for new conversations')}
      desc={t('입력란에서 다른 에이전트를 고르면 이 브라우저는 그것을 기억합니다. 피드백 검수 · 계획 모드는 Claude로만 돕니다.', 'Picking another agent in the input box is remembered by this browser. Feedback checks and Plan mode run on Claude only.')}>
      <span className="ag-name"><AgentLogo agent={now} /><Select className="set-select" data-ui="기본 에이전트 고르기" value={now} aria-label={t('새 대화의 기본 에이전트', 'Default agent for new conversations')} onChange={(e) => pick(e.target.value)}>
        {shown.map((a) => <option key={a} value={a} disabled={!ready.includes(a)}>{agentName(a)}{ready.includes(a) ? '' : t(' (연결 안 됨)', ' (not connected)')}</option>)}
      </Select></span>
    </SetRow>
  )
}
