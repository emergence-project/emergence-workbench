import { useState, type ReactNode } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import type { BlockStatus } from '@rw/core'
import { api, commentsApi, notesApi, tasksApi, type NoteRow, type ResearchListItem } from '../api'
import { Card, CardTitle } from '../parts/Card'
import { CardDescription } from '../parts/cardParts'
import { projectColor } from '../format'
import { plural, t } from '../i18n'
import { Icon } from '../icons'
import { noteKindLabel } from '../noteKinds'
import { useProjectIssues } from '../projectIssues'
import { qk } from '../queries'
import { recordTitleLabel } from '../recordLabels'
import { RecordList } from '../RecordList'
import { recordRoute } from '../recordsPanelHelpers'
import { go, type Route } from '../router'
import { StatusDot } from '../parts/StatusDot'
import { judgeOrder } from '../taskView'
import { TaskCard } from '../WorkTasks'
import { Empty } from '../parts/Empty'
import { Segmented } from '../parts/Segmented'
import { TextButton } from '../parts/Button'

/**
 * 폰의 프로젝트 탭 (10/31 폰 시안 https://claude.ai/artifact/M7D5NatDAN9agDCJTmPpop, 2단계 "프로젝트와 노트 읽기"):
 * 프로젝트 목록 → 프로젝트 안(주제 · 기록 · 맡긴 일) → 주제의 노트 목록. 노트를 누르면 맥과 같은 노트 화면이 읽기 모양으로 열린다(styles/phone.css).
 * 자료는 맥 화면과 같은 캐시 키라 요청을 나눠 쓴다.
 */
export type ProjectsView = 'topics' | 'records' | 'tasks'
/** 주제 없는 노트를 모은 자리의 id */
export const NO_TOPIC = '-'

/** 빈 목록 자리의 글: 받는 중 · 받지 못함(이유) · 정말 없음 (11/21: 받지 못해도 "없습니다"로 보였다) */
const emptyText = (q: { isPending: boolean; error: Error | null }, none: string): string =>
  q.isPending ? t('불러오는 중…', 'Loading…') : q.error ? t(`불러오지 못했습니다: ${q.error.message}`, `Could not load: ${q.error.message}`) : none

/**
 * 여는 카드 (12/1 「카드 통일」 가 여는 카드, 폰): 카드 틀 그대로 상단줄 제목, 본문줄 설명 두 줄까지, 하단줄 종류 · 수. 카드 전체를 누르면 연다.
 * 프로젝트 카드는 미리보기 칸 대신 왼쪽 색 띠(프로젝트 색, 시안 6절 「색 띠」)
 */
function OpenCard({ ui, onOpen, strip, top, desc, bottom }: { ui: string; onOpen(): void; strip?: string; top: ReactNode; desc?: string; bottom?: ReactNode }) {
  const style: Record<string, string> | undefined = strip ? { '--pc': strip } : undefined
  return <Card link className={`ph-open${strip ? ' has-strip' : ''}`} style={style} role="link" tabIndex={0} data-ui={ui} onClick={onOpen}
    onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}
    top={top} bottom={bottom}>
    {desc && <CardDescription text={desc} lines={2} className="ph-sub" />}
  </Card>
}

export function PhoneProjects({ rid, view = 'topics', tid, onSaved }: { rid?: string; view?: ProjectsView; tid?: string; onSaved(m: string): void }) {
  const list = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() })
  const projects = list.data?.researches ?? []
  const project = rid ? projects.find((r) => r.id === rid) : undefined
  return (
    <main className="stage full ph-turns ph-projects" data-ui="폰 프로젝트">
      {!rid ? <ProjectList projects={projects} empty={emptyText(list, t('프로젝트가 없습니다. 컴퓨터에서 프로젝트를 등록하면 여기에 보입니다.', 'No projects. Register one on a computer and it shows up here.'))} />
        : !project ? <Empty className="ph-empty">{emptyText(list, t('이 프로젝트를 찾지 못했습니다.', 'Project not found.'))}</Empty>
        : tid !== undefined ? <TopicNotes project={project} tid={tid} />
        : <ProjectPage project={project} view={view} onSaved={onSaved} />}
    </main>
  )
}

function Swatch({ r }: { r: ResearchListItem }) {
  const style: Record<string, string> = { background: projectColor(r.id, r.color) }
  return <span className="ph-swatch" style={style} aria-hidden />
}

const STATUS_ORDER: BlockStatus[] = ['in-progress', 'blocked', 'solved', 'stopped']

/** 상태마다 노트 수: 색 점과 수 (0은 빼고) */
function StatusCounts({ notes }: { notes: NoteRow[] }) {
  return <span className="ph-counts">{STATUS_ORDER.map((s) => {
    const n = notes.filter((x) => x.status === s).length
    return n > 0 && <span key={s}><StatusDot s={s} />{n}</span>
  })}</span>
}

function ProjectList({ projects, empty }: { projects: ResearchListItem[]; empty: string }) {
  // 레일의 프로젝트 배지와 같은 수
  const issues = useProjectIssues(projects)
  const shown = projects.filter((r) => r.available)
  const active = shown.filter((r) => r.state === 'active')
  const others = shown.filter((r) => r.state !== 'active')
  const notes = useQueries({ queries: shown.map((r) => ({ queryKey: qk.notes(r.id), queryFn: () => notesApi(r.id).list() })) })
  const notesOf = (id: string) => notes[shown.findIndex((r) => r.id === id)]?.data ?? []
  const card = (r: ResearchListItem) => {
    const turn = issues.counts[r.id] ?? 0
    const ns = notesOf(r.id)
    return <OpenCard key={r.id} ui="폰 프로젝트 카드" strip={projectColor(r.id, r.color)} onOpen={() => go({ page: 'projects', project: r.id })}
      top={<><CardTitle>{r.title}</CardTitle>{turn > 0 && <span className="rail-count ph-turn-n" aria-label={t(`내 차례 ${turn}`, `${turn} for you`)}>{turn}</span>}</>}
      bottom={ns.length > 0 && <><span>{t(`노트 ${ns.length}`, plural(ns.length, 'note'))}</span><StatusCounts notes={ns} /></>} />
  }
  return <>
    <h1 className="sr-only">{t('프로젝트', 'Projects')}</h1>
    {active.map(card)}
    {others.length > 0 && <section className="ph-group"><h2>{t('멈춘 · 끝난 프로젝트', 'Paused and done')}</h2>{others.map(card)}</section>}
    {!shown.length && <Empty className="ph-empty">{empty}</Empty>}
  </>
}

/** 위쪽 머리: 뒤로(한 단계 위) · 이름 */
function Head({ back, backLabel, title, children }: { back: Route; backLabel: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="ph-nav">
      <TextButton className="ph-back" onClick={() => go(back)}>{Icon.back}{backLabel}</TextButton>
      <h1>{title}</h1>
      {children}
    </div>
  )
}

const VIEWS: { key: ProjectsView; label: () => string }[] = [
  { key: 'topics', label: () => t('주제', 'Topics') },
  { key: 'records', label: () => t('기록', 'Records') },
  { key: 'tasks', label: () => t('지시', 'Instructions') },
]

function ProjectPage({ project: p, view, onSaved }: { project: ResearchListItem; view: ProjectsView; onSaved(m: string): void }) {
  return <>
    <Head back={{ page: 'projects' }} backLabel={t('프로젝트', 'Projects')} title={<><Swatch r={p} />{p.title}</>} />
    <Segmented className="ph-seg" role="tablist" aria-label={t('보기', 'View')} data-ui="폰 프로젝트 보기">
      {VIEWS.map((v) => <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'on' : ''}
        onClick={() => go({ page: 'projects', project: p.id, ...(v.key !== 'topics' && { view: v.key }) })}>{v.label()}</button>)}
    </Segmented>
    {view === 'topics' ? <Topics rid={p.id} /> : view === 'records' ? <Records rid={p.id} /> : <Tasks rid={p.id} onSaved={onSaved} />}
  </>
}

function useNotes(rid: string) {
  return useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() })
}
function useTopics(rid: string) {
  return useQuery({ queryKey: qk.topics(rid), queryFn: () => api.research(rid).topics() })
}

function Topics({ rid }: { rid: string }) {
  const topics = useTopics(rid)
  const notes = useNotes(rid).data ?? []
  const loose = notes.filter((n) => !n.topics.length)
  const row = (id: string, title: string, sub: string | undefined, ns: NoteRow[], done?: boolean) => (
    <OpenCard key={id} ui="폰 주제" onOpen={() => go({ page: 'projects', project: rid, tid: id })} top={<CardTitle>{title}</CardTitle>} desc={sub}
      bottom={<><span>{t(`노트 ${ns.length}`, plural(ns.length, 'note'))}</span>{done && <span>{t('끝냄', 'Done')}</span>}<StatusCounts notes={ns} /></>} />
  )
  const list = topics.data ?? []
  return <div className="ph-list">
    {list.map((x) => row(x.id, x.title, x.description, notes.filter((n) => n.topics[0] === x.id), x.done))}
    {loose.length > 0 && row(NO_TOPIC, t('주제 없는 노트', 'Notes without a topic'), undefined, loose)}
    {!list.length && !loose.length && <Empty className="ph-empty">{emptyText(topics, t('주제와 노트가 없습니다.', 'No topics or notes.'))}</Empty>}
  </div>
}

function TopicNotes({ project: p, tid }: { project: ResearchListItem; tid: string }) {
  const topic = useTopics(p.id).data?.find((x) => x.id === tid)
  const query = useNotes(p.id)
  const notes = (query.data ?? []).filter((n) => tid === NO_TOPIC ? !n.topics.length : n.topics.includes(tid))
  return <>
    <Head back={{ page: 'projects', project: p.id }} backLabel={p.title} title={tid === NO_TOPIC ? t('주제 없는 노트', 'Notes without a topic') : topic?.title ?? tid} />
    {topic?.description && <CardDescription text={topic.description} lines={3} className="ph-desc" />}
    <div className="ph-list">
      {notes.map((n) => (
        <OpenCard key={n.file} ui="폰 노트" onOpen={() => go({ page: 'part', rid: p.id, file: n.file })} top={<><StatusDot s={n.status} /><CardTitle>{n.title}</CardTitle></>} desc={n.description}
          bottom={<><span>{noteKindLabel(n.kind)}</span>{n.topics[0] !== tid && tid !== NO_TOPIC && <span>{t('다른 주제에서', 'From another topic')}</span>}</>} />
      ))}
      {!notes.length && <Empty className="ph-empty">{emptyText(query, t('이 주제에 노트가 없습니다.', 'No notes in this topic.'))}</Empty>}
    </div>
  </>
}

/** 기록: 자리(프로젝트 · 주제 · 노트)마다 묶어서. 줄은 맥의 기록 줄과 같은 부품이라 답 · 끝내기도 여기서 한다 */
function Records({ rid }: { rid: string }) {
  const query = useQuery({ queryKey: qk.records(rid), queryFn: () => commentsApi(rid).records() })
  const files = (query.data?.files ?? []).filter((f) => f.comments.length)
  return <div className="ph-records">
    {files.map((f) => (
      <section key={f.target} className="ph-group" data-ui="폰 기록 묶음">
        <h2>{f.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(f.title)}</h2>
        <RecordList rid={rid} file={f} filter="전체" work onGo={() => { const r = recordRoute(rid, f, () => undefined); if (r) go(r) }} />
      </section>
    ))}
    {!files.length && <Empty className="ph-empty">{emptyText(query, t('아직 기록이 없습니다.', 'No records yet.'))}</Empty>}
  </div>
}

/** 맡긴 일: 판단할 것 먼저(맥의 작업 탭과 같은 카드). 누르면 펼쳐 결과와 판단 버튼 */
function Tasks({ rid, onSaved }: { rid: string; onSaved(m: string): void }) {
  const query = useQuery({ queryKey: qk.tasks(rid), queryFn: () => tasksApi(rid).scan() })
  const [open, setOpen] = useState<string | null>(null)
  const all = query.data?.tasks ?? []
  const judge = judgeOrder(all)
  const tasks = [...judge, ...all.filter((x) => !judge.includes(x)).sort((a, b) => b.mtime - a.mtime)]
  return <div className="ph-tasks">
    {tasks.map((x) => <TaskCard key={x.id} rid={rid} task={x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} onSaved={onSaved}
      reload={() => query.refetch()} onEditProposal={() => go({ page: 'projects', project: rid, view: 'records' })} />)}
    {!tasks.length && <Empty className="ph-empty">{emptyText(query, t('끝낼 조건이 있는 지시가 없습니다.', 'No instructions with an end condition.'))}</Empty>}
  </div>
}
