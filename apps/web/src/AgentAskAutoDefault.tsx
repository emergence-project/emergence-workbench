// 허락 카드 아래의 「앞으로 이 환경의 새 대화는 자동으로 시작」 한 줄 (AgentAskCards.tsx AskCard에서 나눔)
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { cardFree, convKindOf, envOf, type KindChat } from '@rw/core'
import { api } from './api'
import { josa, t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { TRUST_NAME } from './ChatComposer'
import { locked } from './AgentPrefs'
import { freeLost } from './AgentStartPerm'
import { ENV_NAMES } from './envNames'
import { TextButton } from './parts/Button'

/**
 * 「이 환경의 새 대화는 묻지 않게」 (12/13 사용자 결정 「묻더라도 기본설정을 자동으로 바꾸는 것을 쉽게 해줘」, 명세 138 PR 3 「묻지 않게 바꾸기」):
 * 옛 설정이나 새 설치의 처음 값(격리가 없으면 「묻기」, @rw/core kindStart) 때문에 이 대화의 종류가 「자동」보다 좁게 시작할 때, 허락 카드에서 한 번 눌러 바꾼다.
 * 몸은 대화 기본 설정의 「묻지 않게 바꾸기」(AgentStartPerm.tsx)와 같다: 그 환경을 free에 적고 옛 값은 그대로 둔다.
 * 그 환경에 종류마다 따로 고른 좁은 값이 있으면 여기서 풀지 않고 설정으로 가는 길만 보인다 (@rw/core cardFree): 이 줄에는 어느 종류가 바뀌는지 보이지 않는다.
 * 이 대화와 이 카드는 그대로다(넓히면 새 대화부터 먹는다). Claude 대화에서만 보인다: Codex · Gemini는 격리가 없는 대화의 권한이 따로 있다.
 * 「자동」에서도 묻는 카드(삭제 · 외부처럼 「늘」이 없는 카드, 문장을 치는 카드)와 중앙에서는 보이지 않는다. 이 종류가 이미 「자동」으로 시작하거나 설정이 잠겼으면 보이지 않는다
 */
export function AutoDefaultLine({ chat }: { chat: KindChat }) {
  const q = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const client = useQueryClient()
  const [set, setSet] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const s = q.data
  const env = envOf(chat.rid)
  if (!s || locked(s) || env === 'central') return null
  const settings = href({ page: 'settings', part: 'agents', sub: 'conversation' })
  if (set) return (
    <div className="muted ac-hint" data-ui="자동 기본 줄">
      {t(`${ENV_NAMES[env]}의 새 대화는 「${TRUST_NAME.auto}」${josa(TRUST_NAME.auto, '로')} 시작합니다. `, `New ${ENV_NAMES[env]} conversations start at ${TRUST_NAME.auto}. `)}
      <TextButton sm href={settings}>{t('대화 기본 설정 ›', 'Conversation defaults ›')}</TextButton>
    </div>
  )
  const can = cardFree(s, convKindOf(chat), chat.rid, s.isolation)
  if (!can) return null
  if (can === 'settings') return (
    <div className="muted ac-hint" data-ui="자동 기본 줄">
      {t(`${ENV_NAMES[env]}의 새 대화는 종류마다 전에 고른 권한으로 시작합니다. `, `New ${ENV_NAMES[env]} conversations start at the permission chosen before for each kind. `)}
      <TextButton sm href={settings}>{t('대화 기본 설정에서 바꾸기 ›', 'Change it in Conversation defaults ›')}</TextButton>
    </div>
  )
  const run = () => {
    setBusy(true); setErr(null)
    api.saveAgentSettings({ free: { [env]: true } })
      .then((v) => { client.setQueryData(qk.agentSettings, v); const lost = freeLost(env, v); if (lost) setErr(lost); else setSet(true) })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <div className="muted ac-hint" data-ui="자동 기본 줄">
      <TextButton sm disabled={busy} onClick={run}>{t(`앞으로 ${ENV_NAMES[env]}의 새 대화는 「${TRUST_NAME.auto}」${josa(TRUST_NAME.auto, '로')} 시작`, `Start new ${ENV_NAMES[env]} conversations at ${TRUST_NAME.auto} from now on`)}</TextButton>
      {err && <div className="error-text">{err}</div>}
    </div>
  )
}
