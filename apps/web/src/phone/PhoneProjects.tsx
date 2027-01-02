import { useState, type ReactNode } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { isTaskNote, type BlockStatus } from '@rw/core'
import { AddNotesDialog } from '../AddNotesDialog'
import { api, commentsApi, notesApi, type NoteRow, type RecordFile, type ResearchListItem, type Task } from '../api'
import { PROJECT_PAGE_LABEL } from '../pageLabels'
import { Card, CardTitle } from '../parts/Card'
import { CardDescription } from '../parts/cardParts'
import { projectColor } from '../format'
import { plural, t } from '../i18n'
import { Icon } from '../icons'
import { LOOSE_NOTES_LABEL, noteKindLabel } from '../noteKinds'
import { useProjectIssues } from '../projectIssues'
import { qk } from '../queries'
import { RecordBoard, useBoardState } from '../RecordBoard'
import { usePanelTurnTop } from '../RecordsPanelTurns'
import { recordRoute, SIDE_KINDS } from '../recordsPanelHelpers'
import { go } from '../router'
import { StatusDot } from '../parts/StatusDot'
import { store } from '../store'
import { judgeOrder, needsJudgment } from '../taskView'
import { askNewTopic, topicMade, useTopicActs } from '../topicActs'
import { TopicEditDialog } from '../TopicEditDialog'
import { SORTS, sortNotes, type NoteSort } from '../topicNotes'
import { NoteTrash } from '../Topics'
import { proposalDraft, TaskCard, TaskDialog, type TaskDraft } from '../WorkTasks'
import { ChatLine, rank, useChatList } from '../AgentChats'
import { useScreenBar } from './screen'
import { PhoneLine } from './lines'
import { MakeSheet, useNewNote, type MakeStep } from './MakeSheet'
import { NewTask } from './NewTask'
import { afterSheet } from '../phoneBack'
import { Sheet } from './Sheet'
import { TextButton } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { Segmented } from '../parts/Segmented'
import { scanTasks, useNoteTrash } from '../projectQueries'

/**
 * 폰의 프로젝트 화면. 둘러보기의 프로젝트 줄에서 연다 (10/31 폰 시안 https://claude.ai/artifact/M7D5NatDAN9agDCJTmPpop, 2단계 "프로젝트와 노트 읽기"):
 * 프로젝트 목록 → 프로젝트 안(주제 · 기록 · 작업 · 대화) → 주제의 노트 목록. 노트를 누르면 맥과 같은 노트 화면이 읽기 모양으로 열린다(styles/phone.css).
 * 자료는 맥 화면과 같은 캐시 키라 요청을 나눠 쓴다.
 */
export type ProjectsView = 'topics' | 'records' | 'tasks' | 'chats'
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
      {!rid ? <ProjectList projects={projects} empty={emptyText(list, t('프로젝트가 없습니다. 홈의 ＋ › 「새 프로젝트」로 등록하세요.', 'No projects. Register one with ＋ › "New project" on Home.'))} />
        : !project ? <Empty className="ph-empty">{emptyText(list, t('이 프로젝트를 찾지 못했습니다.', 'Project not found.'))}</Empty>
        : tid !== undefined ? <TopicNotes key={tid} project={project} tid={tid} onSaved={onSaved} />
        : <ProjectPage project={project} view={view} onSaved={onSaved} />}
    </main>
  )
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
    {active.map(card)}
    {others.length > 0 && <section className="ph-group"><h2>{t('멈춘 · 끝난 프로젝트', 'Paused and done')}</h2>{others.map(card)}</section>}
    {!shown.length && <Empty className="ph-empty">{empty}</Empty>}
  </>
}

const VIEWS: { key: ProjectsView; label: () => string }[] = [
  { key: 'topics', label: () => t('주제', 'Topics') },
  { key: 'records', label: () => t('기록', 'Records') },
  { key: 'tasks', label: () => t('작업', 'Tasks') },
  { key: 'chats', label: () => t('대화', 'Chats') },
]

const MAKE = t('만들기', 'Create'), PLACES = t('이 프로젝트', 'This project'), LIST = t('이 목록', 'This list')
/** 한 줄에 묶은 프로젝트의 화면 (2027-01-02 사용자 승인 시안 phone-places): 드물게 열어 한 단계 더 고른다 */
const TOGETHER = {
  info: { name: t('정보와 현황', 'Info and status'), icon: Icon.projectInfo, pages: ['info', 'status'] },
  works: { name: t('작업물 · 원고 · 참고 자료', 'Outputs, manuscript, references'), icon: Icon.outputs, pages: ['outputs', 'notes', 'papers'] },
  repo: { name: t('저장소와 변경사항', 'Repository and changes'), icon: Icon.folder, pages: ['repo', 'changes', 'edits'] },
} as const
const PLACE_ICON = { info: Icon.projectInfo, status: Icon.todo, outputs: Icon.outputs, notes: Icon.manuscript, papers: Icon.papers, repo: Icon.folder, changes: Icon.update, edits: Icon.review } as const

function ProjectPage({ project: p, view, onSaved }: { project: ResearchListItem; view: ProjectsView; onSaved(m: string): void }) {
  // 만들기는 ⋯에 둔다: 안쪽 화면의 머리줄 오른쪽은 ⋯ 하나다. 메모 남기기는 어디에나 있어 머리줄이 더한다
  const [making, setMaking] = useState<MakeStep | null>(null)
  /** 열어 둔 시트나 창: 묶은 화면 고르기 · 지운 노트 · 작업 맡기기 */
  const [open, setOpen] = useState<keyof typeof TOGETHER | 'trash' | 'task' | null>(null)
  const client = useQueryClient(), changed = () => void client.invalidateQueries({ queryKey: qk.project(p.id) })
  const topics = useTopicActs(p.id, changed, onSaved), newNote = useNewNote(), trash = useNoteTrash(p.id).data?.length ?? 0
  const newTopic = async () => {
    try {
      const made = topics.data && await askNewTopic(client, p.id,topics.data.hash, t('설명은 만든 주제의 ⋯ › 「주제 수정」에서 적습니다.', 'Add a description from ⋯ › "Edit topic" on the new topic.'))
      if (!made) return
      topics.done()
      onSaved(topicMade(made))
      go({ page: 'projects', project: p.id, tid: made.id })
    } catch (e) { topics.fail(e) }
  }
  useScreenBar({ items: [
    { heading: MAKE, label: t('새 대화', 'New conversation'), ui: '폰 새 대화', lead: Icon.sparkList, onClick: () => setMaking('대화') },
    { heading: MAKE, label: t('작업 맡기기', 'Delegate a task'), ui: '폰 새 작업', lead: Icon.task, onClick: () => setOpen('task') },
    { heading: MAKE, label: t('새 노트', 'New note'), ui: '폰 새 노트', lead: Icon.manuscript, onClick: () => void newNote(p.id) },
    { heading: MAKE, label: t('새 주제', 'New topic'), ui: '폰 새 주제', lead: Icon.layers, disabled: !topics.data, onClick: () => void newTopic() },
    { heading: MAKE, label: t('할 일 더하기', 'Add a to-do'), ui: '폰 새 할 일', lead: Icon.todo, onClick: () => setMaking('할 일') },
    { heading: MAKE, label: t('질문하기', 'Ask a question'), ui: '폰 새 질문', lead: Icon.ask, onClick: () => setMaking('질문') },
    { heading: PLACES, label: t('프로젝트 홈', 'Project home'), ui: '폰 프로젝트 화면', lead: Icon.home, onClick: () => go({ page: 'overview', rid: p.id }) },
    { heading: PLACES, label: TOGETHER.info.name, ui: '폰 프로젝트 화면', lead: TOGETHER.info.icon, onClick: () => setOpen('info') },
    { heading: PLACES, label: TOGETHER.works.name, ui: '폰 프로젝트 화면', lead: TOGETHER.works.icon, onClick: () => setOpen('works') },
    { heading: PLACES, label: PROJECT_PAGE_LABEL.agents, ui: '폰 프로젝트 화면', lead: Icon.pin, onClick: () => go({ page: 'agents', rid: p.id }) },
    { heading: PLACES, label: TOGETHER.repo.name, ui: '폰 프로젝트 화면', lead: TOGETHER.repo.icon, onClick: () => setOpen('repo') },
    trash > 0 && { heading: PLACES, label: t(`지운 노트 ${trash}`, `Deleted notes: ${trash}`), ui: '폰 지운 노트', lead: Icon.trash, onClick: () => setOpen('trash') },
  ] })
  const together = open && open !== 'trash' && open !== 'task' ? TOGETHER[open] : undefined
  return <>
    {making && <MakeSheet rid={p.id} first={making} onClose={() => setMaking(null)} />}
    {open === 'task' && <NewTask rid={p.id} onClose={() => setOpen(null)} />}
    {together && <Sheet head={together.name} ui="폰 프로젝트 화면 시트" onClose={() => setOpen(null)}>
      <div className="ph-menu">{together.pages.map((page) => <PhoneLine key={page} plain ui="폰 프로젝트 화면 줄" item={page} icon={PLACE_ICON[page]} title={PROJECT_PAGE_LABEL[page]} onClick={() => { setOpen(null); afterSheet(() => go({ page, rid: p.id })) }} />)}</div>
    </Sheet>}
    {open === 'trash' && trash > 0 && <Sheet head={t('지운 노트', 'Deleted notes')} ui="지운 노트 시트" onClose={() => setOpen(null)}>
      <NoteTrash rapi={api.research(p.id)} start onChanged={changed} onSaved={onSaved} />
    </Sheet>}
    <Segmented className="ph-seg" role="tablist" aria-label={t('보기', 'View')} data-ui="폰 프로젝트 보기">
      {VIEWS.map((v) => <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'on' : ''}
        onClick={() => go({ page: 'projects', project: p.id, ...(v.key !== 'topics' && { view: v.key }) })}>{v.label()}</button>)}
    </Segmented>
    {view === 'topics' ? <Topics rid={p.id} /> : view === 'records' ? <Records rid={p.id} /> : view === 'tasks' ? <Tasks rid={p.id} onSaved={onSaved} /> : <Chats rid={p.id} />}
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
  const loose = notes.filter((n) => !n.topics.length && !isTaskNote(n))
  const row = (id: string, title: string, sub: string | undefined, ns: NoteRow[], done?: boolean) => (
    <OpenCard key={id} ui="폰 주제" onOpen={() => go({ page: 'projects', project: rid, tid: id })} top={<CardTitle>{title}</CardTitle>} desc={sub}
      bottom={<><span>{t(`노트 ${ns.length}`, plural(ns.length, 'note'))}</span>{done && <span>{t('끝냄', 'Done')}</span>}<StatusCounts notes={ns} /></>} />
  )
  const list = topics.data ?? []
  return <div className="ph-list">
    {list.map((x) => row(x.id, x.title, x.description, notes.filter((n) => n.topics[0] === x.id), x.done))}
    {loose.length > 0 && row(NO_TOPIC, LOOSE_NOTES_LABEL, undefined, loose)}
    {!list.length && !loose.length && <Empty className="ph-empty">{emptyText(topics, t('주제와 노트가 없습니다.', 'No topics or notes.'))}</Empty>}
  </div>
}

/** 맥의 주제 화면(Topics.tsx)과 같은 자리: 고른 정렬을 함께 쓴다 */
const SORT_KEY = 'rw-topic-sort'

function TopicNotes({ project: p, tid, onSaved }: { project: ResearchListItem; tid: string; onSaved(m: string): void }) {
  const client = useQueryClient(), changed = () => void client.invalidateQueries({ queryKey: qk.project(p.id) })
  const { data, done, star, remove } = useTopicActs(p.id, changed, onSaved), newNote = useNewNote()
  const topic = data?.topics.find((x) => x.id === tid)
  const query = useNotes(p.id), all = query.data ?? []
  const [sort, setSortState] = useState<NoteSort>(() => store.get<NoteSort>(SORT_KEY, 'recent'))
  const setSort = (s: NoteSort) => { setSortState(s); store.set(SORT_KEY, s) }
  const notes = sortNotes(all.filter((n) => tid === NO_TOPIC ? !n.topics.length && !isTaskNote(n) : n.topics.includes(tid)), sort)
  const [open, setOpen] = useState<'edit' | 'add' | null>(null)
  const head = topic ? t('이 주제', 'This topic') : LOOSE_NOTES_LABEL
  useScreenBar({ items: [
    { heading: head, label: t('노트 만들기', 'New note'), ui: '폰 새 노트', lead: Icon.manuscript, onClick: () => void newNote(p.id, topic) },
    topic && { heading: head, label: t('노트 지정하기', 'Assign notes'), ui: '있는 노트 넣기', lead: Icon.plus, onClick: () => setOpen('add') },
    topic && { heading: head, label: t('주제 수정', 'Edit topic'), ui: '주제 고치기', lead: Icon.pencil, desc: t('이름 · 설명 · 카드 미리보기', 'Name, description, card preview'), onClick: () => setOpen('edit') },
    topic && { heading: head, label: topic.star ? t('즐겨찾기 제거', 'Remove from favorites') : t('즐겨찾기', 'Favorite'), ui: '중요 표시', lead: Icon.star, onClick: () => void star(topic) },
    topic && { heading: head, label: t('주제 삭제', 'Delete topic'), ui: '카드 지우기', lead: Icon.trash, danger: true, onClick: () => void remove(topic, notes.length, () => go({ page: 'projects', project: p.id })) },
    notes.length > 1 && { heading: LIST, label: t('정렬', 'Sort'), ui: '노트 정렬', select: { value: sort, options: SORTS.map((s) => ({ value: s.id, label: s.label })), onChange: (v) => { const s = SORTS.find((x) => x.id === v); if (s) setSort(s.id) } }, onClick: () => undefined },
  ] })
  return <>
    {open === 'add' && topic && <AddNotesDialog rid={p.id} topic={topic} notes={all} topicIds={data!.topics.map((x) => x.id)} titleOf={(id) => data!.topics.find((x) => x.id === id)?.title}
      onClose={() => setOpen(null)} onDone={(m) => { setOpen(null); changed(); onSaved(m) }} />}
    {open === 'edit' && topic && <TopicEditDialog rid={p.id} topic={topic} hash={data!.hash} pc={projectColor(p.id, p.color)} project={p.title} onClose={() => setOpen(null)} onSaved={(m) => { setOpen(null); done(); onSaved(m) }} />}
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

/** 기록: 맥의 오른쪽 기록 칸과 같은 목록(작은 카드, 필터 · 정렬 · 여럿 고르기). 카드를 누르면 그 자리에서 펼쳐 답한다 */
function Records({ rid }: { rid: string }) {
  const query = useQuery({ queryKey: qk.records(rid), queryFn: () => commentsApi(rid).records() })
  const board = useBoardState(), top = usePanelTurnTop(rid, true)
  return <div className="ph-records">
    <RecordBoard rid={rid} state={board} files={query.data?.files ?? NO_FILES} allKinds={SIDE_KINDS} showSource top={top} ready={!!query.data}
      onOpen={(f) => { const r = recordRoute(rid, f, () => undefined); if (r) go(r) }} listUi="폰 기록 목록" emptyText={emptyText(query, t('아직 기록이 없습니다.', 'No records yet.'))} />
    {!query.data && <Empty className="ph-empty">{emptyText(query, '')}</Empty>}
  </div>
}
const NO_FILES: RecordFile[] = []

/** 대화: 이 프로젝트의 대화 (맥의 오른쪽 에이전트 칸과 같은 줄). 주 대화가 맨 위, 새 대화는 머리줄의 ⋯에서 */
function Chats({ rid }: { rid: string }) {
  const query = useChatList(rid, true)
  const chats = (query.data?.chats ?? []).filter((c) => !c.archived)
    .sort((a, b) => Number(!!b.main) - Number(!!a.main) || rank(a) - rank(b) || b.updated.localeCompare(a.updated))
  return <div className="ph-chats">
    <div className="ac-list" data-ui="폰 프로젝트 대화">
      {chats.map((c) => <ChatLine key={c.id} c={c} on={false} withRid={rid} onOpen={() => go({ page: 'agent', id: c.id })} />)}
    </div>
    {!chats.length && <Empty className="ph-empty">{emptyText(query, t('아직 대화가 없습니다.', 'No conversations yet.'))}</Empty>}
  </div>
}

const FILTER_KEYS = ['all', 'turn', 'working', 'done'] as const
type TaskFilter = typeof FILTER_KEYS[number]
const TASK_FILTERS: Record<TaskFilter, { name: string; of(x: Task): boolean }> = {
  all: { name: t('모두', 'All'), of: () => true },
  turn: { name: t('내 차례', 'Your turn'), of: needsJudgment },
  working: { name: t('하는 중', 'In progress'), of: (x) => x.state === 'working' },
  done: { name: t('완료 · 멈춤', 'Done or stopped'), of: (x) => x.state === 'done' || x.state === 'paused' || x.state === 'stopped' },
}

/** 맡긴 일: 판단할 것 먼저(맥의 작업 탭과 같은 카드). 누르면 펼쳐 결과와 판단 버튼 */
function Tasks({ rid, onSaved }: { rid: string; onSaved(m: string): void }) {
  const query = useQuery({ queryKey: qk.tasks(rid), queryFn: () => scanTasks(rid) })
  const topics = useTopics(rid).data ?? []
  const [open, setOpen] = useState<string | null>(null), [draft, setDraft] = useState<TaskDraft | null>(null)
  const all = query.data?.tasks ?? []
  const judge = judgeOrder(all)
  const [filter, setFilter] = useState<TaskFilter>('all'), of = TASK_FILTERS[filter].of
  const tasks = [...judge, ...all.filter((x) => !judge.includes(x)).sort((a, b) => b.mtime - a.mtime)].filter(of)
  // 몇 개인지 보고 고른다. 거른 것은 아래 한 줄로도 알린다: ⋯ 안의 표시만으로는 줄이 사라진 까닭을 모른다
  useScreenBar(all.length > 1 ? { items: [{ heading: LIST, label: t('보기', 'Show'), ui: '폰 작업 거르기', select: { value: filter,
    options: FILTER_KEYS.map((k) => ({ value: k, label: `${TASK_FILTERS[k].name} ${all.filter(TASK_FILTERS[k].of).length}` })), onChange: (v) => { const k = FILTER_KEYS.find((x) => x === v); if (k) setFilter(k) } }, onClick: () => undefined }] } : null)
  return <div className="ph-tasks">
    {filter !== 'all' && <p className="ph-state" data-ui="폰 작업 거름">{t(`${TASK_FILTERS[filter].name} ${tasks.length}개만 보입니다`, `Showing ${tasks.length}: ${TASK_FILTERS[filter].name}`)} <TextButton onClick={() => setFilter('all')}>{t('모두 보기', 'Show all')}</TextButton></p>}
    {tasks.map((x) => <TaskCard key={x.id} rid={rid} task={x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} onSaved={onSaved}
      reload={() => query.refetch()} onEditProposal={(x) => setDraft(proposalDraft(x))} />)}
    {draft && <TaskDialog rid={rid} topics={topics} draft={draft} onClose={() => setDraft(null)} onSaved={onSaved} reload={() => query.refetch()} />}
    {!tasks.length && <Empty className="ph-empty">{emptyText(query, t('작업이 없습니다.', 'No tasks.'))}</Empty>}
  </div>
}
