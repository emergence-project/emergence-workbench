// ---------- 앱 이력 (12/27, 서버 routes/appHistory.ts) ----------
import type { ActivityKind, ActivityReply, ErrorsReply, ScreenErrorBody } from '@rw/core/contract/appHistory'
import { BY_USER, enc, json, req } from './http'

export const appHistoryApi = {
  /** 오류 모두, id를 주면 그것 하나와 자세한 글 */
  errors: (id?: string) => req(`/api/app-history/errors${id ? `?id=${enc(id)}` : ''}`).then((r) => json<ErrorsReply>(r)),
  activity: (kind?: ActivityKind) => req(`/api/app-history/activity${kind ? `?kind=${kind}` : ''}`).then((r) => json<ActivityReply>(r)),
}

/** 같은 오류를 이 동안은 다시 알리지 않는다: 다시 그리다 또 난 것까지 세면 횟수가 부푼다 */
const AGAIN_MS = 10_000
const told = new Map<string, number>()
/** 화면이 그리다 낸 오류를 앱 이력에 남긴다 (CrashScreen · 확장의 자리). 알리지 못해도 화면은 그대로다. at = 확장의 자리 이름 */
export function reportScreenError(error: unknown, parts?: string | null, at?: string): void {
  try {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 2000) || 'Error', key = `${at ?? ''}\n${message}`
    if (Date.now() - (told.get(key) ?? -Infinity) < AGAIN_MS) return
    told.set(key, Date.now())
    const body: ScreenErrorBody = { message, stack: [error instanceof Error ? error.stack : undefined, parts].filter(Boolean).join('\n').slice(0, 8000), ...(at && { at: at.slice(0, 100) }) }
    void req('/api/app-history/screen', { method: 'POST', headers: { 'content-type': 'application/json', ...BY_USER }, body: JSON.stringify(body) }).catch(() => undefined)
  } catch { /* 글로 바꿀 수 없는 오류 */ }
}
