// 기본 계정과 중앙이 쓸 계정 고르기 (대화 기본 설정의 AgentDefaults.tsx, 계정과 기기관리의 NextAccounts.tsx).
// 이미 등록된 계정 가운데 고른다. 계정 더하기 · 로그인은 계정과 기기관리 쪽의 기기별 계정 표.
// 12/1: 고른 계정은 고르지 않은 열린 대화에도 다음 차례부터 적용된다(서버가 쉬는 대화를 바로 맞춘다).
// 종류마다 고르던 계정은 기본 하나로 합쳤다 (12/26, 명세 138). 옛 값의 안내는 AgentMergeNotice.tsx
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type ClaudeAccountRow, type ClaudeAccounts } from './api'
import { accountLabel, useAgentAccounts } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { qk } from './queries'
import { Select } from './parts/Select'

const API = { claude: claudeAccountsApi, codex: codexAccountsApi }
const KEY = { claude: qk.claudeAccounts, codex: qk.codexAccounts }
export const ACCOUNT_KINDS: AccountKind[] = ['claude', 'codex']
export const ACCOUNT_NAME: Record<AccountKind, string> = { claude: 'Claude', codex: 'Codex' }

/** 고르기 상자의 계정 줄. 쓴 만큼 돈을 낼 수 있는 계정이면 그렇게 적는다 (고르는 것은 사용자만) */
export const pickLabel = (a: ClaudeAccountRow) => `${accountLabel(a)}${a.cost ? t(' · 돈이 들 수 있음', ' · may cost money') : ''}`

/** 계정을 고르는 자리: 기본 계정 · 중앙이 쓸 계정 */
type PickRole = 'base' | 'central'

/** 두 에이전트의 계정 장부와 고르기 (쪽이 한 번 부른다). 열 때마다 다시 받는다 */
export function useAccountBooks() {
  const client = useQueryClient()
  const claude = useAgentAccounts('claude').data
  const codex = useAgentAccounts('codex').data
  const [err, setErr] = useState<string | null>(null)
  const run = useMutation({
    mutationFn: ({ kind, role, id }: { kind: AccountKind; role: PickRole; id: string }) => API[kind].setRole(role, id),
    onSuccess: (v) => { setErr(null); client.setQueryData(KEY[v.kind], v) },
    onError: (e: Error) => setErr(e.message),
  })
  useEffect(() => { for (const k of ACCOUNT_KINDS) void client.invalidateQueries({ queryKey: KEY[k] }) }, [client])
  const books: Partial<Record<AccountKind, ClaudeAccounts>> = { claude, codex }
  return { books, kinds: ACCOUNT_KINDS.filter((k) => books[k]), err, pick: (kind: AccountKind, role: PickRole, id: string) => run.mutate({ kind, role, id }) }
}

/** 기본 계정 고르기: 계정이 하나면 이름만, 둘 이상이면 고르기 상자 */
export function BasePick({ s, name, pick }: { s: ClaudeAccounts; name: string; pick(id: string): void }) {
  if (s.accounts.length < 2) return <span className="muted" data-ui="계정 고르기">{s.accounts[0]?.name ?? t('이 컴퓨터', 'This computer')}</span>
  return (
    <Select className="set-select" data-ui="계정 고르기" value={s.base} aria-label={name} onChange={(e) => pick(e.target.value)}>
      {s.accounts.map((a) => <option key={a.id} value={a.id}>{pickLabel(a)}</option>)}
    </Select>
  )
}
