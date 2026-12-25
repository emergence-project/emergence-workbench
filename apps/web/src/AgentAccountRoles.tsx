// 설정 › 에이전트 › 대화 기본 설정 › 대화 종류별 설정의 계정 칸 (AgentKindTable.tsx의 줄마다 Claude · Codex 한 칸씩):
// 이미 등록된 계정 가운데 기본 계정과 대화 종류마다 쓸 계정을 고른다. 계정 더하기 · 로그인은 계정과 기기관리 쪽의 기기별 계정 표.
// 12/1: 고른 계정은 고르지 않은 열린 대화에도 다음 차례부터 적용된다(서버가 쉬는 대화를 바로 맞춘다).
// 12/1 대화 종류별 설정: 하위 · 기록 줄을 더하고, 종류 줄에는 「따름」을 두어 고른 것을 푼다(하위는 맡은 일, 기록은 프로젝트 대화, 나머지는 기본 계정을 따름)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { accountKindOf, type KindRow } from '@rw/core'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type ClaudeAccountRow, type ClaudeAccounts } from './api'
import { accountLabel, KIND_ACCOUNT, useAgentAccounts } from './ClaudeAccountsSettings'
import { t } from './i18n'
import { qk } from './queries'
import { Select } from './parts/Select'

const API = { claude: claudeAccountsApi, codex: codexAccountsApi }
const KEY = { claude: qk.claudeAccounts, codex: qk.codexAccounts }
export const ACCOUNT_KINDS: AccountKind[] = ['claude', 'codex']
export const ACCOUNT_NAME: Record<AccountKind, string> = { claude: 'Claude', codex: 'Codex' }

/** 고르기 상자의 계정 줄. 쓴 만큼 돈을 낼 수 있는 계정이면 그렇게 적는다 (고르는 것은 사용자만) */
export const pickLabel = (a: ClaudeAccountRow) => `${accountLabel(a)}${a.cost ? t(' · 돈이 들 수 있음', ' · may cost money') : ''}`

/** 고르지 않은 종류가 따르는 곳의 이름 */
export const followName = (r: KindRow) => (r === 'sub' ? t('맡은 일을 따름', 'Its task') : r === 'record' ? t('프로젝트를 따름', 'Project') : t('기본을 따름', 'Default'))

/** 두 에이전트의 계정 장부와 고르기 (표가 한 번 부른다). 열 때마다 다시 받는다 */
export function useAccountBooks() {
  const client = useQueryClient()
  const claude = useAgentAccounts('claude').data
  const codex = useAgentAccounts('codex').data
  const [err, setErr] = useState<string | null>(null)
  const run = useMutation({
    mutationFn: ({ kind, role, id }: { kind: AccountKind; role: KindRow; id: string }) => API[kind].setRole(role === 'base' ? role : accountKindOf(role), id),
    onSuccess: (v) => { setErr(null); client.setQueryData(KEY[v.kind], v) },
    onError: (e: Error) => setErr(e.message),
  })
  useEffect(() => { for (const k of ACCOUNT_KINDS) void client.invalidateQueries({ queryKey: KEY[k] }) }, [client])
  const books: Partial<Record<AccountKind, ClaudeAccounts>> = { claude, codex }
  return { books, kinds: ACCOUNT_KINDS.filter((k) => books[k]), err, pick: (kind: AccountKind, role: KindRow, id: string) => run.mutate({ kind, role, id }) }
}

/**
 * 계정 고르기 한 칸: 계정이 하나면 이름만, 둘 이상이면 고르기 상자 (표 안이라 버튼 묶음 대신, 12/1 시안).
 * 종류 줄은 맨 위에 「따름」이 있고, 고르지 않았으면 그것이 골라져 있다
 */
export function RolePick({ s, role: row, name, pick }: { s: ClaudeAccounts; role: KindRow; name: string; pick(id: string): void }) {
  // 피드백 검수(12/2)는 앱 고치기의 계정을 쓴다 (계정을 따로 고르지 않는다, core accountKindOf)
  if (row === 'screen') return <span className="muted" data-ui="계정 고르기">{t('앱 고치기를 따름', 'App fixes')}</span>
  const role = row === 'base' ? row : accountKindOf(row)
  if (s.accounts.length < 2) return <span className="muted" data-ui="계정 고르기">{s.accounts[0]?.name ?? t('이 컴퓨터', 'This computer')}</span>
  const follows = role !== 'base' && !!s.unset?.includes(role)
  const on = role === 'base' ? s.base : follows ? KIND_ACCOUNT : s.roles[role] ?? s.base
  return (
    <Select className="set-select" data-ui="계정 고르기" value={on} aria-label={name} onChange={(e) => pick(e.target.value)}>
      {role !== 'base' && <option value={KIND_ACCOUNT}>{followName(role)}</option>}
      {s.accounts.map((a) => <option key={a.id} value={a.id}>{pickLabel(a)}</option>)}
    </Select>
  )
}
