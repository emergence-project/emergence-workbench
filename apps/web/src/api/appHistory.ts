// ---------- 앱 이력 (12/27, 서버 routes/appHistory.ts) ----------
import type { ActivityKind, ActivityReply, ErrorsReply } from '@rw/core/contract/appHistory'
import { enc, json, req } from './http'

export const appHistoryApi = {
  /** 오류 모두, id를 주면 그것 하나와 자세한 글 */
  errors: (id?: string) => req(`/api/app-history/errors${id ? `?id=${enc(id)}` : ''}`).then((r) => json<ErrorsReply>(r)),
  activity: (kind?: ActivityKind) => req(`/api/app-history/activity${kind ? `?kind=${kind}` : ''}`).then((r) => json<ActivityReply>(r)),
}
