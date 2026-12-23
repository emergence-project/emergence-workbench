// ---------- 구글 계정 (로그인 · 설정 동기화, 서버 google.ts) · 달력 주소 (calendarFeeds.ts) ----------
import type { CalendarFeeds, GoogleConnect, GoogleEvents, GooglePushed, GoogleRestored, GoogleStatus, GoogleSync } from '@rw/core/contract/google'
import { enc, json, req, send } from './http'

export type { CalendarFeed, GoogleEvent, GoogleEvents, GoogleStatus, GoogleSync, SyncedResearch } from '@rw/core/contract/google'

export const googleApi = {
  status: () => req('/api/google').then((r) => json<GoogleStatus>(r)),
  setClient: (clientId: string, clientSecret: string) => req('/api/google/client', send('PUT', { clientId, clientSecret })).then((r) => json<GoogleStatus>(r)),
  /** 직접 만든 클라이언트를 지운다 (설치판의 공용 클라이언트로 돌아간다) */
  removeClient: () => req('/api/google/client', { method: 'DELETE' }).then((r) => json<GoogleStatus>(r)),
  /** 구글 로그인 화면으로 간다. 끝나면 returnTo로 돌아온다 */
  connect: async (returnTo = '/#/settings') => { location.assign((await req('/api/google/connect', send('POST', { return: returnTo })).then((r) => json<GoogleConnect>(r))).url) },
  disconnect: () => req('/api/google/disconnect', { method: 'POST' }).then((r) => json<GoogleStatus>(r)),
  /** 한 일 달력에 겹쳐 볼 일정 (넣은 iCal 주소들에서) */
  events: (from: string, to: string) => req(`/api/google/events?from=${from}&to=${to}`).then((r) => json<GoogleEvents>(r)),
  /** 넣은 달력 주소들 (이름 · 호스트만) */
  calendars: () => req('/api/google/calendars').then((r) => json<CalendarFeeds>(r)),
  addCalendar: (url: string, label?: string) => req('/api/google/calendars', send('POST', { url, ...(label && { label }) })).then((r) => json<CalendarFeeds>(r)),
  renameCalendar: (id: string, label: string) => req(`/api/google/calendars/${enc(id)}`, send('PATCH', { label })).then((r) => json<CalendarFeeds>(r)),
  removeCalendar: (id: string) => req(`/api/google/calendars/${enc(id)}`, { method: 'DELETE' }).then((r) => json<CalendarFeeds>(r)),
  sync: () => req('/api/google/sync').then((r) => json<GoogleSync>(r)),
  push: () => req('/api/google/sync/push', { method: 'POST' }).then((r) => json<GooglePushed>(r)),
  restore: () => req('/api/google/sync/restore', { method: 'POST' }).then((r) => json<GoogleRestored>(r)),
}
