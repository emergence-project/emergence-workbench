// 화면에서 이 컴퓨터의 계정을 뺄 때 (12/26): 빼면 어떤 대화가 돈이 들 수 있는 계정으로 넘어갈 때는 빼지 않고, 쓸 계정을 먼저 고르게 한다.
// 서버를 쓰는 컴퓨터(화면에서 고르는 기본 계정이 서버의 것이라 먼저 고를 길이 없다) · 기기 로그아웃 · 다른 기기에서 건 빼기는 이 물음 없이 ClaudeAccounts.remove를 바로 부른다 (잃어버린 컴퓨터에서도 로그인이 빠져야 한다)
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import type { ClaudeAccounts } from './claudeAccounts.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export function removeHere(accounts: ClaudeAccounts, id: string): ReturnType<ClaudeAccounts['remove']> {
  const s = accounts.state()
  // 이 계정을 쓰던 종류는 기본 계정으로, 기본 계정을 빼면 이 컴퓨터로 간다
  const to = s.base === id ? DEFAULT_ACCOUNT : s.base
  if (Object.values(s.roles).includes(id) && accounts.paid(to, Infinity)) {
    const name = s.accounts.find((a) => a.id === to)?.name ?? to
    throw new WorkbenchError(409, t(`이 계정을 빼면 대화가 돈이 들 수 있는 「${name}」 계정으로 넘어갑니다. 대화 기본 설정의 기본 계정이나 「중앙이 쓸 계정」을 먼저 고른 뒤 빼세요`, `Removing this account would move conversations to "${name}", which may cost money. First pick the default account in Conversation defaults or the Account for Central, then remove it`))
  }
  return accounts.remove(id)
}
