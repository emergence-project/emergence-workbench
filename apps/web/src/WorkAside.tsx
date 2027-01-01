import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { store } from './store'
import { dragSideWidth, resetSideWidth } from './sideWidth'
import { TerminalPane, useTerminalAvailable } from './TerminalPane'
import { CENTRAL_RID } from './api'
import { IconButton } from './parts/Button'
import { RAIL_AGENT, type RailItem } from './railButtons'
import { OPEN_RIGHT, openChatSideNext, setRightOpen, toggleRight, useRightOpen } from './rightSide'

/** 에이전트 화면 오른쪽 작업 상태 칸. 폭은 다른 오른쪽 사이드바와 같은 하나(sideWidth.tsx, 11/30): 왼쪽 경계를 끌어 200–480px, 두 번 누르면 처음 폭.
 *  터미널 칸(TerminalColumn)도 같은 자리 · 같은 폭을 쓴다. wide면 화면 절반 */
export function WorkAside({ children, ui = '작업 상태', className, hidden, wide }: { children: ReactNode; ui?: string; className?: string; hidden?: boolean; wide?: boolean }) {
  return (
    <>
      <div className="ac-work-resize" data-ui="작업 상태 폭 조절" role="separator" aria-orientation="vertical" hidden={hidden}
        title={t('끌어 폭 바꾸기 · 두 번 누르면 처음 폭', 'Drag to resize · double-click to reset')}
        onPointerDown={(e) => dragSideWidth('right', e)} onDoubleClick={() => resetSideWidth('right')} />
      <aside className={`ac-work${className ? ` ${className}` : ''}`} data-ui={ui} hidden={hidden} style={wide ? { width: '50vw' } : undefined}>{children}</aside>
    </>
  )
}

/** 에이전트 화면에서 오른쪽 레일의 「>_」로 작업 상태 칸 자리를 바꾸는 터미널 (11/19 사용자 결정 B1, 12/27 단추를 레일로).
 *  맨 위 머리줄 · 폴더 · 크게. 닫기는 레일의 켜진 단추. 한 번 열면 작업 상태로 돌아가거나 다른 대화로 가도 셸을 숨겨 둔다(hidden) */
export function TerminalColumn({ rid, hidden }: { rid: string; hidden: boolean }) {
  const [wide, setWide] = useState(false)
  const tools = <IconButton sm on={wide} data-ui="터미널 크게" aria-pressed={wide} data-tip={wide ? t('원래 폭', 'Normal width') : t('크게 (화면 절반)', 'Wide (half the screen)')} aria-label={t('크게', 'Wide')} onClick={() => setWide(!wide)}>{wide ? Icon.minimize : Icon.maximize}</IconButton>
  return (
    <WorkAside ui="터미널 칸" className="ac-term-col" hidden={hidden} wide={wide}>
      <SideName name={t('터미널', 'Terminal')} />
      <TerminalPane rid={rid} attach tools={tools} />
    </WorkAside>
  )
}

/** 에이전트 화면 오른쪽 사이드바의 머리줄: 지금 보는 칸의 이름만 (다른 사이드바와 같은 부품 .rs-head.rs-name). 칸은 오른쪽 레일에서 고른다 (12/27, chatRail.tsx) */
export const SideName = ({ name, children }: { name: ReactNode; /** 오른쪽 끝의 단추 */ children?: ReactNode }) => <div className="rs-head rs-name ac-side-name" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{name}</span>{children}</div>

/** 세부 패널의 칸 (11/30 「구조 통일」): 이 대화 · 작업 현황 · 변경사항 · 검토(2027-01-01에 변경사항에서 나눔), 확장 「단체방 · 토론」의 칸(토론 대화의 토론, 중앙의 단체방 · 토론). 에이전트는 다른 화면과 같은 칸이다 (12/27, AgentSide.tsx의 GlobalAgentPanel) */
export type PaneTab = 'agent' | 'info' | 'links' | 'records' | 'work' | 'changes' | 'review' | 'debate' | 'log'
/** 칸의 이름: 머리줄과 레일 단추가 같은 이름을 쓴다 */
export const PANE_NAME: Record<PaneTab, string> = { agent: RAIL_AGENT, info: t('이 대화', 'This conversation'), links: t('링크', 'Links'), records: t('기록', 'Records'), work: t('작업 현황', 'Work status'), changes: t('변경사항', 'Changes'), review: t('검토', 'Review'), debate: t('토론', 'Debate'), log: t('단체방 · 토론', 'Group room and debate') }
const TAB_KEY = 'rw-agent-pane-tab'

/** 다음에 여는 에이전트 화면이 사이드바의 변경사항 칸을 보이게 (프로젝트 화면 에이전트 패널 머리줄의 변경사항 버튼) */
export function showChangesNext() { openChatSideNext(); store.set(TAB_KEY, 'changes') }

const SHOW_PANE = 'rw-show-pane'
let wantSection: string | null = null
/**
 * 「이 대화」 칸의 한 절로 (11/30 중앙의 「컨텍스트 보기 ›」): 사이드바를 열고 그 칸을 기억한 뒤, 열린 에이전트 화면이 있으면 그 칸으로 바꾼다.
 * 절은 그 절 부품이 보이면 스스로 내려 보인다(takeSection). 받은 화면이 없으면 false (부른 쪽이 에이전트 화면으로 간다)
 */
export function showPaneSection(central: boolean, tab: PaneTab, section: string): boolean {
  openChatSideNext(); store.set(central ? `${TAB_KEY}-central` : TAB_KEY, tab)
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

/** 에이전트 화면(AgentPage)의 오른쪽 칸: 세부 패널과 터미널 중 하나 (11/19 B1: 「>_」를 누르면 칸이 터미널로 바뀐다).
 *  열렸는지는 다른 화면과 같은 상태이고(rightSide.ts), 어느 칸인지는 여기서 기억한다. 터미널은 한 번 열면 가려도 셸을 살려 둔다. rid는 터미널을 열 폴더(대화의 프로젝트) */
export function useSideColumn(chatPage: boolean, rid?: string) {
  const open = useRightOpen() && chatPage
  // 중앙(과 중앙의 토론)은 칸을 따로 기억하고 처음에는 작업 현황 (11/30 「구조 통일」: 세 칸은 같아도 중앙에서 먼저 볼 것은 하위 대화 현황)
  const tabKey = rid === CENTRAL_RID ? `${TAB_KEY}-central` : TAB_KEY
  const tabFirst: PaneTab = rid === CENTRAL_RID ? 'work' : 'info'
  const [tab, setTabState] = useState<PaneTab>(() => store.get<PaneTab>(tabKey, tabFirst))
  useEffect(() => setTabState(store.get<PaneTab>(tabKey, tabFirst)), [tabKey]) // eslint-disable-line react-hooks/exhaustive-deps -- 첫 값은 키를 따른다
  const [term, setTerm] = useState(false)
  const [opened, setOpened] = useState(false)
  const canTerm = useTerminalAvailable()
  const openTerm = () => { setTerm(true); setOpened(true); setRightOpen(true) }
  // 닫았다 다시 열면 터미널이 아니라 세부 패널에서 시작한다 (다른 화면과 같이 터미널은 기억하지 않는다)
  useEffect(() => { if (!open) setTerm(false) }, [open])
  const showTerm = open && term && canTerm
  const work = open && !showTerm
  /** 세부 패널을 열고 그 칸으로 (터미널이 열려 있으면 세부 패널로 돌아온다) */
  const show = (v: PaneTab) => { setTerm(false); setRightOpen(true); setTabState(v); store.set(tabKey, v) }
  // 다른 화면과 같은 부름(rightSide.ts의 openRight): 대화 코드 블록의 「터미널에서 실행」(TerminalPane.tsx의 putInTerminal)과 에이전트 칸
  useEffect(() => {
    if (!chatPage) return
    const on = (e: Event) => { if (!(e instanceof CustomEvent)) return; if (e.detail === 'agent') show('agent'); else if (canTerm) openTerm() }
    window.addEventListener(OPEN_RIGHT, on)
    return () => window.removeEventListener(OPEN_RIGHT, on)
  })
  // 중앙의 「컨텍스트 보기 ›」 (showPaneSection): 이 화면이 받는다
  useEffect(() => {
    if (!chatPage) return
    const on = (e: Event) => { if (e instanceof CustomEvent && e.detail?.tab) { e.detail.handled = true; show(e.detail.tab) } }
    window.addEventListener(SHOW_PANE, on)
    return () => window.removeEventListener(SHOW_PANE, on)
  })
  /** 레일의 터미널 단추 (이 컴퓨터에서 터미널을 쓸 수 있을 때) */
  const termTab: RailItem | null = canTerm ? { key: 'terminal', ui: '터미널 버튼', icon: Icon.terminal, tip: t('터미널 (이 대화의 프로젝트 폴더)', 'Terminal (this conversation\'s project folder)'), label: t('터미널', 'Terminal'), on: showTerm, onClick: showTerm ? toggleRight : openTerm } : null
  // 처음 여는 대화는 받는 동안 rid가 잠깐 비는데, 그때 칸을 빼면 셸이 죽는다: 마지막으로 안 rid로 그대로 둔다
  const lastRid = useRef(rid)
  if (rid) lastRid.current = rid
  const termRid = rid ?? lastRid.current
  const terminal = opened && canTerm && termRid ? <TerminalColumn rid={termRid} hidden={!showTerm} /> : null
  return { work, terminal, tab: showTerm ? null : tab, show, termTab }
}
