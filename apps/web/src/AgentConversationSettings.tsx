// 설정 › 에이전트 › 대화 기본 설정 (12/1 시안 「에이전트 설정 탭 넷」 2절): 정하는 차례 · 대화 종류별 설정(서버 띠 + 대화 종류별 계정) · 중앙.
// 시안의 시작 권한 · 모델 · 노력 칸과 하위 대화 · 기록 줄은 다음 PR이라 여기에는 없다 (값 모양을 바꾸지 않는 화면 옮기기)
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { useAgentPrefs } from './AgentPick'
import { AgentAccountRoles } from './AgentAccountRoles'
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
    api.saveAgentSettings(patch).then((v: AgentSettings) => client.setQueryData(qk.agentSettings, v)).catch((e: Error) => setErr(e.message))
  }
  return (<>
    <h3 className="set-h3">{t('정하는 차례', 'Which value wins')}</h3>
    <p className="set-desc ag-order" data-ui="정하는 차례">
      <b>{t('그 대화에서 직접 고름', 'Picked in that conversation')}</b> &gt; <b>{t('대화 종류', 'Conversation kind')}</b> &gt; <b>{t('기본', 'Default')}</b>.{' '}
      {t('계정은 직접 고르지 않은 열린 대화도 다음 차례부터 따라갑니다.', 'An open conversation without a picked account follows the change from its next turn.')}
    </p>
    <h3 className="set-h3">{t('대화 종류별 설정', 'Settings per conversation kind')}</h3>
    {err && <p className="error-text">{err}</p>}
    {prefs && <ServerBand s={prefs} save={save} />}
    <AgentAccountRoles />
    <CentralMemoSettings onSaved={onSaved} />
  </>)
}
