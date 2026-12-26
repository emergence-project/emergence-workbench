// 기본 계정과 중앙이 쓸 계정 고르기 (대화 기본 설정의 AgentDefaults.tsx, 계정과 기기관리의 NextAccounts.tsx).
// 이미 등록된 계정 가운데 고른다. 계정 더하기 · 로그인은 계정과 기기관리 쪽의 기기별 계정 표.
// 12/1: 고른 계정은 고르지 않은 열린 대화에도 다음 차례부터 적용된다(서버가 쉬는 대화를 바로 맞춘다).
// 종류마다 고르던 계정은 기본 하나로 합쳤다 (12/26, 명세 138). 옛 값의 안내는 AgentMergeNotice.tsx
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { claudeAccountsApi, codexAccountsApi, type AccountKind, type ClaudeAccountRow, type ClaudeAccounts } from './api'
import { PasswordError } from './api/http'
import { askPassword } from './appPassword'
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
  /** 서버가 비밀번호를 묻는 계정(쓴 만큼 돈을 낼 수 있음)이면 창을 띄우고 다시 부른다. 어느 계정이 그런지는 서버가 정한다 */
  const pick = async (kind: AccountKind, role: PickRole, id: string) => {
    const set = async (password?: string) => { client.setQueryData(KEY[kind], await API[kind].setRole(role, id, password)) }
    setErr(null)
    try {
      await set().catch(async (e: unknown) => {
        if (!(e instanceof PasswordError)) throw e
        await askPassword({
          title: t('돈이 들 수 있는 계정으로 바꿀까요?', 'Change to an account that may cost money?'), ok: t('바꾸기', 'Change'), kept: t('계정은 그대로입니다.', 'The account is unchanged.'),
          hint: t('이 계정으로 도는 대화는 쓴 만큼 돈을 낼 수 있습니다.', 'Conversations on this account may be billed for what they use.'), run: set,
        })
      })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  useEffect(() => { for (const k of ACCOUNT_KINDS) void client.invalidateQueries({ queryKey: KEY[k] }) }, [client])
  const books: Partial<Record<AccountKind, ClaudeAccounts>> = { claude, codex }
  return { books, kinds: ACCOUNT_KINDS.filter((k) => books[k]), err, pick: (kind: AccountKind, role: PickRole, id: string) => void pick(kind, role, id) }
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
