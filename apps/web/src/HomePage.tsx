import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { api, changesApi, type ChangesCount, type ProjectState, type RepoSync, type ResearchListItem } from './api'
import { Card, CardActions } from './parts/Card'
import { CardImage } from './CardImage'
import { cardTime, TagLine } from './parts/cardParts'
import { SetupHomeCard } from './SetupChecklist'
import { initials, projectColor } from './format'
import { deadlines, doneByDay, type Loaded } from './homeData'
import { Icon } from './icons'
import { attentionOf, filterProjects, issueTip, KIND_FILTERS, kindFilterLabel, lastWorkMs, moveId, PROJECT_KIND_LABEL, PROJECT_STATE_LABEL, PROJECT_STATES, stateCounts, type AttentionMark, type KindFilter } from './projectProfile'
import { ProjectStateDot } from './ProjectProfileFields'
import { qk } from './queries'
import { go } from './router'
import { WeekCalendar } from './WeekCalendar'
import { t, plural, locale } from './i18n'
import { oneOf, store } from './store'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { IconButton } from './parts/Button'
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

interface ProjectRowData {
  r: ResearchListItem
  question: string
  image?: string
  last?: number
  error?: string
  mark: AttentionMark
  issues: number
  /** issues 가운데 판단할 맡긴 일 */
  tasks?: number
  /** issues 가운데 에이전트 고침 */
  edits?: number
  /** issues 가운데 에이전트가 물은 기록 */
  records?: number
  problems?: number
  /** issues 가운데 검토할 문서 (12/12) */
  reviews?: number
  sync: RepoSync | null
  /** 내가 변경사항 쪽을 마지막으로 연 뒤 바뀐 것 */
  changes?: ChangesCount | null
  onUpdate(): void
  drag: { draggable: boolean; onDragStart(e: DragEvent): void; onDragEnd(): void }
  dropTarget: { onDragOver(e: DragEvent): void; onDrop(e: DragEvent): void }
  dragging: boolean
  over: boolean
}

const open = (r: ResearchListItem) => { if (r.available) go({ page: 'overview', rid: r.id }) }
const linkProps = (r: ResearchListItem) => ({
  role: 'link' as const, tabIndex: r.available ? 0 : -1,
  onClick: () => open(r),
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(r) },
})
const DRAG_TIP = t('끌어서 순서 바꾸기', 'Drag to reorder')

/** 목록의 한 줄: 상태 기호 · 머리 글자 네모와 이름 · "성격 · 설명" · 분야 · 최근 작업 */
function ProjectRow(p: ProjectRowData) {
  const { r } = p
  return (
    <div className={`hp-row${r.available ? '' : ' off'}${p.dragging ? ' dragging' : ''}${p.over ? ' over' : ''}`} data-ui="프로젝트 카드" data-ui-item={r.title} {...linkProps(r)} {...p.dropTarget}>
      <span className="hp-mark"><Attention {...p} /></span>
      <span className="hp-main">
        {/* 머리 글자 네모를 두 줄 높이로 키우고, 이름과 "성격 · 설명"을 그 오른쪽에 (10/7 작업 탭 시안 "홈") */}
        <span className="card-av hp-av" style={{ background: projectColor(r.id) }} title={DRAG_TIP} aria-hidden {...p.drag}>{initials(r.title)}</span>
        <span className="hp-name" data-ui="프로젝트 이름">
          <span className="t-name" title={r.path.replace(/^\/Users\/[^/]+/, '~')}>{r.title}</span>
        </span>
        <span className="hp-desc" data-ui="한 줄 설명" title={p.question}><b>{PROJECT_KIND_LABEL[r.kind]}</b>{p.question && <> · {p.question}</>}</span>
        {p.error && <span className="error-text">{p.error}</span>}
      </span>
      <span className="hp-fields"><TagLine tags={r.fields.map((f) => ({ key: f, label: f, cls: 'tag label' }))} /></span>
      <span className="hp-time">{p.last ? cardTime(p.last) : ''}</span>
    </div>
  )
}

/**
 * 프로젝트 카드 (10/5 시안 "프로젝트 카드"): 왼쪽 위에서 아래까지 프로젝트 색 영역 + 가운데 그림(없으면 색만, 머리 글자 없음).
 * 색 영역을 잡아 끌어 순서를 바꾼다. 제목 · 한 줄 설명 · [성격] 네모 이름표 + 분야 한 줄 · 바닥 줄 최근 시각 · 상태 기호.
 */
type ProjectCardProps = (ProjectRowData & { preview?: false }) | (
  Pick<ProjectRowData, 'r' | 'question' | 'image' | 'last' | 'error'>
  & Partial<Pick<ProjectRowData, 'mark' | 'issues' | 'tasks' | 'edits' | 'records' | 'problems' | 'reviews' | 'sync'>>
  & { preview: true; pc?: string }
)

export function ProjectCard(p: ProjectCardProps) {
  const { r } = p
  const fields = r.fields.map((f) => ({ key: f, label: f, cls: 'tag label' }))
  const mark = <Attention mark={p.mark ?? null} issues={p.issues ?? 0} tasks={p.tasks ?? 0} edits={p.edits ?? 0} records={p.records ?? 0} problems={p.problems ?? 0} reviews={p.reviews ?? 0} sync={p.sync ?? null} onUpdate={p.preview ? undefined : p.onUpdate} />
  // 카드 틀 (12/1 「카드 통일」 가 여는 카드, 미리보기 왼쪽): 왼쪽 프로젝트 색 칸과 그림(끌어 순서 바꾸기) · 상단줄 [확인 필요 점] 이름 [성격] … [업데이트] ·
  // 본문줄 한 줄 설명과 분야 태그 · 하단줄 최근 시각(또는 변경사항 수) · 진행 상태
  return (
    <Card link={r.available && !p.preview} pvLeft className={`pcard${r.available ? '' : ' off'}${p.preview ? ' preview' : ''}${!p.preview && p.dragging ? ' dragging' : ''}${!p.preview && p.over ? ' over' : ''}`} data-ui={p.preview ? '프로젝트 카드 미리보기' : '프로젝트 카드'} data-ui-item={r.title}
      style={{ ['--pc' as string]: (p.preview && p.pc) || projectColor(r.id) }} {...(p.preview ? {} : { ...linkProps(r), ...p.dropTarget })}
      preview={<span className="pcard-band" title={p.preview ? undefined : DRAG_TIP} {...(p.preview ? {} : p.drag)}>
        {p.image && <CardImage image={p.image} legacyUrl={api.imageUrl(r.id, p.image)} />}
      </span>}
      top={<>
        {p.mark === 'check' && mark}
        <span className="kcard-title pcard-title" data-ui="프로젝트 이름" title={r.path.replace(/^\/Users\/[^/]+/, '~')}>{r.title}</span>
        <Tag line>{PROJECT_KIND_LABEL[r.kind]}</Tag>
        {p.mark && p.mark !== 'check' && <CardActions>{mark}</CardActions>}
      </>}
      bottom={<>
        {!p.preview && p.changes?.count
          ? <span data-ui="변경사항 수" title={t('내가 마지막으로 본 뒤 변경사항 (프로젝트 정보 › 변경사항)', 'Changed since you last looked (Project info › Changes)')}><b>{t(`변경사항 ${p.changes.count}`, `Changes ${p.changes.count}`)}</b>{p.changes.last && ` · ${cardTime(Date.parse(p.changes.last))}`}</span>
          : p.last ? <span className="kcard-when">{t(`최근 ${cardTime(p.last)}`, `Last ${cardTime(p.last)}`)}</span> : null}
        {r.state !== 'active' && <span className="kc-state"><ProjectStateDot state={r.state} /></span>}
      </>}>
      <span className="pcard-desc" data-ui="한 줄 설명" title={p.question}>{p.question || ' '}</span>
      {fields.length > 0 && <TagLine tags={fields} />}
      {p.error && <span className="error-text">{p.error}</span>}
    </Card>
  )
}

/** 상태 기호 하나. 업데이트 필요이고 앱에서 받을 수 있으면(빨리 감기만) 누르면 받는다 */
function Attention({ mark, issues, tasks = 0, edits = 0, records = 0, problems = 0, reviews = 0, sync, onUpdate }: Pick<ProjectRowData, 'mark' | 'issues' | 'tasks' | 'edits' | 'records' | 'problems' | 'reviews' | 'sync'> & { onUpdate?(): void }) {
  if (!mark) return null
  const tip0 = issueTip(tasks, edits, records, problems, reviews)
  const checkTip = t(`확인 필요 — ${tip0}`, `Needs review: ${tip0}`)
  const updateReason = sync?.ahead ? t(' · 이 컴퓨터에 커밋이나 변경이 있어 터미널에서 git pull', ' · this computer has commits or changes, so run git pull in a terminal')
    : sync?.conflictCount ? t(` · 이 컴퓨터의 변경과 겹치는 파일: ${sync.conflicts.join(', ')}${sync.conflictCount > sync.conflicts.length ? ` 외 ${sync.conflictCount - sync.conflicts.length}개` : ''} (터미널에서 합치기)`, ` · Files overlapping with changes on this computer: ${sync.conflicts.join(', ')}${sync.conflictCount > sync.conflicts.length ? ` and ${sync.conflictCount - sync.conflicts.length} more` : ''} (merge in a terminal)`)
      : sync?.canUpdate && onUpdate ? t(' (누르면 받습니다)', ' (click to pull)') : ''
  const updateTip = sync?.defaultBranch
    ? t(`업데이트 필요 — 이 폴더가 ${sync.defaultBranch}가 아닌 ${sync.branch} 브랜치에 있어 자동으로 받기와 기록 올리기를 멈췄습니다 (터미널에서 git switch ${sync.defaultBranch})`, `Needs update: this folder is on the ${sync.branch} branch, not ${sync.defaultBranch}, so automatic pulls and record pushes are paused (run git switch ${sync.defaultBranch} in a terminal)`)
    : sync ? t(`업데이트 필요 — GitHub에 새 커밋 ${sync.behind}개${updateReason}`, `Needs update: ${plural(sync.behind, 'new commit')} on GitHub${updateReason}`) : ''
  if (mark === 'check') return <span className="turn-dot" role="img" aria-label={checkTip} title={checkTip} />
  const tip = mark === 'both' ? `${checkTip}\n${updateTip}` : updateTip
  const icon: ReactNode = <>{Icon.sync}{mark === 'both' && <span className="turn-dot am-badge" aria-hidden />}</>
  return sync?.canUpdate && !sync.defaultBranch && onUpdate
    ? <IconButton sm className="am-sync" aria-label={tip} title={tip} onClick={(e) => { e.stopPropagation(); onUpdate() }} onKeyDown={(e) => e.stopPropagation()}>{icon}</IconButton>
    : <span className="am-sync" role="img" aria-label={tip} title={tip}>{icon}</span>
}

/** 기호 뜻 (목록 오른쪽 아래) */
function Legend({ view }: { view: View }) {
  return (
    <p className="hp-legend" aria-label={t('상태 기호와 순서 바꾸기', 'Status marks and reordering')}>
      <span data-ui="프로젝트 순서 안내">{view === 'card' ? t('색 띠를 끌어 순서 바꾸기', 'Drag the color band to reorder') : t('이니셜 아이콘을 끌어 순서 바꾸기', 'Drag the initials square to reorder')}</span>
      <span><span className="turn-dot" aria-hidden />{t('확인 필요', 'Needs review')}</span>
      <span><span className="am-sync" aria-hidden>{Icon.sync}</span>{t('업데이트 필요', 'Needs update')}</span>
      <span><span className="am-sync" aria-hidden>{Icon.sync}<span className="turn-dot am-badge" /></span>{t('둘 다', 'Both')}</span>
    </p>
  )
}
