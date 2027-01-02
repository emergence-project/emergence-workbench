import { useQueries, useQuery } from '@tanstack/react-query'
import { api, googleApi } from '../api'
import { countBadge, isoDay, monthDay, projectColor } from '../format'
import { deadlines, type Loaded } from '../homeData'
import { t } from '../i18n'
import { Icon } from '../icons'
import { memoTitle } from '../memoTitle'
import { noticeKindName, useNoticeSeen, useNotices } from '../NoticeBell'
import { useProjectIssues } from '../projectIssues'
import { qk } from '../queries'
import { go } from '../router'
import { useMemos } from '../useMemos'
import { focusTodo } from '../workRecords'
import { PhoneGroup, PhoneLine } from './lines'
import { PhoneAsks, useOpenAsks } from './PhoneAsks'
import { PhoneTurns } from './PhoneTurns'
import { isAppNotice } from './turns'

/** 홈에 바로 보일 답할 것 줄의 수. 나머지는 「모두 n ›」 */
const TURNS = 3
const MEMOS = 3
const NEWS = 5

/**
 * 폰의 홈 (12/26 사용자 승인): 답할 것 · 프로젝트 · 오늘 · 메모 · 소식. 예전의 「차례」 탭과 알림 종을 여기 하나로 합쳤다.
 * 허락 카드가 열린 동안만 그 대화가 맨 위에 선다 (2027-01-02 사용자 승인, PhoneAsks.tsx). 나머지는
 * 모두 연구 · 지식 · 공부 · 프로젝트의 것이다. 피드백 · 앱 문서 · 새 버전 같은 앱의 일은 ⚙ 관리에 있다. 프로젝트 탭은 없고 여기서 연다 (2027-01-02 사용자 승인).
 */
export function PhoneHome({ onSaved }: { onSaved(m: string): void }) {
  const asks = useOpenAsks()
  return (
    <main className="stage full ph-turns ph-home" data-ui="폰 홈">
      <PhoneAsks asks={asks} />
      <PhoneTurns scope="research" max={TURNS} above={asks.map((c) => c.id)} onSaved={onSaved} />
      <Projects />
      <Today />
      <Memos />
      <News />
    </main>
  )
}

/** 진행 중인 프로젝트 한 줄씩(색 띠 · 이름 · 내 차례의 수), 멈춘 · 끝난 것은 한 줄로 모아 전체 목록을 연다 */
function Projects() {
  const list = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const issues = useProjectIssues(list ?? null)
  const shown = (list ?? []).filter((r) => r.available), active = shown.filter((r) => r.state === 'active'), rest = shown.length - active.length
  if (!list) return null
  if (!shown.length) return <p className="ph-none">{t('프로젝트가 없습니다. 컴퓨터에서 프로젝트를 등록하면 여기에 보입니다.', 'No projects. Register one on a computer and it shows up here.')}</p>
  return (
    <PhoneGroup title={t('프로젝트', 'Projects')} ui="홈의 프로젝트">
      {active.map((r) => {
        const n = issues.counts[r.id] ?? 0
        return <PhoneLine key={r.id} ui="홈의 프로젝트 줄" item={r.id} color={projectColor(r.id, r.color)} title={r.title} onClick={() => go({ page: 'projects', project: r.id })}
          end={n ? <span {...countBadge(n)} aria-label={t(`내 차례 ${n}`, `${n} for you`)} /> : undefined} />
      })}
      {rest > 0 && <PhoneLine ui="홈의 멈춘 프로젝트" title={<span className="muted">{t(`멈춘 · 끝난 프로젝트 ${rest}`, `Paused and done: ${rest}`)}</span>} onClick={() => go({ page: 'projects' })} />}
    </PhoneGroup>
  )
}

/** 오늘과 내일의 일정 · 마감, 지난 마감 */
function Today() {
  const now = new Date(), today = isoDay(now), tomorrow = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const events = useQuery({ queryKey: ['phone-home', 'events', today], queryFn: () => googleApi.events(today, tomorrow), retry: false }).data?.events ?? []
  const projects = (useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches ?? []).filter((r) => r.available && r.state === 'active')
  const summaries = useQueries({ queries: projects.map((r) => ({ queryKey: qk.summary(r.id), queryFn: () => api.research(r.id).summary() })) })
  const loaded: Record<string, Loaded> = {}
  projects.forEach((r, i) => { const summary = summaries[i]?.data; if (summary) loaded[r.id] = { summary, entries: [] } })
  const dues = deadlines(projects, loaded).filter((d) => d.due <= tomorrow)
  const dayName = (iso: string) => (iso < today ? t(`${monthDay(iso)} 지남`, `Overdue ${monthDay(iso)}`) : iso === tomorrow ? t('내일', 'Tomorrow') : t('오늘', 'Today'))
  const rows = [
    ...dues.map((d) => ({ key: d.key, at: d.due, title: d.text, sub: `${dayName(d.due)} · ${t('마감', 'Due')} · ${d.title}`, icon: Icon.todo, open: () => { focusTodo(d.todo); go({ page: 'records', rid: d.rid }) } })),
    ...events.map((e) => { const at = e.date < today ? today : e.date; return { key: `event:${e.id}`, at: `${at}T${e.time ?? ''}`, title: e.title, sub: [dayName(at), e.time ?? t('종일', 'All day')].join(' · '), icon: Icon.calendar, open: undefined } }),
  ].sort((a, b) => a.at.localeCompare(b.at))
  if (!rows.length) return null
  return (
    <PhoneGroup title={t('오늘', 'Today')} ui="폰 오늘">
      {rows.map((r) => r.open ? <PhoneLine key={r.key} ui="오늘의 마감" icon={r.icon} title={r.title} sub={r.sub} onClick={r.open} />
        : <div key={r.key} className="ph-line" data-ui="오늘의 일정"><span className="ph-line-icon" aria-hidden>{r.icon}</span><span className="ph-line-text"><b>{r.title}</b><small>{r.sub}</small></span></div>)}
    </PhoneGroup>
  )
}

/** 어디에도 속하지 않는 메모: 컴퓨터 홈의 달력 메모와 같은 목록 */
function Memos() {
  const { data } = useMemos()
  const open = (data?.memos ?? []).filter((m) => !m.done)
  if (!data?.on || !open.length) return null
  return (
    <PhoneGroup title={t('메모', 'Memos')} ui="폰 메모" act={{ label: t(`모두 ${open.length}`, `All ${open.length}`), onClick: () => go({ page: 'memos' }) }}>
      {open.slice(0, MEMOS).map((m) => <PhoneLine key={m.id} ui="폰 메모 줄" icon={Icon.memo} title={memoTitle(m.text)} sub={monthDay(m.date)} onClick={() => go({ page: 'memos', id: m.id })} />)}
    </PhoneGroup>
  )
}

/** 읽으면 빠지는 소식. 알림 종과 같은 목록에서 앱의 일(새 버전 · 피드백 · 앱 문서)만 뺀다 */
function News() {
  const { notices } = useNotices()
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const { unread, mark, placeName } = useNoticeSeen(projects)
  const news = unread(notices).filter((n) => !n.need && !isAppNotice(n))
  if (!news.length) return null
  return (
    <section className="ph-lines" data-ui="폰 소식">
      <div className="ph-lines-head"><h2>{t('소식', 'News')}</h2><button type="button" className="ph-all" data-ui="소식 모두 읽음" onClick={() => mark(news)}>{t('모두 읽음', 'Mark all read')}</button></div>
      <div className="ph-lines-box">
        {news.slice(0, NEWS).map((n) => <PhoneLine key={n.key} ui="폰 소식 줄" title={n.text} sub={[n.place && placeName(n.place), noticeKindName(n)].filter(Boolean).join(' · ')} onClick={() => { mark([n]); n.open?.() }} />)}
      </div>
    </section>
  )
}
