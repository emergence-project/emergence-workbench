// 설정 › 에이전트 › 대화 기본 설정 › 대화 종류별 설정: 이미 등록된 계정 가운데 기본 계정과 대화 종류마다 쓸 계정을 고른다.
// 계정 더하기 · 로그인은 계정과 기기관리 쪽의 기기별 계정 표 (12/1 시안 「에이전트 설정 탭 넷」: 더하기는 계정 쪽, 고르기는 대화 기본 설정 쪽. 그 전 12/1 첫 판은 한 쪽에)
// 12/1: 고른 계정은 고르지 않은 열린 대화에도 다음 차례부터 적용된다(서버가 쉬는 대화를 바로 맞춘다). 직접 고른 계정으로 도는 대화가 있으면 그 칸에 수를 적는다
// 표 하나 (12/1 시안): 줄 = 대화 종류, 칸 = Claude · Codex 계정. 시작 권한 · 모델 · 노력 칸은 다음 PR
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type AccountRole, type ClaudeAccounts } from './api'
import { ROLE, accountLabel, useAgentAccounts } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { qk } from './queries'
import { AgentLogo } from './agentLogos'

const API = { claude: claudeAccountsApi, codex: codexAccountsApi }
const KEY = { claude: qk.claudeAccounts, codex: qk.codexAccounts }
const NAME: Record<AccountKind, string> = { claude: 'Claude', codex: 'Codex' }
const KINDS: AccountKind[] = ['claude', 'codex']
/** 표의 줄 차례 (시안): 기본 → 중앙 → 프로젝트 대화 → 피드백 처리 → 앱 고치기 */
const ROWS: ('base' | AccountRole)[] = ['base', 'central', 'project', 'feedback', 'app']

export function AgentAccountRoles() {
  const client = useQueryClient()
  const claude = useAgentAccounts('claude').data
  const codex = useAgentAccounts('codex').data
  const [err, setErr] = useState<string | null>(null)
  const run = useMutation({
    mutationFn: ({ kind, role, id }: { kind: AccountKind; role: 'base' | AccountRole; id: string }) => API[kind].setRole(role, id),
    onSuccess: (v) => { setErr(null); client.setQueryData(KEY[v.kind], v) },
    onError: (e: Error) => setErr(e.message),
  })
  // 열 때마다 다시 받는다: 직접 고른 계정으로 도는 대화 수는 대화 쪽에서 바뀐다 (고르기 · 보관)
  useEffect(() => { for (const k of KINDS) void client.invalidateQueries({ queryKey: KEY[k] }) }, [client])
  const lists: Partial<Record<AccountKind, ClaudeAccounts>> = { claude, codex }
  const kinds = KINDS.filter((k) => lists[k])
  if (!kinds.length) return <p className="muted">{t('읽는 중…', 'Reading…')}</p>
  return (
    <div className="ag-table-box" data-ui="대화 종류별 계정">
      <table className="ag-table ag-roles">
        <thead><tr>
          <th>{t('대화 종류', 'Conversation kind')}</th>
          {kinds.map((k) => <th key={k}><span className="ag-name"><AgentLogo agent={k === 'claude' ? 'claude-code' : 'codex'} />{t(`${NAME[k]} 계정`, `${NAME[k]} account`)}</span></th>)}
        </tr></thead>
        <tbody>
          {ROWS.map((r) => {
            const [name, desc] = r === 'base' ? [t('기본', 'Default'), t('아래에서 고르지 않은 대화와 그 밖의 일(제목 짓기 · 묻기 등)', 'Conversations not chosen below and other work (titles, questions)')] : ROLE[r]()
            return (
              <tr key={r} data-ui={r === 'base' ? '기본 계정' : '대화 종류 계정'} data-ui-item={name}>
                <td><span className="set-name">{name}</span><span className="ag-cell-sub">{desc}</span></td>
                {kinds.map((k) => <td key={k}><RolePick s={lists[k]!} role={r} name={`${name} · ${NAME[k]}`} pick={(id) => run.mutate({ kind: k, role: r, id })} /></td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
      {err && <p className="error-text">{err}</p>}
    </div>
  )
}

/**
 * 계정 고르기 한 칸: 계정이 하나면 이름만, 둘 이상이면 고르기 상자 (표 안이라 버튼 묶음 대신, 12/1 시안).
 * picked = 이 종류인데 이 칸의 계정과 다른 계정을 직접 골라 도는 열린 대화 수 (12/1: 줄만 보면 모든 대화에 적용된 것처럼 보였다). 무채색 한 줄
 */
function RolePick({ s, role, name, pick }: { s: ClaudeAccounts; role: 'base' | AccountRole; name: string; pick(id: string): void }) {
  const on = role === 'base' ? s.base : s.roles[role] ?? s.base
  const picked = role === 'base' ? 0 : s.picked?.[role] ?? 0
  if (s.accounts.length < 2) return <span className="muted" data-ui="계정 고르기">{s.accounts[0]?.name ?? t('이 컴퓨터', 'This computer')}</span>
  return (<>
    <select className="rs-select set-select" data-ui="계정 고르기" value={on} aria-label={name} onChange={(e) => pick(e.target.value)}>
      {s.accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
    </select>
    {picked > 0 && <span className="ag-cell-sub" data-ui="직접 고른 대화 수">{t(`대화 ${picked}개는 직접 고른 계정으로 돎`, picked === 1 ? '1 conversation runs on an account picked for it' : `${picked} conversations run on accounts picked for them`)}</span>}
  </>)
}
