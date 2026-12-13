// 설정 › 관리자 · 개발자 (12/12 사용자 결정 「관리자같은 경우에 해당 기능을 끄거나 킬 수 있게 설정에 관리자/개발자 권한 탭을 두자」, 시안 「이대로 만들기」).
// 관리자 앱(admin.ts)에서만 보인다. 앱을 만드는 사람에게만 필요한 설정을 여기 모은다.
// 개발 기간 보고 규칙: 앱 안 에이전트가 app-guide/rules/dev-period.md를 받나. 처음은 켬, 이 컴퓨터의 값 (agents.devReport, 끈 때만 'off')
import type { AgentSettingsBody } from '@rw/core/contract/settings'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { SetRow, Switch } from './parts/SetRow'

export function AdminDevSettings() {
  const q = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const s = q.data
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const save = (patch: AgentSettingsBody) => {
    setErr(null)
    api.saveAgentSettings(patch).then((v) => client.setQueryData(qk.agentSettings, v)).catch((e: Error) => setErr(e.message))
  }
  return (<>
    <p className="set-desc">{t('앱을 만드는 사람에게만 필요한 설정입니다.', 'Settings only the people building the app need.')}</p>
    {!s ? <p className="muted">{q.error?.message ?? t('설정을 읽는 중…', 'Reading settings…')}</p> :
    <div className="set-rows" data-ui="관리자 · 개발자">
      <SetRow ui="개발 기간 보고 규칙" name={t('개발 기간 보고 규칙', 'Development-period reports')}
        desc={t('앱 안 에이전트가 일하다 본 앱의 오류, 고칠 곳, 더 좋은 방법을 답 끝에 늘 알립니다. 끄면 다음 답부터 알리지 않습니다.', 'Agents in the app always list app errors, things to fix and better ways they noticed at the end of a reply. Turn it off and they stop from the next reply.')}
        note={err && <div className="error-text">{err}</div>}>
        <Switch on={s.devReport !== 'off'} label={t('개발 기간 보고 규칙', 'Development-period reports')} onChange={(on) => save({ devReport: on ? 'on' : 'off' })} />
      </SetRow>
    </div>}
  </>)
}
