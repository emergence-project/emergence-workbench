import { useEffect, useRef } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { openRight } from './noteScreen'
import { go, parseRoute } from './router'
import { store, str } from './store'

/**
 * 오른쪽 사이드바 에이전트 탭에서 대화 하나를 연다 (10/28 사용자 정정 "이동하지 않고 사이드바에서").
 * 기록 · 수정 검토의 「대화 보기」가 페이지를 옮기지 않고 이것을 부른다. 넓게 볼 때만 에이전트 화면으로 간다
 */
const AGENT_PANEL_OPEN ='rw:agent-panel-open'
export const agentPanelKey = (rid: string) => `rw-agent-panel-${rid}`
/** 프로젝트 밖 화면(논문 · 홈 …)의 에이전트 칸 (AgentSide.tsx GlobalAgentPanel): 모든 곳의 대화를 연다 */
export const ANYWHERE = 'all'

/** 아직 뜨지 않은 칸이 뜰 때 가져갈 것. 작업 문서의 칸은 기억한 대화 대신 맡은 대화를 먼저 열어(AgentPanel의 start), 기억만 바꿔서는 고른 대화가 열리지 않는다 */
let wish: { rid: string; id: string | null; at: number } | null = null
const WISH_MS = 5000

/** 에이전트 칸이 보일 대화만 바꾼다 (사이드바는 열지 않는다). null이면 대화 목록과 새 대화 입력란 */
export function setPanelChat(rid: string, id: string | null) {
  store.set(agentPanelKey(rid), id)
  wish = { rid, id, at: Date.now() }
  window.dispatchEvent(new CustomEvent(AGENT_PANEL_OPEN))
}
export function openChatInSidebar(rid: string, id: string | null) {
  // 프로젝트에서 연 개념노트 옆에는 그 프로젝트의 대화 칸이 있다 (12/26): 지식의 대화는 거기에 열리지 않으니 에이전트 화면에서 연다
  if (id && rid === LIBRARY_RID && parseRoute(location.hash).page === 'concept') return go({ page: 'agent', id })
  setPanelChat(rid, id)
  openRight('agent')
}

/** 새 대화를 이 프로젝트(또는 워크벤치)에서 연다: 새 대화 화면이 이미 열려 있어도 고른 것을 바꾼다 */
export const NEW_CHAT_PICK = 'rw-agent-pick'
export function newChatIn(rid: string): void {
  store.set('rw-agent-project', rid)
  window.dispatchEvent(new CustomEvent(NEW_CHAT_PICK, { detail: rid }))
  go({ page: 'agent' })
}

/** 에이전트 칸(rid)이 위의 부름을 듣는다. 부른 뒤에 뜬 칸도 받는다 */
export function usePanelOpen(rid: string, open: (id: string | null) => void) {
  const latest = useRef(open)
  latest.current = open
  useEffect(() => {
    const take = () => {
      if (wish?.rid !== rid) return
      const { id, at } = wish
      wish = null
      if (Date.now() - at < WISH_MS) latest.current(id)
    }
    take()
    window.addEventListener(AGENT_PANEL_OPEN, take)
    return () => window.removeEventListener(AGENT_PANEL_OPEN, take)
  }, [rid])
}

const showing = new Map<string, string | null>()
/** 에이전트 칸이 지금 보이는 대화를 알린다 (null = 목록) */
export function usePanelShows(rid: string, id: string | null) {
  useEffect(() => {
    showing.set(rid, id)
    return () => { showing.delete(rid) }
  }, [rid, id])
}
/** 그 칸에 열린 대화: 떠 있으면 보이는 것. 떠 있지 않으면 first(열면 처음 보일 대화를 아는 화면), 모르면 기억한 것 */
export const chatInPanel = (rid: string, first?: string | null): string | null =>
  showing.has(rid) ? showing.get(rid)! : first !== undefined ? first : store.get<string | null>(agentPanelKey(rid), null, str)
