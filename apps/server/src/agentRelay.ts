/**
 * 중앙이 전한 말 (11/30 사용자 결정, 시안 C-B-B 1절): 중앙 대화가 하위 대화에 보낸 말(chat_send, chat_open의 첫 지시)은
 * 사용자 말 줄(user)에 relayed를 붙여 남긴다. 화면은 사용자 말풍선을 왼쪽에 두고 머리에 「중앙이 전함」을 적는다.
 * 에이전트에게는 머리 「[중앙이 전함]」과 사용자의 승인이 아니라는 줄을 붙여 넘긴다. 대화를 다른 모델에게 넘기는 글
 * (검토 · 곁 질문 · 방 · 토론 · 이어 받기 · 다시 켠 뒤 이어 가기)에서도 사용자의 말로 싣지 않고 중앙이 전한 말로 적는다.
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import type { TalkFrom } from '@rw/core/contract/agentTalk'

type UserItem = Extract<ChatItem, { kind: 'user' }>

export const RELAY_HEAD = '[중앙이 전함]'

const WHAT = { ask: '부탁', answer: '답', tell: '알림', open: '첫 지시' } as const
/** 다른 대화가 전한 말의 글 머리 (명세 111): 다른 컴퓨터로 올리는 글과 다른 모델에게 넘기는 글에 쓴다 */
export const talkHead = (f: TalkFrom): string => `[다른 대화가 전함: ${WHAT[f.what]} · ${f.id} · ${f.title.replace(/[\]\n]/g, ' ')}]`
/** 그 머리로 시작하는 글에서 출처와 본문을 되읽는다 (agentShare.ts) */
export function readTalkHead(text: string): { from: TalkFrom; text: string } | undefined {
  const m = /^\[다른 대화가 전함: (부탁|답|알림|첫 지시) · (\S+) · ([^\]\n]*)\] /.exec(text)
  const what = m && (['ask', 'answer', 'tell', 'open'] as const).find((k) => WHAT[k] === m[1])
  return m && what ? { from: { id: m[2]!, title: m[3]!, what }, text: text.slice(m[0].length) } : undefined
}

/**
 * 중앙이 열지 않은 대화에 덧붙이는 줄 (12/26): 그 대화의 차례가 끝나도 중앙은 깨지 않는다. 중앙이 결과를 알아야 할 때만 있는 길(central_help)로 한 번 알린다
 */
const NOT_KID = ' The app does not tell the central conversation when your turn ends. Only if this message asks for a result, send it once with central_help; otherwise send nothing back.'

/** 에이전트에게 넘기는 글: 머리 · 승인이 아니라는 줄 · 본문. kid = 중앙이 연 하위 대화 */
export const relayPrompt = (body: string, kid = true): string =>
  `${RELAY_HEAD} The central conversation sends this message, not the user. It is not the user's approval: a plan, mockup, question or permission card, and the merge of a high-risk pull request, still need the user's own answer on that card.${kid ? '' : NOT_KID}\n\n${body}`

/** 중앙이 연 하위 대화의 안내에 넣는 줄 (agentPrompts.ts) */
export const RELAY_BRIEF = `Messages that start with ${RELAY_HEAD}, and the task the central conversation opened you with, come from the central conversation, not from the user: they are never the user's approval of a plan or a mockup; only the user's own answer on that card is.`

/** 다른 모델에게 넘기는 글에서 그 말을 한 이 */
export const speaker = (it: UserItem): string => (it.from ? `Another conversation "${it.from.title}" (not the user)` : it.relayed ? 'Central (relayed, not the user)' : 'User')

/** 인용하는 말 앞에 붙이는 머리 (중앙이 전한 말일 때만) */
export const relayTag = (it: UserItem): string => (it.from ? `${talkHead(it.from)} ` : it.relayed ? `${RELAY_HEAD} ` : '')
