import { useQuery } from '@tanstack/react-query'
import { writtenAnswers } from '@rw/core'
import { agentChatsApi, type ChatRow, type CommentEntry } from './api'
import { openChatInSidebar } from './agentPanelOpen'
import { qk } from './queries'
import { liveChat } from './recordChat'
import { USER_ANSWER_BY } from './recordsPanelHelpers'
import { go } from './router'

/**
 * 에이전트가 남긴 기록을 쓴 대화 (12/28): 기록의 정보 줄 chat. 이 컴퓨터에 없거나(지움 · 다른 컴퓨터) 적히지 않은 예전 기록이면 undefined.
 * 다른 프로젝트나 앱의 대화가 쓴 기록도 있어 대화를 모두 받는다. 쓴 대화가 적힌 기록이 없으면 받지 않는다
 */
export function useOriginOf(records: readonly CommentEntry[]): (c: CommentEntry) => ChatRow | undefined {
  const chats = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: records.some((c) => c.by && c.chat) }).data?.chats
  return (c) => c.by && c.chat ? chats?.find((x) => x.id === c.chat) : undefined
}

/** 사용자가 단 글에 그 대화가 답하는 중인가. 그 대화가 다른 일을 하는 것은 세지 않는다 */
export const originWorks = (c: CommentEntry, origin: ChatRow | undefined): boolean =>
  c.state !== '끝냄' && writtenAnswers(c).at(-1)?.by === USER_ANSWER_BY && liveChat(origin)

/** 그 대화를 연다. 다른 프로젝트의 대화는 오른쪽 사이드바에 없어 에이전트 화면에서 */
export const openRecordChat = (rid: string, chat: ChatRow) => chat.rid === rid ? openChatInSidebar(rid, chat.id) : go({ page: 'agent', id: chat.id })
