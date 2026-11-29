import type { PaneTab } from './WorkAside'

/**
 * 에이전트 화면 오른쪽 사이드바에서 이 대화에 보이는 세부 패널 칸 (머리줄의 보기 단추와 본문이 같은 값을 쓴다, 11/29).
 * 토론 · 중앙은 한 칸뿐, 검토는 검토자가 있는 이 컴퓨터의 Claude 대화에만
 */
export function paneTabsFor(o: { single: boolean; review: boolean }): PaneTab[] {
  return o.single ? ['info'] : o.review ? ['info', 'review', 'changes'] : ['info', 'changes']
}

/** 기억한 칸(한 키로 모든 대화가 함께 쓴다)이 이 대화에 없으면 「이 대화」 칸. null은 터미널을 연 것이라 그대로 */
export function paneTabIn(want: PaneTab | null, shown: PaneTab[]): PaneTab | null {
  return want === null || shown.includes(want) ? want : 'info'
}
