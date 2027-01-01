import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { setOwnTocSlot, SHOW_SIDE_TOC, sideMounted, useNoteToc, useOwnToc, useRepoOpen } from './noteScreen'
import { store } from './store'
import { IconButton } from './parts/Button'

/* 왼쪽 사이드바들이 함께 쓰는 머리줄: 보기 단추 「목록 · 목차」와 ⋯ 안의 「파일」 (10/29 세 탭을 11/30에 바꿈, #845) */

type SideTab = 'nav' | 'files' | 'toc'
const TAB_KEY = 'rw-side-tab'

/**
 * 왼쪽 사이드바 머리줄 (11/28 사용자 결정 「두 사이드바의 윗부분은 머리줄 하나」: 고르기 줄 대신 왼쪽에 아이콘이나 이름, 오른쪽에 보기 단추): 이동 목록, 저장소의 파일 나무(프로젝트에서만, files), 목차.
 * 모든 왼쪽 사이드바가 목록 · 목차 두 단추를 늘 둔다(11/30 사용자 결정, 11/29 「늘 흐린 단추를 두지 않는다」 · views={false}를 바꿈).
 * 목차는 가운데 화면의 제목들: 노트 · 문서는 절(publishToc), 목록 · 설정 화면은 구역의 제목(pageToc.tsx). 그 화면에 목차가 없으면(제목이 tocMin보다 적으면) 목차 단추가 흐리다.
 * 목록이 없는 화면(계정: 한 장, 12/1)은 list={false}: 목록 단추가 흐리고 늘 목차를 보인다(고른 탭 기억은 건드리지 않는다).
 * 고른 탭은 기억해 다른 노트를 열어도 그대로이고, 목차가 없는 화면에서 목차를 골라 두었으면 이동 목록을 보인다.
 * 저장소 쪽을 열면 「파일」 보기를 보인다(그 쪽에 있는 동안 고른 탭은 기억하지 않는다).
 * 화면이 목차를 직접 그리면(useOwnTocSlot: 공부 주제, 2027-01-01) 열 때마다 목차부터 보이고, 그동안 고른 보기는 기억하지 않는다.
 * 다른 탭을 보는 동안 가려진 내 차례 수는 이동 탭 이름 옆 주황 알약으로 (turn).
 * 단추는 「주 행동 하나 · 목록 · 목차」까지 늘 보이고, 그 밖의 행동과 「파일」 보기는 맨 끝 ⋯ 메뉴(아이콘 + 이름) 안에 둔다
 * (11/30 피드백 08:51 「버튼이 늘어나면 가운데 점 세 개 버튼으로 줄이기」, 시안 2절 안 B. 그 전에는 에이전트 머리줄에 단추 다섯).
 */
export function SideTabs({ label, turn = 0, turnTip, show = true, toc: tocView = true, files, filesView, tabKey = TAB_KEY, home, tocMin = 2, list = true, actions, more = [], moreOn = false, swap, children }: {
  label: string; turn?: number; turnTip?: string
  /** 머리줄 왼쪽의 아이콘 단추: 이 장소의 홈으로 (이름이 상단바에 이미 있을 때, 11/28). 없으면 label을 이름으로 적는다 */
  home?: { icon: ReactNode; tip: string; onClick(): void }
  /** false면 알린 목차를 쓰지 않는다 (프로젝트: 노트 · 보고서 · 개념노트를 열었을 때만) */
  show?: boolean
  /** false면 이 화면에 목차 단추를 두지 않는다 (앱 문서의 앱 소개 밖 탭, 12/25) */
  toc?: boolean
  /** 목차를 보일 최소 줄 수 (절이 둘부터) */
  tocMin?: number
  /** false면 이 화면에 목록이 없다: 목록 단추를 흐리게 두고 목차만 보인다 (계정, 12/1) */
  list?: boolean
  /** ⋯ › 「파일」이 보이는 나무 (프로젝트 사이드바만) */
  files?: ReactNode
  /** 파일 나무를 ⋯ 안이 아니라 목록 옆의 보기 단추로 둔다 (앱 문서: 문서 보기와 모든 파일 보기를 바꾼다). 값은 그 보기의 이름 */
  filesView?: string
  /** 고른 보기를 기억하는 열쇠. 파일 보기가 다른 나무인 화면은 따로 기억한다 */
  tabKey?: string
  /** 머리줄 오른쪽의 주 행동 하나 (보기 단추 앞: 에이전트 사이드바의 새 대화, 소개의 확인 수) */
  actions?: ReactNode
  /** ⋯ 메뉴에 넣는 그 밖의 행동 (에이전트 사이드바의 대상 · 여러 개 고르기). 「파일」 보기는 files가 있으면 저절로 더한다 */
  more?: MoreItem[]
  /** ⋯ 안의 것이 켜져 있다 (대상으로 거르는 중 등): 메뉴가 닫혀 있어도 ⋯에 불 */
  moreOn?: boolean
  /** 잠깐 머리줄을 통째로 바꾼다 (에이전트 사이드바의 여러 개 고르기 「n개 고름 · 보관 · 취소」, 12/1). 같은 높이 · 아래 선, 부위 이름은 ui */
  swap?: { ui: string; content: ReactNode }
  children?: ReactNode
}) {
  const toc = useNoteToc()
  const own = useOwnToc()
  const hasToc = own !== null || (tocView && show && !!toc && toc.sections.length >= tocMin)
  // 화면이 그리는 목차에서 고른 보기. 다른 것을 열면(주인이 바뀌면) 다시 목차부터
  const [ownPick, setOwnPick] = useState<{ own: string; tab: SideTab } | null>(null)
  useEffect(() => setOwnPick(null), [own])
  const [want, setWant] = useState<SideTab>(() => store.get<SideTab>(tabKey, 'nav'))
  useEffect(() => store.set(tabKey, want), [tabKey, want])
  useEffect(() => sideMounted(), [])
  const repo = useRepoOpen() && !!files
  const [repoPick, setRepoPick] = useState<SideTab | null>(null)
  useEffect(() => { if (repo) setRepoPick(null) }, [repo])
  const wanted = own !== null ? (ownPick?.own === own ? ownPick.tab : 'toc') : repo ? repoPick ?? 'files' : want
  const tab: SideTab = !list ? 'toc' : wanted === 'files' && !files ? 'nav' : wanted === 'toc' && !hasToc ? 'nav' : wanted
  const pick = (to: SideTab) => (own !== null ? setOwnPick({ own, tab: to }) : repo ? setRepoPick(to) : setWant(to))
  // 「파일」은 보기지만 늘 쓰는 것이 아니라 ⋯ 안에 (고르면 ⋯에 불, 다시 고르면 이동 목록으로)
  const menu: MoreItem[] = [
    ...(files && !filesView ? [{ label: t('파일', 'Files'), lead: Icon.repo, checked: tab === 'files', radio: { group: 'view' }, ui: '사이드바 파일 보기', onClick: () => pick(tab === 'files' ? 'nav' : 'files') }] : []),
    ...more.map((it, i) => (i === 0 && files && !filesView ? { ...it, divider: true } : it)),
  ]
  useEffect(() => {
    const on = () => (repo ? setRepoPick('toc') : setWant('toc'))
    window.addEventListener(SHOW_SIDE_TOC, on)
    return () => window.removeEventListener(SHOW_SIDE_TOC, on)
  }, [repo])
  return (
    <>
      {swap ? <div className="side-tabbar side-head side-head-swap" data-ui={swap.ui}>{swap.content}</div> :
      <div className="side-tabbar side-head" data-ui="왼쪽 사이드바 갈래">
        {home && <IconButton sm data-ui="사이드바 홈" data-tip={home.tip} aria-label={home.tip} onClick={home.onClick}>{home.icon}</IconButton>}
        {/* 파일 나무를 보는 동안은 「파일」이라고 적는다: 보기 단추 둘 다 꺼져 있어 지금 무엇을 보는지 ⋯의 불로만 알 수 있었다 (12/15 피드백 21:42) */}
        {(!home || tab === 'files') && <span className="side-head-name">{tab === 'files' ? filesView ?? t('파일', 'Files') : label}</span>}
        <span className="sp" />
        {actions}
        {/* 가려진 내 차례 수는 보기 단추 앞에 따로 둔다: 아이콘 위에 겹치면 두 자리 수가 아이콘을 덮는다 (11/29) */}
        {tab !== 'nav' && turn > 0 && <span className="rail-count side-head-n" title={turnTip}>{turn}</span>}
        <div className="side-head-views" role="tablist" aria-label={t('왼쪽 사이드바 갈래', 'Left sidebar view')}>
          <IconButton role="tab" aria-selected={tab === 'nav'} sm on={tab === 'nav'} disabled={!list}
            data-tip={list ? label : t('이 화면에는 목록이 없습니다', 'This screen has no list')} aria-label={list ? label : t('목록', 'List')} onClick={() => pick('nav')}>{Icon.list}</IconButton>
          {files && filesView && <IconButton role="tab" aria-selected={tab === 'files'} sm on={tab === 'files'} data-ui="모든 파일 보기" data-tip={filesView} aria-label={filesView} onClick={() => pick('files')}>{Icon.repo}</IconButton>}
          {tocView && <IconButton role="tab" aria-selected={tab === 'toc'} sm on={tab === 'toc' && hasToc} disabled={!hasToc}
            data-tip={hasToc ? t('목차', 'Contents') : t('이 화면에는 목차가 없습니다', 'This screen has no contents')} aria-label={t('목차', 'Contents')} onClick={() => pick('toc')}>{Icon.menu}</IconButton>}
        </div>
        {menu.length > 0 && <MoreMenu small items={menu} on={moreOn || (tab === 'files' && !filesView)} ui="머리줄 더 보기" />}
      </div>}
      {tab === 'files' ? <div className="side-toc-full side-files">{files}</div>
        : tab === 'toc' && own !== null ? <div ref={setOwnTocSlot} className="side-own-toc" />
        : tab === 'toc' && toc && (list || hasToc) ? <TocList sections={toc.sections} current={toc.current} jump={toc.jump} /> : children}
    </>
  )
}

/** 절 목차: 사이드바 높이를 모두 쓰고, 지금 절에 세로 막대, 읽는 자리를 따라 지금 절이 보이게 스크롤 */
function TocList({ sections, current, jump }: { sections: { title: string; level: number }[]; current: number; jump(i: number): void }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('.toc-row.on')?.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <div ref={list} className="side-toc sec-toc side-toc-full" data-ui="목차">
      {sections.map((s, i) => (
        <button key={i} className={`toc-row${s.level > 2 ? ' sub' : ''}${i === current ? ' on' : ''}`} aria-current={i === current ? 'location' : undefined} title={s.title} onClick={() => jump(i)}>
          <span className="label">{s.title}</span></button>
      ))}
    </div>
  )
}
