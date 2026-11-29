import { awaitsUserReview, type JournalEntry } from '@rw/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type CommentEntry, type NoteRow, type ProjectInfo, type RecordFile, type ResearchApi, type ResearchSummary, type Task, type Topic } from './api'
import type { NoteOf } from './journalTargets'
import type { FlashAction } from './flash'
import { MemoList } from './memo'
import { reviewStatusLabel } from './reviewStatus'
import { revealComment } from './Comments'
import { recordRoute, SIDE_KINDS } from './recordsPanelHelpers'
import { isRecordPlace, RecordBoard, stampOf, TASK_KIND, useBoardState, type BoardExtra, type BoardKind } from './RecordBoard'
import { RecordComposer } from './RecordsPanel'
import { go } from './router'
import { agentName, splitJudge, TASK_DOT, TASK_STATE_LABEL, taskLine } from './taskView'
import { ConfirmTaskList } from './TurnConfirmTasks'
import { clearRecordPlace, clearTodoFocus, filterKinds, peekRecordPlace, peekTodoFocus, RECORD_PLACE_EVENT, TODO_FOCUS_EVENT, WORK_FILTER_EVENT, WORK_FILTER_KEY } from './workRecords'
import { useJournal, useProjectInfo, useRecords } from './projectQueries'
import { TaskCard, TaskDialog, TaskWeek, useTasks, type TaskDraft } from './WorkTasks'
import { kindLabel } from './recordLabels'
import { StatusDot } from './StatusDot'
import { Icon } from './icons'
import { monthDay } from './format'
import { t } from './i18n'
import { PendingRecords } from './RecordsPublish'
import { RecordArchive, useArchivedReveal } from './RecordArchive'

/** 메모·할 일 고치기·지우기 (10/4 피드백) */
function useJournalEdit(rapi: ResearchApi, reload: () => Promise<unknown>, onSaved: (m: string) => void) {
  return {
    onEdit: async (e: JournalEntry, text: string) => { await rapi.editJournal(e, text).catch((err: Error) => { onSaved(err.message); throw err }); await reload(); onSaved(t('고쳤습니다', 'Edited')) },
    onDelete: (e: JournalEntry) => { rapi.deleteJournal(e).then(reload).then(() => onSaved(t('지웠습니다', 'Deleted'))).catch((err: Error) => onSaved(err.message)) },
  }
}

const NO_FILES: RecordFile[] = []
/** 기록 화면 필터의 종류: 오른쪽 기록 칸의 셋과 맡긴 일 (11/29 결정 「기록 화면도 목록 하나로」) */
const WIDE_KINDS: readonly BoardKind[] = [...SIDE_KINDS, TASK_KIND]
const readKinds = () => { try { return filterKinds(localStorage.getItem(WORK_FILTER_KEY.records), WIDE_KINDS) } catch { return [...WIDE_KINDS] } }
const forgetKinds = () => { try { localStorage.removeItem(WORK_FILTER_KEY.records) } catch { /* 저장소를 쓸 수 없으면 남은 값도 없다. */ } }

/** 기록 대상 id → 노트 (옛 블록 노트 id는 같은 이름의 노트 폴더) */
export function useNoteOf(notes: NoteRow[]): NoteOf {
  const byId = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes])
  return (id: string) => byId.get(id)
}

/**
 * 기록 화면 (11/29 사용자 결정 「기록 화면도 오른쪽 기록 칸과 같은 목록 하나로」, 안 B): 오른쪽 사이드바 기록 칸(RecordBoard)과 같은 모양을 넓게 쓴다.
 * 위 한 줄은 왼쪽 수(「8개 · 내 차례 2」), 오른쪽 필터(종류 · 곳 · 완료한 것도 보기) · 정렬 · 선택 · ＋ 맡기기. 목록은 하나: 내가 답할 것(검토 대기 문서,
 * 판단할 맡긴 일, 에이전트가 물은 기록, 확인만인 맡긴 일) → 고정 → 나머지(진행 · 멈춤인 맡긴 일도 시간 순으로) → 접힌 완료.
 * 10/21 「작업 탭을 기록 안으로」의 내 차례 · 에이전트 차례 · 모두 고르기와 10/31 「기록 종류는 버튼 줄」, 10/22 왼쪽 곳 목록을 바꿨다.
 * 흐름 결정과 수정 검토는 왼쪽 사이드바의 자기 줄(수와 함께)에서 연다. 한 주 달력은 맨 아래 작업 일지 안에 있다.
 * 원본은 그대로다(기록 = workbench/comments, 맡긴 일 = workbench/tasks, 일지 = workbench/log). 옛 작업 탭 주소(#/…/todo, #/…/log)도 이 화면을 연다.
 */
export function WorkPage({ rid, rapi, summary, notes, topics, onSaved, focus, firstPartOf, onOpenPdf }: {
  rid: string; rapi: ResearchApi; summary: ResearchSummary; notes: NoteRow[]; topics: Topic[]; onSaved(message: string, action?: FlashAction): void
  /** log: 옛 작업 일지 주소. 작업 일지를 펼쳐 그 자리로 내려간다 */
  focus?: 'log'
  firstPartOf(target: string): string | undefined; onOpenPdf(file: RecordFile): boolean
  /** 파일 알림마다 오른다 (예전 안 올린 기록 줄이 다시 읽던 값, 지금은 쓰지 않는다) */
  version?: number
}) {
  const { entries, loaded: journalLoaded, error: journalError, toggle, reload } = useJournal(rapi)
  const edit = useJournalEdit(rapi, reload, onSaved)
  const noteOf = useNoteOf(notes)
  // 할 일의 정본은 기록 파일이다 (2026-10-16). 일지에는 끝낸 일 · 상태 · 메모 (예전 일지의 끝낸 할 일 포함)
  const past = entries.filter((e) => !(e.kind === 'todo' && !e.done))
  // 오른쪽 사이드바의 넓게 보기 · 할 일 목록 › · 첫 화면 할 일이 고른 종류와 곳으로 연다 (한 번만 읽고 지운다)
  const board = useBoardState(() => ({ kinds: readKinds(), place: peekRecordPlace() }))
  const { setKinds, setPlace } = board
  useEffect(() => { forgetKinds(); clearRecordPlace() }, [])
  useEffect(() => {
    const kinds = (e: Event) => { setKinds(new Set(filterKinds((e as CustomEvent<string>).detail, WIDE_KINDS))); forgetKinds() }
    const place = () => { setPlace(peekRecordPlace()); clearRecordPlace() }
    window.addEventListener(WORK_FILTER_EVENT, kinds)
    window.addEventListener(RECORD_PLACE_EVENT, place)
    return () => { window.removeEventListener(WORK_FILTER_EVENT, kinds); window.removeEventListener(RECORD_PLACE_EVENT, place) }
  }, [setKinds, setPlace])
  // 검색에서 고른 보관 기록 (11/29): 「보관」은 종류를 거르지 않을 때만 보이므로 필터를 푼다
  const archivedWant = useArchivedReveal()
  useEffect(() => {
    if (archivedWant && archivedWant.rid === rid) setKinds((current) => current.size === WIDE_KINDS.length ? current : new Set(WIDE_KINDS))
  }, [archivedWant, rid, setKinds])
  const { tasks, diagnostics, loaded: tasksLoaded, error: tasksError, reload: reloadTasks } = useTasks(rid)
  const [dialog, setDialog] = useState<TaskDraft | null>(null)
  // 결정 필요 · 확인만 (11/23 시안 turn-split): 종결 조건을 통과한 결과는 승인만 남아 따로 옅게 묶는다
  const judge = splitJudge(tasks)
  const recordsQuery = useRecords(rid)
  const files = recordsQuery.data?.files ?? NO_FILES
  const recordsLoaded = recordsQuery.isFetched && !recordsQuery.isFetching
  const recordsError = recordsQuery.error?.message ?? null
  // 첫 화면 작업 패널에서 누른 할 일: 그 카드를 골라(테두리) 그 자리로 내려간다
  const [focusTodo, setFocusTodo] = useState<string | null>(() => peekTodoFocus())
  useEffect(() => {
    const take = () => { const key = peekTodoFocus(); if (key) { setKinds(new Set(readKinds())); forgetKinds(); setPlace(null); setFocusTodo(key) } }
    window.addEventListener(TODO_FOCUS_EVENT, take)
    return () => window.removeEventListener(TODO_FOCUS_EVENT, take)
  }, [setKinds, setPlace])
  useEffect(() => {
    if (!focusTodo || !recordsLoaded) return
    const cut = focusTodo.lastIndexOf('/')
    clearTodoFocus(focusTodo)
    setFocusTodo(null)
    revealComment(rid, focusTodo.slice(0, cut), focusTodo.slice(cut + 1))
  }, [focusTodo, recordsLoaded, rid])
  const openRecord = (file: RecordFile, entry?: CommentEntry) => {
    if (!(entry?.page && onOpenPdf(file))) {
      const route = recordRoute(rid, file, firstPartOf)
      if (route) go(route)
    }
    if (entry && !entry.lost) revealComment(rid, file.target, entry.id)
  }
  const projectQuery = useProjectInfo(rid)
  const project = projectQuery.data ?? null
  const projectLoaded = projectQuery.isFetched
  const reviews = project?.reviews.filter((r) => awaitsUserReview(r.status)) ?? []
  // 판단 카드는 한 번에 하나만 펼친다
  const [openTask, setOpenTask] = useState<string | null>(null)
  const toggleTask = (id: string) => setOpenTask((k) => k === id ? null : id)
  const editProposal = (x: Task, endCondition?: string) => setDialog({ mode: 'proposal', from: x, ...(endCondition !== undefined && { endCondition }) })
  const proposalText = (x: Task) => x.proposal?.endCondition.length === 1 ? x.proposal.endCondition[0]! : (x.proposal?.endCondition ?? []).map((c, i) => `${i + 1}) ${c}`).join('\n')
  const extra: BoardExtra = {
    count: tasks.filter((x) => x.state !== 'done' && x.state !== 'stopped').length,
    turns: judge.decide.map((x) => ({ key: `task/${x.id}`, stamp: stampOf(x.created), node: <TaskCard rid={rid} task={x} open={openTask === x.id} onToggle={() => toggleTask(x.id)} onSaved={onSaved} reload={reloadTasks} onEditProposal={(p) => editProposal(p, proposalText(p))} /> })),
    confirm: judge.confirm.length ? { count: judge.confirm.length, node: <ConfirmTaskList rid={rid} tasks={judge.confirm} openId={openTask} onToggle={toggleTask} onSaved={onSaved} reload={reloadTasks} onEditProposal={(p) => editProposal(p)} /> } : null,
    rest: tasks.filter((x) => x.state === 'working' || x.state === 'paused').map((x) => ({ key: `task/${x.id}`, stamp: stampOf(x.created), node: <TaskRow rid={rid} task={x} /> })),
    done: tasks.filter((x) => x.state === 'done' || x.state === 'stopped').map((x) => ({ key: `task/${x.id}`, stamp: stampOf(x.created), node: <TaskLine rid={rid} task={x} /> })),
  }
  // 남길 곳: 필터에서 고른 곳, 아니면 이 프로젝트
  const placeFile = isRecordPlace(files, board.place) ? files.find((f) => f.target === board.place) : undefined
  const target = placeFile ? { target: placeFile.target, title: placeFile.title, source: placeFile.source } : { target: 'project', title: summary.research.title }
  const logRef = useRef<HTMLDetailsElement>(null)
  const scrolled = useRef(false)
  useEffect(() => { scrolled.current = false }, [rid, focus])
  // 옛 작업 일지 주소: 화면과 목록을 받은 뒤, 이 이동에서 한 번만 작업 일지를 펼쳐 내려간다.
  useEffect(() => {
    if (focus !== 'log' || !journalLoaded || !projectLoaded || !tasksLoaded || scrolled.current || !logRef.current) return
    logRef.current.open = true
    logRef.current.scrollIntoView({ block: 'start' })
    scrolled.current = true
  }, [rid, focus, journalLoaded, projectLoaded, tasksLoaded])
  return (
    <div className="ws-doc" data-ui="기록 화면">
      <section className="pane records-panel records-page">
        {/* 안 올린 기록 줄은 위 한 줄 아래에: 저장할 때마다 30초쯤 보였다 사라져도 수 · 필터 줄은 그 자리에 있다 */}
        <RecordBoard rid={rid} state={board} files={files} allKinds={WIDE_KINDS} showSource wide places onOpen={openRecord} listUi="작업 기록 목록"
          between={<PendingRecords rid={rid} />}
          extra={extra} top={reviews.length ? { count: reviews.length, node: <Reviews list={reviews} /> } : null}
          ready={recordsLoaded && !recordsError && tasksLoaded}
          emptyText={t('아직 기록이 없습니다. 노트에서 글을 골라 적거나 아래에 적어 보세요.', 'No records yet. Select text in a note to write one, or write below.')}
          action={<button className="btn sm tip-end records-delegate" data-ui="맡기기" data-tip={t('에이전트에게 일을 맡깁니다: 작업 내용과 종결 조건을 적으면 작업 파일이 생깁니다', 'Delegate work to an agent: write the task and its completion criteria to create a task file')} onClick={() => setDialog({})}>＋ {t('맡기기', 'Delegate')}</button>}
          head={<>
            {recordsError && <div className="banner danger" role="alert">{recordsError}</div>}
            {/* 일지를 받지 못하면 그 줄만 조용히 빠져 기록이 적어 보였다 (11/21) */}
            {journalError && <div className="banner danger" role="alert">{t(`일지를 읽지 못해 일지의 기록이 빠져 있습니다: ${journalError}`, `The journal could not be read, so its entries are missing: ${journalError}`)}</div>}
            {/* 맡긴 일을 받지 못하면 없는 것으로 보였다 (11/27) */}
            {tasksError && <div className="banner danger" role="alert">{t(`맡긴 일을 읽지 못해 맡긴 일이 빠져 있습니다: ${tasksError}`, `Delegated tasks could not be read, so they are missing: ${tasksError}`)}</div>}
            {diagnostics.length > 0 && <div className="banner danger" role="alert" data-ui="작업 파일 오류">
              <div><strong>{t('작업 파일 오류', 'Task file errors')} {diagnostics.length}</strong>
                {diagnostics.map((d, i) => <div key={`${d.file}:${d.line}:${i}`}><code>{d.file}:{d.line}{d.column ? `:${d.column}` : ''}</code> · {d.message}</div>)}
              </div>
            </div>}
          </>}
          footer={(filtered, place) => <>
            {!filtered && <RecordArchive rid={rid} target={place ?? undefined} onChanged={() => undefined} />}
            {(!recordsLoaded || !tasksLoaded) && !files.length && <p className="empty records-empty">{t('불러오는 중…', 'Loading…')}</p>}
            {project?.tasks && project.tasks.rows.length > 0 && <details className="work-log" data-ui="프로젝트 작업 목록 접기">
              <summary className="work-h">{t('프로젝트 작업 목록', 'Project task list')} <span className="muted">{project.tasks.file} {t('— 정본, 읽기만', '(source of truth, read only)')}</span></summary>
              <ProjectTasks t={project.tasks} />
            </details>}
            <details ref={logRef} className="work-log" data-ui="기록">
              <summary className="work-h" title={t('끝낸 할 일, 상태 변화, 메모 · workbench/log/ (읽기만 해도 됩니다)', 'Finished to-dos, status changes, memos · workbench/log/')}>{t('작업 일지', 'Work journal')} <span className="muted">{t(`끝낸 것 · 상태 변화 ${past.length}`, `Done · status changes ${past.length}`)}</span></summary>
              <TaskWeek rid={rid} tasks={tasks} entries={entries} todos={summary.todos} />
              <MemoList entries={past} rid={rid} noteOf={noteOf} onToggle={toggle} {...edit}
                empty={t('아직 기록이 없습니다. 할 일을 끝내거나 노트의 상태를 바꾸면 여기에 쌓입니다.', 'No records yet. Finishing a to-do or changing a note status adds one here.')} />
            </details>
          </>} />
        <RecordComposer key={`${rid}|${target.target}`} rid={rid} target={target} />
      </section>
      {dialog && <TaskDialog rid={rid} topics={topics} draft={dialog} onClose={() => setDialog(null)} onSaved={onSaved} reload={reloadTasks} />}
    </div>
  )
}

/** 진행 · 멈춤인 맡긴 일 한 줄 (에이전트가 하는 중): 상태 점 · 맡긴 일 · 제목 · 지금 한 줄 · 에이전트. 누르면 보고서 */
function TaskRow({ rid, task: x }: { rid: string; task: Task }) {
  return (
    <article className="tk" data-ui="맡긴 일 줄" data-ui-item={x.id}>
      <button className="tk-row" title={`${TASK_STATE_LABEL[x.state]} · ${x.file}`} onClick={() => go({ page: 'task', rid, task: x.id })}>
        <StatusDot s={TASK_DOT[x.state]} name={TASK_STATE_LABEL[x.state]} />
        <span className="tk-title"><span className="tk-kind">{kindLabel(TASK_KIND)}</span>{x.title}</span>
        <span className="tk-meta"><span>{taskLine(x)}</span><span>{agentName(x.agent)}</span></span>
        <span />
      </button>
    </article>
  )
}

/** 끝난 맡긴 일의 한 줄 카드 (접힌 완료 안): 기호 · 제목 · 날짜. 누르면 보고서 */
function TaskLine({ rid, task: x }: { rid: string; task: Task }) {
  return <button type="button" className="record-line" data-ui="한 줄 맡긴 일" data-ui-item={x.id} data-tip={`${TASK_STATE_LABEL[x.state]} · ${t('보고서 열기', 'Open report')}`} onClick={() => go({ page: 'task', rid, task: x.id })}>
    <span className="record-marker" aria-hidden>{Icon.task}</span>
    <span className="record-line-text">{x.title}</span>
    <span className="record-line-when">{monthDay(x.created.slice(0, 10))}</span>
  </button>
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
