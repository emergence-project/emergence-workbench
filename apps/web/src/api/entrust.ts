import type { EntrustState, EntrustUnread } from '@rw/core/contract/entrust'
import { json, req, send } from './http'

/** 맡긴 명세 (명세 137 PR 2). 타입은 서버와 같은 계약에서 */
export type { EntrustCheck, EntrustGoal, EntrustLeft, EntrustReport, EntrustRow, EntrustRun, EntrustState } from '@rw/core/contract/entrust'

export const entrustApi = {
  get: () => req('/api/entrust').then((r) => json<EntrustState>(r)),
  /** 내 차례에 보일 것: 읽지 않은 보고가 끝난 때, PR의 합치기를 기다리며 멈춘 때와 이유. 이 앱에 맡긴 명세가 없으면(404) 없는 것으로 */
  unread: () => req('/api/entrust/unread').then((r) => json<EntrustUnread>(r)).then((x) => ({ ...(x.at && { report: x.at }), ...(x.wait && { wait: x.wait }) }), () => undefined),
  set: (list: string[]) => req('/api/entrust', send('PUT', { list })).then((r) => json<EntrustState>(r)),
  /** until = 끝나는 때 「시각까지」 (start에만) */
  act: (act: 'start' | 'stop' | 'read', until?: string) => req('/api/entrust/act', send('POST', { act, ...(until && { until }) })).then((r) => json<EntrustState>(r)),
}
