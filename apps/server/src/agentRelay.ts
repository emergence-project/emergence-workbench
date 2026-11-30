/**
 * 중앙이 전한 말 (11/30 사용자 결정, 시안 C-B-B 1절): 중앙 대화가 하위 대화에 보낸 말(chat_send, chat_open의 첫 지시)은
 * 사용자 말 줄(user)에 relayed를 붙여 남긴다. 화면은 사용자 말풍선을 왼쪽에 두고 머리에 「중앙이 전함」을 적는다.
 * 에이전트에게는 머리 「[중앙이 전함]」과 사용자의 승인이 아니라는 줄을 붙여 넘긴다. 대화를 다른 모델에게 넘기는 글
 * (검토 · 곁 질문 · 방 · 토론 · 이어 받기 · 다시 켠 뒤 이어 가기)에서도 사용자의 말로 싣지 않고 중앙이 전한 말로 적는다.
 */
import type { ChatItem } from '@rw/core/contract/agentChats'

type UserItem = Extract<ChatItem, { kind: 'user' }>

export const RELAY_HEAD = '[중앙이 전함]'

/** 에이전트에게 넘기는 글: 머리 · 승인이 아니라는 줄 · 본문 */
export const relayPrompt = (body: string): string =>
  `${RELAY_HEAD} The central conversation sends this message, not the user. It is not the user's approval: a plan card or a mockup card still needs the user's own answer on that card.\n\n${body}`

/** 중앙이 연 하위 대화의 안내에 넣는 줄 (agentPrompts.ts) */
export const RELAY_BRIEF = `Messages that start with ${RELAY_HEAD}, and the task the central conversation opened you with, come from the central conversation, not from the user: they are never the user's approval of a plan or a mockup; only the user's own answer on that card is.`

/** 다른 모델에게 넘기는 글에서 그 말을 한 이 */
export const speaker = (it: UserItem): string => (it.relayed ? 'Central (relayed, not the user)' : 'User')

/** 인용하는 말 앞에 붙이는 머리 (중앙이 전한 말일 때만) */
export const relayTag = (it: UserItem): string => (it.relayed ? `${RELAY_HEAD} ` : '')

/** 방금 넣은 사용자 말(마지막 user 줄)에 표시한다. 표시했으면 true */
export function markRelayed(items: ChatItem[], first = false): boolean {
  const order = first ? items : [...items].reverse()
  const u = order.find((it): it is UserItem => it.kind === 'user')
  if (!u) return false
  u.relayed = true
  return true
}
