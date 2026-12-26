// 고른 글을 첨부할 대화 (12/26 사용자 결정 「보내는 대화를 변경할 수 있게」): 이 화면의 에이전트 칸, 고를 수 있는 대화, 첨부하고 여는 일
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { ANYWHERE, chatInPanel, newChatIn, openChatInSidebar } from './agentPanelOpen'
import { agentChatsApi, CENTRAL_RID, DEBATE_RID, type Attach, type ChatRow } from './api'
import { sendToChat } from './ChatChips'
import { openedBy } from './outputComments'
import { useTaskScan } from './projectQueries'
import { qk } from './queries'
import { go, parseRoute, type Route } from './router'
import { holderGone, taskMain } from './taskHolder'

/** 화면의 에이전트 칸(panel, 에이전트 화면은 칸 대신 대화가 가운데라 null)과 대화를 찾을 프로젝트(rid) */
export interface ChatPlace { panel: string | null; rid: string }
/** rid: 고른 글이 든 곳의 프로젝트. concept: 개념노트의 글 (프로젝트 안에서 열어도 에이전트 칸은 지식의 것이다) */
export function chatPlace(route: Route, rid: string, concept = false): ChatPlace {
  if (route.page === 'agent') return { panel: null, rid }
  if (concept) return { panel: LIBRARY_RID, rid: LIBRARY_RID }
  if ('rid' in route && route.rid) return { panel: route.rid, rid: route.rid }
  return rid === LIBRARY_RID ? { panel: LIBRARY_RID, rid } : { panel: ANYWHERE, rid }
}

/** 고를 수 있는 대화: 지금 열린 것 먼저, 나머지는 같은 프로젝트의 것만 마지막에 쓴 차례 */
export function chatChoices(rows: readonly ChatRow[], rid: string, open: string | null): { open: ChatRow | undefined; list: ChatRow[] } {
  const now = openedBy(open, rows)
  const rest = rows.filter((c) => c.rid === rid && c.id !== now?.id && openedBy(c.id, rows)).sort((a, b) => b.updated.localeCompare(a.updated))
  return { open: now, list: now ? [now, ...rest] : rest }
}

/** here: 고른 글이 든 대화 (에이전트의 답을 골랐을 때) */
export function usePickChat(rid: string, { concept, here }: { concept?: boolean; here?: string } = {}) {
  const route = parseRoute(location.hash), place = chatPlace(route, rid, concept)
  const rows = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() }).data?.chats
  // 작업 문서의 칸은 맡은 대화(없으면 주 대화)부터 연다 (taskSide.tsx)
  const task = useTaskScan(place.rid, route.page === 'task').data?.tasks.find((x) => route.page === 'task' && x.id === route.task)
  const held = task?.v2?.chat
  const first = task?.v2 ? (holderGone(held, rows?.find((c) => c.id === held)) ? taskMain(rows, place.rid)?.id ?? held ?? null : held ?? null) : undefined
  const open = here ?? (place.panel === null ? (route.page === 'agent' ? route.id ?? null : null) : chatInPanel(place.panel, first))
  const choices = chatChoices(rows ?? [], place.rid, open)
  // 새 대화 입력란이 없는 곳: 중앙 · 토론, 그리고 칸 밖에서 여는 지식의 대화
  const canNew = place.rid !== CENTRAL_RID && place.rid !== DEBATE_RID && !(place.rid === LIBRARY_RID && place.panel !== LIBRARY_RID)
  return {
    ...choices, canNew, loading: !rows,
    /** to가 null이면 새 대화의 입력란에 붙인다. 보내지는 않는다 */
    attach(to: string | null, a: Attach) {
      sendToChat(to ?? `new:${place.rid}`, a)
      if (to && to === here) return
      const { panel } = place
      if (panel !== null && (to || panel !== ANYWHERE)) openChatInSidebar(panel, to)
      else if (to) go({ page: 'agent', id: to })
      else newChatIn(place.rid)
    },
  }
}
