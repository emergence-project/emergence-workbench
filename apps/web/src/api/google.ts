// ---------- 구글 계정 (로그인 · 설정 동기화, 서버 google.ts) · 달력 주소 (calendarFeeds.ts) ----------
import type { CalendarFeeds, GoogleConnect, GoogleEvents, GooglePushed, GoogleRestored, GoogleStatus, GoogleSync } from '@rw/core/contract/google'
import { sendSecured } from './appPassword'
import { enc, json, req, send } from './http'

export type { CalendarFeed, CalendarFeeds, GoogleEvent, GoogleEvents, GoogleStatus, GoogleSync, SyncedResearch } from '@rw/core/contract/google'

export const googleApi = {
  status: () => req('/api/google').then((r) => json<GoogleStatus>(r)),
  setClient: (clientId: string, clientSecret: string, password: string) => req('/api/google/client', sendSecured('PUT', { clientId, clientSecret }, password)).then((r) => json<GoogleStatus>(r)),
  /** 직접 만든 클라이언트를 지운다 (설치판의 공용 클라이언트로 돌아간다) */
  removeClient: (password: string) => req('/api/google/client', sendSecured('DELETE', {}, password)).then((r) => json<GoogleStatus>(r)),
  /** 구글 로그인 화면으로 간다. 끝나면 returnTo로 돌아온다 */
  connect: async (password: string, returnTo = '/#/account') => { location.assign((await req('/api/google/connect', sendSecured('POST', { return: returnTo }, password)).then((r) => json<GoogleConnect>(r))).url) },
  disconnect: (password: string) => req('/api/google/disconnect', sendSecured('POST', {}, password)).then((r) => json<GoogleStatus>(r)),
  /** 한 일 달력에 겹쳐 볼 일정 (넣은 iCal 주소들에서) */
  events: (from: string, to: string) => req(`/api/google/events?from=${from}&to=${to}`).then((r) => json<GoogleEvents>(r)),
  /** 넣은 달력 주소들 (이름 · 호스트만) */
  calendars: () => req('/api/google/calendars').then((r) => json<CalendarFeeds>(r)),
  addCalendar: (password: string, url: string, label?: string) => req('/api/google/calendars', sendSecured('POST', { url, ...(label && { label }) }, password)).then((r) => json<CalendarFeeds>(r)),
  renameCalendar: (id: string, label: string) => req(`/api/google/calendars/${enc(id)}`, send('PATCH', { label })).then((r) => json<CalendarFeeds>(r)),
  removeCalendar: (id: string, password: string) => req(`/api/google/calendars/${enc(id)}`, sendSecured('DELETE', {}, password)).then((r) => json<CalendarFeeds>(r)),
  /** 달력 주소를 내 다른 컴퓨터와 지금 맞춘다 */
  syncCalendars: () => req('/api/google/calendars/sync', { method: 'POST' }).then((r) => json<CalendarFeeds>(r)),
  sync: () => req('/api/google/sync').then((r) => json<GoogleSync>(r)),
  push: () => req('/api/google/sync/push', { method: 'POST' }).then((r) => json<GooglePushed>(r)),
  restore: () => req('/api/google/sync/restore', { method: 'POST' }).then((r) => json<GoogleRestored>(r)),
}
