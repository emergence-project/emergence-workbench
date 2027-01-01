import { useQueries } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { api, googleApi, type GoogleEvent, type GoogleEvents, type ResearchListItem } from './api'
import { CALENDAR_HASH } from './CalendarFeedSettings'
import { isoDay } from './format'
import { briefing, weekStartOf, type DayGroup, type Deadline, type Loaded } from './homeData'
import { t } from './i18n'
import type { MoreItem } from './parts/MoreMenu'
import { qk } from './queries'

/** 홈의 「한 일 달력」(WeekCalendar)과 달력 · 메모 페이지(CalendarPage)가 함께 쓰는 자료와 ⋯ 메뉴 (12/28) */

/**
 * 하루 칸의 구글 일정. 여러 날에 걸친 일정은 시작한 날(보이는 첫날보다 먼저 시작했으면 첫날)에만 시각 · 끝나는 날과 함께 보이고,
 * 나머지 날에는 제목만 옅게 이어 보인다 (10/26 실사용: 여러 날 일정이 날마다 되풀이되어 보임)
 */
export function gcalDay(events: GoogleEvent[], iso: string, first: string): { e: GoogleEvent; cont: boolean }[] {
  return events.filter((e) => e.date <= iso && iso <= e.endDate).map((e) => ({ e, cont: iso !== (e.date < first ? first : e.date) }))
}

/** 겹쳐 볼 달력 일정 (iCal 주소, 11/30). 받기 전 · 받지 못함은 undefined */
export function useGcal(from: string, to: string): GoogleEvents | undefined {
  const [gcal, setGcal] = useState<GoogleEvents | undefined>(undefined)
  useEffect(() => {
    let live = true
    googleApi.events(from, to).then((r) => { if (live) setGcal(r) }, () => { if (live) setGcal(undefined) })
    return () => { live = false }
  }, [from, to])
  return gcal
}

/** 프로젝트마다 요약과 일지 (화면 캐시 queries.ts). 받지 못한 프로젝트는 Error, 받기 전은 없음. 파일 알림은 그 프로젝트의 것만 다시 받는다 */
export function useLoaded(available: ResearchListItem[]): Record<string, Loaded | Error> {
  const summaryQs = useQueries({ queries: available.map((r) => ({ queryKey: qk.summary(r.id), queryFn: () => api.research(r.id).summary() })) })
  const journalQs = useQueries({ queries: available.map((r) => ({ queryKey: qk.journal(r.id, 365), queryFn: () => api.research(r.id).journal(365) })) })
  const stamp = [...summaryQs, ...journalQs].map((q) => `${q.dataUpdatedAt}:${q.errorUpdatedAt}`).join() + available.map((r) => r.id).join()
  return useMemo(() => {
    const out: Record<string, Loaded | Error> = {}
    available.forEach((r, i) => {
      const s = summaryQs[i]!, j = journalQs[i]!
      if (s.error || j.error) out[r.id] = (s.error ?? j.error) as Error
      else if (s.data && j.data) out[r.id] = { summary: s.data, entries: j.data.entries }
    })
    return out
  }, [stamp]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** 달이 걸친 주의 모든 날 (일요일부터, 네 주에서 여섯 주) */
export function monthDays(y: number, m: number): string[] {
  const first = weekStartOf(new Date(y, m, 1)), last = new Date(y, m + 1, 0)
  const out: string[] = []
  for (let d = first; d <= last || out.length % 7; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(isoDay(d))
  return out
}

/** 달력 머리줄의 ⋯: 브리핑 복사 · 마감 내보내기 · 구글 캘린더 주소. days = 복사할 날들, month = 달을 보고 있음 */
export function calendarMenu({ days, byDay, deadlines, rids, month, onCopied }: {
  days: string[]; byDay: Map<string, DayGroup[]>; deadlines: Deadline[]; rids: string[]; month?: boolean; onCopied(msg: string): void
}): MoreItem[] {
  const copy = () => {
    const text = briefing(days, byDay)
    if (!text) { onCopied(month ? t('이 달에는 복사할 기록이 없습니다', 'Nothing to copy for this month') : t('이 주에는 복사할 기록이 없습니다', 'Nothing to copy for this week')); return }
    navigator.clipboard.writeText(text).then(() => onCopied(month ? t('이 달의 한 일을 복사했습니다', "Copied this month's activity") : t('이 주의 한 일을 복사했습니다', "Copied this week's activity")), () => onCopied(t('복사하지 못했습니다', 'Could not copy')))
  }
  // 메뉴 항목은 링크가 아니라서, 받기 링크를 만들어 누른다 (12/28 머리줄 ⋯, 그 전에는 받기 링크 단추)
  const exportDues = () => {
    const a = document.createElement('a')
    a.href = `/api/deadlines.ics?rids=${rids.map(encodeURIComponent).join(',')}`
    a.download = ''
    document.body.append(a)
    a.click()
    a.remove()
    onCopied(t(`마감 ${deadlines.length}개를 내보냈습니다. 구글 캘린더 › 설정 › 가져오기 및 내보내기에서 가져오세요.`, `Exported ${deadlines.length} deadlines. Import them in Google Calendar › Settings › Import & export.`))
  }
  return [
    { label: t('브리핑 복사', 'Copy briefing'), ui: '브리핑 복사', tip: month ? t('이 달의 한 일을 연구별로 묶어 글로 복사', "Copy this month's activity as text, grouped by project") : t('이 주의 한 일을 연구별로 묶어 글로 복사', "Copy this week's activity as text, grouped by project"), onClick: copy },
    { label: t('마감 내보내기', 'Export deadlines'), ui: '마감 내보내기', disabled: !deadlines.length, onClick: exportDues,
      tip: deadlines.length ? t('할 일 마감을 달력 파일(.ics)로 받습니다. 구글 캘린더 › 설정 › 가져오기 및 내보내기 › 가져오기에서 넣습니다.', 'Download to-do deadlines as a calendar file (.ics). Add it in Google Calendar › Settings › Import & export › Import.') : t('마감이 있는 할 일이 없습니다', 'No to-dos with a deadline') },
    { label: t('구글 캘린더 주소', 'Google Calendar addresses'), ui: '구글 캘린더 주소', divider: true, tip: t('겹쳐 볼 달력의 주소를 넣고 고칩니다 (계정 › 캘린더와 메모)', 'Add or change the calendars shown here (Account › Calendar and memos)'), onClick: () => { location.hash = CALENDAR_HASH } },
  ]
}
