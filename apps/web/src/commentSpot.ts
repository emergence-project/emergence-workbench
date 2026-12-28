// 댓글에서 대화의 그 말로 (12/28 사용자 결정): 대화를 오른쪽 에이전트 칸에서 열고 그 댓글 줄에 맞춘다
import { useRef, useSyncExternalStore } from 'react'
import { openChatInSidebar } from './agentPanelOpen'
import { tiny } from './noteScreen'
import { chatPlace } from './pickChat'
import { go, parseRoute } from './router'

/** n = 누른 횟수: 같은 댓글을 다시 눌러도 그 줄로 다시 간다 */
export interface CommentSpot { chat: string; comment: string; n: number; at: number }
const spot = tiny<CommentSpot | null>(null)
/** 이보다 오래된 부름은 버린다: 나중에 그 대화를 그냥 열었을 때 댓글로 가지 않게 */
const SPOT_MS = 8000

/** comment = 댓글의 기록 id, 아직 넣지 않은 제안이면 제안 id. 칸이 없는 에이전트 화면에서는 그 대화의 화면으로 간다 */
export function openCommentChat(chat: { id: string; rid: string }, comment?: string): void {
  if (comment) spot.set({ chat: chat.id, comment, n: (spot.get()?.n ?? 0) + 1, at: Date.now() })
  const { panel } = chatPlace(parseRoute(location.hash), chat.rid)
  if (panel === null) go({ page: 'agent', id: chat.id })
  else openChatInSidebar(panel, chat.id)
}
/** 지금 대화에서 지킬 부름. kept = 지금까지 지키던 것(다른 대화의 것이면 잊는다), s = 마지막 부름 */
export function keepSpot(kept: CommentSpot | null, s: CommentSpot | null, chat: string, now: number): CommentSpot | null {
  if (s?.chat === chat && s !== kept && now - s.at < SPOT_MS) return s
  return kept?.chat === chat ? kept : null
}
/** 대화 화면이 부른다: 이 대화에서 맞출 댓글. 한 번 받으면 그 대화를 보는 동안 지킨다(줄이 늦게 그려져도 다시 맞춘다) */
export function useCommentSpot(chat: string): CommentSpot | null {
  const s = useSyncExternalStore(spot.subscribe, spot.get, spot.get)
  const kept = useRef<CommentSpot | null>(null)
  return kept.current = keepSpot(kept.current, s, chat, Date.now())
}
/** 그 댓글의 줄 */
export function commentLine(list: HTMLElement, comment: string): HTMLElement | undefined {
  const hit = [...list.querySelectorAll<HTMLElement>(':scope > li[data-comment]')].filter((x) => x.dataset.comment === comment).pop()
  hit?.classList.add('ac-aimed')
  return hit
}
export const commentKey = (m: { record?: string; suggestion?: string }): string | undefined => m.suggestion ?? m.record
