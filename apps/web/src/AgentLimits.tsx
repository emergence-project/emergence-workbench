// 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값 (12/2, 시안 「에이전트 설정 탭 넷」 3절, 결정 8 C 「앱이 정하는 값도 고칠 수 있게」).
// 동시 실행 수(앱이 컴퓨터 크기로 정한 상한보다 낮추기만) · 자동 압축 기준(Claude 대화가 이만큼 차면 앞 내용을 요약). 값은 설정의 limits, 서버와 맞춘 맥은 서버의 값
import { CHAT_PICK_MAX, COMPACT_WINDOW, COMPACT_WINDOWS, compactAtOf } from '@rw/core'
import type { AgentSettingsBody } from '@rw/core/contract/settings'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { locked } from './AgentPrefs'
import { tokensName } from './agentTokens'
import { t } from './i18n'
import { qk } from './queries'

export function AgentLimits() {
  const q = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const s = q.data
  if (!s) return null
  const save = (patch: AgentSettingsBody) => {
    setErr(null)
    api.saveAgentSettings(patch).then((v) => client.setQueryData(qk.agentSettings, v)).catch((e: Error) => setErr(e.message))
  }
  const off = locked(s)
  const cap = s.chatCap ?? CHAT_PICK_MAX
  const chats = s.limits?.chats
  // 고를 수 있는 수: 1부터 앱이 정한 상한까지 (다른 컴퓨터에서 정한 값이 그보다 크면 그 값도 남겨 보인다)
  const counts = [...Array.from({ length: cap }, (_, i) => i + 1), ...(chats && chats > cap ? [chats] : [])]
  const compact = s.limits?.compact ?? COMPACT_WINDOW
  return (<>
    <h3 className="set-h3">{t('앱이 정하는 값', 'Values the app sets')}</h3>
    <div className="set-rows" data-ui="앱이 정하는 값">
      {(s.sync === 'on' && s.place && !s.place.error || err) && <p className={`ag-group-note ${err ? 'error-text' : 'set-desc'}`}>{err ?? t(`서버(${s.place?.server})의 값입니다.`, `The server's (${s.place?.server}) values.`)}</p>}
      <div className="set-row" data-ui="동시 실행 수">
        <div>
          <div className="set-name">{t('동시 실행 수', 'Conversations at once')}</div>
          <div className="set-desc">{t('처음 값은 앱이 이 컴퓨터의 메모리 · 코어로 정합니다. 낮추기만 됩니다. 넘치는 대화는 줄을 섭니다.', 'The app sets the first value from this computer\'s memory and cores. You can only lower it. Extra conversations wait in line.')}</div>
        </div>
        <select className="rs-select set-select" value={chats ?? 'auto'} disabled={off} aria-label={t('동시 실행 수', 'Conversations at once')} onChange={(e) => save({ limits: { chats: e.target.value === 'auto' ? null : Number(e.target.value) } })}>
          <option value="auto">{s.chatCap ? t(`자동 (지금 ${s.chatCap})`, `Automatic (now ${s.chatCap})`) : t('자동', 'Automatic')}</option>
          {counts.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      <div className="set-row" data-ui="자동 압축 기준">
        <div>
          <div className="set-name">{t('자동 압축 기준', 'Auto-compact at')}</div>
          <div className="set-desc">{t('Claude 대화가 이만큼 차면 앞 내용을 요약해 이어 갑니다. 모델의 한도를 넘지 않습니다. 높일수록 한 차례가 비싸집니다.', 'A Claude conversation summarizes earlier turns and goes on when its context reaches this. Never above the model\'s limit. Higher costs more per turn.')}</div>
        </div>
        <select className="rs-select set-select" value={compact} disabled={off} aria-label={t('자동 압축 기준', 'Auto-compact at')} onChange={(e) => { const w = Number(e.target.value); save({ limits: { compact: w === COMPACT_WINDOW ? null : w } }) }}>
          {COMPACT_WINDOWS.map((w) => <option key={w} value={w}>{tokensName(compactAtOf(w))}{w === COMPACT_WINDOW ? t(' (처음 값)', ' (default)') : ''}</option>)}
        </select>
      </div>
    </div>
  </>)
}
