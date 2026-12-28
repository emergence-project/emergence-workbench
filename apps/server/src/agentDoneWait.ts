/**
 * 끝난 대화를 저절로 보관하기 전에(agentFeedbackTick.ts closeDone): 사용자의 답을 기다리는 대화인가 (12/28).
 * 판정은 대화 목록의 「사용자 대기」(rowOf의 wait · asks)와 같다. 전에는 보지 않아, 시안 카드가 열린 대화도 앞서 합친 PR이 앱에 들어오면 보관됐다.
 */
import { agentAsks, stamp } from '@rw/core'
import { rowOf } from './agentChatsBase.js'
import type { Stored } from './agentChatsStored.js'
import { toldAsksAt } from './agentWork.js'
import { feedbackCardWaiting } from './chatWaiting.js'

/**
 * approvedAt = 맡은 피드백을 사용자가 승인한 때(reviews.yaml의 시각). 글로 물은 뒤의 승인은 그 물음의 답이다: 세지 않으면 「승인을 눌러 주세요」로 끝난 대화가 승인 뒤에도 남는다.
 * 승인은 분까지만 적히므로 같은 분이면 답으로 보지 않는다. 열린 카드는 그 카드에 답해야 풀린다
 */
export function waitsForUser(c: Stored, approvedAt?: string): boolean {
  const { wait, asks } = rowOf(c)
  if (wait || feedbackCardWaiting(c.items, c.rid)) return true
  if (!asks) return false
  const said = agentAsks(c.items, c.prWait) ? c.items.filter((i) => i.kind === 'text' && !i.sub).at(-1)?.at : toldAsksAt(c)
  return !approvedAt || !said || approvedAt <= stamp('t', new Date(said))
}
