import type { EntrustState } from '@rw/core/contract/entrust'
import { json, req, send } from './http'

/** 맡긴 명세 (명세 137 PR 2). 타입은 서버와 같은 계약에서 */
export type { EntrustLeft, EntrustReport, EntrustRow, EntrustRun, EntrustState } from '@rw/core/contract/entrust'

export const entrustApi = {
  get: () => req('/api/entrust').then((r) => json<EntrustState>(r)),
  set: (list: string[]) => req('/api/entrust', send('PUT', { list })).then((r) => json<EntrustState>(r)),
  act: (act: 'start' | 'stop' | 'read') => req('/api/entrust/act', send('POST', { act })).then((r) => json<EntrustState>(r)),
}
