/**
 * 대화가 중앙에 청할 때(central_help) 돌려주는 중앙의 상태와 그 글 (12/1 사용자 결정 「중앙 대화의 상태를 하위 대화가 알 수 없음」 (나)).
 * 예전에는 「보냈다」만 답해, 요청한 대화가 중앙이 읽었는지 · 언제 읽을지 몰라 같은 요청을 다시 보냈다.
 * 하위 대화가 자기 요청의 상태를 나중에 읽는 도구는 두지 않는다 (같은 결정): 보낼 때 한 번 알리고, 다시 보내지 말라고 한 줄로 적는다.
 */
import type { CentralHelped } from '@rw/core/contract/agentChats'
import type { Stored } from './agentChats.js'

/** 받은 중앙의 상태. together = 같은 깨우기에 함께 실린 다른 대화 수 */
export function helpStatus(c: Stored, o: { opened: boolean; mine: boolean; restart: boolean; together: number }): CentralHelped {
  // 앞에 있는 것: 중앙이 아직 읽지 않은 사용자의 말(「다음에 보냄」)과, 줄 선 차례가 있으면 그 차례
  const ahead = c.items.filter((it) => it.kind === 'user' && it.queued).length + (c.state === 'queued' && !o.opened ? 1 : 0)
  const state = c.state === 'running' ? 'working' : c.state === 'waiting' ? 'waiting' : c.state === 'queued' ? 'queued' : 'idle'
  return { central: c.id, ...(o.opened && { opened: true }), state, ahead, together: o.together, ...(o.restart && { restart: true }), mine: o.mine }
}

/** 도구(central_help)가 에이전트에게 돌려주는 글 */
export function helpReply(b: CentralHelped): string {
  const head = b.opened
    ? `Received. There was no central conversation, so the app opened a new one (${b.central}) with your request as its first message.`
    : `Received by the central conversation (${b.central}).`
  const when = b.state === 'queued' ? (b.opened ? ' Its first turn is queued.' : ' It is queued; it reads your request after its queued turn.')
    : b.opened ? ' It is reading it now.'
      : b.state === 'idle' ? ' It is idle and is woken with your request in a few seconds.'
        : b.state === 'working' ? ' It is working on another turn; it reads your request when that turn ends.'
          : ' It is waiting for the user to answer a card; it reads your request when that turn ends.'
  const why = b.restart ? ' The app is waiting to restart for a new version, so new turns wait until the restart.' : ''
  const ahead = b.ahead ? ` ${b.ahead} message${b.ahead > 1 ? 's' : ''} from the user ${b.ahead > 1 ? 'are' : 'is'} ahead of it.` : ' Nothing is ahead of it.'
  const together = b.together ? ` News from ${b.together} other conversation${b.together > 1 ? 's' : ''} comes to it in the same wake-up.` : ''
  const back = b.mine
    ? 'If the central conversation has something for you, it comes to this conversation as a message.'
    : 'This conversation is not one of its sub-conversations, so the central conversation cannot message it: it opens a conversation for the work or tells the user.'
  return `${head}${when}${why}${ahead}${together}\n${back} Do not send this request again and do not wait for a reply: continue with your own work.`
}

/** 보내지 못했을 때 도구 글에 붙이는 줄: 같은 요청을 되풀이하지 않게 */
export const HELP_FAILED = 'Not sent. Do not call central_help again for this: tell the user in your reply what should change, where and why, and continue with your own work.'
