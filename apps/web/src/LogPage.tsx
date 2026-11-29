import { awaitsUserReview, type JournalEntry } from '@rw/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type CommentEntry, type NoteRow, type ProjectInfo, type RecordFile, type ResearchApi, type ResearchSummary, type Topic } from './api'
import type { NoteOf } from './journalTargets'
import type { FlashAction } from './flash'
import { MemoList } from './memo'
import { reviewStatusLabel } from './reviewStatus'
import { revealComment } from './Comments'
import { recordWrites } from './useRecordActions'
import { RecordList } from './RecordList'
import { isUserTurnRecord, recordRoute } from './recordsPanelHelpers'
import { go } from './router'
import { usePluginTurns } from './plugins'
import { openTaskId, splitJudge, taskRowKey } from './taskView'
import { TurnCounts, TurnGroupHead } from './TurnGroup'
import { turnParts } from './turnCounts'
import { ConfirmTaskList } from './TurnConfirmTasks'
import { agentTurnRecords, isRecordFilter, openTodoRecords, parseWorkFilter, clearTodoFocus, peekTodoFocus, RECORD_VIEWS, SECTION_FILTERS, TODO_FOCUS_EVENT, todoKey, RECORD_PLACE_EVENT, peekRecordPlace, clearRecordPlace, hasRecordPlace, userTurnRecords, WORK_FILTER_EVENT, WORK_FILTER_KEY, WORK_FILTER_LABEL, workRecordGroups, recordPlaces, PLACE_KINDS, PLACE_KIND_LABEL, type FlatRecord, type RecordPlace, type WorkRecordGroup, type RecordFilter, type RecordView, type WorkFilter } from './workRecords'
import { EditReviewRow, FlowDecisionRow, TurnRecordRow } from './RecordTurns'
import { JournalRecordRow, WorkComposer } from './WorkRecordViews'
import { useAgentEdits, useJournal, useProjectInfo, useRecords } from './projectQueries'
import { JudgeList, TaskDialog, TaskList, TaskWeek, useTasks, type TaskDraft } from './WorkTasks'
import { t } from './i18n'
import { PendingRecords } from './RecordsPublish'

/** 메모·할 일 고치기·지우기 (10/4 피드백) */
function useJournalEdit(rapi: ResearchApi, reload: () => Promise<unknown>, onSaved: (m: string) => void) {
  return {
    onEdit: async (e: JournalEntry, text: string) => { await rapi.editJournal(e, text).catch((err: Error) => { onSaved(err.message); throw err }); await reload(); onSaved(t('고쳤습니다', 'Edited')) },
    onDelete: (e: JournalEntry) => { rapi.deleteJournal(e).then(reload).then(() => onSaved(t('지웠습니다', 'Deleted'))).catch((err: Error) => onSaved(err.message)) },
  }
}

const NO_FILES: RecordFile[] = []

/** 기록 대상 id → 노트 (옛 블록 노트 id는 같은 이름의 노트 폴더) */
export function useNoteOf(notes: NoteRow[]): NoteOf {
  const byId = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes])
  return (id: string) => byId.get(id)
}

/**
 * 기록 화면 (10/21 사용자 결정 "작업 탭을 기록 안으로", 시안 10/21 17:48 · 달력 안 B):
 * 위 고르기로 내 차례 · 에이전트 차례 · 모두를 본다. 원본은 그대로다(기록 = workbench/comments, 맡긴 일 = workbench/tasks, 일지 = workbench/log).
 * - 내 차례: 한 주 달력, 그 아래 한 줄씩 판단(맡긴 일 결과) → 에이전트가 물은 질문 · 지시 → 검토 대기 문서 → 수정 검토 → 할 일. 누르면 그 줄만 펼친다.
 * - 에이전트 차례: 진행 · 멈춤인 맡긴 일, 내가 쓴 질문 · 지시가 대기.
 * - 모두: 종류(메모 · 할 일 · 질문 · 지시 · 맡긴 일)로 거르고 적는다. 끝낸 것과 작업 일지는 맨 아래에 접어 둔다.
 * 옛 작업 탭 주소(#/…/todo, #/…/log)도 이 화면을 연다.
 */
export function WorkPage({ rid, rapi, summary, notes, topics, onSaved, focus, firstPartOf, onOpenPdf, version = 0 }: {
  rid: string; rapi: ResearchApi; summary: ResearchSummary; notes: NoteRow[]; topics: Topic[]; onSaved(message: string, action?: FlashAction): void
  /** log: 옛 작업 일지 주소. 모두를 열고 작업 일지를 펼쳐 그 자리로 내려간다 */
  focus?: 'log'
  firstPartOf(target: string): string | undefined; onOpenPdf(file: RecordFile): boolean
  /** 파일 알림마다 오른다: 안 올린 기록 줄이 다시 읽는다 */
  version?: number
}) {
  const { entries, loaded: journalLoaded, error: journalError, reload, toggle } = useJournal(rapi)
  const edit = useJournalEdit(rapi, reload, onSaved)
  const noteOf = useNoteOf(notes)
  // 할 일의 정본은 기록 파일이다 (2026-10-16). 일지에는 끝낸 일 · 상태 · 메모 (예전 일지의 끝낸 할 일 포함)
  const past = entries.filter((e) => !(e.kind === 'todo' && !e.done))
  // 처음 열면 내 차례 (오른쪽 사이드바 "기록 탭에서 보기"와 첫 화면 할 일은 모두로 연다)
  const [view, setView] = useState<RecordView>(() => focus === 'log' || peekTodoFocus() || hasRecordPlace() ? 'all' : 'mine')
  const [filter, setFilter] = useState<WorkFilter>(() => {
    try { return parseWorkFilter(localStorage.getItem(WORK_FILTER_KEY.records), 'records') } catch { return '메모' }
  })
  const chooseFilter = (next: WorkFilter) => {
    setFilter(next)
    try { localStorage.setItem(WORK_FILTER_KEY.records, next) } catch { /* 저장할 수 없어도 거르기는 쓴다. */ }
  }
  // 오른쪽 사이드바 기록의 "기록 탭에서 보기"가 고른 필터
  useEffect(() => {
    const take = (e: Event) => { setView('all'); setFilter(parseWorkFilter((e as CustomEvent<string>).detail, 'records')) }
    window.addEventListener(WORK_FILTER_EVENT, take)
    return () => window.removeEventListener(WORK_FILTER_EVENT, take)
  }, [])
  // 첫 화면 작업 패널에서 누른 할 일: 모두 › 할 일로 바꾸고 그 항목으로 스크롤해 잠깐 표시한다.
  const [focusTodo, setFocusTodo] = useState<string | null>(() => peekTodoFocus())
  useEffect(() => {
    const take = () => { const key = peekTodoFocus(); if (key) { setView('all'); setFilter('할 일'); setFocusTodo(key) } }
    window.addEventListener(TODO_FOCUS_EVENT, take)
    return () => window.removeEventListener(TODO_FOCUS_EVENT, take)
  }, [])
  const { tasks, diagnostics, loaded: tasksLoaded, error: tasksError, reload: reloadTasks } = useTasks(rid)
  const [dialog, setDialog] = useState<TaskDraft | null>(null)
  // 흐름의 결정 대기 (11/11): 방향 보고가 계속 · 좁히기 · 종료를 기다리는 흐름. 사이드바 흐름 줄의 수와 같다
  const flowTurns = usePluginTurns(rid).flatMap((x) => x.waiting)
  // 결정 필요 · 확인만 (11/23 시안 turn-split): 종결 조건을 통과한 결과는 승인만 남아 따로 옅게 묶는다
  const judge = splitJudge(tasks)
  const judgeCount = judge.decide.length + flowTurns.length
  const recordsQuery = useRecords(rid)
  const files = recordsQuery.data?.files ?? NO_FILES
  useEffect(() => {
    if (!focusTodo || view !== 'all' || filter !== '할 일') return
    const item = document.querySelector<HTMLElement>(`[data-ui="할 일"] [data-todo-key="${CSS.escape(focusTodo)}"]`)
    if (!item) return
    clearTodoFocus(focusTodo)
    item.scrollIntoView({ block: 'center' })
    item.classList.add('flash')
    const timer = setTimeout(() => { item.classList.remove('flash'); setFocusTodo(null) }, 1600)
    return () => clearTimeout(timer)
  }, [focusTodo, view, filter, files])
  const recordsLoaded = recordsQuery.isFetched && !recordsQuery.isFetching
  const recordsError = recordsQuery.error?.message ?? null
  const groups = workRecordGroups(files, entries, filter === '전체' || filter === '질문' || filter === '지시' || filter === '할 일' ? filter : '메모')
  // 기록이 달린 곳 (10/22 12:09 안 C): 왼쪽에서 고른 곳의 기록만 오른쪽에. null = 전체
  const places = useMemo(() => recordPlaces(groups), [groups])
  const [place, setPlace] = useState<string | null>(() => peekRecordPlace())
  // 오른쪽 사이드바의 「기록 탭에서 보기」가 고른 곳 (이미 열린 기록 탭도 바뀐다)
  useEffect(() => {
    clearRecordPlace()
    const take = () => { setView('all'); setPlace(peekRecordPlace()); clearRecordPlace() }
    window.addEventListener(RECORD_PLACE_EVENT, take)
    return () => window.removeEventListener(RECORD_PLACE_EVENT, take)
  }, [])
  const picked = place && places.some((p) => p.target === place) ? place : null
  const shownGroups = picked ? groups.filter((g) => g.target === picked) : groups
  // 답하기 주 버튼은 목록 맨 위 내 차례 카드 하나만 (11/29 사용자 결정)
  const leadTurn = shownGroups.flatMap((g) => g.items).find((item) => item.kind === 'record' && isUserTurnRecord(item.entry))
  const openRecord = (file: RecordFile, entry: CommentEntry) => {
    if (!(entry.page && onOpenPdf(file))) {
      const route = recordRoute(rid, file, firstPartOf)
      if (route) go(route)
    }
    if (!entry.lost) revealComment(rid, file.target, entry.id)
  }
  const projectQuery = useProjectInfo(rid)
  const project = projectQuery.data ?? null
  const projectLoaded = projectQuery.isFetched
  const reviews = project?.reviews.filter((r) => awaitsUserReview(r.status)) ?? []
  const edits = useAgentEdits(rid).data
  const editCount = edits ? edits.reviews.length + edits.attempts.length : 0
  const askRecords = userTurnRecords(files)
  const todoRecords = openTodoRecords(files)
  const agentRecords = agentTurnRecords(files)
  const agentTasks = tasks.filter((x) => x.state === 'working' || x.state === 'paused')
  // 탭의 주황 수는 결정할 것만 센다: 레일의 프로젝트 배지 · 사이드바 줄의 합과 같다. 남은 할 일은 내가 적은 일이라 옆에 옅은 수로 따로 (11/26 "수가 서로 다른 곳")
  const turns = turnParts({ ask: askRecords.length, task: judge.decide.length, flow: flowTurns.length, edit: editCount, review: reviews.length })
  const decideCount = turns.total
  const mineCount = decideCount + judge.confirm.length + todoRecords.length
  const agentCount = agentTasks.length + agentRecords.length
  const count = filter === '맡긴 일' ? tasks.length + new Set(diagnostics.map((d) => d.file)).size : groups.reduce((n, group) => n + group.items.length, 0)
  // 내 차례 · 에이전트 차례에서 펼친 줄 하나 (판단 카드와 기록 줄이 함께 쓴다)
  const [openRow, setOpenRow] = useState<string | null>(null)
  const toggleRow = (key: string) => setOpenRow((k) => k === key ? null : key)
  const recordRow = (item: FlatRecord, turn: boolean) => {
    const key = `${item.file.target}/${item.entry.id}`
    return <TurnRecordRow key={key} rid={rid} item={item} turn={turn} open={openRow === key} onToggle={() => toggleRow(key)} onGo={openRecord} />
  }
  const logRef = useRef<HTMLDetailsElement>(null)
  const scrolled = useRef(false)
  useEffect(() => { scrolled.current = false }, [rid, focus])
  // 옛 작업 일지 주소: 화면과 목록을 받은 뒤, 이 이동에서 한 번만 작업 일지를 펼쳐 내려간다.
  useEffect(() => {
    if (focus !== 'log' || !journalLoaded || !projectLoaded || !tasksLoaded || scrolled.current || !logRef.current) return
    logRef.current.open = true
    logRef.current.scrollIntoView({ block: 'start' })
    scrolled.current = true
  }, [rid, focus, journalLoaded, projectLoaded, tasksLoaded, view])
  const loading = !recordsLoaded || !tasksLoaded
  return (
    <div className="ws-doc" data-ui="기록 화면">
      <section className="pane">
        <div className="pane-head" data-ui="머리줄">
          <div className="segmented small" role="group" aria-label={t('기록 보기', 'Records view')} data-ui="기록 차례">
            {RECORD_VIEWS.map((v) => <button key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => { setView(v); setOpenRow(null) }}>
              {v === 'mine' ? t('내 차례', 'Your turn') : v === 'agent' ? t('에이전트 차례', "Agents' turn") : t('모두', 'All')}
              {v === 'mine' && <TurnCounts decide={decideCount} confirm={judge.confirm.length} className="tk-turn" />}
              {v === 'mine' && todoRecords.length > 0 && <span className="tk-cnt" data-ui="남은 할 일 수" title={t(`남은 할 일 ${todoRecords.length}개 (내가 적은 일이라 내 차례 수에 넣지 않습니다)`, `${todoRecords.length} to-do(s) left (your own list, not counted as your turn)`)}>{t(`할 일 ${todoRecords.length}`, `${todoRecords.length} to-do`)}</span>}
              {v === 'agent' && agentCount > 0 && <span className="tk-cnt">{agentCount}</span>}</button>)}
          </div>
          <span className="sp" />
          <button className="btn" data-ui="맡기기" title={t('에이전트에게 일을 맡깁니다: 작업 내용과 종결 조건을 적으면 작업 파일이 생깁니다', 'Delegate work to an agent: write the task and its completion criteria to create a task file')} onClick={() => setDialog({})}>＋ {t('맡기기', 'Delegate')}</button>
        </div>
        <PendingRecords rid={rid} />
        <div className="memo-list work-page">
          {recordsError && <div className="banner danger" role="alert">{recordsError}</div>}
          {/* 일지를 받지 못하면 그 줄만 조용히 빠져 기록이 적어 보였다 (11/21) */}
          {journalError && <div className="banner danger" role="alert">{t(`일지를 읽지 못해 일지의 기록이 빠져 있습니다: ${journalError}`, `The journal could not be read, so its entries are missing: ${journalError}`)}</div>}
          {/* 맡긴 일을 받지 못하면 「판단 0 기다림」처럼 없는 것으로 보였다 (11/27). 「모두 › 맡긴 일」은 목록이 이유를 적는다 */}
          {tasksError && view !== 'all' && <div className="banner danger" role="alert">{t(`맡긴 일을 읽지 못해 맡긴 일이 빠져 있습니다: ${tasksError}`, `Delegated tasks could not be read, so they are missing: ${tasksError}`)}</div>}
          {view === 'mine' && <>
            <TaskWeek rid={rid} tasks={tasks} entries={entries} todos={summary.todos} />
            <div className="tk-list" data-ui="내 차례 목록">
              {judge.confirm.length > 0 && decideCount > 0 && <TurnGroupHead count={decideCount} />}
              {flowTurns.map((p) => <FlowDecisionRow key={p.id} rid={rid} id={p.id} question={p.title} />)}
              <JudgeList rid={rid} tasks={judge.decide} heading loaded={tasksLoaded} onSaved={onSaved} reload={reloadTasks} emptyText={null} openId={openTaskId(openRow)} onToggle={(id) => toggleRow(taskRowKey(id))}
                onEditProposal={(x) => setDialog({ mode: 'proposal', from: x, endCondition: x.proposal?.endCondition.length === 1 ? x.proposal.endCondition[0] : (x.proposal?.endCondition ?? []).map((c, i) => `${i + 1}) ${c}`).join('\n') })} />
              {askRecords.map((item) => recordRow(item, true))}
              {reviews.length > 0 && <Reviews list={reviews} />}
              {editCount > 0 && <EditReviewRow rid={rid} count={editCount} />}
              {todoRecords.map((item) => recordRow(item, false))}
              <ConfirmTaskList rid={rid} tasks={judge.confirm} openId={openTaskId(openRow)} onToggle={(id) => toggleRow(taskRowKey(id))} onSaved={onSaved} reload={reloadTasks}
                onEditProposal={(x) => setDialog({ mode: 'proposal', from: x })} />
              {!mineCount && <p className="empty tk-empty">{loading ? t('불러오는 중…', 'Loading…') : t('지금 내 차례인 것이 없습니다. 맡긴 일의 결과, 흐름의 방향 보고, 에이전트의 질문, 할 일이 생기면 여기에 보입니다.', 'Nothing is waiting for you. Results of delegated tasks, direction reports of flows, agent questions and to-dos show up here.')}</p>}
            </div>
          </>}
          {view === 'agent' && <div className="tk-list" data-ui="에이전트 차례 목록">
            {agentTasks.length > 0 && <TaskList rid={rid} tasks={agentTasks} loaded={tasksLoaded} error={tasksError} diagnostics={diagnostics} />}
            {agentRecords.map((item) => recordRow(item, false))}
            {!agentCount && <p className="empty tk-empty">{loading ? t('불러오는 중…', 'Loading…') : t('에이전트가 맡은 것이 없습니다. 질문 · 지시를 적거나 일을 맡기면 여기에 보입니다.', 'Agents have nothing in hand. Questions, instructions and delegated tasks show up here.')}</p>}
          </div>}
          {view === 'all' && <>
            <div className="work-all-head">
              <div className="segmented small" role="group" aria-label={t('기록 필터', 'Records filter')} data-ui="기록 거르기">
                {SECTION_FILTERS.records.map((f) => <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => chooseFilter(f)}>{WORK_FILTER_LABEL[f]}</button>)}
              </div>
              <span className="crumb muted" title={filter === '할 일' ? t('남은 할 일', 'Open to-dos') : WORK_FILTER_LABEL[filter]}>{t(`${count}개`, String(count))}</span>
            </div>
            {filter === '맡긴 일' ? <TaskList rid={rid} tasks={tasks} diagnostics={diagnostics} loaded={tasksLoaded} error={tasksError} />
            : <>
              {filter === '할 일' && project?.tasks && project.tasks.rows.length > 0 && <>
                <ProjectTasks t={project.tasks} />
                <div className="todo-sec-h" title="workbench/comments/">{t('앱 할 일', 'App to-dos')}</div>
              </>}
              <div className="rp-split">
                {places.length > 0 && <PlaceList places={places} picked={picked} total={count} onPick={setPlace} />}
                <div className="rp-main">
                <div className="work-records" data-ui={filter === '할 일' ? '할 일' : '작업 기록 목록'}>
                  {picked && <PlaceHead rid={rid} group={shownGroups[0]} firstPartOf={firstPartOf} />}
                  {!count && <p className="empty records-empty">{!recordsLoaded || !journalLoaded ? t('불러오는 중…', 'Loading…') : recordsError ? t('기록을 불러오지 못했습니다.', 'Could not load records.') : filter === '할 일' ? t('남은 할 일이 없습니다.', 'No open to-dos.') : filter === '전체' ? t('아직 기록이 없습니다. 노트에서 글을 골라 적거나 오른쪽 사이드바 기록에 적어 보세요.', 'No records yet. Select text in a note, or write in the right sidebar Records.') : t(`아직 ${filter === '질문' ? '질문이' : filter === '지시' ? '지시가' : '메모가'} 없습니다. 노트에서 글을 골라 적거나 아래에 적어 보세요.`, `No ${filter === '질문' ? 'questions' : filter === '지시' ? 'instructions' : 'memos'} yet. Select text in a note to write one, or write below.`)}</p>}
                  {shownGroups.map((group) => <div className="record-group" key={group.target}>
                    {group.items.map((item) => item.kind === 'record'
                      ? <div key={`${item.file.target}/${item.entry.id}`} data-todo-key={todoKey({ target: item.file.target, id: item.entry.id })}><RecordList rid={rid} file={item.file} filter={filter as RecordFilter | '전체'} items={[item.entry]} work onGo={(c) => openRecord(item.file, c)} lead={item === leadTurn ? item.entry.id : null} /></div>
                      : <JournalRecordRow key={`journal/${item.entry.date}/${item.entry.index}`} entry={item.entry} rid={rid} noteOf={noteOf} rapi={rapi} reload={reload} onSaved={onSaved} />)}
                  </div>)}
                </div>
                </div>
              </div>
              {isRecordFilter(filter) && <WorkComposer key={rid} filter={filter} onSave={async (kind, text) => {
                const result = await recordWrites(rid).add('project', { kind, title: summary.research.title, text })
                onSaved(t(`${kind} 저장됨`, `${WORK_FILTER_LABEL[kind]} saved`))
              }} />}
            </>}
            <details ref={logRef} className="work-log" data-ui="기록">
              <summary className="work-h" title={t('끝낸 할 일, 상태 변화, 메모 · workbench/log/ (읽기만 해도 됩니다)', 'Finished to-dos, status changes, memos · workbench/log/')}>{t('작업 일지', 'Work journal')} <span className="muted">{t(`끝낸 것 · 상태 변화 ${past.length}`, `Done · status changes ${past.length}`)}</span></summary>
              <MemoList entries={past} rid={rid} noteOf={noteOf} onToggle={toggle} {...edit}
                empty={t('아직 기록이 없습니다. 할 일을 끝내거나 노트의 상태를 바꾸면 여기에 쌓입니다.', 'No records yet. Finishing a to-do or changing a note status adds one here.')} />
            </details>
          </>}
        </div>
      </section>
      {dialog && <TaskDialog rid={rid} topics={topics} draft={dialog} onClose={() => setDialog(null)} onSaved={onSaved} reload={reloadTasks} />}
    </div>
  )
}

/**
 * 기록이 달린 곳 목록 (10/22 12:09 안 C, 10/28 코멘트 "관련된 페이지 또는 노트로 구분"): 기록이 있는 곳만, 갈래(프로젝트 · 주제 · 노트 · 원고 · 그 밖)로 묶고
 * 최근에 기록이 생긴 곳이 위로. 수는 지금 종류 필터의 기록 수, 주황 점은 내 차례. 위 찾기 칸으로 이름을 찾는다. 좁은 폭에서는 고르기 메뉴 하나
 */
function PlaceList({ places, picked, total, onPick }: { places: RecordPlace[]; picked: string | null; total: number; onPick(target: string | null): void }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = q ? places.filter((p) => p.title.toLowerCase().includes(q)) : places
  const row = (p: RecordPlace) => (
    <button key={p.target} className={`rp-row${picked === p.target ? ' on' : ''}`} aria-current={picked === p.target ? 'true' : undefined} title={p.title} onClick={() => onPick(p.target)}>
      {p.turn > 0 ? <span className="turn-dot" role="img" aria-label={t(`내 차례 ${p.turn}`, `${p.turn} for you`)} title={t(`내 차례 ${p.turn}`, `${p.turn} for you`)} /> : <span className="rp-dot" aria-hidden />}<span className="label">{p.title}</span><span className="n">{p.count}</span>
    </button>
  )
  return (
    <>
      <nav className="rp-list" data-ui="기록이 달린 곳" aria-label={t('기록이 달린 곳', 'Where records are attached')}>
        <input className="rp-find" type="search" value={query} placeholder={t('이름 찾기', 'Find a name')} aria-label={t('기록이 달린 곳 찾기', 'Find a place')} onChange={(e) => setQuery(e.target.value)} />
        <button className={`rp-row${picked === null ? ' on' : ''}`} aria-current={picked === null ? 'true' : undefined} onClick={() => onPick(null)}><span className="rp-dot" aria-hidden /><span className="label">{t('전체', 'All')}</span><span className="n">{total}</span></button>
        {PLACE_KINDS.map((k) => {
          const list = shown.filter((p) => p.kind === k)
          return list.length ? <div key={k} className="rp-kind"><div className="rp-kind-h">{PLACE_KIND_LABEL[k]}</div>{list.map(row)}</div> : null
        })}
        {q && !shown.length && <p className="muted rp-none">{t('맞는 곳이 없습니다', 'No match')}</p>}
      </nav>
      <select className="rp-select" data-ui="기록이 달린 곳 고르기" aria-label={t('기록이 달린 곳', 'Where records are attached')} value={picked ?? ''} onChange={(e) => onPick(e.target.value || null)}>
        <option value="">{t(`전체 (${total})`, `All (${total})`)}</option>
        {PLACE_KINDS.map((k) => {
          const list = places.filter((p) => p.kind === k)
          return list.length ? <optgroup key={k} label={PLACE_KIND_LABEL[k]}>{list.map((p) => <option key={p.target} value={p.target}>{`${p.title} (${p.count})`}</option>)}</optgroup> : null
        })}
      </select>
    </>
  )
}

/** 고른 곳의 머리: 이름 · 기록 수 · 그곳으로 가기 */
function PlaceHead({ rid, group, firstPartOf }: { rid: string; group: WorkRecordGroup | undefined; firstPartOf(target: string): string | undefined }) {
  if (!group) return null
  const file = group.items.find((x) => x.kind === 'record')
  const route = file?.kind === 'record' ? recordRoute(rid, file.file, firstPartOf) : null
  return (
    <div className="rp-head" data-ui="고른 곳 머리">
      <b>{group.title}</b><span className="muted">{t(`기록 ${group.items.length}`, `${group.items.length} record(s)`)}</span>
      <span className="sp" />
      {route && <button className="btn sm" onClick={() => go(route)}>{t('열기', 'Open')}</button>}
    </div>
  )
}

const unlink = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`/g, '')

/** 프로젝트 자체 작업 목록 (research.yaml sources.tasks). 정본은 그 파일 — 여기서는 읽기만 */
function ProjectTasks({ t: tasks }: { t: NonNullable<ProjectInfo['tasks']> }) {
  const keep = tasks.columns.map((c, i) => [c, i] as const).filter(([c]) => !/파일|file/i.test(c))
  return (
    <section className="todo-sec" data-ui="프로젝트 작업 목록">
      <div className="todo-sec-h">{t('프로젝트 작업 목록', 'Project task list')} <span className="muted">{tasks.file} {t('— 정본, 읽기만', '(source of truth, read only)')}</span></div>
      <table className="task-table">
        <thead><tr>{keep.map(([c]) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{tasks.rows.map((r, j) => <tr key={j}>{keep.map(([column, i]) => {
          const text = unlink(r[i] ?? '')
          const label = /^(상태|status)$/i.test(column.trim()) ? reviewStatusLabel(text) : text
          return <td key={i} title={label}>{label}</td>
        })}</tr>)}</tbody>
      </table>
    </section>
  )
}

/** 사용자 차례인 검토 문서 (research.yaml sources.reviews, status in-review) */
function Reviews({ list }: { list: ProjectInfo['reviews'] }) {
  const by = new Map<string, ProjectInfo['reviews']>()
  for (const r of list) by.set(r.status, [...(by.get(r.status) ?? []), r])
  return (
    <section className="todo-sec" data-ui="검토 대기 문서">
      <div className="todo-sec-h">{t('검토 대기 문서', 'Documents awaiting review')} <span className="rail-count">{list.length}</span> <span className="muted">{t('물리·수학 검토는 사용자만', 'Only the user does physics and math review')}</span></div>
      {[...by].map(([st, docs]) => (
        <details key={st} className="review-group">
          <summary><b>{reviewStatusLabel(st)}</b> {docs.length}</summary>
          <ul>{docs.map((d) => <li key={d.file}>{d.title} <span className="muted mono">{d.file}</span></li>)}</ul>
        </details>
      ))}
    </section>
  )
}
