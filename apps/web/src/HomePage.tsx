import { useQueries } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { api, changesApi, type ChangesCount, type ProjectState, type RepoSync, type ResearchListItem } from './api'
import { SetupHomeCard } from './SetupChecklist'
import { deadlines, doneByDay, type Loaded } from './homeData'
import { ProjectCard, ProjectRow, type ProjectRowData } from './HomeProjectCard'
import { Icon } from './icons'
import { filterProjects, KIND_FILTERS, kindFilterLabel, lastWorkMs, moveId, PROJECT_KIND_LABEL, PROJECT_STATE_LABEL, PROJECT_STATES, stateCounts, type KindFilter } from './projectProfile'
import { qk } from './queries'
import { WeekCalendar } from './WeekCalendar'
import { josa, t, locale } from './i18n'
import { oneOf, store } from './store'
import { Empty } from './parts/Empty'
import { IconButton } from './parts/Button'
import { MoreMenu } from './parts/MoreMenu'
import { WidgetBox } from './parts/WidgetBox'
import { MoreToggle, useClip, WidgetGrid } from './parts/WidgetGrid'
import { homeDefs } from './homeLayout'
import { AnswersWidget, HomeNotesWidget, MemosWidget } from './HomeWidgets'
import type { WidgetPlace } from '@rw/core'
import { RecommendPapers } from './LibraryHome'
import { PaneHead } from './parts/PageHead'

/**
 * 홈 (10/5 시안 "홈"): 프로젝트 목록(기본) · 카드 보기 → "한 일 달력"(한 주). 12/6부터 위젯 격자(parts/WidgetGrid.tsx, 배치는 설정 ui.layouts.home, 위젯 목록은 homeLayout.ts).
 * 위젯은 모두 같은 틀과 머리줄을 쓴다(parts/WidgetBox.tsx, 12/28 사용자 결정 「안 B」).
 * 거르기는 머리줄의 상태 알약(진행 · 멈춤 · 완료와 수)과 성격 필터(전체 · 연구 · 업무). 분야는 보이기만.
 * 주황 수 = 확인 필요(첫 화면의 확인이 필요한 노트 + 판단할 맡긴 일, 왼쪽 띠의 수와 같음), 「받지 못함」 = 앱이 저절로 받지 못하는 새 커밋(projectProfile.ts pullStuck).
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
  const setView = (v: View) => { setViewState(v); remember(VIEW_KEY, v) }
  const setKind = (v: KindFilter) => { setKindState(v); remember(KIND_KEY, v) }
  const setState = (v: ProjectState) => { setStateState(v); remember(STATE_KEY, v) }

  // 프로젝트마다 요약 · 일지 · GitHub 상태를 화면 캐시(queries.ts)에서 받는다: 파일 알림은 그 프로젝트의 것만 다시 받고(invalidationKeys),
  // 순서만 바뀐 것(카드 끌기)으로는 다시 받지 않는다. GitHub 상태는 원격을 확인하므로(서버가 1분에 한 번까지) 1분이 지난 것만 다시 받는다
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

  // 진행 상태 바꾸기 (12/28, 줄 · 카드의 ⋯): 프로젝트 수정 창과 같은 값에 저장한다. 고른 상태의 목록으로 옮겨 가 이 목록에서 사라지므로 어디 있는지 알린다
  const listNow = useRef(all)
  useEffect(() => { listNow.current = all }, [all])
  const changeState = (r: ResearchListItem, s: ProjectState) => {
    api.setProfile(r.id, { state: s }).then((saved) => {
      onReordered(listNow.current.map((x) => (x.id === saved.id ? saved : x)))
      onSaved(t(`${r.title}: 진행 상태를 「${PROJECT_STATE_LABEL[s]}」${josa(PROJECT_STATE_LABEL[s], '로')} 바꿨습니다. 프로젝트 위젯의 상태 「${PROJECT_STATE_LABEL[s]}」에 있습니다`, `${r.title}: status is now "${PROJECT_STATE_LABEL[s]}". Choose "${PROJECT_STATE_LABEL[s]}" in the Projects widget to see it`))
    }).catch((e: Error) => onSaved(t(`진행 상태를 바꾸지 못했습니다 — ${e.message}`, `Could not change the status: ${e.message}`)))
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
      issues: issues[r.id] ?? 0,
      tasks: judgeTasks[r.id] ?? 0,
      edits: agentEdits[r.id] ?? 0,
      records: askRecords[r.id] ?? 0,
      problems: flowTurns[r.id] ?? 0,
      reviews: reviewDocs[r.id] ?? 0,
      sync: sync ?? null,
      changes: changes[r.id] ?? null,
      onState: (s) => changeState(r, s),
      drag: dragProps(r.id), dropTarget: dropProps(r.id),
      dragging: dragging === r.id, over: over === r.id && dragging !== r.id,
    }
  }

  // 프로젝트 위젯 (12/28 안 B): 머리줄에 상태 알약 · 성격 필터 · ＋ 등록 · ⋯ 보기. 칸보다 길면 들어가는 줄만 보이고 머리줄 「n개 더 보기」로
  // 펴면 목록만 칸 안에서 내린다(머리줄은 고정, 12/6 사용자 결정 「더 보기로 통일」)
  const REGISTER_TIP = t('GitHub 저장소나 이 컴퓨터 폴더에서', 'From a GitHub repository or a folder on this computer')
  const empty = shown.length === 0 && all.length > 0 && <Empty className="hp-empty">{t(`${PROJECT_STATE_LABEL[state]} 중인 ${kind === 'all' ? '' : `${PROJECT_KIND_LABEL[kind]} `}프로젝트가 없습니다.`, `No ${kind === 'all' ? '' : `${PROJECT_KIND_LABEL[kind].toLowerCase()} `}projects with status "${PROJECT_STATE_LABEL[state]}".`)}</Empty>
  const projectsWidget = (
    <WidgetBox className="home-projects" folds ui="프로젝트 위젯" title={t('프로젝트', 'Projects')}
      pick={all.length > 0 && <MoreMenu pop align="start" ui="진행 상태 거르기" tip={t('진행 상태 필터', 'Status filter')} chip={{ label: `${PROJECT_STATE_LABEL[state]} ${counts[state]}` }}
        items={PROJECT_STATES.map((s) => ({ label: PROJECT_STATE_LABEL[s], note: String(counts[s]), checked: state === s, radio: { group: t('진행 상태', 'Status') }, onClick: () => setState(s) }))} />}
      more={<MoreToggle more={fit.more} cut={fit.cut} open={fit.open} ui="프로젝트 더 보기" onToggle={fit.toggle} />}
      actions={all.length > 0 && <>
        <MoreMenu icon={Icon.filter} on={kind !== 'all'} ui="성격 거르기" tip={kind === 'all' ? t('성격 필터', 'Kind filter') : t(`성격 필터: ${kindFilterLabel(kind)}`, `Kind filter: ${kindFilterLabel(kind)}`)} title={t('성격', 'Kind')}
          items={KIND_FILTERS.map((k) => ({ label: kindFilterLabel(k), checked: kind === k, radio: { group: t('성격', 'Kind') }, onClick: () => setKind(k) }))} />
        <IconButton className="tip-end" data-ui="연구 등록 카드" data-tip={t('프로젝트 등록', 'Register project')} aria-label={t('프로젝트 등록', 'Register project')} onClick={onRegister}>{Icon.plus}</IconButton>
        <MoreMenu ui="보기 고르기" tip={t('목록 · 카드 보기', 'List or cards')} title={t('보기', 'View')}
          items={(['list', 'card'] as const).map((v) => ({ label: v === 'list' ? t('목록', 'List') : t('카드', 'Cards'), checked: view === v, radio: { group: t('보기', 'View') }, onClick: () => setView(v) }))} />
      </>}>
      {view === 'list' ? (
        <div ref={fit.ref} className={`hp-rows ${fit.cls}`} role="group" aria-label={t('프로젝트 목록', 'Project list')} data-ui="카드 목록">
          {shown.map((r) => <ProjectRow key={r.id} {...rowOf(r)} />)}
          {empty}
        </div>
      ) : (
        <div ref={fit.ref} className={`hp-scroll ${fit.cls}`}>
          <div className="hp-cards" data-ui="카드 목록">
            {shown.map((r) => <ProjectCard key={r.id} {...rowOf(r)} />)}
          </div>
          {empty}
        </div>
      )}
      {/* 프로젝트가 하나도 없을 때만 본문에 등록 칸을 둔다 (있으면 머리줄 ＋) */}
      {all.length === 0 && <button className="add-card hp-first" data-ui="연구 등록 카드" title={REGISTER_TIP} onClick={onRegister}>{t('＋ 프로젝트 등록', '＋ Register project')}</button>}
    </WidgetBox>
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

