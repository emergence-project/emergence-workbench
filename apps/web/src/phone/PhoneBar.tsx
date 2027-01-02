import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { eventLink } from '../api/events'
import { chatTitles, NewChat } from '../AgentChats'
import { PhoneNewScreen } from '../AppUpdate'
import { useCentralId } from '../CentralChat'
import type { AutoDoc } from '../ChatChips'
import { t } from '../i18n'
import { Icon } from '../icons'
import { NoticeBanners } from '../NoticeBanners'
import { NoticeText, useNotices } from '../NoticeBell'
import { LOOSE_NOTES_LABEL } from '../noteKinds'
import { openRight, useNoteToc } from '../noteScreen'
import { Banner } from '../parts/Banner'
import { IconButton } from '../parts/Button'
import { TitleText } from '../parts/cardParts'
import type { MoreItem } from '../parts/MoreMenu'
import { qk } from '../queries'
import { useReviewCount } from '../reviewData'
import { go, type Route } from '../router'
import { ServerLink } from '../ServerLink'
import type { Crumb } from '../TopBar'
import { PhoneLine } from './lines'
import { MakeSheet } from './MakeSheet'
import { moreGroups } from './moreGroups'
import { pushRecentProject } from './recentProjects'
import { goBack, isRoot, routeProject, setBarSlot, tabOf, useScreenBarNow, type TabKey } from './screen'
import { afterSheet } from '../phoneBack'
import { Sheet } from './Sheet'
import { isAppNotice } from './turns'

const ROOT_NAME: Record<Exclude<TabKey, 'home'>, string> = { agent: t('대화', 'Chats'), central: t('중앙', 'Central'), browse: t('둘러보기', 'Browse'), manage: t('관리', 'Manage') }

/** 홈의 이름 자리: 「12월 26일 토」 */
export const homeDate = (now = new Date()): string =>
  t(`${now.getMonth() + 1}월 ${now.getDate()}일 ${'일월화수목금토'[now.getDay()]}`, now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))

/**
 * 폰의 머리줄 (12/26 사용자 승인). 두 가지뿐이다.
 * 탭의 첫 화면: 큰 이름 · 검색 · ＋ (관리는 검색만, 중앙은 대화라 「작업 현황」과 ⋯). 안쪽 화면: 뒤로 · 이름 · ⋯. 피드백의 오른쪽은 ＋(새 피드백)이다.
 * 이름은 왼쪽에 놓고, 이름과 ⋯ 사이에는 그 화면에서 가장 자주 쓰는 일 하나만 둔다 (BarAct.tsx: 중앙의 「작업 현황」, 명세의 「맡기기」. 2027-01-02 사용자 승인 시안 phone-first-top).
 * 단추는 모두 44px이고 테두리가 없다. 머리줄은 이 한 줄뿐이다: 화면의 상태는 아래에 옅은 한 줄(.ph-state)로 적는다. 나머지 일은 모두 ⋯ 시트에 있다: 화면이 주는 줄(screen.ts useScreenBar) · 목록 · 자세한 내용 · 메모 남기기.
 */
export function PhoneBar({ route, crumbs, heading, doc, left, onLeft, right, onRight, onSearch, onRegister, newFeedback }: {
  route: Route; crumbs: Crumb[]
  /** 프로젝트의 지금 보는 노트나 작업물. 개념노트 · 논문 · 공부 주제는 그 화면이 useScreenBar의 talk로 준다 */
  doc?: { rid: string; doc: AutoDoc } | undefined
  /** ＋의 「새 프로젝트」 */
  onRegister(): void
  /** 화면에 h1이 없으면 이름을 제목으로 알린다 */
  heading: boolean
  /** 왼쪽 목록 · 오른쪽 자세한 내용이 있는 화면인가: 있으면 ⋯에 줄이 생긴다 */
  left: boolean; onLeft(): void
  right: boolean; onRight(): void
  onSearch(): void
  /** 관리 › 피드백의 ＋가 여는 시트. 피드백은 끌 수 있는 기능이라 App이 넘긴다 */
  newFeedback(close: () => void): ReactNode
}) {
  const [open, setOpen] = useState<'make' | 'more' | 'memo' | 'feedback' | 'talk' | 'toc' | null>(null)
  const { title, items, talk: barTalk } = useScreenBarNow()
  const central = useCentralId(), root = isRoot(route, central), tab = tabOf(route, central), talk = tab === 'central'
  const inner = useInnerName(route)
  const name = !root ? title ?? inner ?? crumbs.at(-1)?.label ?? '' : tab === 'home' ? homeDate() : ROOT_NAME[tab]
  // 공부 장의 이름에는 수식이 있을 수 있다 (컴퓨터의 장 제목과 같게)
  const shown = route.page === 'study' ? <TitleText text={name} /> : name
  // 다른 화면으로 가면 시트를 닫는다
  const at = JSON.stringify(route)
  useEffect(() => setOpen(null), [at])
  // 홈의 「최근 프로젝트」 (2027-01-02): 프로젝트의 화면을 연 것을 이 폰에 적는다
  const project = routeProject(route)
  useEffect(() => { if (project) pushRecentProject(project) }, [project])
  const heads = heading || root ? { role: 'heading', 'aria-level': 1 } as const : {}
  const search = <IconButton data-ui="검색 버튼" aria-label={t('검색 — 모든 프로젝트와 라이브러리', 'Search all projects and the library')} onClick={onSearch}>{Icon.search}</IconButton>
  // 고르기 상자(작업물의 판 · 화면비)는 시트에서 고를 것마다 한 줄로
  const own = items.flatMap((x): MoreItem[] => (x.select ? x.select.options.map((o) => ({ label: `${x.label}: ${o.label}`, id: `${x.label}/${o.value}`, ui: x.ui, heading: x.heading, checked: o.value === x.select!.value, onClick: () => x.select!.onChange(o.value) })) : [x]))
  const details: MoreItem[] = right ? [{ label: t('자세한 내용', 'Details'), ui: '맥락 칸 켜고 끄기', lead: Icon.info, onClick: onRight }] : []
  // 글에 하는 일 (2027-01-02 사용자 승인 시안 phone-places): 그 글로 대화 · 절 목차 · 기다리는 제안은 맥의 레일과 사이드바에만 있었다
  const about = barTalk ?? (doc && { rid: doc.rid, name: doc.doc.kind === 'file' ? t('이 작업물', 'This output') : t('이 노트', 'This note'), doc: doc.doc })
  const toc = useNoteToc(), sections = about || route.page === 'task' ? toc?.sections ?? [] : [], waiting = useReviewCount().count
  const docRows: MoreItem[] = [
    ...(about ? [{ label: t('에이전트와 대화', 'Talk with an agent'), ui: '이 글로 대화', lead: Icon.sparkList, desc: t('이것을 붙여 새 대화를 엽니다', 'Opens a new conversation with this attached'), onClick: () => setOpen('talk') }] : []),
    ...(sections.length > 1 ? [{ label: t('절 목차', 'Sections'), ui: '폰 절 목차', lead: Icon.menu, onClick: () => setOpen('toc') }] : []),
    ...(about && waiting > 0 ? [{ label: t(`기다리는 제안 ${waiting}`, `Suggestions waiting: ${waiting}`), ui: '폰 기다리는 제안', lead: Icon.review, onClick: () => openRight('review') }] : []),
  ]
  const common: MoreItem[] = [
    { label: t('찾기', 'Search'), ui: '폰 찾기', lead: Icon.search, desc: t('모든 프로젝트와 라이브러리', 'All projects and the library'), onClick: onSearch },
    ...(left ? [{ label: t('목록', 'List'), ui: '사이드바 켜고 끄기', lead: Icon.list, onClick: onLeft }] : []),
    { label: t('메모 남기기', 'Write a memo'), ui: '메모 남기기', lead: Icon.memo, onClick: () => setOpen('memo') },
  ]
  const groups = about ? moreGroups([...own, ...details], common, { name: about.name, rows: docRows }) : moreGroups(own, [...docRows, ...details, ...common])
  return <>
    <header className={`titlebar ph-bar${root ? ' is-root' : ''}`} data-ui="제목줄">
      {!root && <IconButton data-ui="뒤로" aria-label={t('뒤로', 'Back')} onClick={() => goBack(route)}>{Icon.back}</IconButton>}
      <b className="ph-bar-name" data-ui="위치 표시" title={name} {...heads}>{shown}</b>
      <ServerLink />
      {(!root || talk) && <span className="ph-bar-slot" ref={setBarSlot} />}
      {root && <PhoneNewScreen />}
      {root && !talk ? <>
        {search}
        {tab !== 'manage' && <IconButton data-ui="새로 만들기" aria-label={t('새로 만들기', 'Create')} onClick={() => setOpen('make')}>{Icon.plus}</IconButton>}
      </> : route.page === 'feedback' ? <IconButton data-ui="새 피드백" aria-label={t('새 피드백', 'New feedback')} onClick={() => setOpen('feedback')}>{Icon.plus}</IconButton>
        : <IconButton data-ui="폰 더 보기" aria-label={t('더 보기', 'More')} aria-haspopup="dialog" onClick={() => setOpen('more')}>{Icon.more}</IconButton>}
      <Banners />
      {open === 'make' && <MakeSheet rid={routeProject(route)} onRegister={onRegister} onClose={() => setOpen(null)} />}
      {open === 'talk' && about && <Sheet head={t('새 대화', 'New conversation')} ui="새 대화 시트" onClose={() => setOpen(null)}>
        <NewChat rid={about.rid} note={about.doc} onCreated={(c) => { go({ page: 'agent', id: c.id }); setOpen(null) }} />
      </Sheet>}
      {open === 'toc' && <Sheet head={t('절 목차', 'Sections')} ui="절 목차 시트" onClose={() => setOpen(null)}>
        <div className="ph-menu">{sections.map((s, i) => <PhoneLine key={`${i}-${s.title}`} plain ui="절 목차 줄" title={s.level > 2 ? <span className="ph-toc-sub">{s.title}</span> : s.title} end={i === toc?.current ? Icon.check : undefined}
          onClick={() => { setOpen(null); afterSheet(() => toc?.jump(i)) }} />)}</div>
      </Sheet>}
      {open === 'memo' && <MakeSheet rid={routeProject(route)} first="메모" onClose={() => setOpen(null)} />}
      {open === 'feedback' && newFeedback(() => setOpen(null))}
      {open === 'more' && <Sheet head={name} ui="더 보기 시트" onClose={() => setOpen(null)}>
        {groups.map((g, n) => <div key={g.head ?? n} className={g.head ? 'ph-lines' : 'ph-menu'}>
          {g.head && <div className="ph-lines-head"><h2>{g.head}</h2></div>}
          <div className={g.head && 'ph-lines-box'}>{g.rows.map((x, i) => <PhoneLine key={x.id ?? `${i}-${x.label}`} plain ui={x.ui ?? '더 보기 줄'} icon={x.lead} title={x.label} sub={x.desc ?? (x.disabled ? x.tip : undefined)} danger={x.danger} disabled={x.disabled}
            end={x.checked ? Icon.check : undefined} onClick={() => { setOpen(null); afterSheet(x.onClick) }} />)}</div>
        </div>)}
      </Sheet>}
    </header>
    <LinkDown />
  </>
}

/** 서버와 끊긴 동안 머리줄 아래 한 줄 (12/29): 폰은 자주 끊기는데, 전에는 옛 내용이 아무 말 없이 남았다. 붙으면 스스로 사라진다 */
function LinkDown() {
  return useSyncExternalStore(eventLink.watch, eventLink.down)
    ? <Banner role="status" className="ph-link" data-ui="연결 끊김 띠">{t('연결 끊김 · 다시 연결 중', 'Disconnected · Reconnecting')}</Banner> : null
}

/** 프로젝트 · 주제 · 대화의 이름: 위치 표시(appCrumbs)에는 없다 */
function useInnerName(r: Route): string | undefined {
  const rid = r.page === 'projects' ? r.project : r.page === 'overview' ? r.rid : undefined, tid = r.page === 'projects' ? r.tid : undefined
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches(), enabled: !!rid }).data?.researches
  const topics = useQuery({ queryKey: qk.topics(rid ?? ''), queryFn: () => api.research(rid!).topics(), enabled: !!rid && !!tid }).data
  if (tid) return tid === '-' ? LOOSE_NOTES_LABEL : topics?.find((x) => x.id === tid)?.title ?? tid
  if (rid) return projects?.find((x) => x.id === rid)?.title
  if (r.page === 'projects') return t('프로젝트', 'Projects')
  return r.page === 'agent' && r.id ? chatTitles.get(r.id) : undefined
}

/** 새로 온 답할 것의 배너: 폰에는 알림 종이 없어 머리줄이 띄운다. 연구의 것만 (12/26: 앱의 일은 앞자리에 두지 않는다) */
function Banners() {
  const { notices, ready } = useNotices()
  const mine = useMemo(() => notices.filter((n) => !isAppNotice(n)), [notices])
  return <NoticeBanners notices={mine} ready={ready} hidden={false} line={(n) => <NoticeText n={n} />} />
}
