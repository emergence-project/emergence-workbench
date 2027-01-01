// 고른 글을 첨부할 대화 (12/26 사용자 결정 「보내는 대화를 변경할 수 있게」): 이 화면의 에이전트 칸, 고를 수 있는 대화, 첨부하고 여는 일
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { ANYWHERE, chatInPanel, newChatIn, openChatInSidebar } from './agentPanelOpen'
import { ABOUT_INDEX } from './about/aboutIndex'
import type { StudyTalk } from '@rw/core/contract/studyCard'
import { agentChatsApi, APP_RID, CENTRAL_RID, DEBATE_RID, studyApi, type Attach, type ChatRow, type OutputRow } from './api'
import { sendToChat } from './ChatChips'
import { handedBy, openedBy } from './outputComments'
import { useOutputs } from './outputsView'
import { useTaskScan } from './projectQueries'
import { qk } from './queries'
import { chatsOfNote } from './RelatedLinks'
import { go, parseRoute, type Route } from './router'
import { holderGone, taskMain } from './taskHolder'

/** 화면의 에이전트 칸(panel, 에이전트 화면은 칸 대신 대화가 가운데라 null)과 대화를 찾을 프로젝트(rid) */
export interface ChatPlace { panel: string | null; rid: string }
/** 앱 문서의 글 한 장이 열린 화면: 에이전트 칸이 앱 고치기 대화의 것이다 (globalPages.tsx의 right, appdocs/claims.tsx의 useDocAgent) */
export const appDocOpen = (r: Route): boolean => (r.page === 'about' && !!r.part) || (r.page === 'docs' && (r.view === 'doc' || ABOUT_INDEX.tabs.some((x) => x.id === r.view && !!x.file)))
/** 공부 주제나 초안이 열린 화면: 에이전트 칸이 지식의 것이다 (globalPages.tsx의 right, StudyTalk.tsx의 TalkPanel). 공부 첫 화면과 목록은 모든 곳의 칸 */
export const studyOpen = (r: Route): boolean => r.page === 'study' && (!!r.book || !!r.draft)
/** rid: 고른 글이 든 곳의 프로젝트. 프로젝트 안에서 연 개념노트의 글은 옆 칸에 있는 그 프로젝트의 대화로 간다 (12/26) */
export function chatPlace(route: Route, rid: string): ChatPlace {
  if (route.page === 'agent') return { panel: null, rid }
  if ('rid' in route && route.rid) return { panel: route.rid, rid: route.rid }
  if (rid === APP_RID && appDocOpen(route)) return { panel: APP_RID, rid }
  if (studyOpen(route)) return { panel: LIBRARY_RID, rid: LIBRARY_RID }
  return rid === LIBRARY_RID ? { panel: LIBRARY_RID, rid } : { panel: ANYWHERE, rid }
}

const ANY_MAX = 30
/**
 * 고를 수 있는 대화: 관련도, 같으면 마지막에 쓴 차례 (2027-01-01 피드백). 관련도는 지금 열린 것 → 보는 것을 다룬 대화(near) → 이 곳의 대화 → 중앙 → 다른 곳의 대화.
 * 이 곳의 것만 두고, 프로젝트 밖(rid가 중앙)과 공부(wide)에서는 다른 곳의 최근 대화도 (토론은 첨부를 받지 않아 뺀다)
 */
export function chatChoices(rows: readonly ChatRow[], rid: string, open: string | null, { near, wide = rid === CENTRAL_RID }: { near?: ReadonlySet<string>; wide?: boolean } = {}): { open: ChatRow | undefined; list: ChatRow[] } {
  const now = openedBy(open, rows)
  const far = (c: ChatRow) => (near?.has(c.id) ? 0 : c.rid === rid ? 1 : c.rid === CENTRAL_RID ? 2 : 3)
  const rest = rows.filter((c) => (wide ? c.rid !== DEBATE_RID : c.rid === rid) && c.id !== now?.id && openedBy(c.id, rows))
    .sort((a, b) => far(a) - far(b) || b.updated.localeCompare(a.updated)).slice(0, wide ? ANY_MAX : undefined)
  return { open: now, list: now ? [now, ...rest] : rest }
}

/** 보는 노트 · 파일 · 개념노트 */
function fileOf(r: Route): { rid: string; file: string } | undefined {
  if (r.page === 'part') return { rid: r.rid, file: r.file }
  if (r.page === 'file') return { rid: r.rid, file: r.path }
  const concept = r.page === 'concept' ? r.id : r.page === 'library' || r.page === 'kmap' ? r.topic : r.page === 'study' ? r.note : undefined
  return concept ? { rid: LIBRARY_RID, file: `concepts/${concept}.md` } : undefined
}
/** 보는 것을 다룬 대화: 그 노트를 고친 대화, 작업물을 건넨 대화, 작업을 맡은 대화(held), 공부 주제를 정하거나 조율하는 대화. 링크 칸의 「관련 대화」와 같은 규칙 */
export function chatsNear(r: Route, rows: readonly ChatRow[], { held, talks, output }: { held?: string; talks?: readonly StudyTalk[]; output?: Pick<OutputRow, 'chat' | 'versions'> } = {}): Set<string> {
  const at = fileOf(r), by = output && handedBy(output, rows)
  return new Set([
    ...(at ? chatsOfNote(rows, at.rid, at.file).map((c) => c.id) : []), ...(by ? [by.id] : []), ...(held ? [held] : []),
    ...(r.page === 'study' ? [...(r.draft ? [r.draft] : []), ...(talks ?? []).filter((x) => r.book && x.book === r.book).map((x) => x.chat)] : []),
  ])
}

/** here: 고른 글이 든 대화 (에이전트의 답을 골랐을 때) */
export function usePickChat(rid: string, { here }: { here?: string } = {}) {
  const route = parseRoute(location.hash), place = chatPlace(route, rid)
  const listed = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() }).data, rows = listed?.chats
  // 작업 문서의 칸은 맡은 대화(없으면 주 대화)부터 연다 (taskSide.tsx)
  const task = useTaskScan(place.rid, route.page === 'task').data?.tasks.find((x) => route.page === 'task' && x.id === route.task)
  const held = task?.v2?.chat
  const first = task?.v2 ? (!(held && listed?.partial) && holderGone(held, rows?.find((c) => c.id === held)) ? taskMain(rows, place.rid)?.id ?? held ?? null : held ?? null) : undefined
  const open = here ?? (place.panel === null ? (route.page === 'agent' ? route.id ?? null : null) : chatInPanel(place.panel, first))
  const studying = studyOpen(route)
  const talks = useQuery({ queryKey: qk.studyTalks, queryFn: () => studyApi.talks(), enabled: studying }).data?.talks
  const output = useOutputs(route.page === 'output' ? route.rid : '', route.page === 'output').data?.outputs.find((o) => route.page === 'output' && o.id === route.id)
  const choices = chatChoices(rows ?? [], place.rid, open, { near: chatsNear(route, rows ?? [], { held, talks, output }), ...(studying && { wide: true }) })
  // 새 대화 입력란이 없는 곳: 중앙 · 토론, 그리고 칸 밖에서 여는 지식의 대화
  const canNew = place.rid !== CENTRAL_RID && place.rid !== DEBATE_RID && !(place.rid === LIBRARY_RID && place.panel !== LIBRARY_RID)
  return {
    ...choices, canNew, loading: !rows, /** 새 대화가 열리는 곳 */ rid: place.rid,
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
