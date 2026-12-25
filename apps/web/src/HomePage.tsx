import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type DragEvent } from 'react'
import { api, changesApi, type ChangesCount, type ProjectState, type RepoSync, type ResearchListItem } from './api'
import { SetupHomeCard } from './SetupChecklist'
import { deadlines, doneByDay, type Loaded } from './homeData'
import { ProjectCard, ProjectRow, type ProjectRowData } from './HomeProjectCard'
import { Icon } from './icons'
import { attentionOf, filterProjects, KIND_FILTERS, kindFilterLabel, lastWorkMs, moveId, PROJECT_KIND_LABEL, PROJECT_STATE_LABEL, PROJECT_STATES, stateCounts, type KindFilter } from './projectProfile'
import { qk } from './queries'
import { WeekCalendar } from './WeekCalendar'
import { t, locale } from './i18n'
import { oneOf, store } from './store'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { MoreToggle, useClip, WidgetGrid } from './parts/WidgetGrid'
import { homeDefs } from './homeLayout'
import { AnswersWidget, HomeNotesWidget, MemosWidget } from './HomeWidgets'
import type { WidgetPlace } from '@rw/core'
import { RecommendPapers } from './LibraryHome'
import { PaneHead, SecHead } from './parts/PageHead'


/**
 * 홈 (10/5 시안 "홈"): 프로젝트 목록(기본) · 카드 보기 → "한 일 달력"(한 주). 12/6부터 위젯 격자(parts/WidgetGrid.tsx, 배치는 설정 ui.layouts.home, 위젯 목록은 homeLayout.ts).
 * 거르기는 왼쪽 성격(전체 · 연구 · 업무), 오른쪽 진행 상태(진행 · 멈춤 · 완료). 분야는 보이기만.
 * 상태 기호: 주황 점 = 확인 필요(첫 화면의 확인이 필요한 노트 + 판단할 맡긴 일, 왼쪽 띠의 수와 같음), 돌아가는 화살표 = 업데이트 필요(GitHub에 받을 새 커밋).
 * 순서는 카드 왼쪽 색 영역(목록은 머리 글자 네모)을 잡아 끌어 바꾸고, 왼쪽 띠도 그 순서를 따른다.
 */
type View = 'list' | 'card'
const VIEW_KEY = 'rw-home-view'
const KIND_KEY = 'rw-home-kind'
const STATE_KEY = 'rw-home-state'
/** 옛 맨 글도 그대로 읽는다. 기억 못 해도 된다 */
export const read = <T extends string>(key: string, ok: readonly T[], fallback: T): T => store.get(key, fallback, oneOf(ok))
const remember = (key: string, v: string) => store.set(key, v)

export function HomePage({ researches: all, issues, judgeTasks = {}, agentEdits = {}, askRecords = {}, flowTurns = {}, reviewDocs = {}, layout, onLayout, onReordered, onRegister, onSaved }: {
  researches: ResearchListItem[]
  /** 프로젝트마다 확인이 필요한 보조 노트 수 (왼쪽 띠의 수) */
  issues: Record<string, number>
  /** issues 가운데 판단할 맡긴 일의 수 (툴팁 내역) */
  judgeTasks?: Record<string, number>
  /** issues 가운데 에이전트 고침 검토 · 고치기 요청의 수 (툴팁 내역, 10/8) */
  agentEdits?: Record<string, number>
  /** issues 가운데 에이전트가 물은 기록의 수 (툴팁 내역, 10/15) */
  askRecords?: Record<string, number>
  /** issues 가운데 결정을 기다리는 흐름의 수 (툴팁 내역, 11/11) */
  flowTurns?: Record<string, number>
  /** issues 가운데 검토할 문서의 수 (툴팁 내역, 12/12 명세 59) */
  reviewDocs?: Record<string, number>
  /** 설정에 남은 홈 위젯 배치 (ui.layouts.home, 없으면 기본) */
  layout?: readonly WidgetPlace[]
  onLayout(next: WidgetPlace[] | undefined): void
  onReordered(list: ResearchListItem[]): void
  onRegister(): void
  onSaved(msg: string): void
}) {

  const [view, setViewState] = useState<View>(() => read(VIEW_KEY, ['list', 'card'] as const, 'list'))
  const [kind, setKindState] = useState<KindFilter>(() => read(KIND_KEY, KIND_FILTERS, 'all'))
  const [state, setStateState] = useState<ProjectState>(() => read(STATE_KEY, PROJECT_STATES, 'active'))
  // 새 프로젝트는 진행으로 등록되므로 등록 카드는 진행 목록에만 (10/15 피드백)
  const canAdd = state === 'active' || all.length === 0
  const setView = (v: View) => { setViewState(v); remember(VIEW_KEY, v) }
  const setKind = (v: KindFilter) => { setKindState(v); remember(KIND_KEY, v) }
  const setState = (v: ProjectState) => { setStateState(v); remember(STATE_KEY, v) }

  // 프로젝트마다 요약 · 일지 · GitHub 상태를 화면 캐시(queries.ts)에서 받는다: 파일 알림은 그 프로젝트의 것만 다시 받고(invalidationKeys),
  // 순서만 바뀐 것(카드 끌기)으로는 다시 받지 않는다. GitHub 상태는 원격을 확인하므로(서버가 1분에 한 번까지) 1분이 지난 것만 다시 받는다
  const client = useQueryClient()
  const available = all.filter((x) => x.available)
  const summaryQs = useQueries({ queries: available.map((r) => ({ queryKey: qk.summary(r.id), queryFn: () => api.research(r.id).summary() })) })
  const journalQs = useQueries({ queries: available.map((r) => ({ queryKey: qk.journal(r.id, 365), queryFn: () => api.research(r.id).journal(365) })) })
  const syncQs = useQueries({ queries: available.map((r) => ({ queryKey: qk.sync(r.id), queryFn: () => api.research(r.id).sync(true).catch(() => null), staleTime: 60_000 })) })
  // 카드 바닥 줄 "변경사항 N": 내가 그 프로젝트의 변경사항 쪽을 마지막으로 연 뒤 바뀐 것 (10/27)
  const changeQs = useQueries({ queries: available.map((r) => ({ queryKey: qk.changesCount(r.id), queryFn: () => changesApi(r.id).count().catch(() => null) })) })
  const changes: Record<string, ChangesCount | null | undefined> = Object.fromEntries(available.map((r, i) => [r.id, changeQs[i]!.data]))
  const stamp = [...summaryQs, ...journalQs].map((q) => `${q.dataUpdatedAt}:${q.errorUpdatedAt}`).join() + available.map((r) => r.id).join()
  const loaded = useMemo(() => {
    const out: Record<string, Loaded | Error> = {}
    available.forEach((r, i) => {
      const s = summaryQs[i]!, j = journalQs[i]!
      if (s.error || j.error) out[r.id] = (s.error ?? j.error) as Error
      else if (s.data && j.data) out[r.id] = { summary: s.data, entries: j.data.entries }
    })
    return out
  }, [stamp]) // eslint-disable-line react-hooks/exhaustive-deps
  const syncs: Record<string, RepoSync | null> = Object.fromEntries(available.flatMap((r, i) => syncQs[i]!.data !== undefined ? [[r.id, syncQs[i]!.data ?? null]] : []))

  const counts = useMemo(() => stateCounts(all, kind), [all, kind])
  const shown = useMemo(() => filterProjects(all, kind, state), [all, kind, state])
  const byDay = useMemo(() => doneByDay(shown, loaded), [shown, loaded])
  const dues = useMemo(() => deadlines(shown, loaded), [shown, loaded])

  // 끌어서 순서 바꾸기: 끄는 동안 놓을 자리를 표시하고, 놓으면 설정에 저장한다
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // 칸에 들어가지 않는 프로젝트: 줄 · 카드를 세고, 빈 안내는 숨기기만 (12/6 「더 보기로 통일」). 등록은 내리는 곳 밖이라 늘 보인다
  // 보기 · 필터를 바꾸면 접는다
  const fit = useClip('.hp-rows > .hp-row, .hp-cards > .pcard', '.hp-empty', `${view}|${kind}|${state}`)
  const drop = (to: string) => {
    const from = dragging
    setDragging(null); setOver(null)
    if (!from || from === to) return
    const ids = moveId(all.map((r) => r.id), from, to)
    const byId = new Map(all.map((r) => [r.id, r]))
    onReordered(ids.map((id) => byId.get(id)!))
    api.setOrder(ids).then((r) => onReordered(r.researches)).catch((e: Error) => onSaved(t(`순서를 저장하지 못했습니다 — ${e.message}`, `Could not save the order: ${e.message}`)))
  }
  const dragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDragging(id) },
    onDragEnd: () => { setDragging(null); setOver(null) },
  })
  const dropProps = (id: string) => ({
    onDragOver: (e: DragEvent) => { if (dragging) { e.preventDefault(); if (over !== id) setOver(id) } },
    onDrop: (e: DragEvent) => { e.preventDefault(); drop(id) },
  })

  const update = (rid: string) => {
    api.research(rid).update().then((s) => { client.setQueryData(qk.sync(rid), s); onSaved(t('GitHub의 새 커밋을 받았습니다', 'Pulled new commits from GitHub')) })
      .catch((e: Error) => onSaved(t(`받지 못했습니다 — ${e.message}`, `Could not pull: ${e.message}`)))
  }
  const rowOf = (r: ResearchListItem): ProjectRowData => {
    const l = loaded[r.id]
    const sync = syncs[r.id]
    return {
      r,
      question: l && !(l instanceof Error) ? l.summary.research.question : '',
      image: l && !(l instanceof Error) ? l.summary.research.image : undefined,
      last: l && !(l instanceof Error) ? lastWorkMs(l.entries) : undefined,
      error: l instanceof Error ? l.message : r.problem,
      // 기본 브랜치가 아닌 폴더는 새 커밋이 없어도 업데이트 기호로 알린다 (저절로 받기 · 기록 올리기가 멈춤, 10/22)
      mark: attentionOf(issues[r.id] ?? 0, sync?.defaultBranch ? Math.max(1, sync.behind) : sync?.behind ?? 0),
      issues: issues[r.id] ?? 0,
      tasks: judgeTasks[r.id] ?? 0,
      edits: agentEdits[r.id] ?? 0,
      records: askRecords[r.id] ?? 0,
      problems: flowTurns[r.id] ?? 0,
      reviews: reviewDocs[r.id] ?? 0,
      sync: sync ?? null,
      changes: changes[r.id] ?? null,
      onUpdate: () => update(r.id),
      drag: dragProps(r.id), dropTarget: dropProps(r.id),
      dragging: dragging === r.id, over: over === r.id && dragging !== r.id,
    }
  }

  // 프로젝트 위젯: 그 전 홈의 프로젝트 절 그대로(보기 · 거르기 · 목록이나 카드 · 기호 뜻). 칸보다 길면 들어가는 줄만 보이고 머리줄 「프로젝트 n개 더 보기」로
  // 펴면 목록만 칸 안에서 내린다(머리 · 거르기 · 기호 뜻 · 표 머리는 고정, 12/6 사용자 결정 「더 보기로 통일」)
  const projectsWidget = (
    <section className="home-projects" data-ui="프로젝트 카드">
      <SecHead className="hp-head">
        <h2>{t('프로젝트', 'Projects')}</h2>
        <Segmented className="hp-view" role="radiogroup" aria-label={t('보기', 'View')} data-ui="보기 고르기">
          {(['list', 'card'] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v === 'list' ? t('목록', 'List') : t('카드', 'Cards')}</button>
          ))}
        </Segmented>
        <span className="sp" />
        <MoreToggle more={fit.more} cut={fit.cut} open={fit.open} noun={t('프로젝트', 'projects')} ui="프로젝트 더 보기" onToggle={fit.toggle} />
      </SecHead>
      {all.length > 0 && (
        <div className="hp-filters">
          <Segmented role="radiogroup" aria-label={t('성격 필터', 'Kind filter')} data-ui="성격 거르기">
            {KIND_FILTERS.map((k) => <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{kindFilterLabel(k)}</button>)}
          </Segmented>
          <Segmented role="radiogroup" aria-label={t('진행 상태 필터', 'Status filter')} data-ui="진행 상태 거르기">
            {PROJECT_STATES.map((s) => <button key={s} role="radio" aria-checked={state === s} className={state === s ? 'on' : ''} onClick={() => setState(s)}>{PROJECT_STATE_LABEL[s]} <span className="count">{counts[s]}</span></button>)}
          </Segmented>
        </div>
      )}
      {/* 내리는 곳은 프로젝트 줄 · 카드만: 표 머리와 아래 「＋ 프로젝트 등록」은 그 밖에 고정 (12/6 사용자 결정 「등록 영역 위까지가 스크롤 영역」) */}
      {view === 'list' ? (
        <div className="hp-list" role="table" aria-label={t('프로젝트 목록', 'Project list')} data-ui="카드 목록">
          <div className="hp-row hp-th" role="row">
            <span role="columnheader">{t('상태', 'Status')}</span><span role="columnheader">{t('프로젝트', 'Project')}</span><span role="columnheader">{t('분야', 'Field')}</span><span role="columnheader" className="hp-time">{t('최근 작업', 'Last worked')}</span>
          </div>
          <div ref={fit.ref} className={`hp-rows ${fit.cls}`} role="rowgroup">
            {shown.map((r) => <ProjectRow key={r.id} {...rowOf(r)} />)}
            {shown.length === 0 && all.length > 0 && <Empty className="hp-empty">{t(`${PROJECT_STATE_LABEL[state]} 중인 ${kind === 'all' ? '' : `${PROJECT_KIND_LABEL[kind]} `}프로젝트가 없습니다.`, `No ${kind === 'all' ? '' : `${PROJECT_KIND_LABEL[kind].toLowerCase()} `}projects with status "${PROJECT_STATE_LABEL[state]}".`)}</Empty>}
          </div>
          {canAdd && <button className="hp-row hp-add" data-ui="연구 등록 카드" title={t('GitHub 저장소나 이 컴퓨터 폴더에서', 'From a GitHub repository or a folder on this computer')} onClick={onRegister}>{t('＋ 프로젝트 등록', '＋ Register project')}</button>}
        </div>
      ) : (<>
        <div ref={fit.ref} className={`hp-scroll ${fit.cls}`}>
          <div className="hp-cards" data-ui="카드 목록">
            {shown.map((r) => <ProjectCard key={r.id} {...rowOf(r)} />)}
          </div>
          {shown.length === 0 && all.length > 0 && <Empty className="hp-empty">{t(`${PROJECT_STATE_LABEL[state]} 중인 ${kind === 'all' ? '' : `${PROJECT_KIND_LABEL[kind]} `}프로젝트가 없습니다.`, `No ${kind === 'all' ? '' : `${PROJECT_KIND_LABEL[kind].toLowerCase()} `}projects with status "${PROJECT_STATE_LABEL[state]}".`)}</Empty>}
        </div>
        {canAdd && <button className="add-card hp-add-bar" data-ui="연구 등록 카드" title={t('GitHub 저장소나 이 컴퓨터 폴더에서', 'From a GitHub repository or a folder on this computer')} onClick={onRegister}>{t('＋ 프로젝트 등록', '＋ Register project')}</button>}
      </>)}
      {/* 기호 뜻은 스크롤 밖 (12/6: 위젯 머리 · 끝줄은 고정, 목록만 내린다) */}
      {all.length > 0 && <Legend view={view} />}
    </section>
  )

  // 위젯 격자 (12/6, 설정 ui.layouts.home): 기본은 프로젝트 → 한 일 달력. 달력 메모 · 답할 것 · 최근 노트는 「+ 위젯」으로 더한다
  const defs = homeDefs({
    projects: () => projectsWidget,
    calendar: () => <WeekCalendar byDay={byDay} deadlines={dues} rids={shown.map((r) => r.id)} onCopied={onSaved} />,
    memos: () => <MemosWidget />,
    answers: () => <AnswersWidget projects={all} />,
    recommend: () => <RecommendPapers info={null} onSaved={onSaved} home />,
    notes: (p) => <HomeNotesWidget projects={all} period={p.period} amount={p.amount} />,
  })

  return (
    <main className="stage full" data-ui="홈">
      <section className="pane">
        <PaneHead ui="머리줄">
          <span className="crumb" data-ui="위치 표시">{t(`${new Date().getMonth() + 1}월 ${new Date().getDate()}일`, new Date().toLocaleDateString(locale(), { month: 'short', day: 'numeric' }))}</span>
        </PaneHead>
        <div className="scroll">
          <div className="page-body home-body">
            {/* 알림은 격자 위 (위젯이 아님): 시작 준비가 남았거나 다른 컴퓨터에서 받을 프로젝트가 있을 때만 (10/22 피드백 "상단에 두자", 12/6) */}
            <SetupHomeCard />
            {all.length === 0 && (
              <p className="h-sub" data-ui="첫 안내">{t('아래 「프로젝트 등록」에서 새로 만들거나, 쓰던 GitHub 저장소나 폴더를 가져와 시작하세요. 가져온 저장소는 옮기지 않고 그 안에 workbench/ 폴더만 만듭니다.', 'Start with Register project below: start a new one, or bring in a GitHub repository or folder you already have. A repository you bring in stays where it is; only a workbench/ folder is created inside it.')}</p>
            )}
            <WidgetGrid defs={defs} layout={layout} onLayout={onLayout} ui="홈 위젯" className="home-grid" />
          </div>
        </div>
      </section>
    </main>
  )
}

/** 기호 뜻 (목록 오른쪽 아래) */
function Legend({ view }: { view: View }) {
  return (
    <p className="hp-legend" aria-label={t('상태 기호와 순서 바꾸기', 'Status marks and reordering')}>
      <span className="hp-drag" data-ui="프로젝트 순서 안내">{view === 'card' ? t('색 띠를 끌어 순서 바꾸기', 'Drag the color band to reorder') : t('이니셜 아이콘을 끌어 순서 바꾸기', 'Drag the initials square to reorder')}</span>
      <span><span className="turn-dot" aria-hidden />{t('확인 필요', 'Needs review')}</span>
      <span><span className="am-sync" aria-hidden>{Icon.sync}</span>{t('업데이트 필요', 'Needs update')}</span>
      <span><span className="am-sync" aria-hidden>{Icon.sync}<span className="turn-dot am-badge" /></span>{t('둘 다', 'Both')}</span>
    </p>
  )
}
