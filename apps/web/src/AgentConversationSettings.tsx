// 설정 › 에이전트 › 대화 기본 설정 (12/1 시안 「에이전트 설정 탭 넷」 2절): 새 대화의 기본 에이전트(12/12, 명세 85) · 새 대화의 권한(명세 138, AgentStartPerm.tsx) · 정하는 차례 · 대화 종류별 설정(서버 띠 + 표 하나, AgentKindTable.tsx) · 중앙.
// 표의 값은 「서버와 맞춤」을 켠 맥이면 서버의 값(고치면 서버에 적힘), 끄면 이 맥의 값
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { agentName, rememberAgent, useAgentKinds, useAgentPrefs } from './AgentPick'
import { agentOf } from './agentKind'
import { AgentLogo } from './agentLogos'
import type { AgentKind } from './api'
import { AgentKindTable } from './AgentKindTable'
import { AgentStartPerm } from './AgentStartPerm'
import { AppBoxRow } from './AppBoxRow'
import { locked, noteNarrowed } from './AgentPrefs'
import { ServerBand } from './AgentServerSync'
import { CentralMemoSettings } from './CentralMemoSettings'
import { t } from './i18n'
import { Select } from './parts/Select'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'

export function AgentConversationPage({ onSaved }: { onSaved(message: string): void }) {
  const prefs = useAgentPrefs()
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  // 저장된 값을 돌려준다 (실패하면 없음): 「새 대화의 권한」이 보낸 것이 그대로 적혔는지 본다
  const save = (patch: AgentSettingsBody): Promise<AgentSettings | undefined> => {
    setErr(null)
    return api.saveAgentSettings(patch).then((v: AgentSettings) => { client.setQueryData(qk.agentSettings, v); noteNarrowed(v, onSaved); return v }).catch((e: Error) => { setErr(e.message); return undefined })
  }
  return (<>
    {prefs && <DefaultAgent s={prefs} save={save} />}
    {prefs && <AgentStartPerm s={prefs} save={save} locked={locked(prefs)} />}
    <h3 className="set-h3">{t('정하는 차례', 'Which value wins')}</h3>
    <p className="set-desc ag-order" data-ui="정하는 차례">
      <b>{t('그 대화에서 직접 고름', 'Picked in that conversation')}</b> &gt; <b>{t('대화 종류', 'Conversation kind')}</b> &gt; <b>{t('기본', 'Default')}</b>.{' '}
      {t('계정은 열린 대화도 다음 차례부터 따라갑니다. 모델 · 노력은 새 대화부터 듣습니다.', 'Accounts apply to open conversations from their next turn. Model and effort apply to new conversations.')}
    </p>
    <h3 className="set-h3">{t('대화 종류별 설정', 'Settings per conversation kind')}</h3>
    {err && <p className="error-text">{err}</p>}
    {prefs && <ServerBand s={prefs} save={save} />}
    {prefs && <AgentKindTable s={prefs} save={save} locked={locked(prefs)} />}
    <p className="set-desc ag-kind-note">{t('격리는 그 종류의 Claude 대화가 OS 격리(파일 · 네트워크를 운영체제가 막음) 안에서 도는지입니다(보기만). 밖(격리를 켜지 않은 앱 고치기 · Codex · Gemini)에서는 판정만 지킵니다. Codex · Gemini는 모델 · 노력을 그 에이전트의 기본으로 씁니다.', 'Isolation shows whether Claude conversations of that kind run inside the OS sandbox (read only). Outside it (app fixes without isolation, Codex, Gemini) only the checks apply. Codex and Gemini use their own default model and effort.')}</p>
    {prefs && <AppBoxRow s={prefs} />}
    <CentralMemoSettings onSaved={onSaved} />
  </>)
}

const AGENTS: readonly AgentKind[] = ['claude-code', 'codex', 'gemini']
/**
 * 새 대화의 기본 에이전트 (12/12, 명세 85, 시안 「AI 연결 시작 준비 시안」). 깔리고 로그인한 에이전트만 고른다(로그인을 모르면 고를 수 있음).
 * 이 컴퓨터의 값이고, 고르면 이 브라우저의 입력란도 그것으로 시작한다(입력란에서 고른 것은 이 브라우저가 기억한다)
 */
export function DefaultAgent({ s, save }: { s: AgentSettings; save(p: AgentSettingsBody): void }) {
  const kinds = useAgentKinds()
  const now = agentOf(s.agent)
  const ready = AGENTS.filter((a) => { const k = kinds?.find((x) => x.id === a); return !!k?.installed && k.login !== false })
  const shown = ready.includes(now) ? ready : [now, ...ready]
  const pick = (v: string) => { const a = agentOf(v); if (a !== 'claude-code' && a !== 'codex' && a !== 'gemini') return; rememberAgent(a); save({ agent: a }) }
  return (
    <SetRow ui="기본 에이전트" name={t('새 대화의 기본 에이전트', 'Default agent for new conversations')}
      desc={t('입력란에서 다른 에이전트를 고르면 이 브라우저는 그것을 기억합니다. 중앙 대화 · 피드백 검수 · 계획 모드는 Claude로만 돕니다.', 'Picking another agent in the input box is remembered by this browser. The central conversation, feedback checks and Plan mode run on Claude only.')}>
      <span className="ag-name"><AgentLogo agent={now} /><Select className="set-select" data-ui="기본 에이전트 고르기" value={now} aria-label={t('새 대화의 기본 에이전트', 'Default agent for new conversations')} onChange={(e) => pick(e.target.value)}>
        {shown.map((a) => <option key={a} value={a} disabled={!ready.includes(a)}>{agentName(a)}{ready.includes(a) ? '' : t(' (연결 안 됨)', ' (not connected)')}</option>)}
      </Select></span>
    </SetRow>
  )
}
