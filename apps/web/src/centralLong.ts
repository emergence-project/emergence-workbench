// 중앙 대화가 길어졌다는 띠 (11/30 사용자 결정 「중앙 대화 새로 시작」): 입력란 위 「이 대화가 길어졌어요 · 요약 n번」과 「컨텍스트 보기 ›」
import type { ChatItem } from './api'

/** 앞 내용을 이만큼 요약했으면 띠를 보인다 */
export const LONG_COMPACTS = 2
/** 시작한 지 이만큼 지났으면 띠를 보인다 (하루) */
export const LONG_MS = 24 * 60 * 60 * 1000

/** 대화에서 앞 내용을 요약한 횟수와 마지막 시각 (자동 · /compact 모두. 서버 centralFresh.ts의 compactions와 같은 계산) */
export function compactsOf(items: readonly ChatItem[]): { count: number; last?: string } {
  const all = items.filter((i) => i.kind === 'compact')
  return { count: all.length, ...(all.length && { last: all.at(-1)!.at }) }
}

/**
 * 띠를 보일지: 요약 2번 이상이거나 시작한 지 하루가 넘었고, 이 대화에서 닫지 않았을 때.
 * 주 대화(main)는 요약 횟수만 본다: 며칠씩 이어 가는 대화라 하루 조건이면 띠가 늘 떠 있다 (12/15, 압축이 기본이고 새로 시작은 가끔 하는 리셋)
 */
export function showLongBand(chat: { id: string; created: string; items: readonly ChatItem[]; main?: boolean }, hidden: readonly string[], now = Date.now()): boolean {
  if (hidden.includes(chat.id)) return false
  return compactsOf(chat.items).count >= LONG_COMPACTS || (!chat.main && now - Date.parse(chat.created) > LONG_MS)
}
