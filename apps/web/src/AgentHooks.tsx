import type { BlockStatus } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { agentHooksApi, type HookSession, type HookView } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { when } from './SetupChecklist'
import { StatusDot } from './parts/StatusDot'
import { Switch } from './parts/SetRow'
import { useAgentKinds } from './AgentPick'

/** 상태 점: 일하는 중 파랑 · 사용자를 기다림 주황(사용자 차례) · 차례 끝남 청록 */
const DOT: Record<HookSession['state'], BlockStatus> = { working: 'in-progress', waiting: 'blocked', done: 'solved' }
const STATE: Record<HookSession['state'], () => string> = {
  working: () => t('작업 중', 'Working'),
  waiting: () => t('나를 기다림', 'Your turn'),
  done: () => t('차례 끝남', 'Turn done'),
}
const AGENT: Record<HookSession['agent'], string> = { 'claude-code': 'Claude Code', codex: 'Codex' }
const AGENTS = ['claude-code', 'codex'] as const

/**
 * 설정 › 에이전트 › 도구와 연결 › 터미널 세션 (10/30, 오르카의 에이전트 상태 훅): 터미널에서 도는 Claude Code · Codex가 일하는 중 · 나를 기다림 · 차례 끝남을
 * 앱에 알리게 한다. 에이전트가 앱 MCP를 부르지 않아도 보인다. 스위치 하나(12/1 시안): 켜면 이 컴퓨터에 깔린 Claude Code · Codex 둘 다의 사용자 설정에 앱의 훅 한 줄을 넣고,
 * 끄면 그 줄만 뺀다 (API는 에이전트마다 그대로, 깔린 것마다 한 번씩 부른다)
 */
export function AgentHooks({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const view = useQuery({ queryKey: qk.agentHooks, queryFn: agentHooksApi.get, refetchInterval: 60_000 })
  const kinds = useAgentKinds()
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const v = view.data
  // 깔린 것만 (목록을 못 받았으면 둘 다)
  const agents = AGENTS.filter((a) => !kinds || kinds.some((k) => k.id === a && k.installed))
  const on = !!v && agents.length > 0 && agents.every((a) => v.installed[a] === true)
  const some = v ? agents.filter((a) => v.installed[a] === true) : []
  const codexBusy = v?.installed.codex === 'busy'
  const set = async (want: boolean) => {
    setErr(null); setBusy(true)
    try {
      for (const a of agents) {
        if (!v || (v.installed[a] === true) === want || (want && v.installed[a] === 'busy')) continue
        client.setQueryData<HookView>(qk.agentHooks, await agentHooksApi.install({ agent: a, on: want }))
      }
      onSaved(want ? t('상태 알리기를 넣었습니다. 새로 연 세션부터 알립니다', 'Added status reports. New sessions report from now on') : t('상태 알리기를 뺐습니다', 'Removed status reports'))
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (<>
    <h3 className="set-h3">{t('터미널 세션', 'Terminal sessions')}</h3>
    <div className="set-rows" data-ui="상태 알리기">
      <div className="set-row" data-ui="상태 알리기 스위치">
        <div>
          <div className="set-name">{t('상태 알리기', 'Status reports')}</div>
          <div className="set-desc">{t('앱 밖 터미널에서 연 에이전트가 허락을 기다리거나 차례를 마치면 앱이 압니다. 앱 안 대화에는 필요 없습니다.', 'The app knows when an agent opened in a terminal outside the app waits for permission or finishes a turn. Conversations inside the app do not need it.')}</div>
          {!on && some.length > 0 && <div className="set-desc">{t(`지금은 ${some.map((a) => AGENT[a]).join(' · ')}에만 들어 있습니다.`, `Only in ${some.map((a) => AGENT[a]).join(' and ')} now.`)}</div>}
          {codexBusy && <div className="set-desc">{t('Codex의 notify 줄을 읽지 못해 Codex에는 넣지 않았습니다. 한 줄의 ["…"] 모양이면 원래 notify와 함께 넣습니다.', 'Could not read the Codex notify line, so nothing was added to Codex. A one-line ["…"] notify is kept and called along with this.')}</div>}
          {err && <div className="error-text">{err}</div>}
        </div>
        {/* 켬 · 끔이라 스위치 (11/29 결정 안 A) */}
        <Switch on={on} label={t('상태 알리기', 'Status reports')} disabled={!v || busy || !agents.length} onChange={(x) => void set(x)} />
      </div>
      <div className="set-row" data-ui="밖에서 도는 에이전트">
        <div>
          <div className="set-name">{t('최근 세션', 'Recent sessions')}</div>
          <div className="set-desc">{t('최근 12시간에 알린 터미널 세션입니다.', 'Terminal sessions that reported in the last 12 hours.')}</div>
          {v && !v.sessions.length && <div className="muted">{t('아직 알린 세션이 없습니다.', 'No session has reported yet.')}</div>}
          {v?.sessions.map((s) => (
            <div key={`${s.agent}-${s.session}`} className="hook-row" data-ui="밖 세션" data-ui-item={s.session}>
              <StatusDot s={DOT[s.state]} name={STATE[s.state]()} label />
              <span className="hook-who">{AGENT[s.agent]} · {s.project ?? s.cwd}</span>
              <span className="muted">{when(s.at)}</span>
              {s.note && <span className="hook-note muted" title={s.note}>{s.note}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  </>)
}
