/**
 * 피드백 대화의 「쉼」 (12/2 사용자 결정 「피드백 하나에 대화 하나 · 쉼」).
 * 피드백 하나에 대화 하나이고, 그 대화가 일하지 않고 사용자를 기다리면(허락 · 계획 카드를 기다림, 또는 차례를 마치고 답 · 승인을 기다림) 쉼이다.
 * 쉬는 대화는 동시에 도는 대화 수와 자리 한도에 세지 않는다(서버 agentChatsBase.ts counted). 사용자 답 · 코멘트 · 반려가 오면 같은 대화가 깨어 이어 받는다.
 * 대화 줄에 새 칸을 두지 않고 있는 칸(state · feedback · archived)으로 계산한다: 다른 컴퓨터의 옛 버전이 대화 목록을 엄격히 읽어도 깨지지 않게.
 */
export function feedbackRests(c: { feedback?: string; state: string; archived?: boolean }): boolean {
  return !!c.feedback && !c.archived && (c.state === 'waiting' || c.state === 'idle')
}
