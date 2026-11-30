import { useEffect, useState } from 'react'
import { googleApi, type GoogleEvent, type GoogleEvents } from './api'
import { CALENDAR_HASH } from './CalendarFeedSettings'
import { isoDay, monthDay } from './format'
import { MarkIcon } from './marks'
import { briefing, markOf, WEEK_DAYS, weekStartOf, type DayGroup, type Deadline } from './homeData'
import { go } from './router'
import { t } from './i18n'

/**
 * 하루 칸의 구글 일정. 여러 날에 걸친 일정은 시작한 날(이 주보다 먼저 시작했으면 이 주 첫날)에만 시각 · 끝나는 날과 함께 보이고,
 * 나머지 날에는 제목만 옅게 이어 보인다 (10/26 실사용: 여러 날 일정이 날마다 되풀이되어 보임)
 */
export function gcalDay(events: GoogleEvent[], iso: string, weekFirst: string): { e: GoogleEvent; cont: boolean }[] {
  return events.filter((e) => e.date <= iso && iso <= e.endDate).map((e) => ({ e, cont: iso !== (e.date < weekFirst ? weekFirst : e.date) }))
}

/** 한 칸에서 연구마다 보여 줄 기록 수 */
const SHOWN = 3

/**
 * 홈의 "한 일 달력": 한 주(일요일–토요일)를 일곱 칸으로. 오늘까지는 한 일(완료·메모·상태·블록 수정)을 연구별로,
 * 앞으로의 날에는 할 일 마감만 보여 준다. "브리핑 복사"는 이 주의 한 일을 글로 복사한다.
 * 달력은 앱 자기 일정(한 일 · 마감)이 기본이고, 계정 › 구글 캘린더에 iCal 주소를 넣은 사람에게만 그 일정(읽기만)을 날마다 맨 위에 무채색으로 겹쳐 보인다 (11/30).
 */
export function WeekCalendar({ byDay, deadlines, rids, now = new Date(), onCopied }: {
  /** rids: 홈에 보이는 프로젝트 (마감 내보내기가 이것만 담는다) */
  byDay: Map<string, DayGroup[]>; deadlines: Deadline[]; rids: string[]; now?: Date; onCopied(msg: string): void
}) {
  const [start, setStart] = useState(() => weekStartOf(now))
  const today = isoDay(now)
  const days = Array.from({ length: 7 }, (_, i) => isoDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
  const shift = (n: number) => setStart(new Date(start.getFullYear(), start.getMonth(), start.getDate() + n * 7))
  const dueOn = (iso: string) => deadlines.filter((d) => d.due === iso)
  // 겹쳐 볼 달력 일정 (iCal 주소, 11/30). 받기 전 · 받지 못함은 undefined: 달력 아래에 아무것도 보이지 않는다
  const [gcal, setGcal] = useState<GoogleEvents | undefined>(undefined)
  const from = days[0]!, to = days[6]!
  useEffect(() => {
    let live = true
    googleApi.events(from, to).then((r) => { if (live) setGcal(r) }, () => { if (live) setGcal(undefined) })
    return () => { live = false }
  }, [from, to])
  const gcalOn = (iso: string) => gcalDay(gcal?.events ?? [], iso, days[0]!)
  const done = days.filter((d) => d <= today)
  const copy = () => {
    const text = briefing(done, byDay)
    if (!text) { onCopied(t('이 주에는 복사할 기록이 없습니다', 'Nothing to copy for this week')); return }
    navigator.clipboard.writeText(text).then(() => onCopied(t('이 주의 한 일을 복사했습니다', "Copied this week's activity")), () => onCopied(t('복사하지 못했습니다', 'Could not copy')))
  }

  return (
    <section className="week" data-ui="한 일 달력">
      <div className="sec-head">
        <h2>{t('한 일 달력', 'Activity calendar')}</h2>
        <span className="muted today-sub">{monthDay(days[0]!)} – {monthDay(days[6]!)}</span>
        <span className="sp" />
        <button className="icon-btn" aria-label={t('지난주', 'Last week')} onClick={() => shift(-1)}>‹</button>
        <button className="a" onClick={() => setStart(weekStartOf(now))}>{t('이번 주', 'This week')}</button>
        <button className="icon-btn" aria-label={t('다음 주', 'Next week')} onClick={() => shift(1)}>›</button>
        <a className={`btn${deadlines.length ? '' : ' disabled'}`} data-ui="마감 내보내기" aria-disabled={!deadlines.length} download
          href={deadlines.length ? `/api/deadlines.ics?rids=${rids.map(encodeURIComponent).join(',')}` : undefined}
          title={deadlines.length ? t('할 일 마감을 달력 파일(.ics)로 받습니다. 구글 캘린더 › 설정 › 가져오기 및 내보내기 › 가져오기에서 넣습니다.', 'Download to-do deadlines as a calendar file (.ics). Add it in Google Calendar › Settings › Import & export › Import.') : t('마감이 있는 할 일이 없습니다', 'No to-dos with a deadline')}
          onClick={() => { if (deadlines.length) onCopied(t(`마감 ${deadlines.length}개를 내보냈습니다. 구글 캘린더 › 설정 › 가져오기 및 내보내기에서 가져오세요.`, `Exported ${deadlines.length} deadlines. Import them in Google Calendar › Settings › Import & export.`)) }}>{t('마감 내보내기', 'Export deadlines')}</a>
        <button className="btn" data-ui="브리핑 복사" onClick={copy} title={t('이 주의 한 일을 연구별로 묶어 글로 복사', "Copy this week's activity as text, grouped by project")}>{t('브리핑 복사', 'Copy briefing')}</button>
      </div>
      <div className="week-grid" data-ui="주 칸">
        {days.map((iso, i) => {
          const groups = iso <= today ? byDay.get(iso) ?? [] : []
          const dues = iso >= today ? dueOn(iso) : []
          const count = groups.reduce((n, g) => n + g.events.length, 0)
          return (
            <div key={iso} className={`week-day${iso === today ? ' is-today' : ''}${iso > today ? ' future' : ''}`} data-ui="하루">
              <div className="week-dh"><b>{WEEK_DAYS[i]}</b><span>{monthDay(iso)}</span>{count > 0 && <span className="cnt">{count}</span>}</div>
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
                {groups.map((g) => (
                  <button key={g.rid} className={`week-chip c${g.color}`} onClick={() => go({ page: 'log', rid: g.rid })}
                    title={`${g.title}\n${g.events.map((e) => `${e.time} ${markOf(e.kind)} ${e.text}`).join('\n')}`}>
                    <span className="week-rt">{g.title}</span>
                    {g.events.slice(0, SHOWN).map((e) => <span key={e.key} className={`week-ev ev-${e.kind}`}><MarkIcon k={e.kind} />{e.text}</span>)}
                    {g.events.length > SHOWN && <span className="muted week-more">{t(`외 ${g.events.length - SHOWN}개`, `+${g.events.length - SHOWN} more`)}</span>}
                  </button>
                ))}
                {dues.map((d) => (
                  <button key={d.key} className={`week-chip is-due c${d.color}`} onClick={() => go({ page: 'log', rid: d.rid })} title={`${d.title} · ${t('마감', 'Due')} ${d.due}`}>
                    <span className="week-rt">{d.title}</span>
                    <span className="week-ev ev-due"><MarkIcon k="due" />{d.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="legend-row week-legend"><span><MarkIcon k="done" /> {t('끝낸 할 일', 'Done to-do')}</span><span><MarkIcon k="edit" /> {t('노트 고침', 'Note edited')}</span><span><MarkIcon k="status" /> {t('상태 바꿈', 'Status changed')}</span><span><MarkIcon k="memo" /> {t('메모', 'Memo')}</span><span><MarkIcon k="due" /> {t('마감 (앞으로의 날)', 'Due (upcoming days)')}</span>
        {gcal && gcal.feeds > 0 && <span>{t('시각 · 구글 캘린더 일정', 'Time · Google Calendar event')}</span>}
        {gcal?.failed?.length ? <span className="week-gnote" data-ui="달력 받지 못함">{t(`받지 못한 달력: ${gcal.failed.map((f) => f.label).join(' · ')}`, `Could not load: ${gcal.failed.map((f) => f.label).join(', ')}`)} · <a href={CALENDAR_HASH} title={gcal.failed.map((f) => `${f.label}: ${f.error}`).join('\n')}>{t('주소 확인', 'Check address')}</a></span> : null}
        {gcal && gcal.feeds === 0 && (gcal.googleConnected
          // 예전에 구글 계정 연결로 캘린더를 보던 사람: 이제는 주소를 넣어야 보인다
          ? <span className="week-gnote" data-ui="캘린더 연결 바뀜">{t('구글 캘린더는 이제 비공개 주소로 봅니다', 'Google Calendar now uses a secret address')} · <a href={CALENDAR_HASH}>{t('주소 추가', 'Add address')}</a></span>
          : <span className="week-gnote"><a href={CALENDAR_HASH}>{t('구글 캘린더 연결', 'Connect Google Calendar')}</a></span>)}</div>
    </section>
  )
}
