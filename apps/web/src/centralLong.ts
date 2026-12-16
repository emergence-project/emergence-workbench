// 중앙 대화가 길어졌다는 띠 (11/30 사용자 결정 「중앙 대화 새로 시작」): 입력란 위 「이 대화가 길어졌어요 · 요약 n번」과 「컨텍스트 보기 ›」
import type { ChatItem } from './api'

/** 앞 내용을 이만큼 요약했으면 띠를 보인다 */
export const LONG_COMPACTS = 2

/** 대화에서 앞 내용을 요약한 횟수와 마지막 시각 (자동 · /compact 모두. 서버 centralFresh.ts의 compactions와 같은 계산) */
export function compactsOf(items: readonly ChatItem[]): { count: number; last?: string } {
  const all = items.filter((i) => i.kind === 'compact')
  return { count: all.length, ...(all.length && { last: all.at(-1)!.at }) }
}

/**
 * 띠를 보일지: 앞 내용을 2번 이상 요약했고, 이 대화에서 닫지 않았을 때 (중앙 · 주 대화 같음).
 * 12/15 사용자 「둘이 동일하게」: 「시작한 지 하루」 조건은 뺐다. 오래 이어 가는 대화는 압축으로 이어 가는 것이 기본이고, 새로 시작은 가끔 하는 리셋이다
 */
export function showLongBand(chat: { id: string; items: readonly ChatItem[] }, hidden: readonly string[]): boolean {
  if (hidden.includes(chat.id)) return false
  return compactsOf(chat.items).count >= LONG_COMPACTS
}
