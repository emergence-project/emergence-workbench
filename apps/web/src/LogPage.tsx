import { awaitsUserReview } from '@rw/core'
import { useEffect, useState } from 'react'
import { type CommentEntry, type ProjectInfo, type RecordFile, type ResearchSummary } from './api'
import { reviewStatusLabel } from './reviewStatus'
import { revealComment } from './Comments'
import { isDoneRecord, recordRoute, SIDE_KINDS, type SideKind } from './recordsPanelHelpers'
import { isRecordPlace, pickKey, RecordBoard, INSTRUCTION_KIND, useBoardState, type BoardKind, type RecordView } from './RecordBoard'
import { RecordComposer } from './RecordsPanel'
import { requestRecordComposer } from './RecordContext'
import { go } from './router'
import { clearRecordPlace, clearTodoFocus, peekRecordPlace, peekTodoFocus, readRecordFilter, RECORD_PLACE_EVENT, TODO_FOCUS_EVENT, WORK_FILTER_EVENT, WORK_FILTER_KEY } from './workRecords'
import { useProjectInfo, useRecords } from './projectQueries'
import { t } from './i18n'
import { store } from './store'
import { PendingRecords } from './RecordsPublish'
import { RecordArchive, useArchivedReveal } from './RecordArchive'
import { Empty } from './parts/Empty'
import { TextButton } from './parts/Button'
import { Banner } from './parts/Banner'

const NO_FILES: RecordFile[] = []
/** 메모 화면의 종류: 오른쪽 기록 칸의 셋과 옛 기록 종류 지시 */
const WIDE_KINDS: readonly BoardKind[] = [...SIDE_KINDS, INSTRUCTION_KIND]
/** 다른 화면이 골라서 여는 종류 하나 → 「보기」 값. 전체 · 모르는 값은 모두 */
const viewOf = (kind: string | null): RecordView => { const found = WIDE_KINDS.find((k) => k === kind); return found ? `kind:${found}` : 'all' }
const placeView = (): RecordView | null => { const place = peekRecordPlace(); return place ? `place:${place}` : null }
const forgetKinds = () => store.remove(WORK_FILTER_KEY.records)

/**
 * 메모 · 할 일 · 질문 화면 (명세 108 C4): 왼쪽 목차 「기록」의 하위 줄이 연다. 질문 · 할 일 · 메모를 세 칸에 나란히 보이고(RecordBoard wide, RecordColumns), 누르면 오른쪽 기록 칸과 같은 기록 카드로 펼친다.
 * 작업(workbench/tasks)은 하위 줄 「작업」의 목록(TaskListPage)에 있다. 작업 일지 영역은 화면에서 뺐고 파일(workbench/log)과 서버 길은 그대로다.
 * 옛 주소(#/…/todo, #/…/log)도 이 화면을 연다.
 */
export function WorkPage({ rid, summary, firstPartOf, onOpenPdf }: {
  rid: string; summary: ResearchSummary
  firstPartOf(target: string): string | undefined; onOpenPdf(file: RecordFile): boolean
}) {
  // 오른쪽 사이드바의 넓게 보기 · 할 일 목록 › · 첫 화면 할 일이 고른 곳이나 종류로 연다 (한 번만 읽고 지운다)
  const board = useBoardState(() => placeView() ?? viewOf(readRecordFilter()))
  const { setView, setDoneOpen, setUnfolded } = board
  const [aim, setAim] = useState<string | null>(null)
  useEffect(() => { forgetKinds(); clearRecordPlace() }, [])
  useEffect(() => {
    const kinds = (e: Event) => { setView(viewOf((e as CustomEvent<string>).detail)); forgetKinds() }
    const place = () => { const next = placeView(); if (next) setView(next); clearRecordPlace() }
    window.addEventListener(WORK_FILTER_EVENT, kinds)
    window.addEventListener(RECORD_PLACE_EVENT, place)
    return () => { window.removeEventListener(WORK_FILTER_EVENT, kinds); window.removeEventListener(RECORD_PLACE_EVENT, place) }
  }, [setView])
  // 검색에서 고른 보관 기록 (11/29): 「보관」은 거르지 않을 때만 보이므로 보기를 푼다
  const archivedWant = useArchivedReveal()
  useEffect(() => { if (archivedWant && archivedWant.rid === rid) setView('all') }, [archivedWant, rid, setView])
  const recordsQuery = useRecords(rid)
  const files = recordsQuery.data?.files ?? NO_FILES
  const recordsLoaded = recordsQuery.isFetched && !recordsQuery.isFetching
  // 빈 상태는 한 번 받은 뒤로 두고, 다시 읽는 동안 깜박이지 않는다 (명세 59)
  const recordsShown = recordsQuery.isFetched
  const recordsError = recordsQuery.error?.message ?? null
  // 첫 화면 「할 일」 위젯이나 오른쪽 기록 칸에서 누른 할 일: 그 카드를 골라(테두리) 그 자리로 내려간다
  const [focusTodo, setFocusTodo] = useState<string | null>(() => peekTodoFocus())
  useEffect(() => {
    const take = () => { const key = peekTodoFocus(); if (key) { setView(viewOf(readRecordFilter())); forgetKinds(); setFocusTodo(key) } }
    window.addEventListener(TODO_FOCUS_EVENT, take)
    return () => window.removeEventListener(TODO_FOCUS_EVENT, take)
  }, [setView])
  useEffect(() => {
    if (!focusTodo || !recordsLoaded) return
    const cut = focusTodo.lastIndexOf('/'), target = focusTodo.slice(0, cut), id = focusTodo.slice(cut + 1)
    clearTodoFocus(focusTodo)
    setFocusTodo(null)
    // 끝낸 할 일은 접힌 「완료」 안에 있으므로 펴고 그 줄을 카드로 보인다
    const entry = files.find((f) => f.target === target)?.comments.find((c) => c.id === id)
    if (entry && isDoneRecord(entry)) setDoneOpen(true)
    if (entry) setUnfolded((v) => new Set(v).add(pickKey(target, id)))
    revealComment(rid, target, id)
  }, [focusTodo, recordsLoaded, rid, files, setDoneOpen, setUnfolded])
  const openRecord = (file: RecordFile, entry?: CommentEntry) => {
    if (!(entry?.page && onOpenPdf(file))) {
      const route = recordRoute(rid, file, firstPartOf)
      if (route) go(route)
    }
    if (entry && !entry.lost) revealComment(rid, file.target, entry.id)
  }
  const project = useProjectInfo(rid).data ?? null
  const reviews = project?.reviews.filter((r) => awaitsUserReview(r.status)) ?? []
  // 남길 곳: 「보기」에서 고른 곳, 아니면 이 프로젝트
  const place = board.view.startsWith('place:') ? board.view.slice(6) : null
  const placeFile = isRecordPlace(files, place) ? files.find((f) => f.target === place) : undefined
  // 노트별 칸의 ＋로 고른 노트 (거르지 않을 때)
  const aimFile = isRecordPlace(files, aim) ? files.find((f) => f.target === aim) : undefined, into = placeFile ?? (place ? undefined : aimFile)
  const target = into ? { target: into.target, title: into.title, source: into.source } : { target: 'project', title: summary.research.title }
  const add = (kind: SideKind, file?: RecordFile) => {
    setAim(file?.target ?? null)
    const to = file && file.target !== 'project' ? { target: file.target, title: file.title, source: file.source } : placeFile ? target : { target: 'project', title: summary.research.title }
    requestRecordComposer(rid, to, undefined, { kind, text: '' })
  }
  return (
    <div className="ws-doc" data-ui="기록 화면">
      <section className="pane records-panel records-page">
        {/* 안 올린 기록 줄은 머릿줄 아래에: 저장할 때마다 30초쯤 보였다 사라져도 머릿줄은 그 자리에 있다 */}
        <RecordBoard rid={rid} state={board} files={files} allKinds={WIDE_KINDS} showSource wide onOpen={openRecord} onAdd={add} listUi="작업 기록 목록"
          between={<PendingRecords rid={rid} />}
          top={reviews.length ? { count: reviews.length, node: <Reviews rid={rid} list={reviews} /> } : null}
          ready={recordsShown && !recordsError}
          emptyText={t('아직 기록이 없습니다. 노트에서 글을 골라 적거나 아래에 적어 보세요.', 'No records yet. Select text in a note to write one, or write below.')}
          head={recordsError && <Banner danger>{recordsError} <TextButton data-ui="기록 다시 읽기" onClick={() => void recordsQuery.refetch()}>{t('다시 읽기', 'Reload')}</TextButton></Banner>}
          footer={(filtered, at) => <>
            {(!filtered || at) && <RecordArchive rid={rid} target={at ?? undefined} onChanged={() => undefined} />}
            {!recordsLoaded && !files.length && <Empty className="records-empty">{t('불러오는 중…', 'Loading…')}</Empty>}
            {project?.tasks && project.tasks.rows.length > 0 && <details className="work-log" data-ui="프로젝트 작업 목록 접기">
              <summary className="work-h">{t('프로젝트 작업 목록', 'Project task list')} <span className="muted">{project.tasks.file} {t('— 정본, 읽기만', '(source of truth, read only)')}</span></summary>
              <ProjectTasks t={project.tasks} />
            </details>}
          </>} />
        <RecordComposer key={`${rid}|${target.target}`} rid={rid} target={target} compact />
      </section>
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
function Reviews({ rid, list }: { rid: string; list: ProjectInfo['reviews'] }) {
  const by = new Map<string, ProjectInfo['reviews']>()
  for (const r of list) by.set(r.status, [...(by.get(r.status) ?? []), r])
  return (
    <section className="todo-sec" data-ui="검토 대기 문서">
      <div className="todo-sec-h">{t('검토 대기 문서', 'Documents awaiting review')} <span className="rail-count">{list.length}</span> <span className="muted">{t('물리·수학 검토는 사용자만', 'Only the user does physics and math review')}</span></div>
      {[...by].map(([st, docs]) => (
        <details key={st} className="review-group">
          <summary><b>{reviewStatusLabel(st)}</b> {docs.length}</summary>
          {/* 누르면 그 문서를 작업 화면 탭으로 연다 (명세 59, 글 속 저장소 경로와 같은 길) */}
          <ul>{docs.map((d) => <li key={d.file}><TextButton data-ui="검토 문서 열기" title={t('작업 화면 탭으로 엽니다', 'Opens in a workspace tab')} onClick={() => go({ page: 'file', rid, path: d.file })}>{d.title}</TextButton> <span className="muted mono">{d.file}</span></li>)}</ul>
        </details>
      ))}
    </section>
  )
}
