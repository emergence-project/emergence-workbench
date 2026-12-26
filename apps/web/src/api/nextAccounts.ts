import type { NextAccount, NextAccounts } from '@rw/core/contract/nextAccounts'
import { sendSecured } from './appPassword'
import { json, req } from './http'

/** 이어서 할 계정 (명세 137). 타입은 서버와 같은 계약에서 */
export type { NextAccounts as NextAccountsView, NextRow as NextAccountRow } from '@rw/core/contract/nextAccounts'

export const nextAccountsApi = {
  get: () => req('/api/next-accounts').then((r) => json<NextAccounts>(r)),
  set: (list: NextAccount[], password: string) => req('/api/next-accounts', sendSecured('PUT', { list }, password)).then((r) => json<NextAccounts>(r)),
}
