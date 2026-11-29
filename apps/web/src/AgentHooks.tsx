import type { BlockStatus } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { agentHooksApi, type HookSession, type HookView } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { when } from './SetupChecklist'
import { StatusDot } from './StatusDot'
import { Switch } from './SetRow'

/** 상태 점: 일하는 중 파랑 · 사용자를 기다림 주황(사용자 차례) · 차례 끝남 청록 */
const DOT: Record<HookSession['state'], BlockStatus> = { working: 'in-progress', waiting: 'blocked', done: 'solved' }
const STATE: Record<HookSession['state'], () => string> = {
  working: () => t('작업 중', 'Working'),
  waiting: () => t('나를 기다림', 'Waiting for you'),
  done: () => t('차례 끝남', 'Turn done'),
}
const AGENT: Record<HookSession['agent'], string> = { 'claude-code': 'Claude Code', codex: 'Codex' }

/**
 * 설정 › 에이전트 › 상태 알리기 (10/30, 오르카의 에이전트 상태 훅): 터미널에서 도는 Claude Code · Codex가 일하는 중 · 나를 기다림 · 차례 끝남을
 * 앱에 알리게 한다. 에이전트가 앱 MCP를 부르지 않아도 보인다. 켜면 그 에이전트의 사용자 설정에 앱의 훅 한 줄을 넣고, 끄면 그 줄만 뺀다.
 */
export function AgentHooks({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const view = useQuery({ queryKey: qk.agentHooks, queryFn: agentHooksApi.get, refetchInterval: 60_000 })
  const [err, setErr] = useState<string | null>(null)
  const set = async (agent: HookSession['agent'], on: boolean) => {
    setErr(null)
    try {
      client.setQueryData<HookView>(qk.agentHooks, await agentHooksApi.install({ agent, on }))
      onSaved(on ? t(`${AGENT[agent]}에 상태 알리기를 넣었습니다. 새로 연 세션부터 알립니다`, `Added status reports to ${AGENT[agent]}. New sessions report from now on`) : t(`${AGENT[agent]}의 상태 알리기를 뺐습니다`, `Removed status reports from ${AGENT[agent]}`))
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  const v = view.data
  return (<>
    <h3 className="set-h3">{t('상태 알리기', 'Status reports')}</h3>
    <div className="set-rows" data-ui="상태 알리기">
      {(['claude-code', 'codex'] as const).map((a) => {
        const on = v?.installed[a] === true
        const busy = v?.installed[a] === 'busy'
        return <div key={a} className="set-row" data-ui={a === 'codex' ? 'Codex 상태 알리기' : 'Claude Code 상태 알리기'}>
          <div>
            <div className="set-name">{AGENT[a]}</div>
            <div className="set-desc">{a === 'codex'
              ? t('터미널의 Codex가 차례를 마칠 때 앱에 알립니다.', 'Codex in a terminal tells the app when it finishes a turn.')
              : t('터미널의 Claude Code가 기다리거나 차례를 마칠 때 앱에 알립니다.', 'Claude Code in a terminal tells the app when it waits or finishes a turn.')}</div>
            {busy && <div className="muted">{t('notify 줄을 읽지 못해 넣지 않았습니다. 한 줄의 ["…"] 모양이면 원래 notify와 함께 넣습니다.', 'Could not read the notify line, so nothing was added. A one-line ["…"] notify is kept and called along with this.')}</div>}
          </div>
          {/* 켬 · 끔이라 스위치 (11/29 결정 안 A) */}
          <Switch on={on} label={t(`${AGENT[a]} 상태 알리기`, `${AGENT[a]} status reports`)} disabled={!v || busy} onChange={(x) => void set(a, x)} />
        </div>
      })}
      {err && <p className="error-text">{err}</p>}
      <div className="set-row" data-ui="밖에서 도는 에이전트">
        <div>
          <div className="set-name">{t('터미널 세션', 'Terminal sessions')}</div>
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
