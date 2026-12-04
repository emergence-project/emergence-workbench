// 대화의 답하지 않은 카드 (agentChatsBase.ts에서 나눔, 12/4 D1: 파일 줄 한도)
import type { ChatItem } from '@rw/core/contract/agentChats'

export type AskItem = Extract<ChatItem, { kind: 'ask' }>
/** 답하지 않은 카드: 마지막 시안 카드(mockup)와 그 밖의 마지막 카드(other, 허락 · 계획) */
export function openCards(items: readonly ChatItem[]): { other?: AskItem; mockup?: AskItem } {
  let other: AskItem | undefined, mockup: AskItem | undefined
  for (const it of items) if (it.kind === 'ask' && !it.answer) { if (it.mockup) mockup = it; else other = it }
  return { ...(other && { other }), ...(mockup && { mockup }) }
}
/**
 * 다시 켠 뒤 남은 계획 카드는 사용자만 답하므로 다른 차례(중앙이 보낸 말 · 이어서 지시)가 끝나도 닫지 않는다 (11/30).
 * 그 차례가 계획 카드를 새로 물었으면 그것이 대신하니 닫는다. 남은 허락 카드는 전처럼 차례가 끝나면 닫는다(에이전트가 다시 묻는다)
 */
export const keptPlan = (items: readonly ChatItem[], it: AskItem): boolean =>
  !!it.restored && it.plan !== undefined && !items.slice(items.indexOf(it) + 1).some((x) => x.kind === 'ask' && x.plan !== undefined)
