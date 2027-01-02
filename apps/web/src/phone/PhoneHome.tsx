import { useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { api, googleApi } from '../api'
import { isoDay, monthDay } from '../format'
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
import { HomeTurns } from './PhoneTurnPage'
import { ProjectLine } from './ProjectLine'
import { readRecentProjects, recentProjects } from './recentProjects'
import { isAppNotice } from './turns'

/** 홈에 바로 보일 줄의 수: 답할 것과 프로젝트가 함께 첫 화면에 든다 (2027-01-02 사용자 승인 시안 phone-home-turns) */
const TURNS = 3
const PROJECTS = 3
const MEMOS = 3
const NEWS = 5

/**
 * 폰의 홈 (12/26 사용자 승인): 최근 답할 것 · 최근 프로젝트 · 오늘 · 메모 · 소식. 예전의 「차례」 탭과 알림 종을 여기 하나로 합쳤다.
 * 허락 카드가 열린 동안만 그 대화가 맨 위에 선다 (2027-01-02 사용자 승인, PhoneAsks.tsx). 나머지는
 * 모두 연구 · 지식 · 공부 · 프로젝트의 것이다. 피드백 · 앱 문서 · 새 버전 같은 앱의 일은 관리 탭에, 프로젝트 전체 목록은 둘러보기 탭에 있다 (2027-01-02 사용자 승인).
 */
export function PhoneHome({ onSaved }: { onSaved(m: string): void }) {
  const asks = useOpenAsks()
  return (
    <main className="stage full ph-turns ph-home" data-ui="폰 홈">
      <PhoneAsks asks={asks} />
      <HomeTurns max={TURNS} above={asks.map((c) => c.id)} onSaved={onSaved} />
      <Projects />
      <Today />
      <Memos />
      <News />
    </main>
  )
}

/** 이 폰에서 최근에 연 프로젝트 몇 개와 그 답할 것의 수. 나머지는 「모두 n ›」이 여는 전체 목록에 */
function Projects() {
  const list = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const { counts } = useProjectIssues(list ?? null), shown = (list ?? []).filter((r) => r.available)
  if (!shown.length) return null
  return (
    <PhoneGroup title={t('최근 프로젝트', 'Recent projects')} ui="홈의 최근 프로젝트" act={{ label: t(`모두 ${shown.length}`, `All ${shown.length}`), onClick: () => go({ page: 'projects' }) }}>
      {recentProjects(shown, readRecentProjects(), PROJECTS).map((r) => <ProjectLine key={r.id} ui="홈의 프로젝트 줄" r={r} n={counts[r.id] ?? 0} />)}
    </PhoneGroup>
  )
}

/** 오늘과 내일의 일정 · 마감, 지난 마감. 일정을 누르면 달력의 그날이 열린다 */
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
    ...events.map((e) => { const at = e.date < today ? today : e.date; return { key: `event:${e.id}`, at: `${at}T${e.time ?? ''}`, title: e.title, sub: [dayName(at), e.time ?? t('종일', 'All day')].join(' · '), icon: Icon.calendar, open: () => go({ page: 'memos', calendar: true, day: at }) } }),
  ].sort((a, b) => a.at.localeCompare(b.at))
  return (
    <PhoneGroup title={t('오늘', 'Today')} ui="폰 오늘">
      {rows.map((r) => <PhoneLine key={r.key} ui={r.key.startsWith('event:') ? '오늘의 일정' : '오늘의 마감'} icon={r.icon} title={r.title} sub={r.sub} onClick={r.open} />)}
      {/* 늘 있는 길 (2027-01-02 승인 시안 phone-places): 전에는 일정도 남은 메모도 없으면 달력과 메모로 갈 수 없었다 */}
      <PhoneLine ui="폰 메모와 달력" icon={Icon.memo} title={t('메모와 달력', 'Memos and calendar')} onClick={() => go({ page: 'memos' })} />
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
  const [all, setAll] = useState(false)
  if (!news.length) return null
  const rest = all ? 0 : Math.max(0, news.length - NEWS)
  return (
    <section className="ph-lines" data-ui="폰 소식">
      <div className="ph-lines-head"><h2>{t('소식', 'News')}</h2><button type="button" className="ph-all" data-ui="소식 모두 읽음" onClick={() => mark(news)}>{t('모두 읽음', 'Mark all read')}</button></div>
      <div className="ph-lines-box">
        {(all ? news : news.slice(0, NEWS)).map((n) => <PhoneLine key={n.key} ui="폰 소식 줄" title={n.text} sub={[n.place && placeName(n.place), noticeKindName(n)].filter(Boolean).join(' · ')} onClick={() => { mark([n]); n.open?.() }} />)}
        {rest > 0 && <PhoneLine plain ui="소식 모두 보기" title={t(`소식 ${rest}개 더 보기`, `Show ${rest} more`)} onClick={() => setAll(true)} />}
      </div>
    </section>
  )
}
