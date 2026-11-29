// 설정 › 에이전트 › 대화 종류별 계정 (11/20 사용자 "그러면 그렇게하자": 계정은 나와 로그인, 설정은 앱이 어떻게 도는지).
// 로그인은 계정 페이지에서만 하고, 여기서는 이미 등록된 계정 가운데 기본 계정과 대화 종류마다 쓸 계정을 고르기만 한다
// 11/29 결정 안 A: 상자 없던 설명 문단과 Claude · Codex 묶음을 다른 절과 같은 줄 카드 하나로 (Claude · Codex는 카드 안의 묶음 머리)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type ClaudeAccounts } from './api'
import { ACCOUNT_ROLES, ROLE, accountLabel, useAgentAccounts } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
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
      <SetRow ui="계정 추가 · 로그인" name={t('계정 추가 · 로그인', 'Add accounts and sign in')} desc={t('대화 하나의 계정은 입력란 아래에서 바꿉니다.', 'Change one conversation under its input box.')}>
        <a className="a solo nowrap" href={href({ page: 'account' })}>{t('계정에서 관리 ›', 'Manage in Accounts ›')}</a>
      </SetRow>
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
        return <RolePick key={r} s={s} name={name} desc={desc} on={s.roles[r] ?? s.base} ui="대화 종류 계정" pick={(id) => run.mutate(() => api.setRole(r, id))} />
      })}
      {err && <p className="error-text setup-msg">{err}</p>}
    </div></>
  )
}

/** 계정 고르기 한 줄: 3개까지 버튼, 넘으면 select (10/30 규칙) */
function RolePick({ s, name, desc, on, ui, pick }: { s: ClaudeAccounts; name: string; desc: string; on: string; ui: string; pick(id: string): void }) {
  return (
    <SetRow ui={ui} name={name} desc={desc}>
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
