// ---------- 홈 「한 일 달력」의 날짜별 모아 보기 (서버 routes/days.ts, 12/1) ----------
import { json, req } from './http'
import type { DayDigests } from '@rw/core/contract/days'

export type { DayCounts, DayDigest, DayDigests, DayItem } from '@rw/core/contract/days'

/** from부터 to까지 (한 주) 날마다 한 일 · 피드백 · 기록 · 다시 볼 것. rids: 홈에 보이는 프로젝트 */
export const dayDigests = (from: string, to: string, rids: string[]) =>
  req(`/api/days?from=${from}&to=${to}&rids=${rids.map(encodeURIComponent).join(',')}`).then((r) => json<DayDigests>(r))
