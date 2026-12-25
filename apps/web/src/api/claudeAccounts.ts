import type { AccountKind, AccountRole, ClaudeAccounts } from '@rw/core/contract/claudeAccounts'
import { BY_USER, enc, json, req, send } from './http'

/** Claude 계정 여럿 (11/16) · Codex 계정 여럿 (11/20 시안 4절): 설정 › 에이전트 › 계정. 타입은 서버와 같은 계약에서 (packages/core/src/contract/claudeAccounts.ts) */
export type { AccountKind, AccountRole, ClaudeAccounts, ClaudeAccountRow, LimitWindow } from '@rw/core/contract/claudeAccounts'

const accountsApi = (kind: AccountKind) => {
  const base = kind === 'codex' ? '/api/codex-accounts' : '/api/claude-accounts'
  return {
    /** 화면이 읽는다는 머리: 서버는 이 머리가 있을 때만 비었거나 오래된 한도를 뒤에서 채운다 (routes/claudeAccounts.ts SCREEN_HEADER). 대화의 루프백 읽기는 채우지 않는다 */
    /** here = 이 맥의 목록 (서버를 쓰는 맥은 기본이 서버의 목록, 12/1) */
    get: (here = false) => req(`${base}${here ? '?here=1' : ''}`, { headers: { 'x-rw-screen': '1' } }).then((r) => json<ClaudeAccounts>(r)),
    /** 더하고 로그인을 시작한다 (브라우저가 열린다) */
    add: (name: string, type?: 'subscription' | 'console', limit?: number) => req(base, send('POST', { name, ...(type && { type }), ...(limit !== undefined && { limit }) })).then((r) => json<ClaudeAccounts>(r)),
    /** 콘솔 계정의 월 한도 (달러, null = 지움) */
    setLimit: (id: string, limit: number | null) => req(`${base}/${enc(id)}/limit`, send('POST', { limit })).then((r) => json<ClaudeAccounts>(r)),
    login: (id: string) => req(`${base}/${enc(id)}/login`, { method: 'POST', headers: BY_USER }).then((r) => json<ClaudeAccounts>(r)),
    code: (id: string, code: string) => req(`${base}/${enc(id)}/code`, send('POST', { code })).then((r) => json<ClaudeAccounts>(r)),
    setRole: (role: AccountRole | 'base', id: string) => req(`${base}/roles`, send('POST', { role, id })).then((r) => json<ClaudeAccounts>(r)),
    remove: (id: string) => req(`${base}/${enc(id)}`, { method: 'DELETE', headers: BY_USER }).then((r) => json<ClaudeAccounts>(r)),
  }
}
export const claudeAccountsApi = accountsApi('claude')
export const codexAccountsApi = accountsApi('codex')
