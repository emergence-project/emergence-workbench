// 허락 카드 아래의 「앞으로 새 대화는 자동으로 시작」 한 줄 (AgentChatItems.tsx AskCard에서 나눔)
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from './api'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { TRUST_NAME } from './ChatComposer'
import { locked } from './AgentPrefs'
import { TextButton } from './parts/Button'

/**
 * 「앞으로 새 대화는 자동으로」 (12/13 사용자 결정 「묻더라도 기본설정을 자동으로 바꾸는 것을 쉽게 해줘」): 새 설치의 Claude 시작 권한 처음 값은 「묻기」다(@rw/core agentSettingsAtInstall).
 * 허락 카드에서 한 번 눌러 기본 줄의 시작 권한을 「자동」으로 바꾼다. 몸은 대화 기본 설정의 기본 줄 바꾸기(AgentKindTable.tsx saveBase)와 같다.
 * 이 대화와 이 카드는 그대로다(설정을 넓히면 새 대화부터 먹는다). Claude 대화에서만 보인다: Codex · Gemini는 그 에이전트의 상한이 따로 있다.
 * 자동에서도 묻는 카드(삭제 · 외부처럼 「늘」이 없는 카드, 문장을 치는 카드)와 중앙에서는 보이지 않는다. 기본 줄이 이미 「자동」이거나 설정이 잠겼으면 보이지 않는다
 */
export function AutoDefaultLine() {
  const q = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const client = useQueryClient()
  const [set, setSet] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const s = q.data
  if (!s || locked(s)) return null
  if (set) return (
    <div className="muted ac-hint" data-ui="자동 기본 줄">
      {t(`새 대화는 「${TRUST_NAME.auto}」으로 시작합니다. `, `New conversations start at ${TRUST_NAME.auto}. `)}
      <TextButton sm href={href({ page: 'settings', part: 'agents', sub: 'conversation' })}>{t('대화 기본 설정 ›', 'Conversation defaults ›')}</TextButton>
    </div>
  )
  if (s.kinds.base.trust === 'auto') return null
  const run = () => {
    setBusy(true); setErr(null)
    api.saveAgentSettings({ kinds: { base: { trust: 'auto' } }, per: { 'claude-code': { trust: 'auto', auto: null } } })
      .then((v) => { client.setQueryData(qk.agentSettings, v); setSet(true) })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <div className="muted ac-hint" data-ui="자동 기본 줄">
      <TextButton sm disabled={busy} onClick={run}>{t(`앞으로 새 대화는 「${TRUST_NAME.auto}」으로 시작`, `Start new conversations at ${TRUST_NAME.auto} from now on`)}</TextButton>
      {err && <div className="error-text">{err}</div>}
    </div>
  )
}
