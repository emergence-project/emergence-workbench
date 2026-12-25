import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAgentEnvironments } from '../AgentEnvironments'
import { guidePageOf, guideRoute, guideSubs } from '../agentGuideNames'
import { AboutHeadCount, ReviewFlag, useUnchecked } from '../AboutPage'
import { aboutRoute, partOf } from '../aboutContent'
import { sectionAnchor } from '../about/places'
import { appDocsApi } from '../api'
import { FileTreeView } from '../FileTree'
import { Icon } from '../icons'
import { locale, plural, t } from '../i18n'
import { PathMenu } from '../parts/PathMenu'
import { qk } from '../queries'
import { useRuleAsks } from '../ResearchTables'
import { go, type Route } from '../router'
import { SideTabs } from '../SectionToc'
import { LockMark } from './docParts'
import { ABOUT_TAB, aboutPath, GUIDES_TAB, HOME_TAB, STATUS_TAB, type AboutEntry, type AboutGroup, type DocsModel, type Place } from './model'
import { turnCount } from './turns'
import { useDocs } from './useDocs'

/** 탭의 아이콘. 새 탭은 글 아이콘으로 보인다 */
const TAB_ICON: Record<string, ReactNode> = { home: Icon.card, status: Icon.list, goals: Icon.flag, decisions: Icon.pin, guides: Icon.bot, specs: Icon.task, standards: Icon.verify, about: Icon.info, notes: Icon.history }

/** 지금 연 화면이 왼쪽의 어느 줄인가 */
export function placeOfRoute(model: DocsModel, route: Route): Place | undefined {
  if (route.page === 'about') {
    if (!route.part) return { tab: ABOUT_TAB }
    const { part, anchor } = aboutRoute(route.part, route.anchor), p = partOf(part), secs = p.sections ?? []
    const at = Math.max(0, secs.findIndex((s, i) => sectionAnchor(s, i) === anchor)), key = secs[at]?.key
    const tab = model.pageTab(p.id)
    if (tab && tab !== ABOUT_TAB) return { tab }
    return (key ? model.placeOf(aboutPath(key)) : undefined) ?? { tab: ABOUT_TAB, ...(model.aboutPage(p.id) && { row: p.id }) }
  }
  if (route.page !== 'docs') return undefined
  if (!route.view) return { tab: model.admin ? HOME_TAB : ABOUT_TAB }
  if (route.view === 'doc') return route.id ? model.placeOf(route.id) : undefined
  if (route.view === 'ask') return { tab: HOME_TAB }
  if (route.view === 'todo') return { tab: STATUS_TAB }
  if (route.view === 'area') return route.tab ? { tab: route.tab } : undefined
  // 하위 줄은 환경과 양식뿐이다. 나머지 묶음과 잠긴 글 목록에서는 탭이 켜진다
  if (route.view === GUIDES_TAB) return { tab: GUIDES_TAB, ...(route.id && (guidePageOf(route.id)?.kind === 'env' || model.bundle(GUIDES_TAB, route.id, true)) && { row: route.id }) }
  return { tab: route.view, ...(route.id && { row: route.id }) }
}

/** 앱 문서의 왼쪽 목록 (명세 133): 문서 보기(탭과 하위 줄)와 모든 파일 보기. 소개의 글을 연 동안에도 같은 목록이다 */
export function DocsSide({ route }: { route: Route }) {
  const { query, list, model } = useDocs()
  const at = placeOfRoute(model, route)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => nav.current?.querySelector('.nav.on')?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(id)
  }, [at?.tab, at?.row])
  const part = route.page === 'about' ? partOf(aboutRoute(route.part, route.anchor).part) : undefined
  const file = route.page === 'docs' && route.view === 'doc' ? route.id ?? null : null
  const tabs = model.tabs.filter((x) => x.id !== HOME_TAB && x.id !== STATUS_TAB), locked = tabs.filter((x) => x.locked), open = tabs.filter((x) => !x.locked)
  const row = (id: string) => <TabRow key={id} id={id} model={model} at={at} />
  return (
    <SideTabs label={t('앱 문서', 'App docs')} tabKey="rw-docs-side-tab" actions={<AboutHeadCount current={part} />}
      {...(model.admin && { filesView: t('모든 파일', 'All files'), files: <AllFiles model={model} current={file} /> })}>
      <nav ref={nav} className="project-nav ad-side" data-ui="앱 문서 목록" aria-label={t('앱 문서 목록', 'App docs list')}>
        {query.isPending ? <p className="muted fv-pad">{t('읽는 중…', 'Reading…')}</p> : <>
          {model.admin && <div className="side-quick">{row(HOME_TAB)}{row(STATUS_TAB)}</div>}
          {locked.length > 0 && <>
            <div className="side-label" title={t('내가 승인해야 바뀝니다', 'Changes only when you approve')}>{t('잠긴 글', 'Locked')} <LockMark /></div>
            <div className="side-quick">{locked.map((x) => row(x.id))}</div>
          </>}
          {model.admin && <div className="side-label" title={t('에이전트가 묻지 않고 고칩니다', 'Agents change these without asking')}>{t('에이전트가 고치는 글', 'Agents edit')}</div>}
          <div className="side-quick">{open.map((x) => row(x.id))}</div>
        </>}
      </nav>
      {list?.fetchedAt && <p className="ad-received muted" data-ui="받은 때">{t('GitHub에서 받은 때', 'Received from GitHub')} {new Date(list.fetchedAt).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>}
    </SideTabs>
  )
}

function TabRow({ id, model, at }: { id: string; model: DocsModel; at: Place | undefined }) {
  const tab = model.tab(id), here = at?.tab === id
  // 문서 홈은 내 차례 모두, 목표와 명세는 승인할 글, 앱 소개는 결정을 기다리는 규칙 · 실험. 문서 홈과 앱 소개를 더하면 레일의 수다
  const asks = useRuleAsks().length
  const waiting = id === ABOUT_TAB ? asks : turnCount(id === HOME_TAB ? model.turns : model.turns.filter((x) => x.kind === 'approve' && model.placeOf(x.path)?.tab === id))
  if (!tab) return null
  const kids = here && (id === ABOUT_TAB ? <AboutRows groups={model.aboutGroups} at={at.row} /> : id === GUIDES_TAB ? <GuideRows model={model} at={at.row} /> : <ItemRows model={model} tab={id} at={at.row} />)
  // 하위 줄이 켜져 있으면 탭은 켜지 않는다: 켜진 줄은 하나다
  const on = here && !at.row
  return <>
    <button className={`nav side-row${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} data-ui="앱 문서 탭" data-ui-item={tab.name} title={tab.name}
      onClick={() => go(id === HOME_TAB ? { page: 'docs' } : id === ABOUT_TAB ? { page: 'about' } : { page: 'docs', view: id })}>
      <span className="q-ico" aria-hidden>{TAB_ICON[id] ?? Icon.manuscript}</span><span className="label">{tab.name}</span>
      {waiting > 0 && <span className="rail-count" title={id === HOME_TAB ? t(`내 차례 ${waiting}`, `Your turn: ${waiting}`) : id === ABOUT_TAB ? t(`결정을 기다리는 규칙 · 실험 ${waiting}`, `Rules or experiments awaiting a decision: ${waiting}`) : t(`승인할 글 ${waiting}`, `To approve: ${waiting}`)}>{waiting}</span>}
    </button>
    {kids}
  </>
}

const Row = ({ on, name, n, to, flag }: { on: boolean; name: string; n?: number; to: Route; flag?: ReactNode }) => (
  <button className={`nav tree-note${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} data-ui="앱 문서 하위 줄" data-ui-item={name} title={name} onClick={() => go(to)}>
    <span className="label">{name}</span>{flag}{!!n && n > 1 && <span className="n">{n}</span>}
  </button>
)

function ItemRows({ model, tab, at }: { model: DocsModel; tab: string; at?: string }) {
  const items = model.groups(tab).filter((g) => g.rows).flatMap((g) => g.items)
  if (!items.length) return null
  return <div className="tree-notes side-sub">{items.map((it) => it.kind === 'doc'
    ? <Row key={it.path} on={at === it.path} name={it.title} to={it.to} /> : <Row key={it.id} on={at === it.id} name={it.name} n={it.docs.length} to={it.to} />)}</div>
}

/** 에이전트 지침의 하위 줄: 첫 화면의 상자와 같은 목록(guideSubs) */
function GuideRows({ model, at }: { model: DocsModel; at?: string }) {
  const { data } = useAgentEnvironments()
  if (!data) return null
  const subs = guideSubs(data), first = subs.findIndex((s) => s.to.kind === 'env')
  return <div className="tree-notes side-sub">{subs.map((s, i) => <Fragment key={s.key}>
    {i === first && <div className="side-label">{t('환경', 'Environments')}</div>}
    <Row on={at === s.key} name={s.name} to={s.to.kind === 'doc' ? model.routeOf(s.to.path) : guideRoute(s.to)} />
  </Fragment>)}</div>
}

function AboutRows({ groups, at }: { groups: AboutGroup[]; at?: string }) {
  // 갈래는 지금 연 쪽이 든 것만 펼친다. 누르면 그 갈래만 여닫는다
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const unchecked = useUnchecked()
  const flag = (p: AboutEntry) => { const n = unchecked(p.id); return n > 0 && <ReviewFlag className="about-nav-flag" ui="확인 필요 표시" part={p.id} tip={t(`확인 전인 절 ${n}: 눌러 버전 기록에서 보기`, `Sections not reviewed: ${n}. Click to see them in version history`)}><span className="turn-dot pale" aria-hidden /></ReviewFlag> }
  const page = (p: AboutEntry, n?: number) => <Row key={p.id} on={at === p.id} name={p.name} n={n} to={p.to} flag={flag(p)} />
  return <div className="tree-notes side-sub">{groups.map((g) => {
    if (g.more) return <div key={g.id}><div className="side-label">{g.name}</div>{g.pages.map((p) => page(p, p.docs.length))}</div>
    if (g.pages.length === 1) return page(g.pages[0]!)
    const open = folds[g.id] ?? g.pages.some((p) => p.id === at)
    return <div key={g.id}>
      <button className="nav tree-note" aria-expanded={open} data-ui="앱 소개 갈래" data-ui-item={g.name} title={g.name} onClick={() => setFolds((f) => ({ ...f, [g.id]: !open }))}>
        <span className="label">{g.name}</span>{!open && g.pages.some((p) => unchecked(p.id) > 0) && <span className="about-nav-flag" title={t('확인 전인 절이 있습니다', 'Has sections not reviewed')}><span className="turn-dot pale" aria-hidden /></span>}<span className="n">{g.pages.length}</span>
      </button>
      {open && <div className="tree-notes side-sub">{g.pages.map((p) => page(p))}</div>}
    </div>
  })}</div>
}

/** 저장소의 모든 파일 (git ls-tree와 같다). 글이면 문서로, 아니면 미리 보기로 열린다 */
function AllFiles({ model, current }: { model: DocsModel; current: string | null }) {
  const tree = useQuery({ queryKey: qk.appDocsTree, queryFn: appDocsApi.tree, staleTime: 30_000 })
  const files = useMemo(() => tree.data?.files.map((path) => ({ path, size: 0 })), [tree.data])
  return <FileTreeView openKey="rw-docs-open" openAtFirst={FIRST_OPEN} files={files} error={tree.error} current={current} // 지침 글로 옮겨 보이는 소개 파일은 여기서만 그 파일 그대로 열린다
    onOpen={(path) => go(model.movedTo(path) ? { page: 'docs', view: 'doc', id: path } : model.routeOf(path))}
    // 자물쇠는 목록에 적힌 폴더와 글에 단다. 잠긴 폴더 안의 줄마다 되풀이하지 않는다
    mark={(path, dir) => { const p = dir ? `${path}/` : path; const up = path.slice(0, path.lastIndexOf('/') + 1); return model.locked(p) && !(up && model.locked(up)) && <LockMark /> }}
    menu={(path, p) => <FileMenu {...p} path={path} />}
    foot={files && t(`main의 파일 ${files.length}개`, `${plural(files.length, 'file')} on main`)} />
}
const FIRST_OPEN = ['.agents']

/** 앱 저장소의 파일 하나의 ⋯: 이 컴퓨터에 있으면 그 전체 경로를 함께 준다. 파일 나무와 「정보」가 같이 쓴다 */
export function FileMenu({ path, from, ...at }: Omit<Parameters<typeof PathMenu>[0], 'fullPath' | 'onOpenApp'> & { from?: string }) {
  const file = useQuery({ queryKey: qk.appDocFile(path, from), queryFn: () => appDocsApi.file(path, from), staleTime: 30_000 })
  return <PathMenu {...at} path={path} fullPath={file.data?.fullPath} onOpenApp={() => appDocsApi.open(path, from)} />
}
