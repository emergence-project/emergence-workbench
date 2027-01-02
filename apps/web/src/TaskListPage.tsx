import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { agentChatsApi, type ChatRow, type Task, type Topic } from './api'
import { Card, CardTurn } from './parts/Card'
import type { FlashAction } from './flash'
import { journalWhen } from './format'
import { t } from './i18n'
import { AddRow } from './parts/AddRow'
import { Banner } from './parts/Banner'
import { TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { ListTable, type ListColumn, type TableSort } from './parts/ListTable'
import { AgentTag } from './parts/NameTag'
import { HeadPick, PageHead, type ListView } from './parts/PageHead'
import { StatusDot } from './parts/StatusDot'
import { Tag } from './parts/Tag'
import { keptState, useKeptScroll } from './outputsView'
import { qk } from './queries'
import { liveChat } from './recordChat'
import { go } from './router'
import { clearTaskFilter, isTaskFilter, matchTask, peekTaskFilter, sortTaskList, TASK_FILTER_EVENT, TASK_CLOSED_LABEL, TASK_LIST_LABEL, TASK_LIST_ORDER, taskListRow, taskTurnCount, type TaskListFilter, type TaskListRow, type TaskListSort, type TaskListState } from './taskList'
import { plainLine } from './taskFigure'
import { splitPlan } from './taskPlan'
import { localStamp } from './taskView'
import { ConvertBanner } from './TaskConvert'
import { TaskStartDialog } from './TaskStart'
import { readOnlyLabel, TaskDiagnostics, TaskDialog, useTasks } from './WorkTasks'

type Mark = 'working' | 'error' | null
/** 표의 열과 폭 (시안 「기록 › 작업」의 표) */
// 폭의 합(760px)은 맥북 화면에서 왼쪽 목록과 정보 칸을 함께 연 본문에 들어간다 (12/29)
const COLUMNS: { id: TaskListSort; label: string; width: string }[] = [
  { id: 'title', label: t('작업', 'Task'), width: '230px' }, { id: 'state', label: t('상태', 'Status'), width: '190px' },
  { id: 'topic', label: t('주제', 'Topic'), width: '120px' }, { id: 'agent', label: t('맡은 에이전트', 'Agent'), width: '120px' }, { id: 'mtime', label: t('고친 때', 'Edited'), width: '100px' },
]
const isSort = (id: string): id is TaskListSort => COLUMNS.some((c) => c.id === id)
const editedAt = (task: Task) => { const [date = '', time = ''] = localStamp(task.mtime).split(' '); return journalWhen(date, time) }

/** 상태 글 앞의 점 하나. 내 차례인 상태는 이 점이 이미 주황이라 제목 앞에 차례 점을 또 두지 않는다 (12/22). 확인만은 옅은 고리 */
const TaskDot = ({ row }: { row: TaskListRow }) => row.turn === 'confirm'
  ? <CardTurn pale tip={t('확인만: 승인 한 번이면 끝납니다', 'Confirm only: one approval finishes it')} />
  : <StatusDot s={row.dot} name={TASK_LIST_LABEL[row.state]} />

/** 형식 태그: 앱이 풀지 못하는 파일은 「읽기 전용」, 형식 2가 아닌 작업은 「옛 형식」 */
function FormatTag({ task: tk }: { task: Task }) {
  if (tk.readOnly) return <Tag caution data-ui="작업 상태" title={tk.file}>{readOnlyLabel()}</Tag>
  return tk.v2 ? null : <Tag line data-ui="옛 형식">{t('옛 형식', 'Old format')}</Tag>
}

/** 차례와 따로 보이는 작은 표시: 담당 대화가 일하는 중 · 오류, 주의가 붙은 주장 수 */
function SideTags({ row, mark }: { row: TaskListRow; mark: Mark }) {
  return <>
    {mark === 'working' && <Tag line data-ui="일하는 중"><StatusDot s="in-progress" />{t('일하는 중', 'Working')}</Tag>}
    {mark === 'error' && <Tag line data-ui="대화 오류">{t('대화 오류', 'Conversation error')}</Tag>}
    {row.cautions > 0 && <Tag caution data-ui="작업 주의">{t(`주의 ${row.cautions}`, `${row.cautions} ${row.cautions === 1 ? 'caution' : 'cautions'}`)}</Tag>}
  </>
}

/** 가로 줄의 글 (명세 180): 모두 작업 파일에 적힌 것이다. 없는 칸은 줄을 만들지 않고, 결과만 「아직 없음」을 말한다 */
function rowTexts(tk: Task) {
  const s = tk.v2?.sections, next = tk.next.filter((n) => !n.dropped && !n.started)
  return {
    goal: tk.readOnly ? tk.file : plainLine(s ? splitPlan(s.plan).ask : tk.task || tk.body),
    now: tk.checkpoint, result: plainLine(s ? s.summary : tk.conclusion ?? ''), next: next[0]?.task, more: next.length - 1,
  }
}

/** 작업의 가로 줄 (12/30 사용자: 그림을 앞세운 세로 카드 대신 글이 먼저인 가로 줄). 왼쪽은 잘 바뀌지 않는 이름 · 목표 · 주제, 오른쪽은 상태 · 지금 · 결과 · 다음 */
function TaskRowCard({ row, topic, mark, onOpen }: { row: TaskListRow; topic: string | undefined; mark: Mark; onOpen(): void }) {
  const tk = row.task, x = rowTexts(tk)
  const line = (name: string, text: ReactNode) => <><dt>{name}</dt><dd>{text}</dd></>
  return <Card link className="task-row" data-ui="작업 카드" data-ui-item={tk.id} onClick={onOpen}>
    <div className="task-row-what">
      <h3><TextButton inherit type="button" onClick={(e) => { e.stopPropagation(); onOpen() }}>{tk.title}</TextButton></h3>
      {x.goal && <p>{x.goal}</p>}
      {topic && <Tag label>{topic}</Tag>}
    </div>
    <div className="task-row-now">
      <div className="task-row-state">{!tk.readOnly && <span><TaskDot row={row} /> {row.text}</span>}<SideTags row={row} mark={mark} /><FormatTag task={tk} /><span className="kcard-when">{editedAt(tk)}</span></div>
      {!tk.readOnly && <dl>
        {x.now && line(t('지금', 'Now'), x.now)}
        {line(t('결과', 'Result'), x.result || <span className="muted">{t('아직 없음', 'None yet')}</span>)}
        {x.next && line(t('다음', 'Next'), <>{x.next}{x.more > 0 && <span className="muted"> +{x.more}</span>}</>)}
      </dl>}
    </div>
  </Card>
}

/**
 * 작업 목록 (명세 108 C3): 왼쪽 목차의 「작업」이 연다. 작업 파일(workbench/tasks)을 가로 줄이나 표로 보이고, 누르면 작업 문서가 열린다.
 * 열린 작업은 내 차례부터(taskList.ts), 끝남 · 닫음은 그 아래 접기 줄 하나, 앱이 풀지 못하는 파일은 맨 아래에 펼쳐 둔다. 판정은 여기서 하지 않고 작업 문서에서 한다.
 */
export function TaskListPage({ rid, topics, onSaved }: { rid: string; topics: Topic[]; onSaved(message: string, action?: FlashAction): void }) {
  const { tasks, diagnostics, loaded, error, reload, format2 } = useTasks(rid)
  const chats = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) }).data?.chats
  const [adding, setAdding] = useState(false)
  return <>
    <TaskListView rid={rid} tasks={tasks} topics={topics} chats={chats} loaded={loaded} onAdd={() => setAdding(true)}
      head={<>
        {error && <Banner danger>{t(`작업 파일(workbench/tasks)을 읽지 못했습니다: ${error}`, `Task files (workbench/tasks) could not be read: ${error}`)} <TextButton onClick={() => void reload()}>{t('다시 읽기', 'Reload')}</TextButton></Banner>}
        {format2 && <ConvertBanner rid={rid} tasks={tasks} />}
        {/* 읽기 전용으로 보이는 파일의 오류는 그 작업 문서에 있으니 띠에서 뺀다 (명세 105) */}
        <TaskDiagnostics diagnostics={diagnostics.filter((d) => !tasks.some((x) => x.readOnly && x.file === d.file))} />
      </>} />
    {/* 형식 2를 켠 저장소는 만들면서 새 대화에 맡긴다 (명세 108 C5). 켜지 않은 저장소는 작업 파일만 만드는 옛 창 그대로 */}
    {adding && format2 && <TaskStartDialog rid={rid} onClose={() => setAdding(false)} />}
    {adding && !format2 && <TaskDialog rid={rid} topics={topics} draft={{}} onClose={() => setAdding(false)} onSaved={onSaved} reload={reload} />}
  </>
}

// 작업을 열었다 돌아와도 보던 보기 · 거르기 · 정렬 · 접기가 그대로다 (작업물 화면과 같은 부품. 앱을 다시 열면 처음부터)
const useView = keptState<ListView>('cards')
const useFilter = keptState<TaskListFilter>('all')
const useCardSort = keptState<'state' | 'mtime'>('state')
const useTableSort = keptState<TableSort & { col: TaskListSort }>({ col: 'state', dir: 1 })
const useFoldOpen = keptState<boolean>(false)

export function TaskListView({ rid, tasks, topics, chats, loaded, head, onAdd, first = {} }: {
  rid: string; tasks: Task[]; topics: Topic[]; chats?: readonly Pick<ChatRow, 'id' | 'state'>[]; loaded: boolean; head?: React.ReactNode; onAdd(): void
  /** 처음 보기와 거르기 (시험용) */
  first?: { view?: ListView; filter?: TaskListFilter }
}) {
  const [keptView, setView] = useView(rid), view = first.view ?? keptView
  const [keptFilter, setFilter] = useFilter(rid), filter = first.filter ?? peekTaskFilter() ?? keptFilter
  const scroll = useKeptScroll(`tasks:${rid}`, loaded)
  useEffect(() => {
    const apply = () => { const f = peekTaskFilter(); if (f) setFilter(() => f); clearTaskFilter() }
    apply()
    window.addEventListener(TASK_FILTER_EVENT, apply)
    return () => window.removeEventListener(TASK_FILTER_EVENT, apply)
  }, [rid]) // eslint-disable-line react-hooks/exhaustive-deps -- setFilter는 rid마다 하나다
  const [cardSort, setCardSort] = useCardSort(rid)
  const [tableSort, setTableSort] = useTableSort(rid)
  const [foldOpen, setFoldOpen] = useFoldOpen(rid)
  const rows = tasks.map(taskListRow)
  const turns = taskTurnCount(rows)
  const topicName = (id: string) => topics.find((x) => x.id === id)?.title ?? id
  const count = (f: TaskListFilter) => rows.filter((r) => matchTask(r, f)).length
  const usedTopics = [...new Set(tasks.flatMap((x) => x.topic ?? []))].sort((a, b) => topicName(a).localeCompare(topicName(b)))
  const shown = rows.filter((r) => matchTask(r, filter))
  const { open, closed, broken } = view === 'cards' ? sortTaskList(shown, cardSort, cardSort === 'mtime' ? -1 : 1) : sortTaskList(shown, tableSort.col, tableSort.dir, topicName)
  // 「끝남」이나 「닫음」만 골랐으면 접기 줄만 남으므로 펼쳐 보인다
  const closedOpen = foldOpen || filter === 'done' || filter === 'closed'
  const openTask = (r: TaskListRow) => go({ page: 'task', rid, task: r.task.id })
  const markOf = (r: TaskListRow): Mark => {
    const chat = r.task.v2?.chat ? chats?.find((c) => c.id === r.task.v2?.chat) : undefined
    return liveChat(chat) ? 'working' : chat?.state === 'error' ? 'error' : null
  }
  const add = (card: boolean) => <AddRow card={card} ui="작업 추가" label={t('작업 추가', 'Add task')} title={t('제목 · 작업 내용 · 완료 조건을 적어 작업 파일을 만듭니다', 'Write a title, the work and its done condition to create a task file')} onClick={onAdd} />
  const cards = (list: TaskListRow[], withAdd = false) => (withAdd || list.length > 0) && <div className="task-list-cards">
    {withAdd && add(false)}
    {list.map((r) => <TaskRowCard key={r.task.id} row={r} topic={r.task.topic && topicName(r.task.topic)} mark={markOf(r)} onOpen={() => openTask(r)} />)}
  </div>
  const cell = (id: TaskListSort, r: TaskListRow) => id === 'title' ? r.task.title : id === 'state' ? r.text : id === 'topic' ? r.task.topic ? topicName(r.task.topic) : '—' : id === 'agent' ? r.task.agent || '—' : editedAt(r.task)
  const columns: ListColumn<TaskListRow>[] = COLUMNS.map((c) => ({
    id: c.id, label: c.label, width: c.width, grow: c.id === 'title', value: (r) => cell(c.id, r),
    ...(c.id === 'title' && { cell: (r: TaskListRow) => <span className="task-list-cell"><span className="lt-label">{r.task.title}</span><FormatTag task={r.task} /></span> }),
    ...(c.id === 'state' && { cell: (r: TaskListRow) => <span className="task-list-cell"><TaskDot row={r} /><span className="lt-label">{r.text}</span><SideTags row={r} mark={markOf(r)} /></span> }),
    ...(c.id === 'agent' && { cell: (r: TaskListRow) => r.task.agent ? <AgentTag by={r.task.agent} /> : '—' }),
  }))
  const table = (list: TaskListRow[], more?: 'closed' | 'broken') => (!more || list.length > 0) && <ListTable rows={list} cols={columns} rowKey={(r) => r.task.id} className={more && 'task-list-more'}
    label={more === 'closed' ? TASK_CLOSED_LABEL : more === 'broken' ? TASK_LIST_LABEL.broken : t('작업 목록', 'Task list')}
    sort={tableSort} onSort={(col) => { if (isSort(col)) setTableSort((s) => ({ col, dir: s.col === col ? s.dir === 1 ? -1 : 1 : col === 'mtime' ? -1 : 1 })) }}
    onRow={openTask} rowUi="작업 줄" rowItem={(r) => r.task.id} headUi="작업 표 머리" add={more ? undefined : add(false)} />
  const option = (f: TaskListFilter, label: string) => { const n = count(f); return (n > 0 || f === filter) && <option key={f} value={f}>{`${label} ${n}`}</option> }
  return (
    <div className="ws-doc" data-ui="작업 목록">
      <section className="pane task-list">
        <PageHead ui="작업 목록 머리" view={view} onView={(v) => setView(() => v)} title={<span className="task-list-head">
          <span className="records-count" data-ui="작업 수">{t(`작업 ${tasks.length}`, `Tasks ${tasks.length}`)}{turns > 0 && <> · <b className="turn">{t(`내 차례 ${turns}`, `Your turn ${turns}`)}</b></>}</span>
          <HeadPick label={t('보기', 'Show')} ui="작업 보기" value={filter} onChange={(e) => { const v = e.target.value; if (isTaskFilter(v)) setFilter(() => v) }}>
            <option value="all">{t('모두', 'All')}</option>
            {option('turn', t('내 차례', 'Your turn'))}
            {TASK_LIST_ORDER.map((s: TaskListState) => option(s, TASK_LIST_LABEL[s]))}
            {usedTopics.length > 0 && <optgroup label={t('주제', 'Topics')}>{usedTopics.map((id) => option(`topic:${id}`, topicName(id)))}</optgroup>}
          </HeadPick>
        </span>}>
          {view === 'cards' ? <HeadPick label={t('정렬', 'Sort')} ui="카드 정렬" value={cardSort} onChange={(e) => { const v = e.target.value; setCardSort(() => (v === 'mtime' ? 'mtime' : 'state')) }}>
            <option value="state">{t('상태 차례', 'By status')}</option>
            <option value="mtime">{t('고친 때', 'Last edited')}</option>
          </HeadPick> : <span className="head-pick">{t('머리를 눌러 정렬', 'Click a header to sort')}</span>}
        </PageHead>
        <div className="scroll task-list-scroll" data-ui="작업 목록 본문" ref={scroll.ref} onScroll={scroll.onScroll}>
          {head}
          {view === 'cards' ? cards(open, true) : table(open)}
          {!loaded && !tasks.length && <Empty className="records-empty">{t('불러오는 중…', 'Loading…')}</Empty>}
          {loaded && filter !== 'all' && !shown.length && <Empty className="records-empty">{t('고른 상태의 작업이 없습니다.', 'No tasks with the chosen status.')}</Empty>}
          {closed.length > 0 && <details className="record-done-fold task-list-fold" data-ui="끝난 작업" open={closedOpen} onToggle={(e) => { const { open } = e.currentTarget; if (open !== closedOpen) setFoldOpen(() => open) }}>
            <summary>{TASK_CLOSED_LABEL} <span className="n">{closed.length}</span></summary>
            {closedOpen && (view === 'cards' ? cards(closed) : table(closed, 'closed'))}
          </details>}
          {view === 'cards' ? cards(broken) : table(broken, 'broken')}
        </div>
      </section>
    </div>
  )
}
