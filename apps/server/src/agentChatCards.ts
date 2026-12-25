// 대화의 답하지 않은 카드 (agentChatsBase.ts에서 나눔, 12/4 D1: 파일 줄 한도)
import type { ChatItem } from '@rw/core/contract/agentChats'
import { unreadAsk } from '@rw/core'
import { keyCommand, unreadShape, weighCard } from './critical.js'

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
/**
 * 앱이 다시 켜져 대화를 저절로 이어 갈 때 답 없는 허락 카드를 「만료」로 닫는다 (12/7): 이어 간 차례가 일하는 동안 답하면 거절되고(answerRestored 409),
 * 쉰 뒤 답하면 끝난 일을 다시 시킨다. 에이전트에게 아직 필요하면 다시 묻는다. 계획 · 시안 카드는 사용자만 답하는 카드라 남긴다 (keptPlan, agentMockupAsk.ts).
 * 남은 카드 하나에 답해 이어 갈 때도 같다 (12/22, answerRestored). 돌려주는 것 = 닫은 카드를 다시 여는 함수 (askMeta는 새 것으로 바꾸므로 부른 쪽이 옛 것을 되돌린다)
 */
export function expirePermissionCards(c: { items: ChatItem[]; askMeta?: Record<string, { plan?: true; mockup?: true }> }): () => void {
  const closed: AskItem[] = []
  for (const it of c.items) {
    if (it.kind !== 'ask' || it.answer || it.plan !== undefined || it.mockup || c.askMeta?.[it.id]?.plan || c.askMeta?.[it.id]?.mockup) continue
    it.answer = 'deny'; it.expired = true; closed.push(it)
    if (c.askMeta?.[it.id]) { const { [it.id]: _, ...rest } = c.askMeta; c.askMeta = Object.keys(rest).length ? rest : undefined }
  }
  return () => { for (const it of closed) { delete it.answer; delete it.expired } }
}
/**
 * 다시 켠 뒤 남은 카드 가운데 이 판보다 앞서 물어 대상(heavy)이 없는 카드 (12/9 할 일 31): 되돌릴 수 없는 일이면 문장으로 허락하게 대상을 붙인다.
 * 적어 둔 열쇠(meta.key)의 명령 전문으로 다시 본다 (요약은 잘렸을 수 있다). 명령 전문이 칠 문장이던 카드(12/23 전)도 새로 잰다. 전문이 없으면 있던 대상을 그대로 둔다
 */
export function heavyRestored(it: AskItem, meta: { key: string; mockup?: true }): void {
  const cmd = keyCommand(meta.key)
  if (meta.mockup || it.mockup || (it.heavy && (it.tool !== 'Bash' || !cmd))) return
  const w = weighCard({ ...it, cmd, unread: meta.key.startsWith('unread:') || unreadAsk(it) })
  if (w.heavy) it.heavy = w.heavy
  else delete it.heavy
  Object.assign(it, unreadShape(it, w))
}

