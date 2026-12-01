// 설정 › 에이전트 › 대화 기본 설정 (12/1 시안 「에이전트 설정 탭 넷」 2절): 정하는 차례 · 대화 종류별 설정(서버 띠 + 표 하나, AgentKindTable.tsx) · 중앙.
// 표의 값은 「서버와 맞춤」을 켠 맥이면 서버의 값(고치면 서버에 적힘), 끄면 이 맥의 값
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { useAgentPrefs } from './AgentPick'
import { AgentKindTable } from './AgentKindTable'
import { locked, noteNarrowed } from './AgentPrefs'
import { ServerBand } from './AgentServerSync'
import { CentralMemoSettings } from './CentralMemoSettings'
import { t } from './i18n'
import { qk } from './queries'

export function AgentConversationPage({ onSaved }: { onSaved(message: string): void }) {
  const prefs = useAgentPrefs()
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const save = (patch: AgentSettingsBody) => {
    setErr(null)
    api.saveAgentSettings(patch).then((v: AgentSettings) => { client.setQueryData(qk.agentSettings, v); noteNarrowed(v, onSaved) }).catch((e: Error) => setErr(e.message))
  }
  return (<>
    <h3 className="set-h3">{t('정하는 차례', 'Which value wins')}</h3>
    <p className="set-desc ag-order" data-ui="정하는 차례">
      <b>{t('그 대화에서 직접 고름', 'Picked in that conversation')}</b> &gt; <b>{t('대화 종류', 'Conversation kind')}</b> &gt; <b>{t('기본', 'Default')}</b>.{' '}
      {t('계정은 열린 대화도 다음 차례부터 따라가고, 시작 권한은 좁힐 때만 열린 대화도 따라갑니다(넓히면 새 대화부터).', 'Accounts apply to open conversations from their next turn. Starting permissions follow in open conversations only when narrowed (widening applies to new conversations).')}
    </p>
    <h3 className="set-h3">{t('대화 종류별 설정', 'Settings per conversation kind')}</h3>
    {err && <p className="error-text">{err}</p>}
    {prefs && <ServerBand s={prefs} save={save} />}
    {prefs && <AgentKindTable s={prefs} save={save} locked={locked(prefs)} />}
    <p className="set-desc ag-kind-note">{t('격리는 그 종류의 Claude 대화가 OS 격리(파일 · 네트워크를 운영체제가 막음) 안에서 도는지입니다(보기만). 밖(중앙 · 앱 고치기 · Codex · Gemini)에서는 판정만 지킵니다. Codex · Gemini는 모델 · 노력을 그 에이전트의 기본으로 쓰고, 권한과 자동화 범위의 상한보다 넓게 시작하지 않습니다.', 'Isolation shows whether Claude conversations of that kind run inside the OS sandbox (read only). Outside it (Central, app fixes, Codex, Gemini) only the checks apply. Codex and Gemini use their own default model and effort, and never start wider than their limit in Permissions and automation.')}</p>
    <CentralMemoSettings onSaved={onSaved} />
  </>)
}
