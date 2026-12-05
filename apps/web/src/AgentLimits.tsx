// 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값 (12/2, 시안 「에이전트 설정 탭 넷」 3절, 결정 8 C 「앱이 정하는 값도 고칠 수 있게」).
// 동시 실행 수(앱이 컴퓨터 크기로 정한 상한보다 낮추기만) · 자동 압축 기준(Claude 대화가 모델 창의 이 %만큼 차면 앞 내용을 요약, 중앙 대화 · 그 밖의 대화 두 줄, 12/2 시안 i-pct).
// 값은 설정의 limits, 서버와 맞춘 맥은 서버의 값
import { CHAT_PICK_MAX, COMPACT_DEFAULTS, COMPACT_PCTS, MODEL_WINDOW_GUESS, compactAtOf, compactPctOf, compactWindowFor, type AgentLimits } from '@rw/core'
import type { AgentSettingsBody } from '@rw/core/contract/settings'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { locked } from './AgentPrefs'
import { t } from './i18n'
import { qk } from './queries'
import { Select } from './parts/Select'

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
  return (<>
    <h3 className="set-h3">{t('앱이 정하는 값', 'Values the app sets')}</h3>
    <div className="set-rows" data-ui="앱이 정하는 값">
      {(s.sync === 'on' && s.place && !s.place.error || err) && <p className={`ag-group-note ${err ? 'error-text' : 'set-desc'}`}>{err ?? t(`서버(${s.place?.server})의 값입니다.`, `The server's (${s.place?.server}) values.`)}</p>}
      <div className="set-row" data-ui="동시 실행 수">
        <div>
          <div className="set-name">{t('동시 실행 수', 'Conversations at once')}</div>
          <div className="set-desc">{t('처음 값은 앱이 이 컴퓨터의 메모리 · 코어로 정합니다. 낮추기만 됩니다. 넘치는 대화는 줄을 섭니다.', 'The app sets the first value from this computer\'s memory and cores. You can only lower it. Extra conversations wait in line.')}</div>
        </div>
        <Select className="set-select" value={chats ?? 'auto'} disabled={off} aria-label={t('동시 실행 수', 'Conversations at once')} onChange={(e) => save({ limits: { chats: e.target.value === 'auto' ? null : Number(e.target.value) } })}>
          <option value="auto">{s.chatCap ? t(`자동 (지금 ${s.chatCap})`, `Automatic (now ${s.chatCap})`) : t('자동', 'Automatic')}</option>
          {counts.map((n) => <option key={n} value={n}>{n}</option>)}
        </Select>
      </div>
      <CompactRow central limits={s.limits} off={off} save={save} />
      <CompactRow central={false} limits={s.limits} off={off} save={save} />
      <p className="set-desc ag-compact-note">{t('퍼센트는 모델의 컨텍스트 창 전체 기준입니다. 지금 Claude 모델(Opus · Sonnet · Haiku · Fable)은 창이 모두 100만이라 10%가 약 10만입니다. 창이 20만인 모델이면 같은 %에서 그만큼 일찍 요약합니다. 처음 값은 잰 값이 아니라 판단입니다.', 'The percent is of the model\'s whole context window. Current Claude models (Opus, Sonnet, Haiku, Fable) all have a 1M window, so 10% is about 100k. A model with a 200k window summarizes that much earlier at the same percent. The defaults are a judgment, not a measurement.')}</p>
    </div>
  </>)
}

/** 자동 압축 기준 한 줄: 이름 · 설명(지금 모델이면 몇 토큰에서) · 막대 · % 고르기. 처음 값을 고르면 칸을 지워 앱이 정하게 */
function CompactRow({ central, limits, off, save }: { central: boolean; limits?: AgentLimits; off: boolean; save: (patch: AgentSettingsBody) => void }) {
  const pct = compactPctOf(limits, central)
  const first = COMPACT_DEFAULTS[central ? 'central' : 'other']
  // 실제로 요약하는 자리: Claude Code가 받는 창의 범위(10만 ~ 모델 창)로 자른 뒤의 값 (지금 모델 100만에서는 % 그대로)
  const at = compactAtOf(compactWindowFor(pct, MODEL_WINDOW_GUESS), MODEL_WINDOW_GUESS)
  const name = central ? t('자동 압축 기준 · 중앙 대화', 'Auto-compact · Central') : t('자동 압축 기준 · 그 밖의 대화', 'Auto-compact · Other conversations')
  const desc = central
    ? t(`중앙 대화가 모델 창의 이만큼 차면 앞 내용을 요약해 이어 갑니다. 지금 모델(창 100만)이면 약 ${at / 10_000}만 토큰에서.`, `Central summarizes earlier turns and goes on when its context fills this share of the model window. With the current models (1M window) that is about ${at / 1000}k tokens.`)
    : t(`프로젝트 · 하위 대화 · 앱 고치기 · 피드백 처리. 지금 모델이면 약 ${at / 10_000}만 토큰에서. 높일수록 한 차례가 비싸집니다.`, `Project, sub-conversations, app fixes and feedback. About ${at / 1000}k tokens with the current models. Higher costs more per turn.`)
  return (
    <div className="set-row" data-ui={central ? '자동 압축 기준 중앙' : '자동 압축 기준 그 밖'}>
      <div>
        <div className="set-name">{name}</div>
        <div className="set-desc">{desc}</div>
      </div>
      <div className="ag-compact-val">
        <div className="ac-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={name}><i style={{ width: `${pct}%` }} /></div>
        <Select className="set-select" value={pct} disabled={off} aria-label={name} onChange={(e) => { const p = Number(e.target.value); save({ limits: { [central ? 'compactCentralPct' : 'compactOtherPct']: p === first ? null : p } }) }}>
          {COMPACT_PCTS.map((p) => <option key={p} value={p}>{p}%{p === first ? t(' (처음 값)', ' (default)') : ''}</option>)}
        </Select>
      </div>
    </div>
  )
}
