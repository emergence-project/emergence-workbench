import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { SHOW_SIDE_TOC, sideMounted, useNoteToc, useRepoOpen } from './noteScreen'
import { store } from './store'

/* 프로젝트 사이드바와 지식 사이드바가 함께 쓰는 맨 위 탭 "이동 | (파일) | 목차" (10/18 결정 "사이드바 탭과 수", 10/29 세 탭) */

type SideTab = 'nav' | 'files' | 'toc'
const TAB_KEY = 'rw-side-tab'

/**
 * 왼쪽 사이드바 머리줄 (11/28 사용자 결정 「두 사이드바의 윗부분은 머리줄 하나」: 고르기 줄 대신 왼쪽에 아이콘이나 이름, 오른쪽에 보기 단추): 이동 목록(프로젝트 · 지식), 저장소의 파일 나무(프로젝트에서만, files), 지금 연 노트의 절 목차.
 * 탭은 어느 화면에서나 같은 자리에 있고, 목차가 없는 화면(절이 하나 이하)에서는 "목차"를 흐리게 둔다.
 * 고른 탭은 기억해 다른 노트를 열어도 그대로이고, 목차가 없는 화면에서 목차를 골라 두었으면 이동 목록을 보인다.
 * 저장소 쪽을 열면 「파일」 탭을 보인다(그 쪽에 있는 동안 고른 탭은 기억하지 않는다).
 * 다른 탭을 보는 동안 가려진 내 차례 수는 이동 탭 이름 옆 주황 알약으로 (turn).
 */
export function SideTabs({ label, turn = 0, turnTip, show, files, home, tocMin = 2, views = true, actions, children }: {
  label: string; turn?: number; turnTip?: string
  /** 머리줄 왼쪽의 아이콘 단추: 이 장소의 홈으로 (이름이 상단바에 이미 있을 때, 11/28). 없으면 label을 이름으로 적는다 */
  home?: { icon: ReactNode; tip: string; onClick(): void }
  /** 이 화면이 목차를 보일 수 있는지 (노트 · 보고서 · 개념노트를 열었을 때) */
  show: boolean
  /** 목차를 보일 최소 줄 수 (노트는 절이 둘부터, 설정은 한 줄이어도 보인다) */
  tocMin?: number
  /** 「파일」 탭의 나무 (프로젝트 사이드바만) */
  files?: ReactNode
  /** false면 보기 단추 없이 이름만 (목차도 파일도 없는 사이드바: 소개 · 그림 · 네트워킹. 늘 흐린 단추를 두지 않는다) */
  views?: boolean
  /** 머리줄 오른쪽의 행동 단추 (보기 단추 앞, 에이전트 사이드바의 필터 · 고르기 · 새 대화) */
  actions?: ReactNode
  children: ReactNode
}) {
  const toc = useNoteToc()
  const hasToc = show && !!toc && toc.sections.length >= tocMin
  const [want, setWant] = useState<SideTab>(() => store.get<SideTab>(TAB_KEY, 'nav'))
  useEffect(() => store.set(TAB_KEY, want), [want])
  useEffect(() => sideMounted(), [])
  const repo = useRepoOpen() && !!files
  const [repoPick, setRepoPick] = useState<SideTab | null>(null)
  useEffect(() => { if (repo) setRepoPick(null) }, [repo])
  const wanted = repo ? repoPick ?? 'files' : want
  const tab: SideTab = !views ? 'nav' : wanted === 'files' && !files ? 'nav' : wanted === 'toc' && !hasToc ? 'nav' : wanted
  const pick = (to: SideTab) => (repo ? setRepoPick(to) : setWant(to))
  useEffect(() => {
    const on = () => (repo ? setRepoPick('toc') : setWant('toc'))
    window.addEventListener(SHOW_SIDE_TOC, on)
    return () => window.removeEventListener(SHOW_SIDE_TOC, on)
  }, [repo])
  return (
    <>
      <div className="side-tabbar side-head" data-ui="왼쪽 사이드바 갈래">
        {home && <button className="icon-btn sm" data-ui="사이드바 홈" data-tip={home.tip} aria-label={home.tip} onClick={home.onClick}>{home.icon}</button>}
        {!home && <span className="side-head-name">{label}</span>}
        <span className="sp" />
        {actions}
        {/* 가려진 내 차례 수는 보기 단추 앞에 따로 둔다: 아이콘 위에 겹치면 두 자리 수가 아이콘을 덮는다 (11/29) */}
        {views && tab !== 'nav' && turn > 0 && <span className="rail-count side-head-n" title={turnTip}>{turn}</span>}
        {views && <div className="side-head-views" role="tablist" aria-label={t('왼쪽 사이드바 갈래', 'Left sidebar view')}>
          <button role="tab" aria-selected={tab === 'nav'} className={`icon-btn sm${tab === 'nav' ? ' on' : ''}`} data-tip={label} aria-label={label} onClick={() => pick('nav')}>{Icon.list}</button>
          {files && <button role="tab" aria-selected={tab === 'files'} className={`icon-btn sm${tab === 'files' ? ' on' : ''}`}
            data-tip={t('파일', 'Files')} aria-label={t('파일', 'Files')} onClick={() => pick('files')}>{Icon.repo}</button>}
          <button role="tab" aria-selected={tab === 'toc'} className={`icon-btn sm${tab === 'toc' ? ' on' : ''}`} disabled={!hasToc}
            data-tip={hasToc ? t('목차', 'Contents') : t('이 화면에는 목차가 없습니다', 'This screen has no contents')} aria-label={t('목차', 'Contents')} onClick={() => pick('toc')}>{Icon.menu}</button>
        </div>}
      </div>
      {tab === 'files' ? <div className="side-toc-full side-files">{files}</div>
        : tab === 'toc' && toc ? <TocList sections={toc.sections} current={toc.current} jump={toc.jump} /> : children}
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
