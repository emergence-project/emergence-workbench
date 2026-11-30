import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { store } from './store'
import { dragSideWidth, resetSideWidth } from './sideWidth'
import { OPEN_RIGHT, rightModeNow } from './noteScreen'
import { TerminalPane, useTerminalAvailable } from './TerminalPane'
import { MoreMenu } from './MoreMenu'
import { CENTRAL_RID } from './api'

const PANE_KEY = 'rw-agent-pane'

/** 에이전트 화면 오른쪽 작업 상태 칸. 폭은 다른 오른쪽 사이드바와 같은 하나(sideWidth.tsx, 11/30): 왼쪽 경계를 끌어 200–480px, 두 번 누르면 처음 폭(CSS 360px).
 *  터미널 칸(TerminalColumn)도 같은 자리 · 같은 폭을 쓴다. wide면 화면 절반 */
export function WorkAside({ children, ui = '작업 상태', className, hidden, wide }: { children: ReactNode; ui?: string; className?: string; hidden?: boolean; wide?: boolean }) {
  return (
    <>
      <div className="ac-work-resize" data-ui="작업 상태 폭 조절" role="separator" aria-orientation="vertical" hidden={hidden}
        title={t('끌어 폭 바꾸기 · 두 번 누르면 처음 폭', 'Drag to resize · double-click to reset')}
        onPointerDown={(e) => dragSideWidth('right', e, e.currentTarget.nextElementSibling)} onDoubleClick={() => resetSideWidth('right')} />
      <aside className={`ac-work${className ? ` ${className}` : ''}`} data-ui={ui} hidden={hidden} style={wide ? { width: '50vw' } : undefined}>{children}</aside>
    </>
  )
}

/** 에이전트 화면에서 오른쪽 사이드바 머리줄의 「>_」로 작업 상태 칸 자리를 바꾸는 터미널 (11/19 사용자 결정 B1, 11/23 단추를 머리에서 사이드바로).
 *  맨 위 머리줄(이름 「터미널」은 머리줄이 적는다, 11/29) · 폴더 · 크게 · 닫기. 한 번 열면 작업 상태로 돌아가거나 다른 대화로 가도 셸을 숨겨 둔다(hidden) */
export function TerminalColumn({ rid, hidden, onClose, tabs }: { rid: string; hidden: boolean; onClose(): void; tabs?: ReactNode }) {
  const [wide, setWide] = useState(false)
  // 머리줄은 대화를 받은 뒤에만 온다(AgentPage가 그때까지 tabs를 넘기지 않는다): 그동안은 터미널 줄이 「터미널」을 적는다
  const hasHead = tabs != null
  const tools = <>
    <button className={`icon-btn sm${wide ? ' on' : ''}`} data-ui="터미널 크게" aria-pressed={wide} data-tip={wide ? t('원래 폭', 'Normal width') : t('크게 (화면 절반)', 'Wide (half the screen)')} aria-label={t('크게', 'Wide')} onClick={() => setWide(!wide)}>{wide ? Icon.minimize : Icon.maximize}</button>
    <button className="icon-btn sm" data-ui="터미널 닫기" data-tip={t('닫기 (셸은 그대로)', 'Close (the shell keeps running)')} aria-label={t('닫기', 'Close')} onClick={onClose}>{Icon.x}</button>
  </>
  return (
    <WorkAside ui="터미널 칸" className="ac-term-col" hidden={hidden} wide={wide}>
      {tabs}
      <TerminalPane rid={rid} attach title={!hasHead} tools={tools} />
    </WorkAside>
  )
}

/** 오른쪽 사이드바 머리줄의 보기 단추 하나 (label이 그 칸이 켜졌을 때 머리줄 이름) */
export type SideTab = { key: string; ui: string; icon: ReactNode; tip: string; label: string; on: boolean; disabled?: boolean; onClick(): void }
/** 에이전트 화면 오른쪽 사이드바의 머리줄 (11/29 사용자 결정 안 A, 소개 오른쪽 사이드바의 「정보」 머리줄과 같은 부품 .rs-head.rs-name):
 *  왼쪽에 지금 보는 칸의 이름(이 대화 · 검토 · 변경사항 · 터미널), 오른쪽에 칸을 바꾸는 보기 단추(켜진 칸에 불).
 *  11/23–11/29에는 이름 없는 아이콘 줄(11/23 시안 chat-head-icons 안 B)이었다. data-ui는 피드백 기록과 맞게 예전 이름 그대로 */
export function SideTabs({ tabs, more = [] }: { tabs: SideTab[]; more?: SideTab[] }) {
  const on = tabs.find((x) => x.on) ?? more.find((x) => x.on)
  return (
    <div className="rs-head rs-name ac-side-tabs" data-ui="사이드바 아이콘 줄">
      <span className="rs-name-t">{on?.label}</span>
      <div className="side-head-views" role="tablist" aria-label={t('오른쪽 사이드바 갈래', 'Right sidebar view')}>
        {tabs.map((x) => (
          <button key={x.key} role="tab" aria-selected={x.on} className={`icon-btn ac-side-tab tip-end${x.on ? ' on' : ''}`} data-ui={x.ui} data-tip={x.tip} aria-label={x.label} disabled={x.disabled} onClick={x.onClick}>{x.icon}</button>
        ))}
        {/* 넷째부터는 ⋯ 안에 (디자인 문서 6절 「버튼은 셋까지」, 11/30): 고른 칸은 체크, 그 칸을 보는 중이면 ⋯에 불 */}
        {more.length > 0 && <MoreMenu ui="사이드바 더 보기" on={more.some((x) => x.on)}
          items={more.map((x) => ({ label: x.label, lead: x.icon, checked: x.on, radio: { group: 'view' }, ui: x.ui, disabled: x.disabled, onClick: x.onClick }))} />}
      </div>
    </div>
  )
}

/** 세부 패널의 칸 (11/30 「구조 통일」): 이 대화 · 작업 현황 · 변경사항(검토 포함), 중앙의 ⋯ 안 토론 기록 */
export type PaneTab = 'info' | 'work' | 'changes' | 'log'
const TAB_KEY = 'rw-agent-pane-tab'

/** 에이전트 화면(AgentPage)의 오른쪽 칸: 세부 패널과 터미널 중 하나 (11/19 B1: 「>_」를 누르면 칸이 터미널로 바뀐다).
 *  pane은 세부 패널을 여는지(기억한다), tab은 세부 패널의 어느 칸인지(기억한다). 터미널은 한 번 열면 가려도 셸을 살려 둔다. rid는 터미널을 열 폴더(대화의 프로젝트) */
/** 다음에 여는 에이전트 화면이 사이드바의 변경사항 칸을 보이게 (오른쪽 사이드바 머리줄의 변경사항 버튼) */
export function showChangesNext() { store.set(PANE_KEY, true); store.set(TAB_KEY, 'changes') }

const SHOW_PANE = 'rw-show-pane'
let wantSection: string | null = null
/**
 * 「이 대화」 칸의 한 절로 (11/30 중앙의 「컨텍스트 보기 ›」): 사이드바를 열고 그 칸을 기억한 뒤, 열린 에이전트 화면이 있으면 그 칸으로 바꾼다.
 * 절은 그 절 부품이 보이면 스스로 내려 보인다(takeSection). 받은 화면이 없으면 false (부른 쪽이 에이전트 화면으로 간다)
 */
export function showPaneSection(central: boolean, tab: PaneTab, section: string): boolean {
  store.set(PANE_KEY, true); store.set(central ? `${TAB_KEY}-central` : TAB_KEY, tab)
  wantSection = section
  const e = new CustomEvent<{ tab: PaneTab; handled: boolean }>(SHOW_PANE, { detail: { tab, handled: false } })
  window.dispatchEvent(e)
  return e.detail.handled
}
/** 그 절로 내려 달라는 요청이 있으면 한 번 받는다. 칸이 이미 열려 있으면 다시 그려지지 않으므로 알림도 듣는다 */
export function useTakeSection(section: string, scroll: () => void): void {
  useEffect(() => {
    const take = () => { if (wantSection !== section) return; wantSection = null; requestAnimationFrame(scroll) }
    take()
    window.addEventListener(SHOW_PANE, take)
    return () => window.removeEventListener(SHOW_PANE, take)
  })
}

export function useSideColumn(chatPage: boolean, rid?: string) {
  const [pane, setPaneState] = useState(() => store.get<boolean>(PANE_KEY, true))
  const setPane = (v: boolean) => { setPaneState(v); store.set(PANE_KEY, v) }
  // 중앙(과 중앙의 토론)은 칸을 따로 기억하고 처음에는 작업 현황 (11/30 「구조 통일」: 세 칸은 같아도 중앙에서 먼저 볼 것은 하위 대화 현황)
  const tabKey = rid === CENTRAL_RID ? `${TAB_KEY}-central` : TAB_KEY
  const tabFirst: PaneTab = rid === CENTRAL_RID ? 'work' : 'info'
  const [tab, setTabState] = useState<PaneTab>(() => store.get<PaneTab>(tabKey, tabFirst))
  useEffect(() => setTabState(store.get<PaneTab>(tabKey, tabFirst)), [tabKey]) // eslint-disable-line react-hooks/exhaustive-deps -- 첫 값은 키를 따른다
  const [term, setTerm] = useState(false)
  const [opened, setOpened] = useState(false)
  const canTerm = useTerminalAvailable()
  const openTerm = () => { setTerm(true); setOpened(true) }
  // 대화 코드 블록의 「터미널에서 실행」(TerminalPane.tsx의 putInTerminal)도 이 칸을 터미널로 바꾼다
  useEffect(() => {
    if (!chatPage || !canTerm) return
    const on = () => { if (rightModeNow() === 'terminal') openTerm() }
    window.addEventListener(OPEN_RIGHT, on)
    return () => window.removeEventListener(OPEN_RIGHT, on)
  }, [chatPage, canTerm])
  const showTerm = term && canTerm
  const work = pane && !showTerm
  // 사이드바가 열려 있으면(세부 패널이든 터미널이든) 닫고, 닫혀 있으면 세부 패널을 연다
  const togglePane = () => { if (showTerm) { setTerm(false); setPane(false) } else setPane(!pane) }
  /** 세부 패널을 열고 그 칸으로 (터미널이 열려 있으면 세부 패널로 돌아온다) */
  const show = (v: PaneTab) => { setTerm(false); setPane(true); setTabState(v); store.set(tabKey, v) }
  // 중앙의 「컨텍스트 보기 ›」 (showPaneSection): 이 화면이 받는다
  useEffect(() => {
    if (!chatPage) return
    const on = (e: Event) => { if (e instanceof CustomEvent && e.detail?.tab) { e.detail.handled = true; show(e.detail.tab) } }
    window.addEventListener(SHOW_PANE, on)
    return () => window.removeEventListener(SHOW_PANE, on)
  })
  // 대화 머리에는 사이드바 여닫기만 둔다. 터미널은 오른쪽 사이드바 머리줄에 (11/23 사용자 결정, 11/29 머리줄)
  const tools = <button className={`icon-btn sm${work || showTerm ? ' on' : ''}`} data-ui="세부 패널 버튼" aria-pressed={work || showTerm} data-tip={t('사이드바 (이 대화 · 작업 현황 · 변경사항)', 'Sidebar (this conversation, work status, changes)')} aria-label={t('사이드바', 'Sidebar')} onClick={togglePane}>{Icon.panelRight}</button>
  /** 머리줄 끝의 터미널 칸 (이 컴퓨터에서 터미널을 쓸 수 있을 때) */
  const termTab: SideTab | null = canTerm ? { key: 'terminal', ui: '터미널 버튼', icon: Icon.terminal, tip: t('터미널 (이 대화의 프로젝트 폴더)', 'Terminal (this conversation\'s project folder)'), label: t('터미널', 'Terminal'), on: showTerm, onClick: openTerm } : null
  // 처음 여는 대화는 받는 동안 rid가 잠깐 비는데, 그때 칸을 빼면 셸이 죽는다: 마지막으로 안 rid로 그대로 둔다
  const lastRid = useRef(rid)
  if (rid) lastRid.current = rid
  const termRid = rid ?? lastRid.current
  const terminal = (tabs?: ReactNode) => (opened && canTerm && termRid ? <TerminalColumn rid={termRid} hidden={!showTerm} onClose={() => setTerm(false)} tabs={tabs} /> : null)
  return { work, togglePane, tools, terminal, tab: showTerm ? null : tab, show, termTab }
}
