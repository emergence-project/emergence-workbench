import { flash } from './flash'
import { awaitsUserReview, knownOf, stripDue, type LayoutKnown, type WidgetAmount, type WidgetPlace, type WidgetView } from '@rw/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ConflictError, notesApi, LIMITS, type NoteRow, type OpenTodo, type ResearchApi, type ResearchListItem, type ResearchSummary, type Topic } from './api'
import { monthDay, statusOf } from './format'
import { Icon } from './icons'
import { MoreMenu } from './parts/MoreMenu'
import { kindName, lastWorkMs } from './projectProfile'
import { ProjectStateDot, type ProfilePatch } from './ProjectProfileFields'
import { StatusDot } from './parts/StatusDot'
import { NOTE_STATE } from './NoteStatus'
import { ProjectEditDialog } from './ProjectEditDialog'
import { useAgentEdits, useJournal, useNoteTrash, useProjectInfo, useTopicsOverview } from './projectQueries'
import { useQueryClient } from '@tanstack/react-query'
import { qk } from './queries'
import { recordWrites } from './useRecordActions'
import { MemoText } from './memo'
import { ProjectIntroFolded } from './ProjectIntro'
import { openTodoPlace, todoPlace } from './todoItems'
import { go } from './router'
import { chooseRecordFilter, focusTodo, todoKey } from './workRecords'
import { reviewStatusLabel } from './reviewStatus'
import { askText } from './askText'
import { oneOf, store } from './store'
import { LOOSE_NOTES_LABEL, LOOSE_TOPIC_ID, noTopicLabel } from './noteKinds'
import { NewCard, NoteCardView } from './NoteCardView'
import { TopicCardView } from './TopicCardView'
import { StarIcon } from './marks'
import { TopicEditDialog } from './TopicEditDialog'
import { routeOfNote } from './RightSidebar'
import { createNoteAsk, NoteTrash } from './Topics'
import { cardsPerRow, gridColumns, notesInPeriod, PERIODS, RECENT_SORTS, shortCardHeight, SORTS, sortRecent,sortTopics, type NotePeriod, type NoteSort, type RecentSort } from './topicNotes'
import { eulReul, t } from './i18n'
import { WorkbenchUpload } from './ProjectInfoPage'
import { Empty } from './parts/Empty'
import { WidgetBox } from './parts/WidgetBox'
import { foldCount, MoreToggle, useWidgetGrow, WidgetGrid } from './parts/WidgetGrid'
import { projectDefs } from './projectLayout'
import { JudgeWidget, keyOf, NowPanel, NowRow, OutputsWidget, RecordsWidget, ReviewsWidget, type NowGroupSpec } from './OverviewWidgets'
import { editNotes, editNoteSub } from './turnCounts'
import { usePluginHomeWidgets } from './plugins'
import { Tag, TagButton } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'

interface Props {
  rid: string
  rapi: ResearchApi
  summary: ResearchSummary
  /** 노트 한 목록 (연구노트 · 계산 노트 · 보조 노트): "노트" 섹션의 최근 손댄 노트 */
  notes: NoteRow[]
  /** 프로젝트 이름과 색 (주제 카드 미리보기 기본 바탕 · 주제 고치기 창 머리) */
  project: string
  pc: string
  /** 파일이 바뀔 때마다 올라가는 수. 검토 대기를 다시 읽는 데 쓴다 */
  anchor?: string
  /** 이 프로젝트의 등록 정보: 유형 · 분야 · 진행 상태 (이 컴퓨터의 설정) */
  listed?: ResearchListItem
  /** 모든 프로젝트 (분야 제안) */
  all: ResearchListItem[]
  /** 첫 화면 위젯 배치 (설정 ui.layouts.project, 없으면 기본 배치)와 바꾸기 (undefined = 기본으로) */
  layout?: readonly WidgetPlace[]
  onLayout(next: WidgetPlace[] | undefined): void
  /** 넓은 본문의 5칸 배치 (설정 ui.layouts.projectWide, 12/6)와 바꾸기 */
  wideLayout?: readonly WidgetPlace[]
  onWideLayout(next: WidgetPlace[] | undefined): void
  /** 설정 ui.layoutKnown (12/8): 배치를 저장할 때 알던 위젯. 그 뒤에 생긴 위젯(할 일)을 저절로 더한다 */
  layoutKnown?: LayoutKnown
  onProfile(patch: ProfilePatch, message: string): Promise<void>
  onChanged(): void
  onSaved(message: string): void
}

/** 첫 화면 작업 칸에는 제목만: 첫 줄의 " — " 앞 (전체는 툴팁, 10/7 15:31) */
export const nowTitle = (text: string) => (text.split('\n')[0] ?? '').split(' — ')[0]!.trim()

/** 할 일 우선순위는 서버(openTodos)가 정한다: 마감이 이른 순, 그다음 마감 없는 것을 먼저 적은 순. 보일 글은 마감 앞머리를 뗀다 */
export const todoRows = (todos: OpenTodo[]) => todos.map((todo) => ({ todo, due: todo.due ?? null, text: todo.due ? stripDue(todo.text) : todo.text }))

/**
 * 프로젝트 첫 화면 — 탭이 하나도 선택되지 않았을 때 보이는 현황판 (2026-10-03 12:00 피드백).
 * 12/5부터 위젯 격자(parts/WidgetGrid.tsx): 기본 배치는 projectLayout.ts(4칸: 소개 · 결과 판정 → 할 일 · 확인할 것 → 주제 → 노트, 넓은 화면 5칸: 소개 · 결과 판정 / 주제 · 할 일 · 확인할 것 / 노트).
 * 사용자는 「배치 고치기」로 옮기고 크기를 바꾸고 빼거나 더한다(기록 · 흐름 · 수정 검토 · 작업물).
 * 배치는 설정(config.yaml ui.layouts.project, 5칸은 projectWide) 하나를 모든 프로젝트 첫 화면이 같이 쓴다.
 */
export function OverviewPage({ rid, rapi, summary, notes, project: projectName, pc, anchor, listed, all, layout, onLayout, wideLayout, onWideLayout, layoutKnown, onProfile, onChanged, onSaved }: Props) {
  const { research } = summary
  const { entries } = useJournal(rapi)
  const todos = todoRows(summary.todos)
  const today = new Date().toLocaleDateString('sv')
  const project = useProjectInfo(rid).data ?? null
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const pluginWidgets = usePluginHomeWidgets()

  useEffect(() => {
    if (anchor) document.getElementById(anchor)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [anchor])

  const blocked = notes.filter((b) => statusOf(b.status) === 'blocked')
  const reviews = project?.reviews.filter((r) => awaitsUserReview(r.status)) ?? []
  // 에이전트 고침 (10/8): 검토할 노트와 확인된 노트 고치기 요청. 「확인할 것」 위젯에 한 줄씩, 누르면 고침 검토 화면
  const editList = useAgentEdits(rid).data
  const edits = editNotes(editList)
  // 할 일 끝내기 (10/19): 기록 파일의 지금 hash를 받아 끝냄으로. 기록 탭에서 다시 열 수 있어 확인은 묻지 않는다
  const [finishing, setFinishing] = useState<string | null>(null)
  const finish = (todo: OpenTodo) => {
    setFinishing(todoKey(todo))
    recordWrites(rid).updateLatest(todo.target, todo.id, () => ({ state: '끝냄' })).then(() => onChanged())
      .catch((e: Error) => flash(e.message)).finally(() => setFinishing(null))
  }
  const reopen = (b: NoteRow) => {
    if (b.ms === undefined) return
    rapi.setNoteMeta(b.ms, { state: NOTE_STATE['in-progress'] }, b.hash).then(onChanged).catch((e: Error) => setError(e.message))
  }

  // 제목을 누르면 프로젝트 정보로 간다 (피드백 10/3 14:47)
  const openInfo = () => go({ page: 'info', rid })

  // 확인할 것의 묶음: 사용자 차례부터 (검토 대기 → 에이전트 고침 → 멈춤, 10/15 09:55 피드백). 할 일은 12/6부터 제 위젯
  const checkGroups: NowGroupSpec[] = [
    {
      key: 'review', title: t('검토 대기', 'Awaiting review'), short: t('검토', 'Review'), count: reviews.length, turn: t('내용 검토는 사용자만', 'Only you can review the content'), ui: '검토 대기', onMore: () => go({ page: 'records', rid }),
      rows: reviews.map((r) => (tag?: string) => (
        <NowRow tag={tag} key={r.file} ui="검토 대기 문서" item={r.title}
          title={r.title} full={r.file} onOpen={() => go({ page: 'records', rid })}
          sub={`${reviewStatusLabel(r.status)}${r.updated ? ` · ${r.updated}` : ''}`} />
      )),
    },
    {
      key: 'edits', title: t('수정 검토', 'Edit review'), short: t('수정', 'Edits'), count: edits.length, turn: t('변경사항마다 승인 · 되돌리기 · 수정', 'Approve, revert or edit each change'), ui: '에이전트 고침', onMore: () => go({ page: 'edits', rid }),
      rows: edits.map((e) => (tag?: string) => (
        <NowRow tag={tag} key={e.key} ui="에이전트 고침 줄" item={e.title}
          title={e.title} full={`${e.title}\n${editNoteSub(e)}`} sub={editNoteSub(e)}
          onOpen={() => go({ page: 'edits', rid, ...(!!e.changes && { key: e.key }) })} />
      )),
    },
    {
      key: 'blocked', title: t('멈춤', 'Blocked'), count: blocked.length, ui: '멈춘 노트',
      rows: blocked.map((b) => (tag?: string) => {
        const detail = b.resume ? t(`다시 시작: ${b.resume}`, `Resume when: ${b.resume}`) : undefined
        return (
          <NowRow key={b.file} tag={tag} ui="막힌 보조 노트" item={b.title} mark={<StatusDot s="blocked" />}
            title={b.title} full={detail ? `${b.title}\n${detail}` : b.title} onOpen={() => go(routeOfNote(rid, b))}
            sub={detail}
            end={b.ms !== undefined && <IconButton muted className="now-act" data-ui="다시 열기 버튼" data-tip={t('다시 열기', 'Reopen')} aria-label={t(`다시 열기 — ${b.title}`, `Reopen: ${b.title}`)} onClick={(event) => { event.stopPropagation(); reopen(b) }} onKeyDown={(event) => event.stopPropagation()}>{Icon.reopen}</IconButton>} />
        )
      }),
    },
  ].filter((g) => g.count > 0)
  // 확인할 것이 하나도 없으면 빈 글 한 줄
  const checkShown: NowGroupSpec[] = checkGroups.length ? checkGroups : [{ key: 'none', title: t('확인할 것', 'To check'), count: 0, ui: '확인 항목 없음', rows: [], empty: t('확인할 것이 없습니다.', 'Nothing to check.') }]
  const checkTotal = checkGroups.reduce((n, g) => n + g.count, 0)
  // 「모두 보기 ›」: 묶음이 하나면 그 묶음의 화면(멈춤만이면 기록), 섞여 있으면 지금까지처럼 기록
  const openCheck = (checkGroups.length === 1 ? checkGroups[0]!.onMore : undefined) ?? (() => go({ page: 'records', rid }))
  // 할 일 위젯의 「모두 보기 ›」는 기록 화면을 할 일 종류로 걸러 연다 (기록 칸의 「할 일 목록 ›」과 같다)
  const openTodos = () => { chooseRecordFilter('할 일'); go({ page: 'records', rid }) }
  const todoGroup: NowGroupSpec = {
    key: 'todo', title: t('할 일', 'To-do'), count: todos.length, ui: '첫 화면 할 일', onMore: openTodos, empty: t('남은 할 일이 없습니다.', 'No to-dos left.'),
    // 첫 화면에서는 끝내기만 한다(줄 앞 완료 칸, 10/19 사용자 댓글이 10/3 14:48·14:49 "보기만"을 바꿈). 적기는 기록 탭에서
    rows: todos.map(({ todo, due, text }) => () => {
      const goTodo = () => { focusTodo(todoKey(todo)); go({ page: 'records', rid }) }
      const place = todoPlace(todo)
      return (
        <NowRow key={todoKey(todo)} ui="할 일 항목" item={text}
          mark={<label className="now-mark now-done" onClick={(event) => event.stopPropagation()}>
            <input type="checkbox" data-ui="할 일 완료 칸" aria-label={t(`완료 — ${text}`, `Mark done: ${text}`)} title={t('완료', 'Mark done')}
              checked={finishing === todoKey(todo)} disabled={finishing !== null}
              onKeyDown={(event) => event.stopPropagation()} onChange={() => finish(todo)} />
          </label>}
          title={<MemoText text={nowTitle(text)} />} full={text} onOpen={goTodo}
          sub={place && <TextButton muted onClick={(event) => { event.stopPropagation(); openTodoPlace(rid, todo) }} onKeyDown={(event) => event.stopPropagation()}>{place}</TextButton>}
          end={due && <span className={`due${due < today ? ' late' : ''}`}>{monthDay(due, true)}</span>} />
      )
    }),
  }

  // 위젯 (12/5 시안 「격자 위젯 홈」): 목록 · 크기 · 기본 자리는 projectLayout.ts. at이 없는 위젯은 「+ 위젯」에서 더한다
  const defs = projectDefs({
    intro: () => (
      <WidgetBox ui="연구 내용" h1 title={research.title} onOpen={openInfo} openTip={`${research.title}\n${t('프로젝트 정보 보기', 'View project info')}`}
        actions={listed && <IconButton className="tip-end" data-ui="프로젝트 고치기" data-tip={t('프로젝트 수정', 'Edit project')} aria-label={t('프로젝트 수정', 'Edit project')} onClick={() => setEditing(true)}>{Icon.pencil}</IconButton>}>
        <div className="main-notes ov-intro">
          {/* 설명에는 노트 링크가 있어 프로젝트 정보로는 제목으로만 간다 (12/23) */}
          <div className="landing-desc" data-ui="연구 목표">
            {research.question || research.summary ? <ProjectIntroFolded rid={rid} text={research.question || research.summary!} /> :<p className="muted">{t('설명이 없습니다 · 연필로 추가', 'No description · add one with the pencil')}</p>}
          </div>
          {listed && (
            <dl className="ov-profile" data-ui="프로젝트 성격과 분야">
              <dt>{t('유형', 'Type')}</dt>
              <dd>{kindName(listed)}{listed.state !== 'active' && <span className="ov-state"><ProjectStateDot state={listed.state} label /></span>}</dd>
              <dt>{t('분야', 'Field')}</dt>
              <dd>{listed.fields.length ? listed.fields.map((f) => <Tag key={f} label>{f}</Tag>) : <span className="muted">{t('없음', 'None')}</span>}</dd>
            </dl>
          )}
        </div>
      </WidgetBox>
    ),
    judge: () => <JudgeWidget rid={rid} />,
    // 확인할 것 (12/6): 묶음을 고르는 알약은 묶음이 둘 이상일 때만 (NowPanel)
    work: () => <NowPanel title={t('확인할 것', 'To check')} tip={t('모두 보기 · 검토 대기, 수정 검토, 멈춤', 'See all: awaiting review, edit review, blocked')} ui="지금" id="blocked"
      groups={checkShown} fitKey={keyOf(checkShown)} onAll={openCheck} filters={checkGroups.length > 1} count={checkTotal} error={error} />,
    todo: () => <NowPanel title={t('할 일', 'To-do')} tip={t('기록 화면에서 할 일 모두 보기', 'See all to-dos in Records')} ui="할 일 패널"
      groups={[todoGroup]} fitKey={keyOf([todoGroup])} onAll={openTodos} filters={false} count={todos.length} />,
    topics: (place) => <TopicsWidget rid={rid} project={projectName} pc={pc} view={place.view} onChanged={onChanged} onSaved={onSaved} />,
    notes: (place) => <NotesWidget rid={rid} rapi={rapi} notes={notes} period={place.period} amount={place.amount} view={place.view} onChanged={onChanged} onSaved={onSaved} />,
    records: () => <RecordsWidget rid={rid} />,
    reviews: () => <ReviewsWidget rid={rid} />,
    outputs: () => <OutputsWidget rid={rid} />,
  // 플러그인의 위젯 (흐름). 플러그인을 지우면 목록에서 빠지고, 배치에 남은 자리는 resolveLayout이 버린다
  }, pluginWidgets.map((w) => ({ id: w.id, title: w.title(), desc: w.desc(), ui: `${w.title()} 위젯`, size: w.size, min: w.min, render: () => w.render(rid) })))

  return (
    <div className="ws-doc" data-ui="개괄">
      <section className="pane" data-ui="본문">
        <div className="scroll">
          <div className="page-body landing">
            <WorkbenchUpload rapi={rapi} />
            <WidgetGrid defs={defs} layout={layout} known={knownOf('project', layoutKnown)} onLayout={onLayout} wide={{ layout: wideLayout, known: knownOf('projectWide', layoutKnown), onLayout: onWideLayout }} ui="첫 화면 위젯" />
          </div>
        </div>
      </section>
      {editing && listed && <ProjectEditDialog rapi={rapi} summary={summary} listed={listed} all={all} pc={pc}
        last={lastWorkMs(entries, notes.map((n) => n.mtime))} onProfile={onProfile} onChanged={onChanged} onSaved={onSaved} onDone={() => setEditing(false)} />}
    </div>
  )
}

/**
 * 메인 노트 정하기: 저장소의 .tex(\documentclass 있는 것) 중 하나를 골라 research.yaml에 적는다.
 * more: 이미 원고가 있으면 카드 줄 끝의 점선 카드가 open으로 고르는 칸을 연다
 */
export function MainNotePicker({ rapi, more, open, onClose, onDone }: { rapi: ResearchApi; more: boolean; open: boolean; onClose?(): void; onDone(): void }) {
  const picker = useRef<HTMLElement>(null)
  const [list, setList] = useState<{ candidates: { path: string; title: string }[]; hash: string } | null>(null)
  const [picking, setPicking] = useState(false)
  const [path, setPath] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const start = () => {
    setPicking(true); setError(null)
    rapi.mainNoteCandidates().then((r) => { setList(r); if (r.candidates[0]) { setPath(r.candidates[0].path); setName(r.candidates[0].title) } }).catch((e: Error) => setError(e.message))
  }
  const save = async () => {
    if (!list || !path) return
    setBusy(true); setError(null)
    try { await rapi.setMainNote(path, name, list.hash); setPicking(false); setList(null); onDone() }
    catch (e) { setError(e instanceof ConflictError ? t('research.yaml이 그사이 바뀌었습니다. 다시 골라 주세요.', 'research.yaml changed in the meantime. Choose again.') : e instanceof Error ? e.message : String(e)); if (e instanceof ConflictError) start() }
    finally { setBusy(false) }
  }
  useEffect(() => { if (open && !picking) start() }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (picking) picker.current?.scrollIntoView({ block: 'center' }) }, [picking])
  if (more && !picking) return null
  return (
    <section ref={picker} className={`main-empty${more ? ' more' : ''}`} id="main-pick" data-ui="메인 노트 정하기">
      {!more && <>
        <p>{t('이 프로젝트의 원고가 아직 없습니다. 결과를 모으는 LaTeX 원고를 고르세요. 정하면 여기에 장 목록과 장마다 열린 문제가 보입니다.', 'This project has no manuscript yet. Choose the LaTeX manuscript that collects your results. Its chapters and their open problems will show here.')}</p>
      </>}
      {more && picking && <p>{t('저장소의 다른 LaTeX 원고를 목록에 더합니다. 기존 원고는 그대로입니다.', 'Adds another LaTeX manuscript from the repository to the list. Existing manuscripts stay as they are.')}</p>}
      {!picking ? (!more && <Button primary data-ui="메인 노트 정하기 버튼" onClick={start}>{t('원고 정하기', 'Choose manuscript')}</Button>) : !list ? <p className="muted">{t('저장소에서 원고를 찾는 중…', 'Looking for manuscripts in the repository…')}</p> : list.candidates.length === 0 ? (
        <p className="muted">{t('저장소에서 \\documentclass가 있는 .tex를 찾지 못했습니다. 원고를 만든 뒤 다시 누르거나, research.yaml의 sources.manuscript에 직접 적어 주세요.', 'No .tex with \\documentclass was found in the repository. Create a manuscript and try again, or write it in sources.manuscript of research.yaml.')}</p>
      ) : (
        <div className="main-pick">
          <div className="main-pick-list" role="radiogroup" aria-label={t('원고 후보', 'Manuscript candidates')}>
            {list.candidates.map((c) => (
              <label key={c.path} className={`main-pick-it${path === c.path ? ' on' : ''}`}>
                <input type="radio" name="main-note" checked={path === c.path} onChange={() => { setPath(c.path); setName(c.title) }} />
                <span className="mono">{c.path}</span>{c.title && <span className="muted"> · {c.title}</span>}
              </label>
            ))}
          </div>
          <label className="main-pick-name">{t('이름', 'Name')} <input id="main-note-name" value={name} placeholder={t('예: 논문 원고', 'e.g. Paper manuscript')} onChange={(e) => setName(e.target.value)} /></label>
          <div className="main-pick-act">
            <Button onClick={() => { setPicking(false); onClose?.() }}>{t('취소', 'Cancel')}</Button>
            <Button primary disabled={busy || !path} onClick={() => void save()}>{t('이것으로 정하기', 'Use this one')}</Button>
          </div>
          <p className="hint">{more ? t('research.yaml의 sources.manuscript를 목록으로 바꿔 한 항목만 더합니다.', 'Turns sources.manuscript in research.yaml into a list and adds one item.') : t('research.yaml의 sources에 manuscript 한 줄만 더합니다.', 'Adds one manuscript line to sources in research.yaml.')} {t('원고 파일은 고치지 않습니다.', 'The manuscript file is not changed.')}</p>
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
    </section>
  )
}

/** 고치지 못한 까닭 (주제 · 노트 위젯) */
const failText = (e: unknown) => e instanceof ConflictError ? t('다른 곳에서 파일이 바뀌어 고치지 않았습니다. 다시 해 보세요.', 'Not changed: the file changed elsewhere. Try again.') : e instanceof Error ? e.message : String(e)

/** 저장해 두는 고르기 (정렬): 다음에 열어도 그대로 */
function useStored<T extends string>(key: string, initial: T, list: { id: T }[]): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => store.get(key, initial, oneOf(list.map((x) => x.id))))
  return [v, (next: T) => { setV(next); store.set(key, next) }]
}

/** 정렬 메뉴 (11/29 사용자 결정): 세그먼트 줄 대신 기록 칸 둘째 줄과 같은 ⇅ 아이콘 메뉴 하나. 처음 값이 아니면 불이 들어온다. 즐겨찾기는 늘 앞에.
 *  노트의 기간은 12/5부터 위젯 고르기(배치 고치기의 ⋯)로 옮겼다 */
function SortMenu<T extends string>({ ui, tip, list, value, onPick }: { ui: string; tip: string; list: { id: T; label: string }[]; value: T; onPick(v: T): void }) {
  return <MoreMenu icon={Icon.sort} tip={tip} ui={ui} on={value !== list[0]!.id} items={list.map((x) => ({ label: x.label, checked: value === x.id, radio: { group: t('정렬', 'Sort') }, onClick: () => onPick(x.id) }))} />
}

/** 접은 상자는 맨 위부터 보인다: 펼쳐 내린 자리에 남으면 앞쪽 카드가 가려진다 (12/6) */
const atTop = (open: boolean) => (el: HTMLDivElement | null) => { if (el && !open) el.scrollTop = 0 }

/**
 * 위젯 크기에 맞는 카드 수 (12/5): 한 줄의 카드 수는 폭에서(카드 폭 --kc-card-width에 가장 가깝게), 줄 수는 위젯 안 남은 높이에서 잰다.
 * shape가 수이면 카드 높이 ÷ 폭 (노트 1). 가로 카드(주제, 2027-01-01)는 가장 좁은 폭(min)으로 한 줄의 수를, 그려진 카드의 높이로 줄 수를 센다. 못 보인 카드의 「n개 더 보기」는 머리줄에 둬 높이를 쓰지 않는다.
 * list면 카드 대신 줄(.now-row) 높이로 센다.
 * 상자가 늦게 그려지거나(자료가 온 뒤 · 처음에 못 읽었다가 다시 읽음) 바뀌어도(카드 ↔ 목록, 빈 칸 ↔ 카드) 다시 재도록 ref는 함수다 (12/7).
 * reserve는 카드 아래 늘 보일 줄(노트 위젯의 「지운 노트」 머리)의 선택자: 그 높이와 간격만큼 남기고 잰다 (12/7)
 * cardH는 한 줄도 다 들어가지 않을 때만 있는 카드 높이: 카드 아래가 위젯 틀에 잘리지 않고 여백이 남게 한다 (12/30)
 */
interface FlatCard { min: number; height: number }
/** 주제 카드: 가장 좁은 폭은 홈의 프로젝트 카드(.hp-cards)와 같다. height는 카드가 그려지기 전의 값 */
const TOPIC_CARD: FlatCard = { min: 260, height: 106 }
function useCardFit(shape: number | FlatCard, list = false, reserve?: string, frozen = false) {
  const [el, ref] = useState<HTMLDivElement | null>(null)
  const [fit, setFit] = useState<{ perRow: number; rows: number; cardH?: number }>({ perRow: 4, rows: 1 })
  useLayoutEffect(() => {
    if (!el) return
    const measure = () => {
      const width = el.getBoundingClientRect().width
      if (!width) return
      const css = getComputedStyle(el)
      const gap = list ? 0 : parseFloat(css.columnGap) || 14
      const [flat, ratio] = typeof shape === 'number' ? [null, shape] : [shape, 0]
      const perRow = list ? 1 : flat ? gridColumns(width, flat.min, gap) : cardsPerRow(width, parseFloat(css.getPropertyValue('--kc-card-width')) || 184, gap)
      const rowH = list ? el.querySelector('.now-row')?.getBoundingClientRect().height || 36
        : flat ? el.firstElementChild?.getBoundingClientRect().height || flat.height
        : ((width - (perRow - 1) * gap) / perRow) * ratio
      const body = el.closest('.wg-body')
      // 접은 화면(2칸 · 폰)에서는 위젯이 내용 높이라 아래 끝 대신 최대 높이(--wg-max)로 잰다
      const cap = body ? parseFloat(getComputedStyle(body).maxHeight) : NaN
      const bottom = body ? body.getBoundingClientRect().top + (Number.isFinite(cap) ? cap : body.getBoundingClientRect().height) : 0
      // 펼쳐 내린 상자 안에서 재도 같은 답이 나오게 내린 만큼 되돌려 잰다
      const lift = el.closest('.ov-scroll')?.scrollTop ?? 0
      const keep = reserve ? el.parentElement?.querySelector(reserve) : null
      const kept = keep ? keep.getBoundingClientRect().height + (parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0) : 0
      // 위젯 틀의 아래 여백과 선
      const scroll = el.closest('.ov-scroll')
      const foot = scroll ? parseFloat(getComputedStyle(scroll).paddingBottom) + 1 : 0
      const avail = body ? bottom - foot - (el.getBoundingClientRect().top + lift) - kept : rowH
      const rowsIn = (h: number) => Math.max(1, Math.floor((h + gap) / (rowH + gap)))
      const rows = rowsIn(avail)
      // 펴서 위젯이 늘어난 동안(useWidgetGrow)은 줄 수를 다시 재지 않는다: 늘어난 칸으로 재면 모두 들어가 저절로 접혀 버린다
      // 카드 높이는 최대 높이가 있을 때만 다시 잰다: 없으면(편 위젯 · 배치 고치기) 상자 높이가 카드에서 나와 제 높이로 저를 재게 된다
      // 가로 카드는 낮아서 줄이지 않는다
      const short = list || flat ? undefined : shortCardHeight(rowH, avail)
      setFit((f) => {
        const r = frozen ? f.rows : rows, cardH = frozen || !Number.isFinite(cap) ? f.cardH : short
        return f.perRow === perRow && f.rows === r && f.cardH === cardH ? f : { perRow, rows: r, cardH }
      })
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(el)
    const body = el.closest('.wg-body')
    if (body) ro?.observe(body)
    return () => ro?.disconnect()
  }, [el, shape, list, reserve, frozen])
  return [ref, fit] as const
}
/** 잰 카드 수와 높이를 카드 격자에 붙인다 (overview.css .is-short) */
const cardGrid = ({ perRow, cardH }: { perRow: number; cardH?: number }, topics = false) => ({
  className: `kc-grid${topics ? ' topics' : ''}${cardH ? ' is-short' : ''}`,
  style: { gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`, ...(cardH && { gridAutoRows: `${cardH}px` }) },
})

/**
 * 주제 위젯 (10/5 시안 "프로젝트 첫 화면" · "만들기"): 주제 카드(★ 먼저, 정렬 최근 작업 · 상태 · 이름). 「＋ 주제 만들기」(이름만 받아 만들고 주제 고치기 창을 연다)는
 * 머리줄에 둔다(12/6 사용자 결정: 카드 자리를 차지하지 않게. 주제가 하나도 없을 때만 빈 칸에 만들기 안내). 보기는 카드 · 목록(위젯 고르기, 12/6).
 * 주제 없는 노트가 있으면 제목 옆 "주제 없는 노트 n" 이름표로 그 묶음 화면에 간다. 위젯 크기에 들어가는 만큼만 보이고 나머지는 머리줄의 「주제 n개 더 보기」로 펼친다(위젯 안에서 굴림)
 */
function TopicsWidget({ rid, project, pc, view, onChanged, onSaved }: { rid: string; project: string; pc: string; view: WidgetView; onChanged(): void; onSaved(message: string): void }) {
  const api = notesApi(rid)
  const client = useQueryClient()
  const overview = useTopicsOverview(rid)
  const data = overview.data ?? null
  const refresh = () => client.invalidateQueries({ queryKey: qk.topicsOverview(rid) })
  const [topicSort, setTopicSort] = useStored<NoteSort>('rw-overview-topic-sort', 'recent', SORTS)
  const [editing, setEditing] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const fail = (e: unknown) => onSaved(failText(e))
  const topics = data?.topics ?? []
  const sorted = sortTopics(topics, topicSort)
  const list = view === 'list'
  const [gridRef, fit] = useCardFit(TOPIC_CARD, list, undefined, expanded)
  useWidgetGrow(expanded)
  useEffect(() => setExpanded(false), [view])
  const { cap, more, collapse } = foldCount(sorted.length, fit.perRow * fit.rows, expanded)
  // 펴 있는데 주제가 줄어 모두 들어가면 저절로 접는다 (12/7, 다른 위젯과 같게)
  useEffect(() => { if (collapse) setExpanded(false) }, [collapse])

  const starTopic = (topic: Topic) => data && api.patchTopic(topic.id, { star: !topic.star }, data.hash)
    .then(() => { void refresh(); onChanged(); onSaved(topic.star ? t(`"${topic.title}"${eulReul(topic.title)} 즐겨찾기에서 뺐습니다`, `Removed "${topic.title}" from favorites`) : t(`"${topic.title}"${eulReul(topic.title)} 즐겨찾기에 넣었습니다`, `Added "${topic.title}" to favorites`)) }).catch(fail)
  const createTopic = async () => {
    const title = (await askText({ title: t('새 주제', 'New topic'), label: t('이름', 'Name'), placeholder: t('예: Kempe 사슬', 'e.g. Kempe chains'), hint: t(`${LIMITS.title}자까지. 만든 뒤 설명과 카드 미리보기를 적습니다.`, `Up to ${LIMITS.title} characters. Add a description and card preview after creating it.`), ok: t('만들기', 'Create') }))?.trim()
    if (!title) return
    try {
      if (!data) return
      const r = await api.createTopic({ title: title.slice(0, LIMITS.title) }, data.hash)
      await refresh()
      setEditing(r.topic.id)
      onChanged()
      onSaved(t(`주제 "${r.topic.title}"${eulReul(r.topic.title)} 만들었습니다`, `Created topic "${r.topic.title}"`))
    } catch (e) { fail(e) }
  }
  const editTopic = editing ? topics.find((x) => x.id === editing) : undefined

  return (
    <WidgetBox className="ov-widget" folds ui="주제 섹션" title={t('주제', 'Topics')} note={topics.length || undefined}
      pick={(data?.loose.notes ?? 0) > 0 && (
        <TagButton label line className="ov-loose" data-ui="노트들 묶음" title={t('주제 없는 노트 — 모아 보는 화면으로', 'Notes without a topic: open their page')} onClick={() => go({ page: 'topic', rid, tid: LOOSE_TOPIC_ID })}>
          {LOOSE_NOTES_LABEL} {data!.loose.notes}</TagButton>
      )}
      more={<MoreToggle more={more} open={expanded} ui="주제 더 보기" onToggle={() => setExpanded((v) => !v)} />}
      actions={<>
        <SortMenu ui="주제 정렬" tip={t('주제 정렬 · 즐겨찾기는 늘 앞에', 'Sort topics · favorites first')} list={SORTS} value={topicSort} onPick={setTopicSort} />
        {topics.length > 0 && <IconButton className="tip-end" data-ui="새 주제" data-tip={t('주제 만들기', 'New topic')} aria-label={t('주제 만들기', 'New topic')} onClick={() => void createTopic()}>{Icon.plus}</IconButton>}
      </>}>
      <div ref={atTop(expanded)} className={`ov-scroll${expanded ? ' open' : ''}${list ? ' is-list' : ''}`}>
        {/* 주제를 받지 못했으면 빈 목록(주제 만들기만)으로 보이지 않게 이유를 적는다 (11/21) */}
        {overview.error && !data ? <p className="muted">{t(`주제를 읽지 못했습니다: ${overview.error.message}`, `Could not read the topics: ${overview.error.message}`)}</p>
        // 주제가 하나도 없으면 빈 칸에 만들기 안내 (읽는 중에는 비워 둔다)
        : data && topics.length === 0 ? (
          <div {...cardGrid(fit, true)} ref={gridRef} data-ui="주제 카드 목록">
            <NewCard shape="topic" label={t('첫 주제 만들기', 'Create the first topic')} ui="새 주제" onClick={() => void createTopic()} />
          </div>
        ) : list ? (
          <div ref={gridRef} data-ui="주제 목록">
            <ul className="now-list ov-note-list">
              {sorted.slice(0, cap).map((x) => {
                const notes = x.kinds.reduce((n, k) => n + k.count, 0)
                return <NowRow key={x.id} ui="주제 줄" item={x.title} title={x.star ? <><StarIcon on /> {x.title}</> : x.title} sub={t(`노트 ${notes}`, `${notes} notes`)} full={x.title}
                  onOpen={() => go({ page: 'topic', rid, tid: x.id })}
                  end={x.updated ? <span className="due">{new Date(x.updated).toLocaleDateString('sv').slice(5).replace('-', '/')}</span> : undefined} />
              })}
            </ul>
          </div>
        ) : (
          <div {...cardGrid(fit, true)} ref={gridRef} data-ui="주제 카드 목록">
            {sorted.slice(0, cap).map((x) => (
              <TopicCardView key={x.id} pc={pc} onOpen={() => go({ page: 'topic', rid, tid: x.id })} onStar={() => void starTopic(x)} data={{
                title: x.title, description: x.description, star: x.star, kinds: x.kinds, byStatus: x.byStatus, updated: x.updated,
                preview: { text: x.preview?.text, image: x.preview?.image, imageUrl: x.preview?.image ? api.topicImageUrl(x.id, data!.hash) : undefined, color: x.preview?.color },
              }} />
            ))}
          </div>)}
      </div>
      {editTopic && data && <TopicEditDialog rid={rid} topic={editTopic} hash={data.hash} pc={pc} project={project} onClose={() => setEditing(null)}
        onSaved={(m) => { setEditing(null); void refresh(); onChanged(); onSaved(m) }} />}
    </WidgetBox>
  )
}

/**
 * 노트 위젯: 최근 손댄 노트(★ 먼저, 정렬 최신순 · 이름). 기간 · 보이는 양 · 보기(카드 · 목록)는 위젯 고르기(12/5). 크기에 맞춤이면 들어가는 만큼,
 * 6 · 12개면 그만큼(넘치면 위젯 안에서 굴림). 못 보인 노트는 머리줄의 "노트 n개 더 보기 ▾"로 펼친다(위젯 안에서 굴림). 머리줄의 "＋ 노트 만들기"는 주제 없는 노트로 만든다
 * (12/6 사용자 결정: 주제처럼 카드 자리를 차지하지 않게 머리줄로. 노트가 하나도 없을 때만 빈 칸에 만들기 카드).
 * 지운 노트(15일 보관)는 맨 아래 접는 줄.
 */
function NotesWidget({ rid, rapi, notes, period, amount, view, onChanged, onSaved }: {
  rid: string; rapi: ResearchApi; notes: NoteRow[]; period: NotePeriod; amount: WidgetAmount; view: WidgetView; onChanged(): void; onSaved(message: string): void
}) {
  const api = notesApi(rid)
  const topics = useTopicsOverview(rid).data?.topics ?? []
  const titleOf = (id: string) => topics.find((x) => x.id === id)?.title
  const [noteSort, setNoteSort] = useStored<RecentSort>('rw-overview-note-sort', 'recent', RECENT_SORTS)
  const [expanded, setExpanded] = useState(false)
  const list = view === 'list'
  const recent = sortRecent(notesInPeriod(notes, period), noteSort)
  // 지운 노트가 있으면 그 머리줄 자리를 남기고 카드 수를 잰다 (머리가 칸 아래로 잘려 펼 수 없게 되지 않게)
  const hasTrash = (useNoteTrash(rid).data?.length ?? 0) > 0
  const [gridRef, fit] = useCardFit(1, list, hasTrash ? ':scope > .note-trash > .ts-fold-h' : undefined, expanded)
  // 「노트 n개 더 보기」로 펴면 주제 위젯처럼 위젯이 늘어 다 보인다 (12/12 22:44 피드백)
  useWidgetGrow(expanded)
  useEffect(() => setExpanded(false), [period, amount, view])
  const fail = (e: unknown) => onSaved(failText(e))
  const starNote = (n: NoteRow) => api.setHead(n.file, { star: !n.star }, n.hash)
    .then(() => { onChanged(); onSaved(n.star ? t(`"${n.title}"${eulReul(n.title)} 즐겨찾기에서 뺐습니다`, `Removed "${n.title}" from favorites`) : t(`"${n.title}"${eulReul(n.title)} 즐겨찾기에 넣었습니다`, `Added "${n.title}" to favorites`)) }).catch(fail)
  const create = () => void createNoteAsk(rapi, rid, null, onChanged, onSaved, fail)
  // 만들기는 머리줄에 있어 칸을 모두 노트가 쓴다
  // 고른 양(6 · 12개)도 칸에 들어가는 만큼만 보이고, 나머지는 「더 보기」로 편다 (12/6 「더 보기로 통일」)
  const { cap, more, collapse } = foldCount(recent.length, fit.perRow * fit.rows, expanded, amount === 'fit' ? undefined : amount)
  const shown = recent.slice(0, cap)
  // 펴 있는데 노트가 줄어 모두 들어가면 저절로 접는다 (12/7, 다른 위젯과 같게)
  useEffect(() => { if (collapse) setExpanded(false) }, [collapse])
  // 「지운 노트」를 펴면 칸 안에서 내려 복원을 누를 수 있게 한다 (12/7): 숨은 노트가 없어 「더 보기」가 없어도
  const [trashOpen, setTrashOpen] = useState(false)
  const scrollBox = useRef<HTMLDivElement | null>(null)
  const scrollable = expanded || trashOpen
  useLayoutEffect(() => {
    const box = scrollBox.current, trash = box?.querySelector<HTMLElement>('.note-trash')
    if (!box || !trash || !trashOpen) return
    // 편 목록이 칸 아래로 나가면 그만큼 내린다. 「지운 노트」 머리가 위로 사라지지 않을 만큼만
    const b = box.getBoundingClientRect(), r = trash.getBoundingClientRect()
    box.scrollTop += Math.max(0, Math.min(r.bottom - b.bottom, r.top - b.top))
  }, [trashOpen])

  return (
    // 고른 기간은 제목 옆 옅은 글로
    <WidgetBox className="ov-widget" folds ui="노트 섹션" title={t('노트', 'Notes')} note={<span data-ui="노트 기간">{PERIODS.find((p) => p.id === period)?.label} {recent.length}</span>}
      more={<MoreToggle more={more} open={expanded} ui="노트 더 보기" onToggle={() => setExpanded((v) => !v)} />}
      actions={<>
        <SortMenu ui="노트 정렬" tip={t('노트 정렬 · 즐겨찾기는 늘 앞에', 'Sort notes · favorites first')} list={RECENT_SORTS} value={noteSort} onPick={setNoteSort} />
        {(notes.length > 0 || list) && <IconButton className="tip-end" data-ui="새 노트" data-tip={t('노트 만들기', 'New note')} aria-label={t('노트 만들기', 'New note')} onClick={create}>{Icon.plus}</IconButton>}
      </>}>
      <div ref={(el) => { scrollBox.current = el; atTop(scrollable)(el) }} className={`ov-scroll${scrollable ? ' open' : ''}${list ? ' is-list' : ''}`}>
        {list ? (
          <div ref={gridRef} data-ui="최근 손댄 노트">
            <ul className="now-list ov-note-list">
              {shown.map((n) => {
                const topic = n.topics.map(titleOf).find(Boolean) ?? noTopicLabel(n)
                return <NowRow key={n.file} ui="노트 줄" item={n.title} title={n.title} sub={topic} full={n.title} onOpen={() => go(routeOfNote(rid, n))}
                  end={<span className="due">{new Date(n.mtime).toLocaleDateString('sv').slice(5).replace('-', '/')}</span>} />
              })}
            </ul>
          </div>
        ) : (
          <div {...cardGrid(fit)} ref={gridRef} data-ui="최근 손댄 노트">
            {notes.length === 0 && <NewCard shape="note" label={t('첫 노트 만들기', 'Create the first note')} ui="새 노트" onClick={create} />}
            {shown.map((n) => <NoteCardView key={n.file} rid={rid} row={n} topicTitle={titleOf} onOpen={() => go(routeOfNote(rid, n))} onStar={() => void starNote(n)} />)}
          </div>
        )}
        {recent.length === 0 && period !== 'all' && <Empty className="ov-empty">{PERIOD_EMPTY[period]}</Empty>}
        <NoteTrash rapi={rapi} onChanged={onChanged} onSaved={onSaved} onOpen={setTrashOpen} />
      </div>
    </WidgetBox>
  )
}
const PERIOD_EMPTY: Record<NotePeriod, string> = {
  today: t('오늘 손댄 노트가 없습니다.', 'No notes touched today.'),
  week: t('이번 주에 손댄 노트가 없습니다.', 'No notes touched this week.'),
  month: t('이번 달에 손댄 노트가 없습니다.', 'No notes touched this month.'),
  all: '',
}
