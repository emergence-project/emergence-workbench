import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { MyGuideView } from '@rw/core/contract/settings'
import { SPEC_STATES, TODO_FILE, type SpecState } from '@rw/core'
import { aboutPlaceOf } from '../about/places'
import { INTRO_SUB } from '../AboutParts'
import { AboutHeadCount, ReviewFlag, useUnchecked } from '../AboutPage'
import { AgentGuideTab } from '../AgentEnvironments'
import { DefaultsBeside, DefaultsPane } from '../MyGuides'
import { guidePageName, guidePageOf, guideRoute, guideShown } from '../agentGuideNames'
import { appDocsApi, type ChatRow } from '../api'
import { monthDay } from '../format'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { Empty, EmptyBox } from '../parts/Empty'
import { FindBox } from '../parts/FindBox'
import { HeadPick, PaneHead } from '../parts/PageHead'
import { usePhone } from '../phoneLayout'
import { useSplit } from '../SplitPane'
import { qk } from '../queries'
import { go, href, type Route } from '../router'
import { BundleBox, Boxes, bundleBox, DocBox, Fold, LockMark, Meter, Sec, sourceName, SpecBox, SpecLine, StateTags, stateName, StatusBand, UnreadBar, useChats, docLinks } from './docParts'
import { AgentGroups, agentGroups } from './AgentGroups'
import { claimKey, useDocTalk, useAppChats, useSpecClaims } from './claims'
import { DocView, QuoteFold, Reading } from './DocView'
import { DocsHome } from './DocsHome'
import { atTime } from './docTime'
import { AskPage, StatusPage, TodoPage } from './StatusPages'
import { HistoryPage } from './HistoryPage'
import { LIBRARY_VIEW } from '../LibraryDocs'
import { LibraryDocPage } from './LibraryDocPage'
import { ABOUT_TAB, attachments, GUIDES_TAB, HISTORY_TAB, HOME_TAB, matches, notesByMonth, sortSpecs, splitSpecs, STATUS_TAB, type AboutEntry, type DocCard, type DocsModel, type SpecRow, type SpecSort } from './model'
import { docText, readVision, type Vision } from './text'
import { askEdit } from './drafts'
import { useDocs } from './useDocs'
import { useSend } from './write'
import { useScreenBar } from '../phone/screen'
import { Icon } from '../icons'

type DocsRoute = Extract<Route, { page: 'docs' }>
/** 화면이 저마다 다른 탭. 그 밖의 탭은 index.yaml의 모양(묶음 · 글 하나 · 폴더)대로 그린다 */
const GOALS = 'goals', SPECS = 'specs'
/** 에이전트가 받는 지침을 설명하는 소개의 글 */
const GUIDES_ABOUT = 'agents/agent-guides'

/** 폰: 이름과 「에이전트와 대화하기」는 머리줄과 ⋯에 있다. 화면마다 훅의 수가 달라지지 않게 따로 둔다 */
function DocsBar({ title, talk, claims, chats }: { title: string; talk: boolean; claims: ReturnType<typeof useSpecClaims>; chats: ReturnType<typeof useChats> }) {
  const at = useDocTalk({ file: TODO_FILE, title: t('할 일', 'To-dos'), kind: 'file' }, claims, chats)
  useScreenBar({ title, items: [talk && { label: t('에이전트와 대화하기', 'Talk with an agent'), ui: '글의 대화', lead: Icon.sparkList, onClick: at.start }] })
  return <>{at.sheet}</>
}

/** 앱 문서 (명세 133): 앱 개발의 글을 한자리에서 읽고, 글을 열어 고치고 승인한다 */
export function DocsPage({ route, rightOpen, onSaved }: { route: DocsRoute; rightOpen: boolean; onSaved(m: string): void }) {
  const { query, list, model } = useDocs()
  const phone = usePhone(), talks = useAppChats(model.admin), claims = useSpecClaims(), chats = useChats(model.admin)
  const [beside, setBeside] = useState<{ at?: string; guides: readonly MyGuideView[] }>()
  const box = useRef<HTMLElement>(null), split = useSplit('rw-docs-split', box)
  const view = route.view ?? (model.admin ? HOME_TAB : ABOUT_TAB)
  // 관리자 앱이 아니면 앱 개발의 지침 화면이 없다: 지침을 설명하는 소개의 글로 간다
  const asked = view === GUIDES_TAB && route.id ? guidePageOf(route.id) : undefined
  const elsewhere = !!asked && !!query.data && !guideShown(asked, model.admin)
  useEffect(() => { const at = elsewhere && aboutPlaceOf(GUIDES_ABOUT); if (at) location.replace(href({ page: 'about', part: at.part, anchor: at.anchor })) }, [elsewhere])
  if (view === 'ask' && route.id) return <AskPage model={model} id={route.id} />
  if (view === LIBRARY_VIEW) return <LibraryDocPage file={route.id} onSaved={onSaved} />
  if (view === 'todo') return <TodoPage model={model} id={route.id} />
  if (view === 'doc' && route.id) {
    // 「맡은 명세」 같은 링크는 경로만 안다: main에 없는 글이면 그 초안을 연다 (12/28 피드백: 명세가 사라진 것처럼 보였다)
    const from = route.from ?? model.draftAt(route.id)
    return <DocView key={`${route.id}\0${from ?? ''}`} model={model} path={route.id} from={from} at={route.at} list={query} rightOpen={rightOpen} onSaved={onSaved} />
  }
  // 글 하나인 탭(결정 기록)은 그 글을 바로 연다: 연필과 정보가 다른 글과 같은 자리에 있다
  const only = route.id ? undefined : model.raw(view)?.file
  if (only) return <DocView key={only} model={model} path={only} rightOpen={rightOpen} onSaved={onSaved} />
  const tab = model.tab(view), bundle = route.id ? model.bundle(view, route.id) : undefined, page = view === ABOUT_TAB && route.id ? model.aboutPage(route.id) : undefined
  const area = view === 'area' && route.id ? route.id : undefined
  // 에이전트 지침은 제목까지 스스로 그린다
  const guide = elsewhere ? undefined : asked, guides = view === GUIDES_TAB && !!tab && (!route.id || !!guide)
  const defaults = guides && !phone && beside?.at === route.id ? beside?.guides : undefined
  const up = (id: string) => { const x = model.tab(id); return x && <><TextButton href={href(id === ABOUT_TAB ? { page: 'about' } : { page: 'docs', view: id })}>{x.name}</TextButton> / </> }
  // 관리자 앱인지 알기 전에는 어느 첫 화면인지 모른다: 이름만 보인다
  const waiting = query.isPending && !route.view
  const title = waiting ? t('앱 문서', 'App docs') : area ? model.areaName(area) : (guide && guidePageName(guide)) ?? bundle?.name ?? page?.name ?? tab?.name ?? t('앱 문서', 'App docs')
  const sub = area ? model.area(area)?.summary : undefined, lockedHere = !!(bundle?.locked || guide?.kind === 'locks' || (!route.id && tab?.locked))
  return (
    <main ref={box} className={defaults ? 'ws' : 'stage full'} style={defaults && { gridTemplateColumns: split.columns }} data-ui="앱 문서">
      <section className="pane file-tab">
        <PaneHead className="about-tools" ui="머리줄">
          <span className="crumb">{area ? route.tab && up(route.tab) : (guide || bundle || page) && up(view)}<b>{title}</b></span>
          {!phone && lockedHere && <LockMark />}
          {view === ABOUT_TAB && <span className="ad-acts" data-ui="글에 하는 일"><AboutHeadCount current={undefined} /></span>}
        </PaneHead>
        {phone && <DocsBar title={title} talk={!!talks && view === STATUS_TAB} claims={claims} chats={chats} />}
        {phone && <StatusBand locked={lockedHere} />}
        {list?.prs.error && <div className="file-notice" data-ui="받지 못함"><span title={list.prs.error}>{list.fetchedAt ? t(`GitHub에 닿지 못해 ${atTime(list.fetchedAt)}에 받은 글을 보입니다.`, `GitHub cannot be reached; showing the docs received ${atTime(list.fetchedAt)}.`) : t('GitHub에 닿지 못해 마지막으로 받은 글을 보입니다.', 'GitHub cannot be reached; showing the docs received last.')}{model.editable && ` ${t('승인과 저장은 이 컴퓨터에 두었다가 연결되면 보냅니다.', 'Approvals and saves are kept on this computer and sent when the connection is back.')}`}</span><TextButton data-ui="다시 받기" onClick={() => void query.refetch()}>{t('다시 받기', 'Fetch again')}</TextButton></div>}
        {list?.docs.some((x) => x.spec?.unread) && <UnreadBar />}
        <div className="scroll">
          <article key={`${view}/${route.id ?? ''}`} className="page-body about" data-ui="앱 문서 본문">
            {!(guides && query.data) && <header><h1 className="h-title in-bar">{title}</h1><p className="h-sub">{area ? sub && sub[model.lang] : bundle?.summary ?? page?.summary ?? (waiting ? '' : tab?.summary)}
              {/* 받은 때는 첫 화면인 문서 홈에만 적는다. GitHub에 닿지 못하면 위의 알림이 말한다 */}
              {view === HOME_TAB && list?.fetchedAt && !list.prs.error && <span className="muted" data-ui="받은 때"> · {t(`GitHub에서 받은 때 ${atTime(list.fetchedAt)}`, `Received from GitHub ${atTime(list.fetchedAt)}`)}</span>}</p></header>}
            {query.isPending ? <Reading />
              : query.isError && view !== ABOUT_TAB ? <EmptyBox data-ui="읽지 못함"><p>{t('글의 목록을 읽지 못했습니다', 'Could not read the list of docs')}: {query.error.message}</p><TextButton onClick={() => void query.refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox>
              : guides ? <DefaultsBeside.Provider value={phone ? null : (x) => setBeside({ at: route.id, guides: x })}><AgentGuideTab at={guide} admin={model.admin} onSaved={onSaved} locked={model.locked} onOpen={(to) => go(to.kind === 'doc' ? model.routeOf(to.path) : guideRoute(to))} /></DefaultsBeside.Provider>
              : area ? <AreaView model={model} area={area} tab={route.tab ?? SPECS} />
              : bundle ? <Boxes>{bundle.docs.map((d) => <DocBox key={d.path} card={d} />)}</Boxes>
              : page ? <PageDocs page={page} />
              : route.id || !tab ? <Empty>{t('이 화면에 보일 글이 없습니다', 'There is nothing to show here')}</Empty>
              : <TabBody id={view} model={model} />}
          </article>
        </div>
      </section>
      {/* 지침의 기본 설정을 앱의 분할 보기로 오른쪽 패널에 (명세 157). 다른 화면으로 가면 닫힌다 */}
      {defaults && <DefaultsPane guides={defaults} onDrag={split.drag} onClose={() => setBeside(undefined)} />}
    </main>
  )
}

function TabBody({ id, model }: { id: string; model: DocsModel }) {
  const raw = model.raw(id)!
  if (id === HOME_TAB) return <DocsHome model={model} />
  if (id === STATUS_TAB) return <StatusPage model={model} />
  if (id === HISTORY_TAB) return <HistoryPage />
  if (id === ABOUT_TAB) return <About model={model} />
  if (id === GOALS) return <Goals model={model} />
  if (id === SPECS) return <Specs model={model} />
  if (raw.groups) return <>{model.groups(id).map((g, i) => {
    const boxes = <Boxes two>{g.items.map((it) => (it.kind === 'doc' ? <DocBox key={it.path} card={it} /> : bundleBox(it)))}</Boxes>
    return g.name ? <Sec key={g.name} ui="글 묶음" name={g.name} n={g.items.length}>{boxes}</Sec> : <section key={i} className="info-sec">{boxes}</section>
  })}</>
  return <Notes model={model} folder={raw.folder!} />
}

// ---------- 명세 · 목표 ----------
const SORT: Record<SpecSort, string> = { turn: t('내 차례 먼저', 'My turn first'), date: t('최근 고친 때', 'Last changed'), number: t('번호', 'Number'), agent: t('맡은 에이전트', 'Agent') }
interface Pick { state: SpecState | ''; area: string; sort: SpecSort; query: string; more: boolean }
const FRESH: Pick = { state: '', area: '', sort: 'turn', query: '', more: false }
/** 글을 열고 돌아와도 고른 필터가 남는다 (앱을 다시 열면 처음부터) */
const picks = new Map<string, Pick>()
function usePick(tab: string) {
  const [pick, set] = useState(() => picks.get(tab) ?? FRESH)
  return [pick, (p: Partial<Pick>) => { const next = { ...pick, ...p }; picks.set(tab, next); set(next) }] as const
}
const FIRST = 10

function AreaOptions({ model }: { model: DocsModel }) {
  return <>{model.areaGroups.map((g) => <optgroup key={g.name} label={g.name}>{g.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}</>
}

function SpecPicks({ model, rows, pick, set, sorts }: { model: DocsModel; rows: SpecRow[]; pick: Pick; set(p: Partial<Pick>): void; sorts: SpecSort[] }) {
  // 상태마다의 수는 다른 필터(영역 · 이름)를 건 뒤의 수라, 고르면 그만큼 나온다
  const base = rows.filter((r) => matches(r, { ...pick, state: '' }))
  const n = (s: SpecState) => base.filter((r) => r.state === s).length
  return <div className="ad-pick" data-ui="필터">
    <HeadPick label={t('상태', 'Status')} ui="상태 필터" value={pick.state} onChange={(e) => set({ state: SPEC_STATES.find((s) => s === e.target.value) ?? '' })}>
      <option value="">{t('모두', 'All')} {base.length}</option>
      {SPEC_STATES.filter((s) => n(s) > 0 || pick.state === s).map((s) => <option key={s} value={s}>{stateName(s)} {n(s)}</option>)}
    </HeadPick>
    <HeadPick label={t('영역', 'Area')} ui="영역 필터" value={pick.area} onChange={(e) => set({ area: e.target.value })}><option value="">{t('모두', 'All')}</option><AreaOptions model={model} /></HeadPick>
    <HeadPick label={t('정렬', 'Sort')} ui="정렬" value={pick.sort} onChange={(e) => set({ sort: sorts.find((s) => s === e.target.value) ?? 'turn' })}>{sorts.map((s) => <option key={s} value={s}>{SORT[s]}</option>)}</HeadPick>
  </div>
}
const NoMatch = ({ onClear }: { onClear(): void }) => <EmptyBox data-ui="맞는 글 없음"><p>{t('필터에 맞는 글이 없습니다', 'No docs match the filter')}</p><TextButton onClick={onClear}>{t('모두 보기', 'Show all')}</TextButton></EmptyBox>

function Specs({ model }: { model: DocsModel }) {
  const [pick, set] = usePick(SPECS)
  const chats = useChats(true), claims = useSpecClaims()
  const { open, done, design } = splitSpecs(model.rows(SPECS))
  const all = [...open, ...done]
  const hit = (rows: SpecRow[]) => sortSpecs(rows.filter((r) => matches(r, pick)), pick.sort, claimKey(claims))
  const front = hit(open), end = hit(done), shown = pick.more ? front : front.slice(0, FIRST)
  const [refs, setRefs] = useState(false)
  return <>
    <div className="ad-find"><FindBox value={pick.query} placeholder={t('명세 이름 · 번호', 'Spec name or number')} aria-label={t('명세 찾기', 'Find a spec')} data-ui="명세 찾기" onChange={(e) => set({ query: e.target.value })} /></div>
    <SpecPicks model={model} rows={all} pick={pick} set={set} sorts={['turn', 'date', 'number', 'agent']} />
    {front.length + end.length === 0 && <NoMatch onClear={() => set({ state: '', area: '', query: '' })} />}
    {pick.sort === 'agent' ? <AgentGroups model={model} tab={SPECS} groups={agentGroups(front, claims)} chats={chats} first={pick.more ? Infinity : FIRST} onMore={() => set({ more: true })} />
      : front.length > 0 && <section className="info-sec" data-ui="명세 목록">
      <Boxes>{shown.map((r) => <SpecBox key={r.key} model={model} row={r} tab={SPECS} chats={chats} />)}</Boxes>
      {front.length > shown.length && <TextButton className="muted" data-ui="더 보기" onClick={() => set({ more: true })}>{t(`더 보기 ${front.length - shown.length}`, `Show ${front.length - shown.length} more`)}</TextButton>}
    </section>}
    {end.length > 0 && <Sec ui="완료한 명세" name={stateName('완료')} n={end.length}><Boxes tight>{end.map((r) => <SpecLine key={r.key} row={r} />)}</Boxes></Sec>}
    {design.length > 0 && <Sec ui="설계 참고" name={t('설계 참고', 'Design references')} n={design.length} act={<Fold on={refs} set={setRefs} />}>{refs && <Boxes tight>{sortSpecs(design, 'date').map((r) => <SpecLine key={r.key} row={r} />)}</Boxes>}</Sec>}
  </>
}

function Goals({ model }: { model: DocsModel }) {
  const [pick, set] = usePick(GOALS)
  const chats = useChats(true)
  const rows = model.rows(GOALS), hit = sortSpecs(rows.filter((r) => matches(r, pick)), pick.sort), head = model.head(GOALS)
  return <>
    {head && <VisionTop model={model} row={head} />}
    <Sec ui="목표 글" name={t('목표 글', 'Goals')} n={rows.length}>
      <SpecPicks model={model} rows={rows} pick={pick} set={set} sorts={['turn', 'date']} />
      {hit.length ? <Boxes>{hit.map((r) => <GoalBox key={r.key} model={model} row={r} tab={GOALS} chats={chats} />)}</Boxes> : <NoMatch onClear={() => set({ state: '', area: '' })} />}
    </Sec>
  </>
}

/** 목표 상자: 딸린 명세 가운데 완료한 수. 누르면 그 명세들이 바로 아래에 펼쳐진다 */
function GoalBox({ model, row, tab, chats, areas }: { model: DocsModel; row: SpecRow; tab: string; chats: ChatRow[] | undefined; areas?: boolean }) {
  const [open, setOpen] = useState(false)
  const kids = model.specsOf(row), done = kids.filter((k) => k.state === '완료').length
  return <SpecBox model={model} row={row} tab={tab} chats={chats} areas={areas}
    foot={kids.length > 0 && <TextButton key="kids" sm aria-expanded={open} data-ui="딸린 명세" onClick={(e) => { e.stopPropagation(); setOpen(!open) }}>
      <span className="ad-bar">{t('명세', 'Specs')} {done > 0 && <Meter done={done} total={kids.length} />} {done}/{kids.length}</span> {open ? '▴' : '▾'}</TextButton>}
    below={open && <div className="ad-kids"><Boxes tight>{sortSpecs(kids, 'turn').map((k) => <SpecLine key={k.key} row={k} done />)}</Boxes></div>} />
}

/** 목표 탭의 맨 위: 비전의 글, 승인 전의 새 생각, 공통 목적. main에 없으면 초안의 글을 읽고, 어디에도 없으면 그리지 않는다 */
function VisionTop({ model, row }: { model: DocsModel; row: SpecRow }) {
  const from = row.sources[0]?.id
  const file = useQuery({ queryKey: qk.appDocFile(row.path, from), queryFn: () => appDocsApi.file(row.path, from), staleTime: 30_000 })
  const v = useMemo(() => (file.data?.text ? readVision(docText(file.data.text).body) : null), [file.data])
  const [quotes, setQuotes] = useState(false), [aims, setAims] = useState(false)
  const opts = useMemo(() => ({ href: docLinks(model, row.path) }), [model, row.path])
  if (file.isPending) return <Reading />
  if (!v) return <Empty>{t('비전의 글을 읽지 못했습니다', 'Could not read the vision')}</Empty>
  const said = [...v.quotes, ...v.ideas.flatMap((i) => i.quotes)]
  const lines = (xs: { title: string; text: string }[]) => <ul className="info-list ag-plain ad-lines">{xs.map((x) => <li key={x.title}><div className="info-row"><TitleText title={x.title} text={x.text} opts={opts} /></div></li>)}</ul>
  return <>
    <Sec ui="비전" name={<>{t('비전', 'Vision')} <StateTags row={row} /></>} act={<TextButton sm className="muted info-more" href={href(row.to)}>{t('글 열기 ›', 'Open the doc ›')}</TextButton>}>
      <ObsidianMarkdown text={v.text} options={opts} />
      {said.length > 0 && <QuoteFold on={quotes} set={setQuotes} />}
      {quotes && <ul className="ad-quotes">{said.map((q) => <li key={q}>{q}</li>)}</ul>}
      {v.ideas.length > 0 && <ul className="info-list ag-plain ad-lines">{v.ideas.map((x) => <IdeaLine key={x.title} x={x} path={row.path} can={model.editable && !from} opts={opts} />)}</ul>}
    </Sec>
    {v.aims.length > 0 && <Sec ui="공통 목적" name={t('공통 목적', 'Shared purposes')} n={v.aims.length} act={<Fold on={aims} set={setAims} />}>
      <p className="h-sub" data-ui="공통 목적의 안내">{t('초안입니다. 목표 글을 정리한 뒤에 다시 정합니다.', 'A draft. It is settled again after the goal docs are put in order.')}</p>
      {aims && lines(v.aims)}</Sec>}
  </>
}

/** 굵은 제목과 그 아래 작은 설명 */
const TitleText = ({ title, text, opts }: { title: string; text: string; opts: RenderOptions }) => <span className="now-text"><span className="ad-line-title">{title}</span><span className="ad-line-sub ad-sum"><ObsidianMarkdown text={text} options={opts} /></span></span>

/** 비전에 더할 것 한 줄: 승인하면 그 줄에 날짜를 적는다. 「고치기」는 비전 글의 편집기를 그 줄에서 연다 (폰은 말로) */
function IdeaLine({ x, path, can, opts }: { x: Vision['ideas'][number]; path: string; can: boolean; opts: RenderOptions }) {
  const { busy, write } = useSend(), phone = usePhone()
  const edit = () => { askEdit({ path, how: phone ? 'words' : 'edit', line: x.title }); go({ page: 'docs', view: 'doc', id: path }) }
  return <li><div className="info-row" data-ui="비전에 더할 것" data-ui-item={x.title}><TitleText title={x.title} text={x.text} opts={opts} />
    {x.approved ? <span className="muted info-row-meta">{t('승인함', 'Approved')} · {monthDay(x.approved)}</span>
      : can && <span className="ad-acts"><Button sm data-ui="줄 고치기" onClick={edit}>{t('수정', 'Edit')}</Button><Button sm data-ui="줄 승인" disabled={busy} onClick={() => void write({ op: 'idea', path, title: x.title, line: x.line })}>{t('승인', 'Approve')}</Button></span>}</div></li>
}

/** 영역 하나: 그 영역을 적은 목표와 명세. 어느 탭에서 와도 같은 수다 */
function AreaView({ model, area, tab }: { model: DocsModel; area: string; tab: string }) {
  const chats = useChats(true)
  const rows = model.inArea(area), goals = sortSpecs(rows.filter((r) => r.spec?.kind === 'goal'), 'turn'), { open, done, design } = splitSpecs(rows.filter((r) => r.spec?.kind === 'spec'))
  return <>
    <div className="ad-pick"><HeadPick label={t('영역', 'Area')} ui="영역 고르기" value={area} onChange={(e) => go({ page: 'docs', view: 'area', id: e.target.value, tab })}>
      {!model.area(area) && <option value={area}>{area}</option>}<AreaOptions model={model} /></HeadPick></div>
    {!rows.length && <Empty>{t('이 영역의 목표와 명세가 없습니다', 'No goals or specs in this area')}</Empty>}
    {goals.length > 0 && <Sec ui="영역의 목표" name={t('목표', 'Goals')} n={goals.length}><Boxes>{goals.map((r) => <GoalBox key={r.key} model={model} row={r} tab={tab} chats={chats} areas={false} />)}</Boxes></Sec>}
    {open.length > 0 && <Sec ui="영역의 명세" name={t('명세', 'Specs')} n={open.length}><Boxes>{sortSpecs(open, 'turn').map((r) => <SpecBox key={r.key} model={model} row={r} tab={tab} chats={chats} areas={false} />)}</Boxes></Sec>}
    {done.length > 0 && <Sec ui="영역의 완료한 명세" name={stateName('완료')} n={done.length}><Boxes tight>{sortSpecs(done, 'date').map((r) => <SpecLine key={r.key} row={r} />)}</Boxes></Sec>}
    {design.length > 0 && <Sec ui="영역의 설계 참고" name={t('설계 참고', 'Design references')} n={design.length}><Boxes tight>{design.map((r) => <SpecLine key={r.key} row={r} />)}</Boxes></Sec>}
  </>
}

// ---------- 앱 소개 ----------
/** 확인 전인 글이 든 쪽에는 옅은 고리. 누르면 그 쪽의 버전 기록이 열린다 */
const PageBox = ({ page, left }: { page: AboutEntry; left: number }) => <BundleBox flag={left > 0 && <ReviewFlag className="about-nav-flag" ui="확인 필요 표시" part={page.id} tip={t(`확인 전인 절 ${left}: 눌러 버전 기록에서 보기`, `Sections not reviewed: ${left}. Click to see them in version history`)}><span className="turn-dot pale" aria-hidden /></ReviewFlag>} name={page.name} summary={page.summary} n={page.docs.length > 1 ? page.docs.length : undefined} to={page.to} />

function About({ model }: { model: DocsModel }) {
  const lead = model.tabPages(ABOUT_TAB), unchecked = useUnchecked()
  return <>
    <div className="ob-md"><p>{INTRO_SUB} {lead.map((x) => <TextButton key={x.part.id} href={href({ page: 'about', part: x.part.id })}>{t('소개 글 열기 ›', 'Open the introduction ›')}</TextButton>)}</p></div>
    {model.aboutGroups.map((g) => {
      const boxes = <Boxes two>{g.pages.map((p) => <PageBox key={p.id} page={p} left={unchecked(p.id)} />)}</Boxes>
      return g.pages.length > 1 || g.more ? <Sec key={g.id} ui="앱 소개 묶음" name={g.name} n={g.pages.length}>{boxes}</Sec> : <section key={g.id} className="info-sec">{boxes}</section>
    })}
  </>
}

/** 소개 쪽 하나의 글들. 구성요소(card.group)가 있으면 그 이름으로 나눈다 */
function PageDocs({ page }: { page: AboutEntry }) {
  const unchecked = useUnchecked()
  const runs: { group?: string; cards: DocCard[] }[] = []
  for (const { card, group } of page.docs) {
    const run = runs.find((r) => r.group === group)
    if (run) run.cards.push(card)
    else runs.push({ ...(group && { group }), cards: [card] })
  }
  const box = (c: DocCard) => {
    const key = c.to.page === 'about' ? /([^/]+\/[^/]+)\.md$/.exec(c.path)?.[1] : undefined
    return <DocBox key={c.path} card={c} flag={key && unchecked(page.id, key) > 0 && <span className="turn-dot pale" role="img" title={t('확인 전', 'Not reviewed')} aria-label={t('확인 전', 'Not reviewed')} />} />
  }
  return <>{runs.map((r) => (r.group && runs.length > 1
    ? <Sec key={r.group} ui="구성요소" name={r.group} n={r.cards.length}><Boxes>{r.cards.map(box)}</Boxes></Sec>
    : <section key={r.group ?? ''} className="info-sec"><Boxes>{r.cards.map(box)}</Boxes></section>))}</>
}

// ---------- 작업 기록 ----------
function Notes({ model, folder }: { model: DocsModel; folder: string }) {
  const tree = useQuery({ queryKey: qk.appDocsTree, queryFn: appDocsApi.tree, staleTime: 30_000 })
  const [open, setOpen] = useState(false)
  const months = notesByMonth(model.inFolder(folder)), files = attachments(tree.data?.files ?? [], folder)
  const year = months[0]?.month.slice(0, 4)
  const name = (m: string) => { const [y, mo] = m.split('-'); return !mo ? t('날짜 없음', 'No date') : `${y === year ? '' : t(`${y}년 `, `${y} `)}${t(`${Number(mo)}월`, new Date(2000, Number(mo) - 1).toLocaleString('en', { month: 'long' }))}` }
  if (!months.length && !files.length) return <Empty>{t('아직 글이 없습니다', 'No docs yet')}</Empty>
  return <>
    {months.map(({ month, notes }) => <Sec key={month} ui="달" name={name(month)} n={notes.length}><Boxes tight>{notes.map((l) => <DocBox key={l.card.path} line card={l.card} title={l.title} date={l.date} />)}</Boxes></Sec>)}
    {files.length > 0 && <Sec ui="딸린 파일" name={t('딸린 파일', 'Attachments')} n={files.length} act={<Fold on={open} set={setOpen} />}>
      {open && <Boxes tight>{files.map((f) => <DocBox key={f} line title={f.slice(folder.length + 1)} card={{ kind: 'doc', path: f, title: f, untranslated: false, updated: null, locked: false, to: model.routeOf(f) }} />)}</Boxes>}</Sec>}
  </>
}
