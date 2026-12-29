import type { MouseEvent, ReactNode } from 'react'
import { countsText } from './DayList'
import type { DayDigest, GoogleEvent, Memo } from './api'
import { gcalDay } from './calendarData'
import { cx } from './parts/cx'
import { isoDay, monthDay } from './format'
import { WEEK_DAYS, type Deadline } from './homeData'
import { locale, t } from './i18n'
import { Icon } from './icons'
import { MarkIcon } from './marks'
import { memoTitle } from './memoTitle'
import { IconButton, TextButton } from './parts/Button'

/** 달력 · 메모 페이지의 한 달 달력: 넓은 칸(MonthGrid)과 점만 있는 작은 달력(MiniMonth) (12/28 사용자 결정, 시안 C) */

export interface Month { y: number; m: number }
export const monthOf = (d: Date): Month => ({ y: d.getFullYear(), m: d.getMonth() })
export const shiftMonth = ({ y, m }: Month, n: number): Month => monthOf(new Date(y, m + n, 1))
const inMonth = (iso: string, { y, m }: Month) => iso.startsWith(isoDay(new Date(y, m, 1)).slice(0, 7))
/** 「2026년 12월」. short = 올해는 「12월」 (좁은 머리줄) */
export const monthName = ({ y, m }: Month, short = false): string => {
  const now = short && y === new Date().getFullYear()
  return t(now ? `${m + 1}월` : `${y}년 ${m + 1}월`, new Date(y, m, 1).toLocaleDateString(locale(), { month: short ? 'short' : 'long', ...(!now && { year: 'numeric' }) }))
}
/** 처음 칸과 다음 달 첫날은 달까지 (11/29, 1/1) */
const dayName = (iso: string, i: number, month: Month) => !inMonth(iso, month) && (i === 0 || iso.endsWith('-01')) ? monthDay(iso) : String(Number(iso.slice(8)))

/** ‹ 오늘 › */
export function MonthNav({ month, onMonth, onToday }: { month: Month; onMonth(m: Month): void; onToday?: () => void }) {
  return <span className="week-nav" data-ui="달 옮기기">
    <IconButton sm aria-label={t('지난달', 'Previous month')} title={t('지난달', 'Previous month')} onClick={() => onMonth(shiftMonth(month, -1))}>{Icon.back}</IconButton>
    {onToday && <TextButton onClick={onToday}>{t('오늘', 'Today')}</TextButton>}
    <IconButton sm aria-label={t('다음 달', 'Next month')} title={t('다음 달', 'Next month')} onClick={() => onMonth(shiftMonth(month, 1))}>{Icon.forward}</IconButton>
  </span>
}

/** 한 칸에 보이는 줄의 수. 넘으면 하나를 줄여 「외 n개」를 둔다 */
const CELL_LINES = 3

export function MonthGrid({ days, month, today, picked, digests, events, dues, memos, onPick, onMemo, onDue }: {
  days: string[]; month: Month; today: string; picked: string
  digests: DayDigest[] | undefined; events: GoogleEvent[]; dues: Deadline[]; memos: Memo[]
  onPick(iso: string): void; onMemo(id: string): void; onDue(d: Deadline): void
}) {
  // 칸의 빈 곳을 눌러도 그날을 고른다 (안의 메모 · 마감 · 일정 링크는 제 자리로 간다)
  const onCell = (iso: string) => (e: MouseEvent) => { if (!(e.target instanceof Element && e.target.closest('a, button'))) onPick(iso) }
  const linesOf = (iso: string): ReactNode[] => [
    ...gcalDay(events, iso, days[0]!).map(({ e, cont }) => {
      const text = `${e.title}${e.time && !cont ? ` ${e.time}` : ''}`, cls = cx('week-ev', cont && 'cont')
      return e.link ? <a key={e.id} className={cls} data-ui="구글 일정" href={e.link} target="_blank" rel="noreferrer" title={`${e.calendar}\n${text}`}>{text}</a> : <span key={e.id} className={cls} data-ui="구글 일정" title={`${e.calendar}\n${text}`}>{text}</span>
    }),
    ...dues.filter((d) => d.due === iso).map((d) => <button key={d.key} className="week-ev ev-due" data-ui="달력의 마감" title={`${d.title} · ${t('마감', 'Due')}\n${d.text}`} onClick={() => onDue(d)}><MarkIcon k="due" />{d.text}</button>),
    ...memos.filter((m) => m.date === iso).map((m) => <button key={m.id} className="week-ev" data-ui="달력의 메모" title={m.text} onClick={() => onMemo(m.id)}><MarkIcon k="memo" />{memoTitle(m.text)}</button>),
  ]
  return (
    <div className="scroll month" data-ui="한 달 달력">
      <div className="month-w" aria-hidden>{WEEK_DAYS.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="month-g" style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(var(--month-row), 1fr))` }}>
        {days.map((iso, i) => {
          const lines = linesOf(iso), over = lines.length > CELL_LINES
          const c = digests?.find((d) => d.date === iso)?.counts
          // 메모는 제목으로 보이므로 수에서 뺀다
          const counts = c && countsText({ ...c, memos: 0 })
          return (
            <div key={iso} className={cx('month-d', !inMonth(iso, month) && 'out', iso === today && 'today', iso === picked && 'on')} data-ui="달력의 하루" data-ui-item={iso} onClick={onCell(iso)}>
              <button className="month-dh" aria-pressed={iso === picked} aria-label={monthDay(iso)} title={t('이날의 목록 보기', "Show this day's list")} onClick={() => onPick(iso)}>{dayName(iso, i, month)}</button>
              {over ? lines.slice(0, CELL_LINES - 1) : lines}
              {over && <button className="week-counts" title={t('이날의 목록 보기', "Show this day's list")} onClick={() => onPick(iso)}>{t(`외 ${lines.length - CELL_LINES + 1}개`, `${lines.length - CELL_LINES + 1} more`)}</button>}
              {counts && <span className="week-counts" data-ui="그날 수">{counts}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** 작은 달력: 날짜와 점만. onlyDots = 점이 있는 날만 누른다 */
export function MiniMonth({ days, month, today, picked, dots, big, onlyDots, onPick }: {
  days: string[]; month: Month; today: string; picked?: string | undefined; dots: ReadonlySet<string>; big?: boolean; onlyDots?: boolean; onPick(iso: string): void
}) {
  return (
    <div className={cx('mini-g', big && 'big')} data-ui="작은 달력">
      {WEEK_DAYS.map((w) => <span key={w} className="mini-w" aria-hidden>{w}</span>)}
      {days.map((iso) => {
        const dot = dots.has(iso)
        return <button key={iso} className={cx(!inMonth(iso, month) && 'out', iso === today && 'today', iso === picked && 'on', dot && 'dot')} aria-pressed={iso === picked} aria-label={monthDay(iso)} disabled={onlyDots && !dot} onClick={() => onPick(iso)}>{Number(iso.slice(8))}</button>
      })}
    </div>
  )
}
