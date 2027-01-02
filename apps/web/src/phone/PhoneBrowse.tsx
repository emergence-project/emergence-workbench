import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, conceptsApi, papersApi } from '../api'
import { readOpened } from '../conceptRecent'
import { countBadge, projectColor } from '../format'
import { t } from '../i18n'
import { Icon } from '../icons'
import { dayOf, lastSubject, mergeRecent } from '../knowledgeRecent'
import { useProjectIssues } from '../projectIssues'
import { qk } from '../queries'
import { go, type Route } from '../router'
import { useStudyBooks } from '../studyData'
import { dayName, nowIndex, topicsOf } from '../studyModel'
import { PhoneGroup, PhoneLine } from './lines'

const RECENT = 4
/** 바로 보일 공부 주제의 수. 나머지는 「모두 n ›」 */
const TOPICS = 2

/** 폰의 둘러보기 (2027-01-02 사용자 승인 시안 phone-tab-icons): 프로젝트 · 라이브러리 · 공부를 한 페이지에 모은다. 맨 아래는 이어 보기(최근에 보거나 고친 개념노트와 논문, 12/26 승인) */
export function PhoneBrowse() {
  return (
    <main className="stage full ph-turns" data-ui="폰 둘러보기">
      <Projects />
      <section className="ph-lines" data-ui="둘러보기 라이브러리">
        <div className="ph-lines-head"><h2>{t('라이브러리', 'Library')}</h2></div>
        <div className="ph-tiles">
          <Tile name={t('지식', 'Knowledge')} item="지식" icon={Icon.library} to={{ page: 'library' }} />
          <Tile name={t('논문', 'Papers')} item="논문" icon={Icon.papers} to={{ page: 'shelf' }} />
          <Tile name={t('작업물', 'Outputs')} item="작업물" icon={Icon.outputs} to={{ page: 'figures' }} />
          <Tile name={t('네트워킹', 'Networking')} item="네트워킹" icon={Icon.network} to={{ page: 'network' }} />
        </div>
      </section>
      <Study />
      <Continue />
    </main>
  )
}

const Tile = ({ name, item, icon, to }: { name: string; item: string; icon: ReactNode; to: Route }) => (
  <button type="button" className="ph-tile" data-ui="라이브러리 칸" data-ui-item={item} onClick={() => go(to)}><span className="ph-line-icon" aria-hidden>{icon}</span>{name}</button>
)

/** 진행 중인 프로젝트 한 줄씩(색 띠 · 이름 · 내 차례의 수), 멈춘 · 끝난 것은 한 줄로 모아 전체 목록을 연다 */
function Projects() {
  const list = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const issues = useProjectIssues(list ?? null)
  const shown = (list ?? []).filter((r) => r.available), active = shown.filter((r) => r.state === 'active'), rest = shown.length - active.length
  if (!list) return null
  if (!shown.length) return <p className="ph-none">{t('프로젝트가 없습니다. 컴퓨터에서 프로젝트를 등록하면 여기에 보입니다.', 'No projects. Register one on a computer and it shows up here.')}</p>
  return (
    <PhoneGroup title={t('프로젝트', 'Projects')} ui="둘러보기 프로젝트">
      {active.map((r) => {
        const n = issues.counts[r.id] ?? 0
        return <PhoneLine key={r.id} ui="둘러보기 프로젝트 줄" item={r.id} color={projectColor(r.id, r.color)} title={r.title} onClick={() => go({ page: 'projects', project: r.id })}
          end={n ? <span {...countBadge(n)} aria-label={t(`내 차례 ${n}`, `${n} for you`)} /> : undefined} />
      })}
      {rest > 0 && <PhoneLine ui="멈춘 프로젝트 줄" title={<span className="muted">{t(`멈춘 · 끝난 프로젝트 ${rest}`, `Paused and done: ${rest}`)}</span>} onClick={() => go({ page: 'projects' })} />}
    </PhoneGroup>
  )
}

/** 마지막에 공부한 주제부터. 이름 아래는 지금 할 장과 마지막으로 공부한 날 */
function Study() {
  const topics = topicsOf((useStudyBooks().books ?? []).filter((b) => !b.archived))
  const all = () => go({ page: 'study' })
  return (
    <PhoneGroup title={t('공부', 'Study')} ui="둘러보기 공부" {...(topics.length > 0 && { act: { label: t(`모두 ${topics.length}`, `All ${topics.length}`), onClick: all } })}>
      {topics.slice(0, TOPICS).map(({ b, last }) => <PhoneLine key={b.id} ui="둘러보기 공부 줄" item={b.title} icon={Icon.study} title={b.title}
        sub={[b.parts[nowIndex(b.parts)]?.title.replace(/\$([^$]+)\$/g, '$1'), last && dayName(last)].filter(Boolean).join(' · ')} onClick={() => go({ page: 'study', book: b.id })} />)}
      {!topics.length && <PhoneLine ui="둘러보기 공부 줄" icon={Icon.study} title={t('공부 열기', 'Open Study')} sub={t('주제마다 목차와 노트', 'The outline and notes of each topic')} onClick={all} />}
    </PhoneGroup>
  )
}

function Continue() {
  const concepts = useQuery({ queryKey: ['phone-shelves', 'concepts'], queryFn: () => conceptsApi.brief(RECENT), retry: false }).data
  const opened = readOpened()
  const rows = useQuery({ queryKey: ['phone-shelves', 'rows', opened.map((x) => x.id).join()], queryFn: () => conceptsApi.rows(opened.map((x) => x.id)), enabled: opened.length > 0, retry: false }).data
  const papers = useQuery({ queryKey: ['phone-shelves', 'papers'], queryFn: () => papersApi.brief(RECENT), retry: false }).data
  const notes = mergeRecent(concepts?.recent ?? [], rows ?? [], opened, RECENT)
  const read = (papers?.opened ?? []).slice(0, RECENT)
  if (!notes.length && !read.length) return null
  return (
    <PhoneGroup title={t('이어 보기', 'Continue')} ui="이어 보기">
      {notes.map((n) => <PhoneLine key={`n:${n.id}`} ui="이어 볼 노트" icon={Icon.library} title={n.title} sub={[lastSubject(n.subject), n.at && dayOf(n.at)].filter(Boolean).join(' · ')} onClick={() => go({ page: 'library', topic: n.id })} />)}
      {read.map((p) => <PhoneLine key={`p:${p.key}`} ui="이어 볼 논문" icon={Icon.papers} title={p.title} sub={p.authors.slice(0, 3).join(', ')} onClick={() => go({ page: 'shelf', open: p.key })} />)}
    </PhoneGroup>
  )
}
