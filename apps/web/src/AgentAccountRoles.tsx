// 설정 › 에이전트 › 계정 › 대화 종류별 계정: 이미 등록된 계정 가운데 기본 계정과 대화 종류마다 쓸 계정을 고른다.
// 계정 더하기 · 로그인은 같은 쪽 위의 Claude 계정 · Codex 계정 절 (12/1 사용자 결정: 더하기와 고르기를 한 쪽에. 11/20 「로그인은 계정 페이지에서만」을 바꿔 「계정에서 관리 ›」 줄을 없앰)
// 12/1: 고른 계정은 고르지 않은 열린 대화에도 다음 차례부터 적용된다(서버가 쉬는 대화를 바로 맞춘다). 직접 고른 계정으로 도는 대화가 있으면 그 줄에 수를 적는다
// 11/29 결정 안 A: 상자 없던 설명 문단과 Claude · Codex 묶음을 다른 절과 같은 줄 카드 하나로 (Claude · Codex는 카드 안의 묶음 머리)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type ClaudeAccounts } from './api'
import { ACCOUNT_ROLES, ROLE, accountLabel, useAgentAccounts } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { qk } from './queries'
import { AgentLogo } from './agentLogos'
import { SetRow } from './SetRow'

const API = { claude: claudeAccountsApi, codex: codexAccountsApi }
const KEY = { claude: qk.claudeAccounts, codex: qk.codexAccounts }
const NAME: Record<AccountKind, string> = { claude: 'Claude', codex: 'Codex' }

export function AgentAccountRoles() {
  return (<>
    <h3 className="set-h3">{t('대화 종류별 계정', 'Account per conversation kind')}</h3>
    <div className="set-rows" data-ui="대화 종류별 계정">
      <KindRoles kind="claude" />
      <KindRoles kind="codex" />
    </div>
  </>)
}

function KindRoles({ kind }: { kind: AccountKind }) {
  const client = useQueryClient()
  const s = useAgentAccounts(kind).data
  const [err, setErr] = useState<string | null>(null)
  const run = useMutation({
    mutationFn: (f: () => Promise<ClaudeAccounts>) => f(),
    onSuccess: (v) => { setErr(null); client.setQueryData(KEY[kind], v) },
    onError: (e: Error) => setErr(e.message),
  })
  // 열 때마다 다시 받는다: 직접 고른 계정으로 도는 대화 수는 대화 쪽에서 바뀐다 (고르기 · 보관)
  useEffect(() => { void client.invalidateQueries({ queryKey: KEY[kind] }) }, [client, kind])
  if (!s) return null
  const api = API[kind]
  const head = <div className="set-group-h"><AgentLogo agent={kind === 'claude' ? 'claude-code' : 'codex'} />{NAME[kind]}</div>
  if (s.accounts.length < 2) return (<>{head}
    <SetRow ui="계정 고르기" name={t('모든 대화', 'Every conversation')} desc={t('계정이 하나라 모든 대화가 이 계정으로 돕니다.', 'There is one account, so every conversation uses it.')}>
      <span className="muted">{s.accounts[0]?.name ?? t('이 컴퓨터', 'This computer')}</span>
    </SetRow>
  </>)
  return (
    <>{head}
    <div className="set-group" data-ui="계정 고르기">
      <RolePick s={s} name={t('기본 계정', 'Default account')} desc={t('아래에서 고르지 않은 대화와 그 밖의 일(제목 짓기 · 묻기 등)', 'Conversations not chosen below and other work (titles, questions)')} on={s.base} ui="기본 계정" pick={(id) => run.mutate(() => api.setRole('base', id))} />
      {ACCOUNT_ROLES.map((r) => {
        const [name, desc] = ROLE[r]()
        return <RolePick key={r} s={s} name={name} desc={desc} on={s.roles[r] ?? s.base} ui="대화 종류 계정" picked={s.picked?.[r]} pick={(id) => run.mutate(() => api.setRole(r, id))} />
      })}
      {err && <p className="error-text setup-msg">{err}</p>}
    </div></>
  )
}

/**
 * 계정 고르기 한 줄: 3개까지 버튼, 넘으면 select (10/30 규칙).
 * picked = 이 종류인데 이 줄의 계정과 다른 계정을 직접 골라 도는 열린 대화 수 (12/1: 줄만 보면 모든 대화에 적용된 것처럼 보였다). 무채색 한 줄
 */
function RolePick({ s, name, desc, on, ui, picked, pick }: { s: ClaudeAccounts; name: string; desc: string; on: string; ui: string; picked?: number; pick(id: string): void }) {
  return (
    <SetRow ui={ui} name={name} desc={desc} note={picked ? <div className="set-desc" data-ui="직접 고른 대화 수">{t(`대화 ${picked}개는 직접 고른 계정으로 돎`, picked === 1 ? '1 conversation runs on an account picked for it' : `${picked} conversations run on accounts picked for them`)}</div> : undefined}>
      {s.accounts.length <= 3
        ? <div className="segmented small" role="radiogroup" data-ui="고르기">
          {s.accounts.map((a) => <button key={a.id} role="radio" aria-checked={on === a.id} className={on === a.id ? 'on' : ''} onClick={() => pick(a.id)}>{a.name}</button>)}
        </div>
        : <select className="rs-select set-select" value={on} aria-label={name} onChange={(e) => pick(e.target.value)}>
          {s.accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
        </select>}
    </SetRow>
  )
}
