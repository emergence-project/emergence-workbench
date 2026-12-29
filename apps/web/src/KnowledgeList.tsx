import { useSubjects, subjectsChanged } from './SubjectPicker'
import { InfoOrAgent } from './AgentSide'
import { subjectsApi, type SubjectTree } from './api/subjects'
import { askText } from './askText'
import { Icon } from './icons'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { placeStyle, useFollowPlace } from './parts/Popover'
import { conceptsApi, type ConceptSort, type ConceptTableRow, type LibraryInfo } from './api'
import { pushRecent } from './conceptRecent'
import { KnowledgeStorage, MakeConcept } from './KnowledgeHome'
import { CHECK_NAMES, ISSUE_NAMES, KNOWLEDGE_LAYOUT_KEY, KNOWLEDGE_SORT_KEY, knowledgeListQuery, savedKnowledgeLayout, setKnowledgeListQuery, showKnowledgeList, type KnowledgeFilters, type KnowledgeSort } from './knowledgeListState'
import { findSubject, subjectNames, subjectTree, type SubjNode } from './knowledgeSubjects'
import { go } from './router'
import { obj, store } from './store'
import { tableHiddenColumns } from './tableColumns'
import { t, locale } from './i18n'
import { Empty } from './parts/Empty'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { CardGrid } from './parts/CardGrid'
import { FindBox } from './parts/FindBox'
import { ListTable, StackRow, type ListColumn } from './parts/ListTable'
import { HeadPick, PageHead, type ListView } from './parts/PageHead'
import { DocCard } from './DocCard'
import { Popover } from './parts/Popover'
import { usePhone } from './phoneLayout'
import { useScreenBar } from './phone/screen'
import { Banner } from './parts/Banner'
import { LibraryAgent } from './LibraryAgent'
import { SideRow } from './parts/SideRow'

const PAGE = 50
const COLUMNS: { id: ConceptSort; label: string; width: string; num?: boolean }[] = [  // width: tokens.css의 기본 열 폭 이름
  { id: 'title', label: t('제목', 'Title'), width: '--pl-col-title' },
  { id: 'subject', label: t('분류', 'Subject'), width: '--kl-col-subject' },
  { id: 'projects', label: t('쓰는 프로젝트', 'Used in projects'), width: '--kl-col-projects' },
  { id: 'checked', label: t('확인', 'Review'), width: '--kl-col-checked' },
  { id: 'issues', label: t('이상', 'Issues'), width: '--kl-col-issues', num: true },
  { id: 'mtime', label: t('수정일', 'Edited'), width: '--kl-col-date' },
  { id: 'sources', label: t('출처', 'Sources'), width: '--kl-col-num', num: true },
  { id: 'links', label: t('링크', 'Links'), width: '--kl-col-num', num: true },
  { id: 'aliases', label: t('다른 이름', 'Aliases'), width: '--kl-col-aliases' },
]
/** 처음에 끄는 열: 기본은 여섯 (명세 165) */
const OFF: ConceptSort[] = ['sources', 'links', 'aliases']
/** 「프로젝트」 탭의 열: 고르기 없이 정해 둔다 */
const SHARED_COLUMNS: ConceptSort[] = ['title', 'subject', 'projects', 'checked', 'mtime']
type Layout = { order: ConceptSort[]; hidden: ConceptSort[]; shown: ConceptSort[] }
const isColumn = (s: unknown): s is ConceptSort => COLUMNS.some((c) => c.id === s)
function readLayout(): Layout {
  const saved = savedKnowledgeLayout()
  const order = Array.isArray(saved?.order) ? [...new Set(saved.order.filter(isColumn))] : []
  return { order: [...order, ...COLUMNS.map((c) => c.id).filter((c) => !order.includes(c))],
    hidden: Array.isArray(saved?.hidden) ? saved.hidden.filter((c) => isColumn(c) && c !== 'title') : OFF,
    shown: Array.isArray(saved?.shown) ? saved.shown.filter(isColumn) : [] }
}
function readSort(): KnowledgeSort {
  return store.get<KnowledgeSort>(KNOWLEDGE_SORT_KEY, { col: 'title', dir: 'asc' }, (v) => {
    const o = obj(v)
    return o && isColumn(o.col) && (o.dir === 'asc' || o.dir === 'desc') ? { col: o.col, dir: o.dir } : undefined
  })
}
const checkedName = { none: t('확인 전', 'Not reviewed'), ok: t('확인함', 'Reviewed'), changed: t('확인 뒤 바뀜', 'Changed after review') }
/** 칸의 글. 값이 없는 칸은 비운다. 이상은 칸에 수만 보이고 이 글은 툴팁이다 */
function cellText(row: ConceptTableRow, col: ConceptSort, tree: SubjectTree | null): string {
  switch (col) {
    case 'subject': return subjectNames(row, tree).join(' · ')
    case 'projects': return row.projects.join(' · ')
    case 'issues': return row.issues.map((i) => ISSUE_NAMES[i]).join(' · ')
    case 'aliases': return row.aliases.join(' · ')
    case 'checked': return checkedName[row.checked]
    case 'mtime': return row.mtime ? shortDate(row.mtime) : ''
    case 'title': return row.title
    default: return row[col] ? String(row[col]) : ''
  }
}
/** 글 대신 그리는 칸 (명세 165): 분류 태그 · 옅은 「확인 전」 · 누르면 내용을 보이는 이상의 수 · 한 곳에서만 쓰는 공통지식 */
function cellOf(row: ConceptTableRow, col: ConceptSort, tree: SubjectTree | null, shared: boolean): ReactNode {
  switch (col) {
    case 'subject': return <SubjectTags names={subjectNames(row, tree)} max={2} />
    case 'projects': return <>{row.projects.join(' · ')}{shared && row.projects.length === 1 && <span className="muted">{ONE_PLACE}</span>}</>
    case 'checked': return row.checked === 'ok' ? `✓ ${checkedName.ok}` : row.checked === 'none' ? <span className="muted">{checkedName.none}</span> : checkedName.changed
    case 'issues': return row.issues.length > 0 && <IssueCount row={row} />
    default: return cellText(row, col, tree)
  }
}
const ONE_PLACE = t(' · 한 곳에서만 씀', ' · used in one place')
/** 분류 태그. 표의 칸은 좁으므로 max개까지 보이고 나머지는 수로 적는다 (모두는 칸의 설명 글에) */
const SubjectTags = ({ names, max = names.length }: { names: string[]; max?: number }) => names.length ? <span className="kl-subjects">
  {names.slice(0, max).map((n) => <Tag label key={n}><span>{n}</span></Tag>)}{names.length > max && <span className="muted">+{names.length - max}</span>}</span> : null
function IssueCount({ row }: { row: ConceptTableRow }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  // 칸 안의 누르기는 줄을 열지 않는다
  return <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
    <TextButton inherit ref={anchor} data-ui="이상 보기" aria-haspopup="dialog" aria-expanded={open} aria-label={t(`이상 ${row.issues.length}개 보기`, `Show ${row.issues.length} issues`)} onClick={() => setOpen((v) => !v)}>{row.issues.length}</TextButton>
    {open && <Popover anchor={anchor} onClose={() => setOpen(false)} follow className="kl-issues" role="dialog" aria-label={t('이상', 'Issues')} data-ui="이상 내용">
      <ul>{row.issues.map((i) => <li key={i}>{ISSUE_NAMES[i]}</li>)}</ul>
    </Popover>}
  </span>
}

const FIND_WAIT = 250
const VIEW_KEY = 'rw-knowledge-view'
/** 카드 보기의 「정렬」 상자 (표는 머리를 누른다) */
const CARD_SORTS: [ConceptSort, string, 'asc' | 'desc'][] = [['title', t('제목', 'Title'), 'asc'], ['mtime', t('최근 고친 순', 'Recently edited'), 'desc']]
const shortDate = (ms: number) => { const d = new Date(ms); return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** SQL에서 거른 목록을 50개씩 받는다. 거르기가 바뀐 뒤 도착한 이전 응답은 버린다. */
export function KnowledgeList({ info, filters, rightOpen, onChanged, onSaved }: {
  info: LibraryInfo | null; filters: KnowledgeFilters; rightOpen: boolean; onChanged(): void; onSaved(m: string): void
}) {
  const { tree } = useSubjects(undefined, info)
  const phone = usePhone(), shared = filters.scope === 'shared'
  const [sort, setSort] = useState(readSort)
  const [layout, setLayout] = useState(readLayout)
  const [view, setViewState] = useState<ListView>(() => (store.get<string>(VIEW_KEY, 'list') === 'cards' ? 'cards' : 'list'))
  const setView = (v: ListView) => { setViewState(v); store.set(VIEW_KEY, v) }
  // 찾기 글은 목록을 다시 열어도 남는다. 지식 첫 화면의 줄에서 오면 비어 있다 (showKnowledgeList의 fresh)
  const [typed, setTyped] = useState(knowledgeListQuery)
  const [q, setQ] = useState(() => knowledgeListQuery().trim())
  useEffect(() => {
    setKnowledgeListQuery(typed)
    const timer = setTimeout(() => setQ(typed.trim()), FIND_WAIT)
    return () => clearTimeout(timer)
  }, [typed])
  const scroll = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<{ available: number; widths: Partial<Record<ConceptSort, number>> } | null>(null)
  useLayoutEffect(() => {
    const el = scroll.current!
    const measure = () => {
      const css = getComputedStyle(el)
      const widths = Object.fromEntries(COLUMNS.map((c) => [c.id, parseFloat(css.getPropertyValue(c.width))]))
      if (el.clientWidth) setMeasured({ available: el.clientWidth, widths })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const hidden = measured ? tableHiddenColumns(layout, measured.available, (id) => measured.widths[id] ?? 0, [['issues'], ['projects'], ['checked']]) : layout.hidden
  const [data, setData] = useState<{ total: number; items: ConceptTableRow[] } | null>(null)
  const [subjects, setSubjects] = useState<SubjNode[]>([])
  const [emptyNotes, setEmptyNotes] = useState(0)
  const [totalNotes, setTotalNotes] = useState<number>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const generation = useRef(0)
  const pendingMore = useRef(false)
  // 공통지식 탭은 방금 만든 빈 노트도 보인다
  const query = { ...filters, ...(shared && { showEmpty: true }), ...(q && { q }), sort: sort.col, dir: sort.dir, limit: PAGE }
  const queryKey = JSON.stringify(query)
  useEffect(() => {
    const current = ++generation.current
    pendingMore.current = false
    setData(null); setBusy(true); setError('')
    conceptsApi.list(query).then((result) => {
      if (generation.current === current) setData(result)
    }).catch((e: Error) => { if (generation.current === current) setError(e.message) })
      .finally(() => { if (generation.current === current) setBusy(false) })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 정리 때 최신 세대 번호를 올려야 늦게 온 응답을 버린다
    return () => { generation.current++ }
  }, [queryKey, info, revision, tree?.hash]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true
    conceptsApi.subjects({ showEmpty: filters.showEmpty }).then((rows) => { if (live) setSubjects(subjectTree(rows)) }).catch((e: Error) => { if (live) setError(e.message) })
    conceptsApi.list({ showEmpty: true, limit: 1 }).then((r) => { if (live) setTotalNotes(r.total) }).catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [info, filters.showEmpty, revision, tree?.hash])
  // 숨긴 빈 노트의 수: 같은 거르기로 빈 노트까지 센 수와의 차이. 찾는 중에는 빈 노트도 보이므로 세지 않는다
  const hiding = !shared && !filters.showEmpty && !q
  const shownTotal = data?.total
  useEffect(() => {
    if (!hiding || shownTotal === undefined) { setEmptyNotes(0); return }
    let live = true
    conceptsApi.list({ ...filters, showEmpty: true, limit: 1 }).then((r) => { if (live) setEmptyNotes(Math.max(0, r.total - shownTotal)) }).catch(() => { if (live) setEmptyNotes(0) })
    return () => { live = false }
  }, [hiding, shownTotal, queryKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const more = async () => {
    if (!data || busy || pendingMore.current) return
    const current = generation.current
    pendingMore.current = true; setBusy(true); setError('')
    try {
      const next = await conceptsApi.list({ ...query, offset: data.items.length })
      if (generation.current === current) setData((prev) => ({ total: next.total, items: [...(prev?.items ?? []), ...next.items] }))
    } catch (e) { if (generation.current === current) setError((e as Error).message) }
    finally { if (generation.current === current) { pendingMore.current = false; setBusy(false) } }
  }
  const saveSort = (next: KnowledgeSort) => { setSort(next); store.set(KNOWLEDGE_SORT_KEY, next) }
  const changeSort = (col: ConceptSort) => saveSort({ col, dir: sort.col === col && sort.dir === 'asc' ? 'desc' : 'asc' })
  const changeLayout = (next: Layout) => { setLayout(next); store.set(KNOWLEDGE_LAYOUT_KEY, next) }
  const remove = (key: keyof KnowledgeFilters) => {
    const next = { ...filters }
    delete next[key]
    showKnowledgeList(next)
  }
  const tags: { key: keyof KnowledgeFilters; text: string }[] = [
    ...(filters.subjectPrefix !== undefined ? [{ key: 'subjectPrefix' as const, text: `${t('분류', 'Subject')}: ${tree?.enabled ? (tree.items.find((s) => s.id === filters.subjectPrefix)?.name ?? t('분류 없음', 'No subject')) : filters.subjectPrefix.split(' › ').pop() || t('분류 없음', 'No subject')}` }] : []),
    ...(filters.issue ? [{ key: 'issue' as const, text: ISSUE_NAMES[filters.issue] }] : []),
    ...(filters.check ? [{ key: 'check' as const, text: CHECK_NAMES[filters.check] }] : []),
  ]
  // 자리가 넓으면 프로젝트 이름 둘이나 「한 곳에서만 씀」까지 보이게 넓힌다
  const wide = (measured?.available ?? 0) >= 950
  const columns: ListColumn<ConceptTableRow>[] = (shared ? SHARED_COLUMNS : layout.order.filter((id) => !hidden.includes(id))).map((id) => COLUMNS.find((c) => c.id === id)!).map((c) => ({
    id: c.id, label: c.label, width: `var(${c.id === 'projects' && wide ? '--kl-col-projects-wide' : c.width})`, grow: c.id === 'title', num: c.num, headClass: c.id === 'mtime' ? 'kl-date' : undefined,
    value: (row) => cellText(row, c.id, tree),
    cell: (row) => cellOf(row, c.id, tree, shared),
    tip: c.id === 'mtime' ? (row) => (row.mtime ? new Date(row.mtime).toLocaleString(locale()) : undefined) : undefined,
  }))
  /** 폰: 노트마다 제목과 날짜, 분류 태그, 확인과 쓰는 프로젝트 (이상은 뺀다) */
  const stack = (row: ConceptTableRow) => <StackRow title={row.title} end={cellText(row, 'mtime', tree)} tags={<SubjectTags names={subjectNames(row, tree)} />}
    sub={[row.checked === 'ok' ? `✓ ${checkedName.ok}` : checkedName[row.checked], ...row.projects].join(' · ') + (shared && row.projects.length === 1 ? ONE_PLACE : '')} />
  const showEmpty = (on: boolean) => { const { showEmpty: _was, ...rest } = filters; showKnowledgeList({ ...rest, ...(on && { showEmpty: true }) }) }
  // 폰의 머리줄은 좁다: 다른 탭 · 정렬 · 빈 노트는 ⋯에 둔다
  useScreenBar(phone ? { items: [
    shared ? { label: t('개념노트 목록', 'Concept note list'), ui: '개념노트 목록 열기', lead: Icon.list, onClick: () => showKnowledgeList() }
      : { label: t('프로젝트 공통지식', 'Shared project knowledge'), ui: '프로젝트 공통지식 열기', lead: Icon.repo, onClick: () => showKnowledgeList({ scope: 'shared' }) },
    ...CARD_SORTS.map(([col, label, dir]) => ({ label: `${t('정렬', 'Sort')}: ${label}`, checked: sort.col === col && sort.dir === dir, onClick: () => saveSort({ col, dir }) })),
    !shared && (filters.showEmpty || emptyNotes > 0) && { label: filters.showEmpty ? t('빈 노트 숨기기', 'Hide empty notes') : t(`빈 노트 ${emptyNotes}개 보이기`, `Show ${emptyNotes} empty notes`), onClick: () => showEmpty(!filters.showEmpty) },
  ] } : null)
  const node = filters.subjectPrefix === undefined ? undefined : findSubject(subjects, filters.subjectPrefix)
  const open = (row: ConceptTableRow) => { pushRecent(row.id); go({ page: 'library', topic: row.id }) }
  return (
    <main className="kn-page kh-page kl-page" data-ui="지식 목록">
      <div className={`kh-layout${rightOpen ? '' : ' no-right'}`}>
        <section className="pane kl-main">
          <PageHead ui="지식 목록 머리" view={shared ? undefined : view} onView={setView}
            find={<div className="pf" data-ui="지식 목록 찾기"><FindBox value={typed} placeholder={t('개념 이름 · 다른 이름', 'Concept name · alias')} aria-label={t('개념노트 찾기', 'Search concept notes')}
              onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur() }} /></div>}
            title={<>{shared ? t('프로젝트 공통지식', 'Shared project knowledge') : t('개념노트', 'Concept notes')} {data?.total ?? '…'}{q ? t(` (찾기 "${q}")`, ` (search "${q}")`) : ''}
              {!phone && !shared && !q && (filters.showEmpty || emptyNotes > 0) && <span className="muted"> · <TextButton inherit data-ui="빈 노트 보이기" onClick={() => showEmpty(!filters.showEmpty)}>
                {filters.showEmpty ? t('빈 노트 숨기기', 'Hide empty notes') : t(`빈 노트 ${emptyNotes}개 숨김`, `${emptyNotes} empty hidden`)}</TextButton></span>}</>}>
            {phone || shared ? null : view === 'list'
              ? <ColumnMenu layout={layout} hidden={hidden} onChange={changeLayout} />
              : <HeadPick label={t('정렬', 'Sort')} ui="카드 정렬" value={sort.col} onChange={(e) => { const s = CARD_SORTS.find(([col]) => col === e.target.value); if (s) saveSort({ col: s[0], dir: s[2] }) }}>
                {CARD_SORTS.some(([col]) => col === sort.col) ? null : <option value={sort.col}>{COLUMNS.find((c) => c.id === sort.col)?.label}</option>}
                {CARD_SORTS.map(([col, label]) => <option key={col} value={col}>{label}</option>)}
              </HeadPick>}
            <MakeConcept look="button" shared={shared} onChanged={onChanged} onSaved={onSaved} onDrafted={() => setRevision((r) => r + 1)} />
          </PageHead>
          {tags.length > 0 && <div className="kl-tags" data-ui="거르기 이름표">
            {tags.map((tag) => <Tag label key={tag.key} title={tag.key === 'subjectPrefix' ? filters.subjectPrefix : undefined}>
              <span>{tag.text}</span><button data-tip={t('제거', 'Remove')} aria-label={t(`필터 제거 — ${tag.text}`, `Remove filter: ${tag.text}`)} onClick={() => remove(tag.key)}>×</button>
            </Tag>)}
          </div>}
          {error && <Banner danger>{t('목록을 읽지 못했습니다: ', 'Could not read the list: ')}{error} <TextButton onClick={() => setRevision((r) => r + 1)}>{t('다시 읽기', 'Reload')}</TextButton></Banner>}
          <div ref={scroll} className="scroll pl-scroll kl-scroll">
            {shared || view === 'list'
              ? <ListTable rows={data?.items ?? []} cols={columns} rowKey={(row) => row.id} label={t('개념노트 목록', 'Concept note list')} busy={busy} className="kl-table"
                sort={{ col: sort.col, dir: sort.dir === 'asc' ? 1 : -1 }} onSort={(col) => { if (isColumn(col)) changeSort(col) }}
                onRow={open} rowUi="지식 목록 줄" rowItem={(row) => row.title} headUi="지식 표 머리" stack={phone ? stack : undefined} />
              : <CardGrid min="var(--doc-card-min)" className="kl-cards" aria-busy={busy}>
                {data?.items.map((row) => {
                  const subject = subjectNames(row, tree)
                  return <DocCard key={row.id} ui="지식 카드" item={row.title} onOpen={() => open(row)}
                    preview={{ key: `concept:${row.id}:${row.mtime}`, load: () => conceptsApi.read(row.id).then((d) => d.body) }}
                    title={row.title} titleTip={row.title} metaTip={subject.join(' · ') || undefined}
                    meta={<>{subject.length > 0 && <span className="kcard-fill">{subject.at(-1)}</span>}{row.mtime ? <span>{shortDate(row.mtime)}</span> : null}</>} />
                })}
              </CardGrid>}
            {!data && !error && <Empty className="kh-empty">{t('불러오는 중…', 'Loading…')}</Empty>}
            {data?.total === 0 && <Empty className="kh-empty">{q ? t(`"${q}"에 맞는 개념노트가 없습니다.`, `No concept notes match "${q}".`) : shared ? t('프로젝트 공통지식이 아직 없습니다. 노트의 정보에서 「지식 종류」를 바꾸거나 「+ 만들기」로 더합니다.', 'No shared project knowledge yet. Change "Kind" in a note\'s info, or add one with "+ New".') : t('이 조건에 맞는 개념노트가 없습니다.', 'No concept notes match these filters.')}</Empty>}
            {data && data.items.length < data.total && <div className="more-bar"><Button sm disabled={busy} onClick={() => void more()}>{busy ? t('불러오는 중…', 'Loading…') : t(`${data.total - data.items.length}개 더 보기`, `Show ${data.total - data.items.length} more`)}</Button></div>}
          </div>
          {tree?.enabled && filters.subjectPrefix !== undefined && <div className="subject-links" data-ui="분류의 논문과 그림">
            <span>{t('이 분류의', 'In this subject:')}</span><TextButton onClick={() => go({ page: 'shelf', filter: `subject:${filters.subjectPrefix}` })}>{t('논문', 'Papers')} {(filters.subjectPrefix === '' ? tree.unclassified?.papers : tree.items.find((s) => s.id === filters.subjectPrefix)?.papers) ?? 0}</TextButton>
            <span>·</span><TextButton onClick={() => go({ page: 'figures', filter: `subject:${filters.subjectPrefix}` })}>{t('그림', 'Figures')} {(filters.subjectPrefix === '' ? tree.unclassified?.figures : tree.items.find((s) => s.id === filters.subjectPrefix)?.figures) ?? 0}</TextButton>
          </div>}
        </section>
        {rightOpen && <InfoOrAgent ui={filters.subjectPrefix !== undefined ? '분류 정보' : '라이브러리 정보'} onSaved={onSaved} agent={<LibraryAgent onSaved={onSaved} />}>
          {filters.subjectPrefix !== undefined ? <SubjectInfo key={filters.subjectPrefix} node={node} path={filters.subjectPrefix} filters={filters} tree={tree} onSaved={onSaved} onChanged={onChanged} />
            : info && <KnowledgeStorage info={info} total={totalNotes} />}
        </InfoOrAgent>}
      </div>
    </main>
  )
}

function SubjectInfo({ node, path, filters, tree, onSaved, onChanged }: { node?: SubjNode; path: string; filters: KnowledgeFilters; tree: SubjectTree | null; onSaved(m: string): void; onChanged(): void }) {
  const [shown, setShown] = useState(8)
  const parentPath = tree?.enabled ? path.split('/').slice(0, -1).map((_, i, parts) => tree.items.find((s) => s.id === parts.slice(0, i + 1).join('/'))?.name).join(' › ') : path.split(' › ').slice(0, -1).join(' › ')
  const change = async (add: boolean) => {
    if (!tree) return
    const name = await askText({ title: add ? t('하위 분류 추가', 'Add child subject') : t('분류 이름 수정', 'Rename subject'), label: t('이름', 'Name'), initial: add ? '' : node?.name, ok: add ? t('추가', 'Add') : t('수정', 'Edit') })
    if (!name?.trim()) return
    try {
      if (add) {
        const initial = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        const slug = await askText({ title: t('하위 분류 ID', 'Child subject ID'), label: t('ID 끝부분', 'Last part of the ID'), initial, hint: t('영문 소문자·숫자·하이픈으로 적습니다.', 'Use lowercase letters, digits and hyphens.'), ok: t('추가', 'Add') })
        if (!slug) return
        await subjectsApi.add(path, name, slug, tree.hash)
      } else await subjectsApi.rename(path, name, tree.hash)
      subjectsChanged(); onChanged(); onSaved(add ? t('분류를 더했습니다', 'Added the subject') : t('분류 이름을 고쳤습니다', 'Renamed the subject'))
    } catch (e) { subjectsChanged(); onSaved((e as Error).message) }
  }
  return <div className="kh-info">
    <h2 className="kh-side-h">{t('분류 정보', 'Subject info')}</h2>
    {tree?.enabled && path ? <div className="subject-title"><h3 className="kl-subject-title" title={path}>{node?.name ?? path}</h3>
      <IconButton data-tip={t('분류 이름 수정', 'Rename subject')} aria-label={t('분류 이름 수정', 'Rename subject')} onClick={() => void change(false)}>{Icon.pencil}</IconButton></div>
      : <h3 className="kl-subject-title">{node?.name ?? (path.split(' › ').pop() || t('분류 없음', 'No subject'))}</h3>}
    {tree?.enabled && path && path.split('/').length < 3 && <TextButton onClick={() => void change(true)}>{t('＋ 하위 분류 추가', '＋ Add child subject')}</TextButton>}
    {parentPath && <p className="kl-subject-path" title={path}>{parentPath}</p>}
    <span className="kh-side-label">{t('개념노트', 'Concept notes')} {node?.count ?? 0}{!filters.showEmpty && t(' · 빈 노트 숨김', ' · empty notes hidden')}</span>
    {!!node?.kids.length && <div>
      <div className="rs-label">{t('하위 분류', 'Child subjects')}</div>
      {node.kids.slice(0, shown).map((child) => <SideRow key={child.path} label={child.name} title={child.path} onClick={() => showKnowledgeList({ ...filters, subjectPrefix: child.path })}>
                                                  <span className="n">{child.count}</span></SideRow>)}
      {node.kids.length > shown && <TextButton onClick={() => setShown((n) => n + 8)}>{t(`${node.kids.length - shown}개 더`, `${node.kids.length - shown} more`)}</TextButton>}
    </div>}
  </div>
}

/** 브라우저 맨 위 층의 메뉴: 화면 끝에서는 위·왼쪽으로 옮기며 페이지를 떠나면 함께 사라진다. */
function ColumnMenu({ layout, hidden, onChange }: { layout: Layout; hidden: ConceptSort[]; onChange(l: Layout): void }) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const [drag, setDrag] = useState<ConceptSort | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = pop.current!
    menu.setAttribute('popover', 'auto')
    anchor.current!.setAttribute('popovertarget', menuId)
    const toggle = () => setOpen(menu.matches(':popover-open'))
    menu.addEventListener('toggle', toggle)
    return () => menu.removeEventListener('toggle', toggle)
  }, [menuId])
  const at = useFollowPlace(anchor, pop, open, { align: 'start' })
  const move = (target: ConceptSort) => {
    if (!drag || drag === target) return
    const order = layout.order.filter((c) => c !== drag)
    order.splice(order.indexOf(target), 0, drag)
    onChange({ ...layout, order })
  }
  return <>
    <Button ref={anchor} sm on={open} aria-haspopup="menu" aria-expanded={open} data-ui="지식 열 고르기">{t('열 고르기', 'Columns')}</Button>
    {/* 부품 예외: 브라우저 popover(맨 위 층)로 띄운다. 자리는 띄움 층과 같은 셈(useFollowPlace) */}
    {createPortal(<div id={menuId} ref={pop} className="menu kl-column-menu" role="menu" aria-label={t('보일 열', 'Visible columns')}
      style={placeStyle(at)}>
      <p className="kh-hint">{t('끌어서 열 순서 바꾸기', 'Drag to reorder columns')}</p>
      {layout.order.map((id) => <label key={id} className={`pl-colitem${drag === id ? ' dragging' : ''}`} draggable
        onDragStart={(e) => { setDrag(id); e.dataTransfer.setData('text/plain', id) }} onDragEnd={() => setDrag(null)}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); move(id); setDrag(null) }}>
        <span className="pl-grip" aria-hidden>⋮⋮</span><input type="checkbox" checked={!hidden.includes(id)} disabled={id === 'title'}
          onChange={() => onChange({ ...layout,
            hidden: hidden.includes(id) ? layout.hidden.filter((c) => c !== id) : [...layout.hidden, id],
            shown: hidden.includes(id) ? [...layout.shown.filter((c) => c !== id), id] : layout.shown.filter((c) => c !== id),
          })} />
        <span>{COLUMNS.find((c) => c.id === id)!.label}</span>
      </label>)}
      <TextButton className="pl-colreset" onClick={() => onChange({ order: COLUMNS.map((c) => c.id), hidden: OFF, shown: [] })}>{t('기본값으로 되돌리기', 'Reset to defaults')}</TextButton>
    </div>, document.body)}
  </>
}
