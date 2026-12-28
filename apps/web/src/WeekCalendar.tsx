import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type MouseEvent } from 'react'
import { dayDigests, googleApi, type GoogleEvent, type GoogleEvents } from './api'
import { CALENDAR_HASH } from './CalendarFeedSettings'
import { countsText, DayList } from './DayList'
import { isoDay, monthDay } from './format'
import { MarkIcon } from './marks'
import { briefing, WEEK_DAYS, weekStartOf, type DayGroup, type Deadline } from './homeData'
import { qk } from './queries'
import { go } from './router'
import { focusTodo } from './workRecords'
import { t } from './i18n'
import { IconButton, TextButton } from './parts/Button'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { WidgetBox } from './parts/WidgetBox'
import { MoreToggle, useClip } from './parts/WidgetGrid'

/**
 * 하루 칸의 구글 일정. 여러 날에 걸친 일정은 시작한 날(이 주보다 먼저 시작했으면 이 주 첫날)에만 시각 · 끝나는 날과 함께 보이고,
 * 나머지 날에는 제목만 옅게 이어 보인다 (10/26 실사용: 여러 날 일정이 날마다 되풀이되어 보임)
 */
export function gcalDay(events: GoogleEvent[], iso: string, weekFirst: string): { e: GoogleEvent; cont: boolean }[] {
  return events.filter((e) => e.date <= iso && iso <= e.endDate).map((e) => ({ e, cont: iso !== (e.date < weekFirst ? weekFirst : e.date) }))
}

/**
 * 홈의 "한 일 달력": 한 주(일요일–토요일)를 일곱 칸으로. 칸에는 일정(구글 일정 · 앞으로의 날의 할 일 마감)과 그날의 수
 * (한 일 · 피드백 · 기록 · 메모 · 다시 볼 것, 0인 종류는 적지 않음)만 무채색으로 두고, 칸을 누르면 달력 아래에 그날의 목록(DayList)이 나온다
 * (12/1 사용자 결정 「홈 한 일 달력에 모아 보기」, 누른 날은 선택 표시, 다시 누르면 접힘, 처음에는 오늘). "브리핑 복사"는 이 주의 한 일을 글로 복사한다. 어디에도 속하지 않는 메모 목록(DayMemos)은 12/6부터 홈의 따로 더하는 위젯 「달력 메모」다.
 * 달력은 앱 자기 일정(한 일 · 마감)이 기본이고, 계정 › 구글 캘린더에 iCal 주소를 넣은 사람에게만 그 일정(읽기만)을 날마다 맨 위에 무채색으로 겹쳐 보인다 (11/30).
 */
export function WeekCalendar({ byDay, deadlines, rids, now = new Date(), onCopied }: {
  /** rids: 홈에 보이는 프로젝트 (마감 내보내기가 이것만 담는다) */
  byDay: Map<string, DayGroup[]>; deadlines: Deadline[]; rids: string[]; now?: Date; onCopied(msg: string): void
}) {
  const [start, setStart] = useState(() => weekStartOf(now))
  const today = isoDay(now)
  const days = Array.from({ length: 7 }, (_, i) => isoDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
  // 목록을 펼친 날: 처음에는 오늘, 같은 날을 다시 누르면 접힌다. 주를 옮기면 접는다 (이번 주로 오면 오늘)
  const [picked, setPicked] = useState<string | null>(today)
  // 칸보다 길면 그날 목록의 줄을 세어 머리줄 「n개 더 보기」로 편다 (12/6 「더 보기로 통일」). 주 칸 · 기호 뜻이 넘치면 수 없이 「더 보기」
  // 주를 옮기면 접는다
  const fit = useClip('.day-rows > li', undefined, isoDay(start))
  const shift = (n: number) => { setStart(new Date(start.getFullYear(), start.getMonth(), start.getDate() + n * 7)); setPicked(null) }
  const pick = (iso: string) => setPicked((p) => (p === iso ? null : iso))
  const dueOn = (iso: string) => deadlines.filter((d) => d.due === iso)
  // 겹쳐 볼 달력 일정 (iCal 주소, 11/30). 받기 전 · 받지 못함은 undefined: 달력 아래에 아무것도 보이지 않는다
  const [gcal, setGcal] = useState<GoogleEvents | undefined>(undefined)
  const from = days[0]!, to = days[6]!
  useEffect(() => {
    let live = true
    googleApi.events(from, to).then((r) => { if (live) setGcal(r) }, () => { if (live) setGcal(undefined) })
    return () => { live = false }
  }, [from, to])
  // 날짜별 수와 목록은 서버가 이 주만 센다 (routes/days.ts). 받기 전 · 받지 못함은 수 없이
  const digests = useQuery({ queryKey: qk.daysOf(from, rids), queryFn: () => dayDigests(from, to, rids) }).data?.days
  const digestOf = (iso: string) => digests?.find((d) => d.date === iso)
  const pickedDay = picked ? digestOf(picked) : undefined
  // 칸의 빈 곳이나 수를 눌러도 고른다 (안의 일정 링크 · 마감은 제 자리로 간다)
  const onCell = (iso: string) => (e: MouseEvent) => { if (e.target instanceof Element && e.target.closest('a, button')) return; pick(iso) }
  const gcalOn = (iso: string) => gcalDay(gcal?.events ?? [], iso, days[0]!)
  const done = days.filter((d) => d <= today)
  const copy = () => {
    const text = briefing(done, byDay)
    if (!text) { onCopied(t('이 주에는 복사할 기록이 없습니다', 'Nothing to copy for this week')); return }
    navigator.clipboard.writeText(text).then(() => onCopied(t('이 주의 한 일을 복사했습니다', "Copied this week's activity")), () => onCopied(t('복사하지 못했습니다', 'Could not copy')))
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
  const menu: MoreItem[] = [
    { label: t('브리핑 복사', 'Copy briefing'), ui: '브리핑 복사', tip: t('이 주의 한 일을 연구별로 묶어 글로 복사', "Copy this week's activity as text, grouped by project"), onClick: copy },
    { label: t('마감 내보내기', 'Export deadlines'), ui: '마감 내보내기', disabled: !deadlines.length, onClick: exportDues,
      tip: deadlines.length ? t('할 일 마감을 달력 파일(.ics)로 받습니다. 구글 캘린더 › 설정 › 가져오기 및 내보내기 › 가져오기에서 넣습니다.', 'Download to-do deadlines as a calendar file (.ics). Add it in Google Calendar › Settings › Import & export › Import.') : t('마감이 있는 할 일이 없습니다', 'No to-dos with a deadline') },
    { label: t('구글 캘린더 주소', 'Google Calendar addresses'), ui: '구글 캘린더 주소', divider: true, tip: t('겹쳐 볼 달력의 주소를 넣고 고칩니다 (계정 › 구글 캘린더)', 'Add or change the calendars shown here (Account › Google Calendar)'), onClick: () => { location.hash = CALENDAR_HASH } },
  ]
  // 기호 뜻과 달력 알림: 틀 맨 아래 한 줄 (12/28)
  const foot = <>
    <span><MarkIcon k="done" /> {t('끝낸 할 일', 'Done to-do')}</span><span><MarkIcon k="edit" /> {t('노트 고침', 'Note edited')}</span><span><MarkIcon k="status" /> {t('상태 바꿈', 'Status changed')}</span><span><MarkIcon k="memo" /> {t('메모', 'Memo')}</span><span><MarkIcon k="due" /> {t('마감 (앞으로의 날)', 'Due (upcoming days)')}</span>
    {gcal && gcal.feeds > 0 && <span>{t('시각 · 구글 캘린더 일정', 'Time · Google Calendar event')}</span>}
    {gcal?.failed?.length ? <span className="week-gnote" data-ui="달력 받지 못함">{t(`받지 못한 달력: ${gcal.failed.map((f) => f.label).join(' · ')}`, `Could not load: ${gcal.failed.map((f) => f.label).join(', ')}`)} · <a href={CALENDAR_HASH} title={gcal.failed.map((f) => `${f.label}: ${f.error}`).join('\n')}>{t('주소 확인', 'Check address')}</a></span> : null}
    {gcal && gcal.feeds === 0 && (gcal.googleConnected
      // 예전에 구글 계정 연결로 캘린더를 보던 사람: 이제는 주소를 넣어야 보인다
      ? <span className="week-gnote" data-ui="캘린더 연결 바뀜">{t('구글 캘린더는 이제 비공개 주소로 봅니다', 'Google Calendar now uses a secret address')} · <a href={CALENDAR_HASH}>{t('주소 추가', 'Add address')}</a></span>
      : <span className="week-gnote"><a href={CALENDAR_HASH}>{t('구글 캘린더 연결', 'Connect Google Calendar')}</a></span>)}
  </>

  return (
    <WidgetBox className="week" folds ui="한 일 달력" title={t('한 일 달력', 'Activity calendar')} note={`${monthDay(days[0]!)} – ${monthDay(days[6]!)}`} foot={foot}
      more={<MoreToggle more={fit.more} cut={fit.cut} open={fit.open} ui="달력 더 보기" onToggle={fit.toggle} />}
      actions={<>
        <span className="week-nav">
          <IconButton aria-label={t('지난주', 'Last week')} onClick={() => shift(-1)}>‹</IconButton>
          <TextButton onClick={() => { setStart(weekStartOf(now)); setPicked(today) }}>{t('이번 주', 'This week')}</TextButton>
          <IconButton aria-label={t('다음 주', 'Next week')} onClick={() => shift(1)}>›</IconButton>
        </span>
        <MoreMenu ui="달력 메뉴" tip={t('달력 메뉴', 'Calendar menu')} items={menu} />
      </>}>
      {/* 머리줄과 맨 아래 줄 사이만 자르고, 펴면 그 안만 내린다 (12/6: 머리는 고정) */}
      <div ref={fit.ref} className={`week-body ${fit.cls}`}>
      <div className="week-grid" data-ui="주 칸">
        {days.map((iso, i) => {
          const dues = iso >= today ? dueOn(iso) : []
          const counts = digestOf(iso)?.counts
          return (
            <div key={iso} className={`week-day${iso === today ? ' is-today' : ''}${iso > today ? ' future' : ''}${picked === iso ? ' on' : ''}`} data-ui="하루" onClick={onCell(iso)}>
              <button className="week-dh" aria-pressed={picked === iso} onClick={() => pick(iso)} title={t('이날의 목록 보기', "Show this day's list")}><b>{WEEK_DAYS[i]}</b><span>{monthDay(iso)}</span></button>
              <div className="week-db">
                {gcalOn(iso).map(({ e, cont }) => {
                  const body = cont
                    ? <span className="week-ev">{e.title}</span>
                    : <span className="week-ev">{e.time ? <b>{e.time}</b> : <b>{t('종일', 'All day')}</b>}{e.endDate !== e.date && <b>~{monthDay(e.endDate)}</b>}{e.title}</span>
                  const tip = `${e.calendar}\n${e.endDate !== e.date ? `${monthDay(e.date)} ${e.time ?? ''} – ${monthDay(e.endDate)} ${e.endTime ?? ''} ` : e.time ? `${e.time}–${e.endTime} ` : t('종일 ', 'All day ')}${e.title}${e.location ? `\n${e.location}` : ''}`
                  // iCal 일정은 대개 열 주소가 없다: 있으면 링크, 없으면 글만
                  return e.link
                    ? <a key={e.id} className={`week-gcal${cont ? ' cont' : ''}`} data-ui="구글 일정" href={e.link} target="_blank" rel="noreferrer" title={tip}>{body}</a>
                    : <span key={e.id} className={`week-gcal${cont ? ' cont' : ''}`} data-ui="구글 일정" title={tip}>{body}</span>
                })}
                {dues.map((d) => (
                  <button key={d.key} className={`week-chip is-due c${d.color}`} onClick={() => { focusTodo(d.todo); go({ page: 'records', rid: d.rid }) }} title={`${d.title} · ${t('마감', 'Due')} ${d.due}`}>
                    <span className="week-rt">{d.title}</span>
                    <span className="week-ev ev-due"><MarkIcon k="due" />{d.text}</span>
                  </button>
                ))}
                {counts && countsText(counts) && <span className="week-counts" data-ui="그날 수">{countsText(counts)}</span>}
              </div>
            </div>
          )
        })}
      </div>
      {pickedDay && <DayList day={pickedDay} weekday={WEEK_DAYS[days.indexOf(pickedDay.date)] ?? ''} />}
      </div>
    </WidgetBox>
  )
}
