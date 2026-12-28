import { Fragment, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAgentEnvironments } from '../AgentEnvironments'
import { guidePageOf, guideRoute, guideSubs } from '../agentGuideNames'
import { aboutRoute, partOf } from '../aboutContent'
import { sectionAnchor } from '../about/places'
import { appDocsApi } from '../api'
import { FileTreeView } from '../FileTree'
import { Icon } from '../icons'
import { plural, t } from '../i18n'
import { PathMenu } from '../parts/PathMenu'
import { qk } from '../queries'
import { useRuleAsks } from '../ResearchTables'
import { go, type Route } from '../router'
import { SideTabs } from '../SectionToc'
import { libraryDocRoute, LIBRARY_VIEW, useLibraryDocs } from '../LibraryDocs'
import { filesShown, LockMark } from './docParts'
import { useDrafts } from './drafts'
import { ABOUT_TAB, aboutPath, GUIDES_TAB, HISTORY_TAB, HOME_TAB, STATUS_TAB, type AboutEntry, type AboutGroup, type DocsModel, type Place } from './model'
import { turnCount } from './turns'
import { useDocs } from './useDocs'

/** 탭의 아이콘. 새 탭은 글 아이콘으로 보인다 */
const TAB_ICON: Record<string, ReactNode> = { home: Icon.card, status: Icon.todo, history: Icon.list, goals: Icon.flag, decisions: Icon.pin, guides: Icon.bot, specs: Icon.task, standards: Icon.verify, about: Icon.info, notes: Icon.history }

/** 라이브러리 문서의 하위 줄 키: library/<파일> */
const LIBRARY_ROW = `${LIBRARY_VIEW}/`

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
  if (route.view === LIBRARY_VIEW) return { tab: GUIDES_TAB, row: `${LIBRARY_ROW}${route.id ?? ''}` }
  // 하위 줄은 환경과 양식뿐이다. 나머지 묶음과 잠긴 글 목록에서는 탭이 켜진다
  if (route.view === GUIDES_TAB) return { tab: GUIDES_TAB, ...(route.id && (guidePageOf(route.id)?.kind === 'env' || model.bundle(GUIDES_TAB, route.id, true)) && { row: route.id }) }
  return { tab: route.view, ...(route.id && { row: route.id }) }
}

/** 앱 문서의 왼쪽 목록 (명세 133): 문서 보기(탭과 하위 줄)와 모든 파일 보기. 소개의 글과 피드백을 연 동안에도 같은 목록이다.
 *  feedbackCount는 「피드백」 줄의 수다. 피드백은 떼어 낼 수 있는 확장이라 여기서 그 파일을 부르지 않고 globalPages가 넣어 준다 */
export function DocsSide({ route, feedbackCount }: { route: Route; feedbackCount?: ReactNode }) {
  const { query, model } = useDocs()
  const at = placeOfRoute(model, route)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => nav.current?.querySelector('.nav.on')?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(id)
  }, [at?.tab, at?.row])
  const onFeedback = route.page === 'feedback'
  const file = route.page === 'docs' && route.view === 'doc' ? route.id ?? null : null
  const tabs = model.tabs.filter((x) => x.id !== HOME_TAB && x.id !== STATUS_TAB && x.id !== HISTORY_TAB), locked = tabs.filter((x) => x.locked), open = tabs.filter((x) => !x.locked)
  const row = (id: string) => <TabRow key={id} id={id} model={model} at={at} />
  return (
    <SideTabs label={t('앱 문서', 'App docs')} tabKey="rw-docs-side-tab" toc={at?.tab === ABOUT_TAB}
      {...(model.admin && { filesView: t('모든 파일', 'All files'), files: <AllFiles model={model} current={file} /> })}>
      <nav ref={nav} className="project-nav ad-side" data-ui="앱 문서 목록" aria-label={t('앱 문서 목록', 'App docs list')}>
        {query.isPending ? <p className="muted fv-pad">{t('읽는 중…', 'Reading…')}</p> : <>
          <div className="side-quick">
            {model.admin && row(HOME_TAB)}
            {/* 피드백 (명세 142): 레일의 피드백 단추와 같은 화면. 관리자 앱이 아니어도 있다. 이 수는 문서 홈의 수에 더하지 않는다 */}
            <button className={`nav side-row${onFeedback ? ' on' : ''}`} aria-current={onFeedback ? 'page' : undefined} data-ui="앱 문서 피드백" title={t('피드백', 'Feedback')} onClick={() => go({ page: 'feedback' })}>
              <span className="q-ico" aria-hidden>{Icon.feedback}</span><span className="label">{t('피드백', 'Feedback')}</span>{feedbackCount}
            </button>
            {model.admin && row(STATUS_TAB)}
            {model.admin && row(HISTORY_TAB)}
          </div>
          {locked.length > 0 && <>
            <div className="side-label" title={t('내가 승인해야 바뀝니다', 'Changes only when you approve')}>{t('잠긴 글', 'Locked')} <LockMark /></div>
            <div className="side-quick">{locked.map((x) => row(x.id))}</div>
          </>}
          {model.admin && <div className="side-label" title={t('에이전트가 묻지 않고 고칩니다', 'Agents change these without asking')}>{t('에이전트가 고치는 글', 'Agents edit')}</div>}
          <div className="side-quick">{open.map((x) => row(x.id))}</div>
        </>}
      </nav>
    </SideTabs>
  )
}

/** 라이브러리의 운영 문서: 에이전트 지침의 하위 묶음 (설정 › 라이브러리 관리와 같은 목록). 탭은 잠긴 글이지만 이 글은 바로 고친다.
 *  at = 켤 줄 (placeOfRoute의 library/<파일>). 파일이 없으면 첫 문서 */
function LibraryRows({ at }: { at?: string }) {
  const docs = useLibraryDocs().data?.docs ?? [], on = at === LIBRARY_ROW ? docs[0]?.file : at?.startsWith(LIBRARY_ROW) ? at.slice(LIBRARY_ROW.length) : undefined
  if (!docs.length) return null
  return <>
    <div className="side-label" title={t('공유 라이브러리의 운영 문서. 잠긴 글이 아니어서 바로 고칩니다', 'Operating documents of the shared library. They are not locked, so you edit them directly')}>{t('라이브러리', 'Library')}<span className="side-label-n">{t('바로 수정', 'Edit directly')}</span></div>
    {docs.map(({ file, title }) => <Row key={file} ui="앱 문서 라이브러리 줄" on={on === file} name={file} tip={title && `${file} · ${title}`} to={libraryDocRoute(file)} />)}
  </>
}

function TabRow({ id, model, at }: { id: string; model: DocsModel; at: Place | undefined }) {
  const tab = model.tab(id), here = at?.tab === id
  // 문서 홈은 내 차례 모두(레일의 수와 같다), 목표와 명세는 승인할 글, 앱 소개는 결정을 기다리는 규칙 · 실험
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

const Row = ({ on, name, n, to, flag, tip, ui = '앱 문서 하위 줄' }: { on: boolean; name: string; n?: number; to: Route; flag?: ReactNode; tip?: string; ui?: string }) => (
  <button className={`nav tree-note${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} data-ui={ui} data-ui-item={name} title={tip || name} onClick={() => go(to)}>
    <span className="label">{name}</span>{flag}{!!n && n > 1 && <span className="n">{n}</span>}
  </button>
)

function ItemRows({ model, tab, at }: { model: DocsModel; tab: string; at?: string }) {
  const items = model.groups(tab).filter((g) => g.rows).flatMap((g) => g.items)
  if (!items.length) return null
  return <div className="tree-notes side-sub">{items.map((it) => it.kind === 'doc'
    ? <Row key={it.path} on={at === it.path} name={it.title} to={it.to} /> : <Row key={it.id} on={at === it.id} name={it.name} n={it.docs.length} to={it.to} />)}</div>
}

/** 에이전트 지침의 하위 줄: 첫 화면의 상자와 같은 목록(guideSubs)과 라이브러리의 문서. 지침을 읽지 못해도 라이브러리로는 갈 수 있다 */
function GuideRows({ model, at }: { model: DocsModel; at?: string }) {
  const { data } = useAgentEnvironments()
  const subs = data ? guideSubs(data, model.admin) : [], first = subs.findIndex((s) => s.to.kind === 'env')
  return <div className="tree-notes side-sub">{subs.map((s, i) => <Fragment key={s.key}>
    {i === first && <div className="side-label">{t('환경', 'Environments')}</div>}
    <Row on={at === s.key} name={s.name} to={s.to.kind === 'doc' ? model.routeOf(s.to.path) : guideRoute(s.to)} />
  </Fragment>)}<LibraryRows at={at} /></div>
}

function AboutRows({ groups, at }: { groups: AboutGroup[]; at?: string }) {
  // 갈래는 접지 않는다. 확인 전인 글의 표시는 앱 소개의 첫 화면과 글 목록에만 있다: 내 차례가 아니다
  const page = (p: AboutEntry, n?: number) => <Row key={p.id} on={at === p.id} name={p.name} n={n} to={p.to} />
  return <div className="tree-notes side-sub">{groups.map((g) => (g.more || g.pages.length > 1
    ? <div key={g.id} data-ui="앱 소개 갈래" data-ui-item={g.name}><div className="side-label">{g.name}</div>{g.pages.map((p) => page(p, g.more ? p.docs.length : undefined))}</div>
    : page(g.pages[0]!)))}</div>
}

/** 다른 것이 바꾼 파일: 아직 합치지 않은 고침과 초안, 이 컴퓨터의 고치다 만 글. 위 폴더도 함께 */
export function changedPaths(model: Pick<DocsModel, 'writes' | 'draftPaths'>, mine: readonly string[]): Set<string> {
  const files = [...model.writes.filter((w) => w.state !== 'merged').flatMap((w) => w.files), ...model.draftPaths, ...mine]
  return new Set(files.flatMap((p) => p.split('/').map((_, i, seg) => seg.slice(0, i + 1).join('/'))))
}
/** 폴더 옆의 이름: 그 폴더를 맡은 탭이나 묶음 */
function folderNames(model: DocsModel): Map<string, string> {
  const out = new Map<string, string>()
  for (const x of model.tabs) {
    const raw = model.raw(x.id)
    if (raw?.folder) out.set(raw.folder, x.name)
    for (const g of raw?.groups ?? []) for (const it of g.items) if (typeof it !== 'string') out.set(it.folder, it.name[model.lang])
  }
  return out
}

/** 저장소의 모든 파일 (git ls-tree와 같다). 글이면 문서로, 아니면 미리 보기로 열린다 */
function AllFiles({ model, current }: { model: DocsModel; current: string | null }) {
  useEffect(() => { filesShown.set(true); return () => filesShown.set(false) }, [])
  const tree = useQuery({ queryKey: qk.appDocsTree, queryFn: appDocsApi.tree, staleTime: 30_000 })
  const files = useMemo(() => tree.data?.files.map((path) => ({ path, size: 0 })), [tree.data])
  const drafts = useDrafts(), changed = useMemo(() => changedPaths(model, drafts.map((d) => d.path)), [model, drafts]), names = useMemo(() => folderNames(model), [model])
  return <FileTreeView openKey="rw-docs-open" openAtFirst={FIRST_OPEN} files={files} error={tree.error} current={current} // 지침 글로 옮겨 보이는 소개 파일은 여기서만 그 파일 그대로 열린다
    onOpen={(path) => go(model.movedTo(path) ? { page: 'docs', view: 'doc', id: path } : model.routeOf(path))}
    // 자물쇠는 목록에 적힌 폴더와 글에 단다. 잠긴 폴더 안의 줄마다 되풀이하지 않는다
    mark={(path, dir) => { const p = dir ? `${path}/` : path; const up = path.slice(0, path.lastIndexOf('/') + 1); return model.locked(p) && !(up && model.locked(up)) && <LockMark /> }}
    mean={(path, dir) => (dir ? names.get(path) : undefined)} changed={changed} changedTip={t('아직 합치지 않은 변경', 'Change not merged yet')}
    menu={(path, p) => <FileMenu {...p} path={path} />}
    foot={files && t(`main의 파일 ${files.length}개`, `${plural(files.length, 'file')} on main`)} />
}
const FIRST_OPEN = ['.agents']

/** 앱 저장소의 파일 하나의 ⋯: 이 컴퓨터에 있으면 그 전체 경로를 함께 준다. 파일 나무와 「정보」가 같이 쓴다 */
export function FileMenu({ path, from, ...at }: Omit<Parameters<typeof PathMenu>[0], 'fullPath' | 'onOpenApp'> & { from?: string }) {
  const file = useQuery({ queryKey: qk.appDocFile(path, from), queryFn: () => appDocsApi.file(path, from), staleTime: 30_000 })
  return <PathMenu {...at} path={path} fullPath={file.data?.fullPath} onOpenApp={() => appDocsApi.open(path, from)} />
}
