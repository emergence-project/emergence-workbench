import type { PaneTab } from './WorkAside'

/**
 * 에이전트 화면 오른쪽 사이드바의 칸 (오른쪽 레일의 단추와 본문이 같은 값을 쓴다).
 * 11/30 사용자 결정(시안 chat-screen 3절 안 C 「구조 통일」): 모든 대화가 같은 세 칸 ⓘ 이 대화 · 작업 현황 · 변경사항.
 * 칸 안의 내용만 대화 종류에 맞게 채운다. 토론 대화는 고치지 않아 변경사항이 없다(12/27: 없는 단추는 흐리게 두지 않고 뺀다).
 * 확장 「단체방 · 토론」의 칸은 다른 확장처럼 맨 아래 구분선 밑에 둔다 (12/29 사용자 결정): 토론 대화는 토론(debate), 중앙은 단체방 · 토론(log: 참가와 권한 · 방 규칙 · 토론 기록, 12/31 사용자 결정)
 * 12/28 사용자 결정: 노트의 레일처럼 링크 · 기록이 단추다. 링크는 연구 프로젝트의 대화와 앱을 고치는 대화(명세 155), 기록은 연구 프로젝트와 지식 라이브러리의 대화
 * 2027-01-01 사용자 결정: 검토를 변경사항에서 꺼내 그 아래 단추로 둔다. 고친 곳 말고 요청과 마지막 답도 읽고, 고친 파일이 많으면 목록 아래로 밀렸다
 */
const MAIN_TABS: PaneTab[] = ['info', 'links', 'records', 'work', 'changes', 'review']
/** 확장 「단체방 · 토론」이 낸 칸: 레일에서 앱 단추 아래 구분선 밑 */
const EXT_TABS: PaneTab[] = ['debate', 'log']
export const isExtTab = (k: PaneTab): boolean => EXT_TABS.includes(k)

/** 레일에 두는 차례. room = 단체방 · 토론이 켜져 있다 (12/2 새 설치는 꺼짐: 확장의 칸이 없다). review = 검토를 맡길 수 있다 (중앙과 토론에는 없다) */
export function paneTabsFor(o: { central: boolean; debate: boolean; links?: boolean; records?: boolean; review?: boolean; room?: boolean }): PaneTab[] {
  const has = (k: PaneTab) => k === 'changes' ? !o.debate : k === 'review' ? !!o.review && !o.central && !o.debate : k === 'links' ? !!o.links : k === 'records' ? !!o.records : true
  if (o.room === false) return MAIN_TABS.filter(has)
  return [...MAIN_TABS.filter(has), ...(o.debate ? ['debate' as const] : []), ...(o.central ? ['log' as const] : [])]
}

/** 기억한 칸(한 키로 모든 대화가 함께 쓴다)이 이 대화에 없으면 「이 대화」 칸.
 *  에이전트 칸(다른 화면과 같은 중앙 · 최근 대화)은 모든 대화에 있다. null은 터미널을 연 것이라 그대로 */
export function paneTabIn(want: PaneTab | null, tabs: PaneTab[]): PaneTab | null {
  if (want === null || want === 'agent') return want
  return tabs.includes(want) ? want : 'info'
}
