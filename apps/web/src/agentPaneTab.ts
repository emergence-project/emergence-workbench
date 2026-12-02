import type { PaneTab } from './WorkAside'

/**
 * 에이전트 화면 오른쪽 사이드바의 칸 (머리줄의 보기 단추와 본문이 같은 값을 쓴다).
 * 11/30 사용자 결정(시안 chat-screen 3절 안 C 「구조 통일」): 모든 대화가 같은 세 칸 ⓘ 이 대화 · 작업 현황 · 변경사항, 넷째부터 ⋯.
 * 칸 안의 내용만 대화 종류에 맞게 채운다. 토론 대화는 고치지 않아 변경사항이 흐리고, 중앙은 ⋯ 안에 토론 기록이 더 있다
 */
export const MAIN_TABS: PaneTab[] = ['info', 'work', 'changes']

/** room = 단체방 · 토론이 켜져 있다 (12/2 새 설치는 꺼짐: 중앙의 ⋯에 토론 기록이 없다) */
export function paneTabsFor(o: { central: boolean; debate: boolean; room?: boolean }): { main: PaneTab[]; more: PaneTab[]; off: PaneTab[] } {
  return { main: MAIN_TABS, more: o.central && o.room !== false ? ['log'] : [], off: o.debate ? ['changes'] : [] }
}

/** 기억한 칸(한 키로 모든 대화가 함께 쓴다)이 이 대화에 없거나 흐리면 「이 대화」 칸. 옛 「검토」 칸은 변경사항 안으로 옮겼다. null은 터미널을 연 것이라 그대로 */
export function paneTabIn(want: PaneTab | 'review' | null, tabs: { main: PaneTab[]; more: PaneTab[]; off: PaneTab[] }): PaneTab | null {
  if (want === null) return null
  const w: PaneTab = want === 'review' ? 'changes' : want
  return (tabs.main.includes(w) || tabs.more.includes(w)) && !tabs.off.includes(w) ? w : 'info'
}
