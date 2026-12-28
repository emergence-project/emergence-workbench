import { useQuery } from '@tanstack/react-query'
import { writtenAnswers } from '@rw/core'
import { agentChatsApi, type ChatRow, type CommentEntry } from './api'
import { openChatInSidebar } from './agentPanelOpen'
import { t } from './i18n'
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

/**
 * 사용자가 단 글을 그 대화가 어떻게 하고 있나: works = 답하는 중, waits = 하던 일이 끝나기를 기다림, halted = 대화가 멈춰 아직 읽지 않음.
 * 서버가 그 기록의 답을 기다린다고 아는 때(originAsks)에만 말한다: 답 없이 끝난 뒤 그 대화가 다른 일을 하는 것은 이 기록의 일이 아니다 (12/28 독립 검토)
 */
export function originState(rid: string, target: string, c: CommentEntry, origin: ChatRow | undefined): 'works' | 'waits' | 'halted' | undefined {
  const asks = c.state === '끝냄' ? [] : origin?.originAsks?.filter((a) => a.rid === rid && a.target === target && a.id === c.id) ?? []
  const live = liveChat(origin)
  if (live && asks.some((a) => !a.waiting) && writtenAnswers(c).at(-1)?.by === USER_ANSWER_BY) return 'works'
  return asks.some((a) => a.waiting) ? live ? 'waits' : 'halted' : undefined
}
/** 아직 읽지 않은 글 아래의 한 줄 */
export const originWaitNote = (state: ReturnType<typeof originState>): string | undefined =>
  state === 'waits' ? t('기다리는 중 · 그 대화의 차례가 끝나면 답합니다.', 'Waiting: that conversation answers when its turn ends.')
    : state === 'halted' ? t('그 대화가 멈춰 있어 아직 읽지 않았습니다. 대화에서 이어 하면 답합니다.', 'That conversation is stopped and has not read this yet. It answers when you continue it.') : undefined

/** 그 대화를 연다. 다른 프로젝트의 대화는 오른쪽 사이드바에 없어 에이전트 화면에서 */
export const openRecordChat = (rid: string, chat: ChatRow) => chat.rid === rid ? openChatInSidebar(rid, chat.id) : go({ page: 'agent', id: chat.id })
