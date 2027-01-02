import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useProjects } from './AgentChatParts'
import { dayDigests, type Memo, type ResearchListItem } from './api'
import { calendarMenu, gcalDay, monthDays, useGcal, useLoaded } from './calendarData'
import { CALENDAR_HASH } from './CalendarFeedSettings'
import { countsText, dayLines, DayRows, type DayLine } from './DayList'
import { isoDay, monthDay } from './format'
import { deadlines, doneByDay, WEEK_DAYS, type Deadline } from './homeData'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoPick, NewMemo, OneMemo } from './memoParts'
import { MemoTagPick, tagPicked, withTag } from './MemoTags'
import { MoveMemo } from './MoveMemo'
import { MiniMonth, MonthGrid, monthName, MonthNav, monthOf, type Month } from './MonthCalendar'
import { IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { MoreMenu } from './parts/MoreMenu'
import { PaneHead } from './parts/PageHead'
import { Segmented } from './parts/Segmented'
import { MoreToggle } from './parts/WidgetGrid'
import { useNarrow, usePhone } from './phoneLayout'
import { qk } from './queries'
import { go } from './router'
import { NEW_MEMO, useMemos } from './useMemos'
import { focusTodo } from './workRecords'

/**
 * 달력 · 메모 페이지 (12/28 사용자 결정 「시안 C」, #/memos[/<메모>] · #/memos/calendar[/<메모>]). 홈의 「한 일 달력」과 「달력 메모」를 크게 연다.
 * 「달력 | 메모」 탭은 무엇을 넓게 볼지만 고른다: 넓은 창에서는 달력과 메모가 늘 함께 보이고, 좁은 창과 폰에서는 탭마다 하나씩 보인다.
 *  - 달력: 한 달 달력이 넓고, 오른쪽에 고른 날의 목록과 메모 목록. 메모를 누르면 오른쪽에서 읽고 고친다
 *  - 메모: 메모 글이 넓고, 왼쪽에 작은 달력과 메모 목록. 점이 있는 날을 누르면 그날 메모만 보인다
 * 새 메모의 id는 new. 메모의 글과 저장은 useMemos, 그리는 부품은 memoParts, 한 달 달력은 MonthCalendar.
 */
export function MemoPage(props: PageProps) {
  const memos = useMemos()
  return <><MemoStage {...props} memos={memos} /><MoveMemo memos={memos} /></>
}

interface PageProps { id?: string | undefined; calendar?: boolean | undefined; /** 달력에서 고른 채 여는 날 */ day?: string | undefined; onSaved(msg: string): void }

function MemoStage({ id, calendar, day: wanted, onSaved, memos }: PageProps & { memos: ReturnType<typeof useMemos> }) {
  const projects = useProjects()
  const narrow = useNarrow(), phone = usePhone()
  const now = new Date(), today = isoDay(now)
  const [month, setMonth] = useState<Month>(() => monthOf(now))
  const [day, setDay] = useState(today)
  useEffect(() => { if (wanted) { setDay(wanted); setMonth(monthOf(new Date(`${wanted}T00:00`))) } }, [wanted])
  /** 메모 탭에서 고른 날: 그날 메모만 보인다 */
  const [only, setOnly] = useState<string | undefined>(undefined)
  /** 목록에서 고른 태그 (1/1): 두 탭의 목록이 함께 쓴다 */
  const [tagWanted, setTag] = useState<string | undefined>(undefined)
  /** 목록의 ⋯에서 「수정」을 누른 메모. n은 누를 때마다 올라 이미 열린 메모도 수정으로 다시 연다 */
  const [start, setStart] = useState<{ id?: string; n: number }>({ n: 0 })
  const days = useMemo(() => monthDays(month.y, month.m), [month])

  const at = (to?: string, cal = !!calendar) => go({ page: 'memos', ...(cal && { calendar: true }), ...(to && { id: to }) })
  const list = () => at()
  const all = memos.data?.memos ?? [], on = memos.data?.on
  const open = (x: string) => { setStart((s) => ({ n: s.n })); at(x) }
  const openEdit = (x: string) => { setStart((s) => ({ id: x, n: s.n + 1 })); at(x) }
  // 수는 끝내지 않은 메모로 센다 (머리줄의 수와 같다). 끝낸 메모도 고른 태그로 함께 거른다
  const undone = all.filter((m) => !m.done), tag = tagPicked(undone, tagWanted)
  const tabs = <Segmented small role="tablist" aria-label={t('넓게 볼 것', 'What to show wide')} data-ui="달력 메모 탭">
    <button role="tab" aria-selected={!!calendar} className={calendar ? 'on' : ''} onClick={() => at(undefined, true)}>{t('달력', 'Calendar')}</button>
    <button role="tab" aria-selected={!calendar} className={calendar ? '' : 'on'} onClick={() => at(narrow ? undefined : id, false)}>{t('메모', 'Memos')}</button>
  </Segmented>
  const add = <IconButton sm data-ui="메모 적기" aria-label={t('메모 적기', 'Write a memo')} title={t('메모 적기', 'Write a memo')} onClick={() => at(NEW_MEMO)}>{Icon.plus}</IconButton>

  /** 고른 메모를 읽고 고치는 자리. shut = 목록으로 돌아가는 단추를 둔다 */
  const body = (picked: string | undefined, shut: boolean): ReactNode => {
    const back = shut && !phone && <IconButton sm data-ui="메모 목록으로" aria-label={t('목록으로', 'Back to the list')} title={t('목록으로', 'Back to the list')} onClick={list}>{Icon.back}</IconButton>
    const m = all.find((x) => x.id === picked)
    if (picked === NEW_MEMO && on) return <NewMemo memos={memos} back={back} onClose={list} onMade={(made) => at(made)} />
    if (m) return <OneMemo key={`${m.id}:${start.n}`} start={start.id === m.id} m={m} memos={memos} back={back} onGone={list} onWiden={calendar && !narrow ? () => at(m.id, false) : undefined} />
    return <><PaneHead>{back}</PaneHead>{note ?? <Empty center>{picked ? t('이 메모는 삭제했거나 피드백으로 옮겼습니다.', 'This memo was deleted or moved to feedback.') : t('메모가 없습니다.', 'No memos.')}</Empty>}</>
  }
  /** 메모를 보일 수 없을 때의 말 (받는 중 · 받지 못함 · 둘 곳이 없음) */
  const note = !memos.data ? <p className="muted memo-page-note">{memos.error ? memos.error.message : t('불러오는 중…', 'Loading…')}</p>
    : !on ? <Empty>{t('피드백 폴더가 없어 메모를 적을 수 없습니다.', 'There is no feedback folder, so memos cannot be written.')}</Empty> : undefined
  const menuOf = (m: Memo) => <MoreMenu small items={memos.items(m, () => openEdit(m.id), () => { if (m.id === id) list() })} tip={t('메모 메뉴', 'Memo menu')} ui="메모 메뉴" disabled={memos.busy} />
  const memoList = (rows: Memo[], picked?: string) => note ?? <MemoList rows={rows} picked={picked} openDone={!!only || tag !== undefined} onOpen={open} menuOf={menuOf} />
  const tagPick = <MemoTagPick memos={undone} tag={tag} onPick={(x) => { setTag(x); if (id) list() }} />
  const count = undone.length

  if (calendar) {
    // 좁은 창에서 메모를 열면 그 메모만
    if (narrow && id) return <main className="stage full" data-ui="메모 화면"><section className="pane" data-ui="메모 본문">{body(id, true)}</section></main>
    const show = (m: Month) => { setMonth(m); const first = monthOf(now); setDay(m.y === first.y && m.m === first.m ? today : isoDay(new Date(m.y, m.m, 1))) }
    // 메모 탭의 작은 달력에서 달을 옮겨 왔으면 고른 날이 이 달에 없다: 첫날로
    return <CalendarTab {...{ days, month, today, narrow, tabs, projects, onSaved }} day={days.includes(day) ? day : isoDay(new Date(month.y, month.m, 1))} memos={all} onMonth={show} onDay={(iso) => { setDay(iso); if (id) list() }} onMemo={open}
      side={id ? <section className="pane" data-ui="메모 본문">{body(id, true)}</section> : undefined}
      below={<>
        <PaneHead className="cal-memos-head"><b className="cal-title">{t('메모', 'Memos')}</b>{on && <span className="wg-note">{count}</span>}<span className="sp" />{on && add}</PaneHead>
        {tagPick}
        {memoList(withTag(all, tag))}
      </>} />
  }

  // 좁은 창에는 작은 달력이 없다: 고른 날로 거르지 않는다
  const rows = withTag(only && !narrow ? all.filter((m) => m.date === only) : all, tag)
  // 넓은 화면에서 고른 것이 없으면 가장 최근 메모를 보인다
  const picked = id ?? (narrow ? undefined : (rows.find((m) => !m.done) ?? rows[0])?.id)
  return (
    <main className={`stage ${narrow ? 'full' : 'memo-page'}`} data-ui="메모 화면">
      {(!narrow || !picked) && <section className="pane" data-ui="메모 목록">
        <PaneHead>{tabs}{on && <span className="wg-note">{count}</span>}<span className="sp" />{on && add}</PaneHead>
        {!narrow && <div className="mini" data-ui="메모 달력">
          <div className="mini-h"><b>{monthName(month)}</b><span className="sp" /><MonthNav month={month} onMonth={setMonth} /></div>
          <MiniMonth days={days} month={month} today={today} picked={only} dots={new Set(all.map((m) => m.date))} onlyDots onPick={(iso) => { setOnly(iso === only ? undefined : iso); if (id) list() }} />
        </div>}
        {tagPick}
        <div className="scroll">
          {only && !narrow && <p className="memo-only" data-ui="그날 메모만"><span>{t(`${monthDay(only)} 메모만 보는 중`, `Only memos of ${monthDay(only)}`)}</span><TextButton sm onClick={() => setOnly(undefined)}>{t('모두 보기', 'Show all')}</TextButton></p>}
          {memoList(rows, picked)}
        </div>
      </section>}
      {(!narrow || picked) && <section className="pane" data-ui="메모 본문">{body(picked, narrow)}</section>}
    </main>
  )
}

/** 메모 목록: 최근에 쓴 것부터, 끝낸 것은 접힌 「끝냄 n」에 */
function MemoList({ rows, picked, openDone, onOpen, menuOf }: { rows: Memo[]; picked?: string | undefined; openDone: boolean; onOpen(id: string): void; menuOf(m: Memo): ReactNode }) {
  const open = rows.filter((m) => !m.done), done = rows.filter((m) => m.done)
  const row = (m: Memo) => <MemoPick key={m.id} m={m} on={m.id === picked} onOpen={() => onOpen(m.id)} menu={menuOf(m)} />
  return <>
    {rows.length === 0 && <Empty>{t('메모가 없습니다.', 'No memos.')}</Empty>}
    {open.length > 0 && <ul className="day-rows memo-picks">{open.map(row)}</ul>}
    {done.length > 0 && <details className="memo-done" data-ui="끝낸 메모" open={openDone || done.some((m) => m.id === picked) || undefined}>
      <summary>{t(`끝냄 ${done.length}`, `Done ${done.length}`)}</summary>
      <ul className="day-rows memo-picks">{done.map(row)}</ul>
    </details>}
  </>
}

/** 접어 보이는 그날 목록의 줄 수 */
const DAY_ROWS = 4

/**
 * 달력 탭. 넓은 창: 한 달 달력 + 오른쪽 칸(side가 있으면 그것, 없으면 그날 목록과 below = 메모 목록). 좁은 창: 점만 있는 달력 아래에 그날 목록.
 * 담는 프로젝트는 등록한 모든 프로젝트 (홈 위젯은 그때 거른 프로젝트만)
 */
function CalendarTab({ days, month, today, day, narrow, tabs, projects, memos, side, below, onMonth, onDay, onMemo, onSaved }: {
  days: string[]; month: Month; today: string; day: string; narrow: boolean; tabs: ReactNode; projects: ResearchListItem[] | undefined; memos: Memo[]
  side?: ReactNode; below: ReactNode; onMonth(m: Month): void; onDay(iso: string): void; onMemo(id: string): void; onSaved(msg: string): void
}) {
  const shown = useMemo(() => (projects ?? []).filter((r) => r.available), [projects])
  const rids = shown.map((r) => r.id), from = days[0]!, to = days.at(-1)!
  const loaded = useLoaded(shown), gcal = useGcal(from, to)
  const q = useQuery({ queryKey: qk.daysOf(from, to, rids), queryFn: () => dayDigests(from, to, rids), enabled: !!projects })
  const byDay = useMemo(() => doneByDay(shown, loaded), [shown, loaded])
  const dues = useMemo(() => deadlines(shown, loaded), [shown, loaded])
  const [all, setAll] = useState<string | null>(null)
  const events = gcal?.events ?? []
  const openDue = (d: Deadline) => { focusTodo(d.todo); go({ page: 'records', rid: d.rid }) }

  const digest = q.data?.days.find((d) => d.date === day)
  const dayEvents = gcalDay(events, day, from), dayDues = dues.filter((d) => d.due === day)
  // 시각이 없는 것(종일 일정 · 마감 · 다시 볼 것)이 먼저, 그다음 시각 차례
  const lines: DayLine[] = [
    ...dayEvents.map(({ e }) => ({ tag: t('일정', 'Event'), text: e.title, where: e.calendar, time: e.time ?? '', open: e.link ? () => { window.open(e.link, '_blank', 'noreferrer') } : undefined })),
    ...dayDues.map((d) => ({ tag: t('마감', 'Due'), text: d.text, where: d.title, time: '', open: () => openDue(d) })),
    ...(digest ? dayLines(digest, onMemo) : []),
  ].sort((a, b) => a.time.localeCompare(b.time))
  const sum = [dayEvents.length && t(`일정 ${dayEvents.length}`, `Events ${dayEvents.length}`), dayDues.length && t(`마감 ${dayDues.length}`, `Due ${dayDues.length}`), digest && countsText(digest.counts)].filter(Boolean).join(' · ')
  const open = all === day, cut = lines.length - DAY_ROWS
  const dayBox = <>
    {q.error && <p className="muted memo-page-note">{q.error.message}</p>}
    {!lines.length && !q.error && (q.data ? <Empty>{t('이날 한 일 · 피드백 · 기록 · 메모가 없습니다.', 'Nothing done, no feedback, records or memos on this day.')}</Empty> : <p className="muted memo-page-note">{t('불러오는 중…', 'Loading…')}</p>)}
    {lines.length > 0 && <DayRows lines={open ? lines : lines.slice(0, DAY_ROWS)} />}
    {cut > 0 && <p className="cal-more"><MoreToggle more={cut} open={open} ui="그날 더 보기" onToggle={() => setAll(open ? null : day)} /></p>}
  </>
  const dayHead = <PaneHead ui="그날 머리줄"><b className="cal-title">{monthDay(day)} {WEEK_DAYS[days.indexOf(day) % 7]}</b><span className="wg-note" title={sum}>{sum}</span></PaneHead>
  const head = <PaneHead>{tabs}<b className="cal-title">{monthName(month, narrow)}</b>
    {gcal?.failed?.length ? <a className="cal-failed" data-ui="달력 받지 못함" href={CALENDAR_HASH} title={gcal.failed.map((f) => `${f.label}: ${f.error}`).join('\n')}>{t('받지 못한 달력', 'Calendar not loaded')} {gcal.failed.length}</a> : null}
    <span className="sp" />
    <MonthNav month={month} onMonth={onMonth} onToday={() => { onMonth(monthOf(new Date())); onDay(today) }} />
    <MoreMenu small ui="달력 메뉴" tip={t('달력 메뉴', 'Calendar menu')} items={calendarMenu({ days: days.filter((d) => d <= today), byDay, deadlines: dues, rids, month: true, onCopied: onSaved })} />
  </PaneHead>

  if (narrow) {
    const dots = new Set(days.filter((iso) => {
      const c = q.data?.days.find((d) => d.date === iso)?.counts
      return (c && countsText(c)) || dues.some((d) => d.due === iso) || gcalDay(events, iso, from).length > 0 || memos.some((m) => m.date === iso)
    }))
    return <main className="stage full" data-ui="메모 화면"><section className="pane cal-side" data-ui="달력 쪽">{head}
      <div className="scroll"><div className="mini"><MiniMonth big days={days} month={month} today={today} picked={day} dots={dots} onPick={onDay} /></div>{dayHead}{dayBox}</div>
    </section></main>
  }
  return <main className="stage cal-page" data-ui="메모 화면">
    <section className="pane" data-ui="달력 쪽">{head}
      <MonthGrid days={days} month={month} today={today} picked={day} digests={q.data?.days} events={events} dues={dues} memos={memos.filter((m) => !m.done)} onPick={onDay} onMemo={onMemo} onDue={openDue} />
    </section>
    {side ?? <section className="pane cal-side" data-ui="그날과 메모">{dayHead}<div className="scroll">{dayBox}{below}</div></section>}
  </main>
}
