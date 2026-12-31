import { SubjectNames, SubjectPicker, useSubjects, LibrarySubjectSide } from './SubjectPicker'
import { subjectsApi, matchesSubject } from './api/subjects'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { figuresApi, LIBRARY_SCOPE, type FigureList, type FigureRow } from './api'
import { FIGURES_CHANGED, embedOf, forgetFigures, useFigureList, useFigureListState } from './figureEmbed'
import { Card } from './parts/Card'
import { CardGrid } from './parts/CardGrid'
import { AddRow } from './parts/AddRow'
import { FindBox } from './parts/FindBox'
import { ListArea } from './parts/ListArea'
import { MemoText } from './memo'
import { ListTable, type ColumnWidths, type ListColumn } from './parts/ListTable'
import { HeadPick, PageHead, type ListView, PaneHead } from './parts/PageHead'
import { FigurePreview, redrawTikz } from './FigurePreview'
import { TexAsk } from './texStatus'
import { Icon } from './icons'
import { InfoSection, routeOfNote } from './RightSidebar'
import { BasicInfo, InfoActs, InfoFacts, lastChangeText, useLastChange } from './DocInfo'
import { go } from './router'
import { figureListFilter, rememberFigureList, showFigure, takeFigureInfo } from './figureView'
import { cardOrder } from './figureOrder'
import { like, obj, store } from './store'
import { eulReul, plural, revealLabel, t } from './i18n'
import { askConfirm } from './askText'
import { useQueryClient } from '@tanstack/react-query'
import { qk } from './queries'
import { NoLibraryActions } from './LibraryLink'
import { mergeFields } from './mergeEdit'
import { keptDrafts, markTyped } from './unsent'
import { InfoOrAgent } from './AgentSide'
import { openRight } from './noteScreen'
import { Empty } from './parts/Empty'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { canEditSource, FigureSourceEdit, NewTikzFigure } from './FigureSourceEdit'
import { FigureImportDialog, FigureOutputCard, matchFigureOutput, useAskingImport, useFigureOutputs } from './FigureOutputs'
import type { FigureOutput } from './api'
import { Banner } from './parts/Banner'
import { LibrarySide, type LibraryRow } from './LibrarySide'

/**
 * 그림 라이브러리 (10/4 19:10 피드백 "반복해서 쓰는 그림을 공용 자산으로"). 12/9 사용자 결정: 화면 이름은 「작업물」(레일 · 사이드바 · 머리줄), 주소 · 저장 위치는 그대로.
 * - 공용 shared-library/figures/, 프로젝트 전용 workbench/figures/. 이름과 설명은 그 폴더의 figures.yaml.
 * - 10/6 L2: 첫 화면은 LibraryHome.tsx, 이 파일은 "목록". 표 | 카드(기본), 보기 단추는 머리줄 가운데. 정렬은 표는 머리를 누르고(경계를 끌면 폭),
 *   카드는 오른쪽 「정렬」 상자(이름 · 최근 더한 순). 머리줄 · 찾기 칸 · 표 · 더하기 · 카드 격자는 목록 페이지 부품(parts/, 12/5).
 * - 찾기는 본문 맨 위 가운데(첫 화면 · 목록, 11/29 결정: 사이드바의 늘 열린 찾기 입력란을 옮김, 지식 · 논문과 같은 .pf-box). 첫 화면에서 적으면 목록으로 가서 거른다.
 * - 왼쪽 사이드바: 맨 위 "작업물 라이브러리"(첫 화면) · "목록 n", 공용 · 쓰는 노트 없음, 분류, 프로젝트별.
 *   프로젝트 줄을 고르면 그 프로젝트 전용 그림과 그림 형식인 작업물(FigureOutputs.tsx, 12/9)을 함께 보인다. 줄의 수도 둘을 더한 것이다.
 *   「목록」은 모든 그림 뒤에 모든 프로젝트의 그림 형식 작업물을 잇는다(명세 51 C). 「목록」 줄과 머리줄의 수도 둘을 더한 것이다. 다른 거르기에는 작업물을 넣지 않는다.
 *   첫 화면 점검 · 통계에서 오는 거르기(원본 종류 · 그림으로 못 바꾼 tikz)는 사이드바에 줄을 두지 않고 머리줄에 이름을 보인다.
 * - 카드·줄을 누르면 그림 보기(#/figures/open/<그림>, 10/15 피드백 "크게 보는 화면" B′): 본문에 크게, 아래에 보던 목록 한 줄, 오른쪽 사이드바에
 *   설명 · 노트에 넣는 글 ![[이름]] · 쓰는 노트 · 원본 고치기 · 파일 경로. ← →로 앞뒤 그림, Esc로 목록.
 *   11/29 틀: 그 칸은 앱 오른쪽 사이드바의 「정보」 칸(오른쪽 레일 · 상단바 단추로 여닫음, 닫기 ×는 뺌). 카드 · 줄을 고르면 정보 칸이 열린다.
 * - 더하기: 맨 앞 점선 카드(표는 맨 위 줄)에 tikz · svg · png · pdf 파일을 끌어다 놓는다.
 */

const QUERY = 'rw-figures-query'
let query = ''
const setQuery = (q: string) => { query = q; window.dispatchEvent(new Event(QUERY)) }
function useQuery(): string {
  const [q, setQ] = useState(query)
  useEffect(() => {
    const on = () => setQ(query)
    window.addEventListener(QUERY, on)
    return () => window.removeEventListener(QUERY, on)
  }, [])
  return q
}

/** 거르기: library · unused · tikz · svg · photo · pdf · broken · project:<id>. 없으면 모든 그림.
 *  서버 figures.ts figureBrief(첫 화면 숫자)와 같은 조건이다. side: 사이드바에 줄을 둘지 */
export const FIGURE_FILTERS: { id: string; label: string; ko: string; side: boolean; test(f: FigureRow): boolean }[] = [
  { id: 'library', label: t('공용', 'Shared'), ko: '공용', side: true, test: (f) => f.scope === LIBRARY_SCOPE },
  { id: 'unclassified', label: t('분류 없음', 'No subject'), ko: '분류 없음', side: false, test: (f) => !f.subjects?.length },
  { id: 'unused', label: t('쓰는 노트 없음', 'Not used in notes'), ko: '쓰는 노트 없음', side: true, test: (f) => f.uses.length === 0 },
  { id: 'tikz', label: 'tikz', ko: 'tikz', side: false, test: (f) => f.kind === 'tikz' },
  { id: 'svg', label: 'svg', ko: 'svg', side: false, test: (f) => f.kind === 'svg' },
  { id: 'photo', label: t('사진', 'Photo'), ko: '사진', side: false, test: (f) => f.kind === 'png' || f.kind === 'jpg' },
  { id: 'pdf', label: 'pdf', ko: 'pdf', side: false, test: (f) => f.kind === 'pdf' },
  { id: 'broken', label: t('그림으로 못 바꾼 tikz', 'tikz that failed to render'), ko: '그림으로 못 바꾼 tikz', side: false, test: (f) => !!f.broken },
]
const FILTERS = FIGURE_FILTERS
const filterTest = (id?: string): ((f: FigureRow) => boolean) => {
  if (id?.startsWith('subject:')) return (f) => matchesSubject(f.subjects, id.slice(8))
  if (id?.startsWith('project:')) { const rid = id.slice(8); return (f) => f.scope === rid }
  return FILTERS.find((x) => x.id === id)?.test ?? (() => true)
}

/** 찾기: 이름 · 설명 · 파일 이름 (낱말마다 모두 맞아야) */
export function matchFigure(f: FigureRow, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = [f.name, f.description ?? '', f.file].join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}

export const scopeTitle = (data: Pick<FigureList, 'projects'> | null, scope: string) => (scope === LIBRARY_SCOPE ? t('공용', 'Shared') : data?.projects.find((p) => p.id === scope)?.title ?? scope)
const usesLabel = (n: number) => (n ? t(`노트 ${n}개`, plural(n, 'note')) : t('쓰는 노트 없음', 'Not used in notes'))

export function FiguresSide({ filter, list }: { filter?: string; list: boolean }) {
  const data = useFigureList()
  const figs = data?.figures ?? []
  const outs = useFigureOutputs().data?.outputs ?? []
  const row = (id: string, label: string, n: number, title?: string, ui = label): LibraryRow => ({ key: id, label, n: data ? n : undefined, on: filter === id, title, ui: '그림 거르기', item: ui, go: () => go({ page: 'figures', filter: id }) })
  return (
    <LibrarySide title={t('작업물', 'Outputs')} ui="그림 목록 거르기"
      home={{ key: 'home', icon: Icon.outputs, label: t('작업물 라이브러리', 'Output library'), on: !list, ui: '작업물 라이브러리 줄', title: t('최근 더한 그림 · 점검 · 통계', 'Recently added figures · Checks · Stats'), go: () => go({ page: 'figures' }) }}
      list={{ key: 'list', label: t('목록', 'List'), n: data ? figs.length + outs.length : undefined, on: list && !filter, ui: '목록 줄', title: t('모든 그림과 프로젝트의 그림 형식 작업물 (카드 · 표)', 'All figures and figure-format project outputs (cards · table)'), go: () => go({ page: 'figures', list: true }) }}
      kinds={FILTERS.filter((f) => f.side).map((f) => row(f.id, f.label, figs.filter(f.test).length, undefined, f.ko))}
      subjects={<LibrarySubjectSide kind="figures" filter={filter} />}
      projects={data?.projects.map((p) => row(`project:${p.id}`, p.title, figs.filter((f) => f.scope === p.id).length + outs.filter((o) => o.rid === p.id).length, p.id))} />
  )
}

/** 첫 화면의 찾기 칸에서 적어 목록으로 왔으면 목록의 찾기 칸이 이어서 받는다 (옮기지 못했으면 바로 내린다) */
let focusOnList = false
const LIST_HASH = '#/figures/list'
/** 첫 화면에서 적고 목록으로 옮기기까지 (ms): 앞 글자 확정 뒤 다음 글자 조합이 따로 와도 그 안에 들게 */
const MOVE_AFTER = 80

/**
 * 그림 찾기 칸 (11/29 결정 「세 라이브러리 사이드바를 같은 차례로」): 첫 화면 · 목록 맨 위 가운데, 지식 · 논문 찾기 칸과 같은 찾기 칸 부품(FindBox: 돋보기 · 「/」).
 * 찾는 것(matchFigure: 이름 · 설명 · 파일 이름)과 기억하는 글(query, 목록을 다시 열어도 남음)은 사이드바에 있을 때와 같다.
 * 첫 화면에서 글을 적으면 목록으로 가서 거른다(지식 · 논문 첫 화면은 칸 아래에 결과를 띄우고 옮기지 않아, 같은 방식이 없다).
 *  - 한글을 조합하는 중에는 옮기지 않는다. 조합이 끝나면 한 박자 뒤에, 그사이 다음 글자 조합이 시작되지 않았을 때만 옮긴다(「고린」처럼 한 키에 앞 글자가 끝나고 뒤 글자가 시작될 때 칸이 바뀌며 글자가 갈라지지 않게). 마지막 글자가 조합 중이면 Enter로 옮긴다.
 *  - 빈 글(× · 지우기)로는 옮기지 않는다. Esc는 글을 비우지 않고 칸에서 나가기만 한다(사이드바에 있을 때와 같게).
 */
export function FigureFind({ list }: { list: boolean }) {
  const q = useQuery()
  const input = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  useEffect(() => {
    const el = input.current
    if (!list || !focusOnList || !el) return
    focusOnList = false
    if (!el.value) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    markTyped(el) // 첫 화면에서 적어 온 글도 보내지 않은 글로 센다 (unsent.ts)
  }, [list])
  // 옮기기는 잠깐(MOVE_AFTER) 뒤에: 조합이 끝나는 차례가 브라우저마다 달라(Safari는 끝난 뒤 input이 온다) 앞 글자 확정과 다음 글자 조합 시작이 따로 올 수 있어,
  // 그사이 다음 글자 조합이 시작됐는지 본 뒤에 옮긴다. 칸에서 나갔거나(카드 · 레일을 눌러 조합이 확정됨) 칸이 내려갔으면 옮기지 않는다
  const toList = () => setTimeout(() => {
    const el = input.current
    if (list || composing.current || !query.trim() || location.hash === LIST_HASH || !el?.isConnected || document.activeElement !== el) return
    focusOnList = true
    go({ page: 'figures', list: true })
    if (location.hash !== LIST_HASH) focusOnList = false
  }, MOVE_AFTER)
  return (
    <div className="pf" data-ui="그림 찾기">
      <FindBox ref={input} value={q} placeholder={t('작업물 이름 · 설명', 'Output name · description')} aria-label={t('작업물 찾기', 'Search outputs')}
        onChange={(e) => { setQuery(e.target.value); if (!(e.nativeEvent instanceof InputEvent && e.nativeEvent.isComposing)) toList() }}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => { composing.current = false; toList() }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); input.current?.blur() }
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) toList()
        }} />
    </div>
  )
}

type View = ListView
const VIEW_KEY = 'rw-figures-view'
/** 정렬 (표는 머리, 카드는 「정렬」 상자): 이름 · 원본 · 어디 · 쓰는 노트 · 파일 · 최근 더한 순(added). 예전 값 'name' · 'recent'도 읽는다 */
type FigCol = 'name' | 'kind' | 'where' | 'uses' | 'file' | 'added'
type FigSort = { col: FigCol; dir: 1 | -1 }
const ORDER_KEY = 'rw-figures-order'
const FIG_COLS: FigCol[] = ['name', 'kind', 'where', 'uses', 'file', 'added']
const NAME_SORT: FigSort = { col: 'name', dir: 1 }
const RECENT_SORT: FigSort = { col: 'added', dir: -1 }
const isFigCol = (c: unknown): c is FigCol => FIG_COLS.some((x) => x === c)
const readFigSort = (): FigSort => store.get(ORDER_KEY, NAME_SORT, (v) => {
  if (v === 'recent') return RECENT_SORT
  const o = obj(v)
  return o && isFigCol(o.col) && (o.dir === 1 || o.dir === -1) ? { col: o.col, dir: o.dir } : undefined
})
/** 카드 정렬 상자의 값 */
const CARD_SORTS: [FigCol, string, 1 | -1][] = [['name', t('이름', 'Name'), 1], ['added', t('최근 더한 순', 'Recently added'), -1]]
/** 사용자가 끌어 정한 열 폭 */
const WIDTHS_KEY = 'rw-figures-columns'
const widthsOf = (v: unknown): ColumnWidths | undefined => { const o = obj(v); return o && Object.fromEntries(Object.entries(o).filter((e): e is [string, number] => typeof e[1] === 'number')) }

export { figureListFilter, showFigure }
/** 첫 화면 "최근 더한 그림" 제목: 목록을 최근 더한 순으로 */
export function showRecentFigures() { store.set(ORDER_KEY, RECENT_SORT); go({ page: 'figures', list: true }) }

/** 정렬: 이름 오름은 서버 순서 그대로 (공용 먼저, 그다음 프로젝트마다 이름 순), 내림은 그 거꾸로 */
function sortFigures(rows: FigureRow[], sort: FigSort, where: (f: FigureRow) => string): FigureRow[] {
  if (sort.col === 'name') return sort.dir === 1 ? rows : [...rows].reverse()
  const key = (f: FigureRow): string | number => {
    switch (sort.col) {
      case 'added': return f.mtime
      case 'uses': return f.uses.length
      case 'kind': return f.kind
      case 'where': return where(f).toLowerCase()
      default: return f.file.toLowerCase()
    }
  }
  return [...rows].sort((a, b) => {
    const x = key(a), y = key(b)
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
    return c * sort.dir || a.name.localeCompare(b.name)
  })
}

export function FiguresPage({ filter: routeFilter, open, rightOpen = true, onSaved }: { filter?: string; open?: string; rightOpen?: boolean; onSaved(m: string): void }) {
  const { tree } = useSubjects()
  const { data, error } = useFigureListState()
  useEffect(() => { if (data) pruneFigDrafts(data) }, [data])
  const q = useQuery()
  const [view, setViewState] = useState<View>(() => (store.get<string>(VIEW_KEY, 'cards') === 'list' ? 'list' : 'cards'))
  const setView = (v: View) => { setViewState(v); store.set(VIEW_KEY, v) }
  const [sort, setSortState] = useState<FigSort>(readFigSort)
  const setSort = (o: FigSort) => { setSortState(o); store.set(ORDER_KEY, o) }
  const [widths, setWidthsState] = useState<ColumnWidths>(() => store.get<ColumnWidths>(WIDTHS_KEY, {}, widthsOf))
  const setWidths = (w: ColumnWidths) => { setWidthsState(w); store.set(WIDTHS_KEY, w) }
  if (!open) rememberFigureList(routeFilter)
  const filter = open ? figureListFilter() : routeFilter
  const rows = useMemo(() => sortFigures((data?.figures ?? []).filter(filterTest(filter)).filter((f) => matchFigure(f, q)), sort, (f) => scopeTitle(data, f.scope)), [data, filter, q, sort])
  const filterLabel = filter?.startsWith('subject:') ? (tree?.items.find((s) => s.id === filter.slice(8))?.name ?? t('분류 없음', 'No subject')) : filter?.startsWith('project:') ? scopeTitle(data, filter.slice(8)) : FILTERS.find((f) => f.id === filter)?.label
  // 더할 곳: 프로젝트를 거르고 있으면 그 프로젝트, 아니면 공용
  const addScope = filter?.startsWith('project:') ? filter.slice(8) : LIBRARY_SCOPE
  const pick = (id: string) => showFigure(id, true)
  // 프로젝트 줄이면 그 프로젝트의, 「목록」(거르기 없음)이면 모든 프로젝트의 그림 형식 작업물도 (12/9, 명세 51 C). 다른 거르기에는 넣지 않는다. 라이브러리 화면에는 상태를 보이지 않는다
  const outputsAll = useFigureOutputs().data?.outputs
  const outRows = useMemo(() => {
    if (!outputsAll) return []
    const rid = filter?.startsWith('project:') ? filter.slice(8) : undefined
    if (filter && !rid) return []
    return outputsAll.filter((o) => (!rid || o.rid === rid) && matchFigureOutput(o, q))
  }, [outputsAll, filter, q])
  const importing = useAskingImport()

  if (open) {
    // 보던 목록에 없는 그림(찾기를 바꾼 뒤 등)이면 모든 그림을 줄에 둔다
    const strip = rows.some((f) => f.id === open) ? rows : data?.figures ?? []
    return <FigureView open={open} data={data} error={error} strip={strip} listLabel={filterLabel ?? t('모든 작업물', 'All outputs')} rightOpen={rightOpen} onSaved={onSaved} />
  }

  const where = (f: FigureRow) => scopeTitle(data, f.scope)
  const columns: ListColumn<FigureRow>[] = [
    { id: 'name', label: t('이름', 'Name'), width: 'var(--fg-col-name)', grow: true, value: (f) => f.name },
    { id: 'kind', label: t('원본', 'Source'), width: 'var(--fg-col-kind)', value: (f) => f.kind },
    { id: 'where', label: t('어디', 'Where'), width: 'var(--fg-col-where)', value: where },
    { id: 'uses', label: t('쓰는 노트', 'Used in'), width: 'var(--fg-col-uses)', num: true, value: (f) => (f.uses.length ? String(f.uses.length) : '') },
    { id: 'file', label: t('파일', 'File'), width: 'var(--fg-col-file)', value: (f) => f.file, tip: (f) => f.path, cellClass: () => 'mono fg-file' },
  ]
  // 머리 누르기: 같은 열이면 거꾸로, 다른 열이면 글은 오름 · 수는 내림부터
  const sortBy = (c: string) => { if (isFigCol(c)) setSort(sort.col === c ? { col: c, dir: sort.dir === 1 ? -1 : 1 } : { col: c, dir: c === 'uses' ? -1 : 1 }) }

  return (
    <main className="stage full fg" data-ui="그림">
      <section className="pane">
        {/* 찾기는 본문 맨 위 가운데 (논문 목록과 같게, 11/29 사이드바의 찾기를 옮김). 세 구역: 왼쪽 무엇(거르기 · 수) · 가운데 보기 · 오른쪽 카드 정렬 (디자인 시스템 6절) */}
        <PageHead find={<FigureFind list />} titleClass="crumb" view={view} onView={setView}
          title={<>{filterLabel ?? t('모든 작업물', 'All outputs')} · {t(`${rows.length + outRows.length}개`, String(rows.length + outRows.length))}{q ? t(` (찾기 "${q}")`, ` (search "${q}")`) : ''}</>}>
          {view === 'cards' && (
            <HeadPick label={t('정렬', 'Sort')} ui="카드 정렬" value={sort.col} onChange={(e) => { const s = CARD_SORTS.find(([col]) => col === e.target.value); if (s) setSort({ col: s[0], dir: s[2] }) }}>
              {CARD_SORTS.some(([col]) => col === sort.col) ? null : <option value={sort.col}>{columns.find((c) => c.id === sort.col)?.label}</option>}
              {CARD_SORTS.map(([col, label]) => <option key={col} value={col}>{label}</option>)}
            </HeadPick>
          )}
        </PageHead>
        <div className="scroll fg-scroll">
          {!data && (error
            ? <Empty className="fg-empty">{t('그림 목록을 읽지 못했습니다', 'Could not read the figure list')}: {error} <Button sm onClick={forgetFigures}>{t('다시 읽기', 'Reload')}</Button></Empty>
            : <Empty className="fg-empty">{t('불러오는 중…', 'Loading…')}</Empty>)}
          {/* 못 그린 tikz가 있고 tikz 미리 보기에 빠진 TeX 패키지가 있으면 목록 위에 한 번 묻는다 (12/14 시안 2). 빠진 것이 없으면 TexAsk가 그리지 않는다 */}
          {data?.figures.some((f) => f.kind === 'tikz' && f.broken) && <TexAsk use="tikz" later onDone={redrawTikz} />}
          {data && !data.library && <Banner>{t('공용 라이브러리 폴더가 아직 없어 프로젝트 전용 그림만 보입니다. ', 'No shared library folder yet, so only project figures show. ')}<NoLibraryActions /></Banner>}
          {data && (view === 'cards'
            ? (
              <CardGrid min="190px" className="fg-cards">
                <AddFigure look="card" scope={addScope} scopeLabel={scopeTitle(data, addScope)} onSaved={onSaved} onAdded={pick} />
                <NewTikzFigure look="card" scope={addScope} scopeLabel={scopeTitle(data, addScope)} onSaved={onSaved} onAdded={pick} />
                {cardOrder(rows, outRows, sort).map((x) => ('fig' in x ? <FigureCard key={x.fig.id} fig={x.fig} scope={scopeTitle(data, x.fig.scope)} onClick={() => pick(x.fig.id)} />
                  : <FigureOutputCard key={`${x.out.rid}/${x.out.id}`} o={x.out} />))}
              </CardGrid>
            )
            : <ListTable rows={rows} cols={columns} rowKey={(f) => f.id} label={t('그림 목록', 'Figure list')} className="fg-table"
              sort={sort.col === 'added' ? undefined : sort} onSort={sortBy} widths={widths} onWidths={setWidths}
              onRow={(f) => pick(f.id)} rowUi="그림 줄" rowItem={(f) => f.name}
              add={<><AddFigure look="row" scope={addScope} scopeLabel={scopeTitle(data, addScope)} onSaved={onSaved} onAdded={pick} />
                <NewTikzFigure look="row" scope={addScope} scopeLabel={scopeTitle(data, addScope)} onSaved={onSaved} onAdded={pick} /></>} />)}
          {/* 표 보기에서는 작업물 카드를 표 아래에 (표는 그림의 열만 있다) */}
          {data && view === 'list' && outRows.length > 0 && <CardGrid min="190px" className="fg-cards fg-out-cards">{outRows.map((o) => <FigureOutputCard key={`${o.rid}/${o.id}`} o={o} />)}</CardGrid>}
        </div>
      </section>
      {importing && <ImportDialog o={importing} data={data} onSaved={onSaved} />}
    </main>
  )
}

/**
 * 그림 보기 (10/15 B′): 머리줄(보던 목록 › 이름 · 몇째 · 앞뒤), 본문에 크게, 아래에 보던 목록 한 줄, 오른쪽 사이드바 정보 칸에 그림 정보.
 * ← → 앞뒤 그림, Esc 목록으로 (입력란에 쓰는 중이면 그대로 둔다).
 */
function FigureView({ open, data, error, strip, listLabel, rightOpen, onSaved }: { open: string; data: FigureList | null; error: string | null; strip: FigureRow[]; listLabel: string; rightOpen: boolean; onSaved(m: string): void }) {
  const fig = data?.figures.find((f) => f.id === open)
  const at = strip.findIndex((f) => f.id === open)
  const n = strip.length
  const back = () => { const filter = figureListFilter(); go(filter ? { page: 'figures', filter } : { page: 'figures', list: true }) }
  const step = (d: number) => { if (at >= 0 && n > 1) showFigure(strip[(at + d + n) % n]!.id, true, false) }
  const keys = useRef({ step, back })
  keys.current = { step, back }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (e.key === 'ArrowLeft') keys.current.step(-1)
      else if (e.key === 'ArrowRight') keys.current.step(1)
      else if (e.key === 'Escape') keys.current.back()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  // 카드 · 줄을 골라 왔으면 정보 칸을 연다. 화면을 옮길 때 폰이 사이드바를 닫는 것(App.tsx의 usePhoneCloses) 뒤에 열리게 한 박자 늦춘다
  useEffect(() => { if (takeFigureInfo()) setTimeout(() => openRight('info')) }, [open])
  // 지금 그림을 목록 줄 안에 보이게
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => { stripRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [open, n])
  return (
    <main className={`stage full fg fg-open${rightOpen ? ' with-side' : ''}`} data-ui="그림 보기">
      <section className="pane fg-view">
        <PaneHead ui="머리줄">
          <span className="crumb"><TextButton onClick={back}>{listLabel}</TextButton> › <b title={fig?.name}>{fig?.name ?? ''}</b></span>
          <span className="sp" />
          {at >= 0 && n > 1 && <>
            <span className="muted fg-count">{at + 1}/{n}</span>
            <IconButton data-ui="앞뒤 그림" data-ui-item="이전" data-tip={t('이전 그림 (←)', 'Previous figure (←)')} aria-label={t('이전 그림', 'Previous figure')} onClick={() => step(-1)}>{Icon.back}</IconButton>
            <IconButton data-ui="앞뒤 그림" data-ui-item="다음" data-tip={t('다음 그림 (→)', 'Next figure (→)')} aria-label={t('다음 그림', 'Next figure')} onClick={() => step(1)}>{Icon.forward}</IconButton>
          </>}
        </PaneHead>
        <div className="fg-view-stage" data-ui="그림 크게">
          {/* 못 그린 tikz면 그림 위에 tikz 미리 보기의 묻는 줄 (12/14 시안 1). 설치가 끝나면 다시 그린다 */}
          {fig?.kind === 'tikz' && fig.broken && <TexAsk use="tikz" onDone={redrawTikz} />}
          {fig ? <FigurePreview key={fig.id} fig={fig} big className="fg-view-pv" />
            : <Empty className="fg-empty">{!data ? (error ? `${t('그림 목록을 읽지 못했습니다', 'Could not read the figure list')}: ${error}` : t('불러오는 중…', 'Loading…')) : t('이 그림이 없습니다. 지웠거나 이름을 바꿨을 수 있습니다.', 'This figure is not here. It may have been deleted or renamed.')}</Empty>}
        </div>
        {n > 1 && (
          <div ref={stripRef} className="fg-strip" data-ui="그림 보기 목록" role="list" aria-label={listLabel}>
            {strip.map((f) => (
              <button key={f.id} role="listitem" className={`fg-thumb${f.id === open ? ' on' : ''}`} aria-current={f.id === open ? 'true' : undefined} title={f.name} aria-label={f.name}
                data-ui="그림 카드" data-ui-item={f.name} onClick={() => showFigure(f.id, true, false)}>
                <FigurePreview fig={f} />
              </button>
            ))}
          </div>
        )}
      </section>
      {rightOpen && <FigureSide fig={fig} data={data} onSaved={onSaved} />}
    </main>
  )
}

/**
 * 그림 카드 (목록의 카드 보기와 첫 화면 "최근 더한 그림"이 함께 쓴다). 카드 틀 (12/1 「카드 통일」 가 여는 카드):
 * 미리보기 칸 · 상단줄 이름 · 하단줄 형식 · 곳 · 쓰는 노트. 누르면 고르고, 고른 카드는 바탕(--bg-hover). compact = 첫 화면 칸(미리보기 높이만 다름)
 */
export function FigureCard({ fig: f, scope, on, onClick, compact = false }: { fig: FigureRow; scope: string; on?: boolean; onClick(): void; compact?: boolean }) {
  return (
    <Card link on={on} className={`fg-card${compact ? ' lh-card' : ''}`} role="button" tabIndex={0} data-ui="그림 카드" data-ui-item={f.name}
      onClick={onClick} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick() } }}
      preview={<FigurePreview fig={f} />}
      top={<span className="kcard-title" title={f.name}>{f.name}</span>}
      bottomTip={`${f.kind} · ${scope} · ${usesLabel(f.uses.length)}`}
      bottom={<><span className="mono">{f.kind}</span><span className="kcard-fill">{scope}</span><span>{usesLabel(f.uses.length)}</span></>} />
  )
}

/** 가져오기 창: 가져온 것을 바꿀 때는 그 공용 그림의 이름 · 설명 · 파일 이름을 채운다 */
function ImportDialog({ o, data, onSaved }: { o: FigureOutput; data: FigureList | null; onSaved(m: string): void }) {
  const fig = o.pulled ? data?.figures.find((f) => f.id === o.pulled!.id) : undefined
  return <FigureImportDialog key={`${o.rid}/${o.id}`} o={o} shared={fig ? { name: fig.name, file: fig.file, ...(fig.description && { description: fig.description }) } : o.pulled && (() => { const file = o.pulled.id.slice(o.pulled.id.indexOf('/') + 1); return { name: file.replace(/\.[^.]+$/, ''), file } })()} onSaved={onSaved} />
}

/** 더하기: 파일을 끌어다 놓거나 골라서 */
export function AddFigure({ look, scope, scopeLabel, onSaved, onAdded, compact = false }: { look: 'card' | 'row'; scope: string; scopeLabel: string; onSaved(m: string): void; onAdded(id: string): void; compact?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const add = async (files: File[]) => {
    if (!files.length) return
    setBusy(true); setErr('')
    const added: string[] = []
    for (const f of files) {
      try { added.push((await figuresApi.upload(f, scope)).id) } catch (e) { setErr(`${f.name}: ${(e as Error).message}`) }
    }
    setBusy(false)
    if (added.length) { forgetFigures(); onAdded(added[added.length - 1]!); onSaved(t(`그림 ${added.length}개를 더했습니다 (${scopeLabel})`, `Added ${plural(added.length, 'figure')} (${scopeLabel})`)) }
  }
  return <>
    <AddRow card={look === 'card'} className={`fg-add${compact && look === 'card' ? ' lh-add' : ''}`} ui="그림 더하기" onFiles={(files) => void add(files)} disabled={busy} onClick={() => input.current?.click()} error={err}
      label={t('작업물 추가', 'Add output')} hint={busy ? t('올리는 중…', 'Uploading…') : t(`tikz · svg · png · pdf 끌어다 놓기 · ${scopeLabel}에 둠`, `Drop tikz · svg · png · pdf · goes to ${scopeLabel}`)} />
    <input ref={input} type="file" hidden multiple accept=".tikz,.tex,.svg,.png,.jpg,.jpeg,.pdf" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = '' }} />
  </>
}

/** 그림 보기의 오른쪽 사이드바 정보 칸: 고른 그림의 정보 (그림은 본문에 크게 있으니 여기서는 뺀다).
 *  머리줄은 「정보」와 수정 연필 하나(11/28 틀: 읽기가 기본, 연필이 이름 · 설명 고치기를 켠다). 에이전트 대화와는 오른쪽 레일로 오간다 */
/** 그림마다 고치던 이름 · 설명 (보내지 않은 글로 센다: 저절로 하는 새로 고침이 기다린다, unsent.ts) */
interface FigFields { name: string; desc: string }
/** from = 고치기 시작한 때의 이름 · 설명. 저장할 때 그사이 바뀐 칸과 견준다 (mergeEdit.ts) */
const figDraft = (v: unknown): (FigFields & { from?: FigFields }) | undefined => {
  const fields = like<FigFields>({ name: '', desc: '' }), mine = fields(v), from = fields(obj(v)?.from)
  return mine && { name: mine.name, desc: mine.desc, ...(from && { from: { name: from.name, desc: from.desc } }) }
}
const figDrafts = keptDrafts('figure', figDraft, { words: (d) => `${d.name}\n${d.desc}` })
/** 바깥(Finder · 에이전트)에서 지운 그림의 초안은 버린다 (11/29: 남으면 저절로 하는 새로 고침이 끝없이 미뤄졌다) */
function pruneFigDrafts(list: FigureList) {
  if (!figDrafts.size) return
  const ids = new Set(list.figures.map((f) => f.id))
  for (const id of [...figDrafts.keys()]) if (!ids.has(id)) figDrafts.delete(id)
}
// 그림 화면을 떠나 있어도 목록이 바뀌었다는 알림(figureEmbed.ts)이 오면 초안이 있을 때만 다시 읽어 본다
if (typeof window !== 'undefined') window.addEventListener(FIGURES_CHANGED, () => { if (figDrafts.size) void figuresApi.list().then(pruneFigDrafts, () => undefined) })

function FigureSide({ fig, data, onSaved }: { fig: FigureRow | undefined; data: FigureList | null; onSaved(m: string): void }) {
  // 고치던 이름 · 설명은 사이드바를 닫았다 열어도 남는다 (figDrafts: 이 칸은 닫으면 화면에서 내려간다. 11/29 검토: 닫으면 초안이 말없이 사라졌다)
  const kept = fig ? figDrafts.get(fig.id) : undefined
  const [editing, setEditing] = useState(!!kept)
  const [name, setName] = useState(kept?.name ?? fig?.name ?? '')
  const [desc, setDesc] = useState(kept?.desc ?? fig?.description ?? '')
  const [from, setFrom] = useState<FigFields | undefined>(kept ? kept.from : { name: fig?.name ?? '', desc: fig?.description ?? '' })
  const [warned, setWarned] = useState('')
  const [busy, setBusy] = useState(false)
  const figId = fig?.id, figName = fig?.name ?? '', figDesc = fig?.description ?? ''
  useEffect(() => { const d = figId ? figDrafts.get(figId) : undefined; setEditing(!!d); setName(d?.name ?? figName); setDesc(d?.desc ?? figDesc); setFrom(d ? d.from : { name: figName, desc: figDesc }) }, [figId, figName, figDesc])
  const save = async () => {
    if (!fig) return
    // 그사이 다른 곳에서 고친 칸은 그대로 두고 내가 고친 칸만 보낸다. 같은 칸을 둘 다 고쳤으면 한 번 더 저장을 눌러야 내 것으로 바꾼다
    const now = { name: fig.name, desc: fig.description ?? '' }, m = mergeFields(from ?? now, { name, desc }, now)
    const what = m.clash.map((k) => (k === 'name' ? t('이름', 'Name') : t('설명', 'Description'))).join(' · ')
    if (what && what !== warned) { setWarned(what); onSaved(t(`고치는 사이 다른 곳에서도 고쳤습니다: ${what}. 다시 저장하면 내가 적은 것으로 바뀝니다.`, `Also changed elsewhere meanwhile: ${what}. Save again to replace it with yours.`)); return }
    setWarned('')
    setBusy(true)
    try { await figuresApi.setMeta(fig.id, { ...(m.changed.name !== undefined && { name: m.changed.name }), ...(m.changed.desc !== undefined && { description: m.changed.desc }) }); forgetFigures(); setEditing(false) } catch (e) { onSaved(`${t('고치지 못했습니다', 'Could not save')}: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  // 연필을 끄면 고친 이름 · 설명을 저장한다(그대로면 닫기만). 이름이 비면 고치는 채로 둔다. 분류는 고르는 즉시 저장되어 여기서 다루지 않는다
  const changed = !!fig && (name !== fig.name || desc !== (fig.description ?? ''))
  const toggle = () => { if (!editing) setEditing(true); else if (!changed) setEditing(false); else if (name.trim()) void save() }
  useEffect(() => { if (!figId) return; if (editing && changed) figDrafts.set(figId, { name, desc, ...(from && { from }) }); else figDrafts.delete(figId) }, [figId, editing, changed, name, desc, from])
  // 공용 그림 삭제 (명세 51 A): 확인 창 → 그림 파일과 figures.yaml 항목을 지우고 보던 목록으로. 쓰는 노트가 있으면 막는다 (서버도 거절)
  const client = useQueryClient()
  const outs = useFigureOutputs().data?.outputs
  const shared = fig?.scope === LIBRARY_SCOPE
  const used = !!fig && fig.uses.length > 0
  const remove = async () => {
    if (!fig || used) return
    const pulled = outs?.some((o) => o.pulled?.id === fig.id)
    const ok = await askConfirm({
      title: t(`공용 그림 「${fig.name}」${eulReul(fig.name)} 삭제할까요?`, `Delete the shared figure "${fig.name}"?`),
      hint: [t('그림 파일과 figures.yaml의 항목이 지워집니다. 휴지통이 없어 되돌릴 수 없습니다.', 'The figure file and its figures.yaml entry are deleted. There is no trash, so this cannot be undone.'),
        pulled && t('이 그림을 가져온 프로젝트 작업물은 그대로 남습니다.', 'The project output it was imported from stays.')].filter(Boolean).join(' '),
      ok: t('삭제', 'Delete'),
    })
    if (!ok) return
    setBusy(true)
    try {
      await figuresApi.remove(fig.id, fig.subjectsHash)
      figDrafts.delete(fig.id)
      forgetFigures()
      void client.invalidateQueries({ queryKey: qk.figureOutputs })
      onSaved(t(`공용 그림 「${fig.name}」${eulReul(fig.name)} 삭제했습니다`, `Deleted the shared figure "${fig.name}"`))
      const filter = figureListFilter()
      go(filter ? { page: 'figures', filter } : { page: 'figures', list: true })
    } catch (e) { onSaved(`${t('삭제하지 못했습니다', 'Could not delete')}: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  return (
    <InfoOrAgent ui="그림 정보" infoClass="fg-rs" onSaved={onSaved}>
      <div className="rs-head rs-name" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{t('정보', 'Info')}</span>
        {fig && data && <IconButton on={editing} data-ui="정보 고치기" aria-pressed={editing} disabled={busy}
          data-tip={editing ? t('편집 완료', 'Done editing') : t('수정 — 이름 · 설명 · 분류', 'Edit name, description and subjects')} aria-label={t('수정 — 이름 · 설명 · 분류', 'Edit name, description and subjects')} onClick={toggle}>{Icon.pencil}</IconButton>}
        {fig && data && shared && <IconButton className={used ? 'dim' : ''} data-ui="그림 삭제" disabled={busy || used}
          data-tip={used ? t('삭제 — 노트가 쓰는 동안은 삭제할 수 없음', 'Delete: used by notes, cannot delete now') : t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} onClick={() => void remove()}>{Icon.trash}</IconButton>}
      </div>
      {fig && data
        ? <FigureInfo fig={fig} data={data} editing={editing} busy={busy} name={name} desc={desc} onName={setName} onDesc={setDesc} onSave={() => void save()} onCancel={() => { setEditing(false); setName(fig.name); setDesc(fig.description ?? '') }} onSaved={onSaved} />
        : <div className="rs-scroll rs-pad">{data && <Empty className="rs-empty">{t('보일 그림이 없습니다', 'No figure to show')}</Empty>}</div>}
    </InfoOrAgent>
  )
}

/**
 * 그림 정보 (11/30 문서 정보 칸 한 양식, 사용자 결정 「화면 결정 모음」 8d–8f):
 * 맨 위 공통 절 「기본정보」(이름 · 종류 = 원본 종류 · 상태 = 그림으로 못 바꾼 tikz일 때만 · 파일 · 고친 때. 그림은 본문에 큰 제목이 없어 이름을 보인다),
 * 그 아래 그림만의 절 「그림」(설명 · 저장 위치 · 분류, 한 줄 값이라 접지 않음)과 목록인 「쓰는 노트」(접는 절).
 * 복사(노트에 넣는 글 ![[파일 이름]], embedOf) · 원본 수정 · Finder에서 보기는 파일 칸 안. 빈 칸은 숨기고, 연필을 켜면 이름 · 설명 입력란과 분류 고르기가 열린다.
 * 이름 · 설명은 저장 · 연필 끄기로 저장하는 초안(figDrafts)이고, 분류는 고르는 즉시 저장한다 — 둘이 섞이지 않게 고치는 동안 그 차이를 한 줄로 알린다.
 */
function FigureInfo({ fig, data, editing, busy, name, desc, onName, onDesc, onSave, onCancel, onSaved }: {
  fig: FigureRow; data: FigureList; editing: boolean; busy: boolean; name: string; desc: string
  onName(v: string): void; onDesc(v: string): void; onSave(): void; onCancel(): void; onSaved(m: string): void
}) {
  const { tree } = useSubjects()
  const embed = embedOf(fig)
  const run = (f: () => Promise<unknown>) => { void f().catch((e: Error) => onSaved(e.message)) }
  // tikz · svg 원본은 앱 안 편집 창으로 고친다 (명세 92). png · jpg · pdf는 기본 앱으로
  const [source, setSource] = useState(false)
  // 고친 때: 그림 파일(mtime)이나 figures.yaml(hash)이 바뀌면 다시 받는다
  const last = useLastChange(`${fig.id}|${fig.mtime}|${fig.subjectsHash}`, () => figuresApi.lastChange(fig.id))
  const usageRow = (u: FigureRow['uses'][number]): ReactNode => (u.rid && u.type !== 'concept'
    ? <TextButton className="fg-use" onClick={() => go(routeOfNote(u.rid!, { ...u, type: u.type as 'note' | 'calc' }))}>{u.title}<span className="muted"> · {scopeTitle(data, u.rid)}</span></TextButton>
    : <span className="fg-use">{u.title}<span className="muted"> · {t('개념노트', 'Concept note')}</span></span>)
  const subjectIds = tree?.enabled ? (fig.subjects ?? []).filter((id) => tree.items.some((s) => s.id === id)) : []
  const subjects = !tree?.enabled ? undefined
    : editing ? <SubjectPicker key={fig.id} tree={tree} value={fig.subjects ?? []} onChange={async (ids) => {
      try { await subjectsApi.figure(fig.id, ids, fig.subjectsHash!); onSaved(t('분류를 고쳤습니다', 'Subjects updated')) } finally { forgetFigures() }
    }} />
    : subjectIds.length > 0 ? <SubjectNames tree={tree} value={subjectIds} /> : undefined
  return (
    <div className={`rs-scroll note-info fg-rs-body${editing ? ' editing' : ''}`}>
      <BasicInfo
        name={editing ? <input id="fg-name" className="fg-rs-input" aria-label={t('이름', 'Name')} value={name} disabled={busy} onChange={(e) => onName(e.target.value)} /> : fig.name}
        kind={<Tag line className="mono">{fig.kind}</Tag>}
        state={fig.broken && t('그림으로 못 바꾼 tikz', 'tikz that failed to render')}
        file={<>
          <span className="mono" title={fig.path}>{fig.file}</span>
          <InfoActs>
            <Button sm data-tip={`${t('노트에 넣는 글 복사', 'Copy the embed for a note')} — ${embed}`} onClick={() => run(() => navigator.clipboard.writeText(embed).then(() => onSaved(`${t('복사했습니다', 'Copied')}: ${embed}`)))}>{t('복사', 'Copy')}</Button>
            {canEditSource(fig)
              ? <Button sm data-ui="그림 원본 고치기" onClick={() => setSource(true)}>{t('원본 수정', 'Edit source')}</Button>
              : <Button sm onClick={() => run(() => figuresApi.open(fig.id))}>{t('원본 수정', 'Edit source')}</Button>}
            <Button sm onClick={() => run(() => figuresApi.open(fig.id, true))}>{revealLabel()}</Button>
          </InfoActs>
        </>}
        changed={lastChangeText(last)}
      />
      <InfoFacts label={t('그림', 'Figure')} ui="그림 절" rows={[
        ['설명', t('설명', 'Description'), editing ? <ListArea id="fg-desc" className="fg-rs-input" rows={3} aria-label={t('설명', 'Description')} value={desc} disabled={busy} onText={onDesc} /> : fig.description && <MemoText text={fig.description} />],
        ['저장 위치', t('저장 위치', 'Stored in'), scopeTitle(data, fig.scope)],
        ['분류', t('분류', 'Subject'), subjects],
      ]} />
      {editing && (
        <div className="fg-rs-edit">
          <p className="muted">{t('이름을 바꾸면 노트의 ![[예전 이름]]은 파일 이름으로만 이어집니다.', 'After a rename, ![[old name]] in notes still links only by file name.')}</p>
          {tree?.enabled && <p className="muted">{t('분류는 고르면 바로 저장됩니다. 이름 · 설명은 저장을 누르거나 연필을 끌 때 저장됩니다.', 'Subjects are saved as soon as you choose. The name and description are saved when you press Save or turn the pencil off.')}</p>}
          <div className="fg-rs-row">
            <Button sm primary disabled={busy || !name.trim()} onClick={onSave}>{t('저장', 'Save')}</Button>
            <Button sm ghost disabled={busy} onClick={onCancel}>{t('취소', 'Cancel')}</Button>
          </div>
        </div>
      )}
      {fig.uses.length > 0 && <InfoSection label={t('쓰는 노트', 'Used in')} count={fig.uses.length} ui="쓰는 노트">
        <ul className="fg-uses">{fig.uses.map((u) => <li key={`${u.rid ?? ''}/${u.file}`}>{usageRow(u)}</li>)}</ul>
      </InfoSection>}
      {source && <FigureSourceEdit fig={fig} onSaved={onSaved} onClose={() => setSource(false)} />}
    </div>
  )
}
