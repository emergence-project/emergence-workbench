/**
 * 맡은 대화가 끝났는가 (12/27 명세 127, 작업 목록의 상태). 서버의 「반영 전」 검사와 화면의 줄이 같은 판정을 쓴다.
 * 합쳐졌거나 닫은(보관한) 대화가 끝난 것이다. 그 뒤에 다시 일하면 끝난 것이 아니다. 차례만 끝난 대화는 끝난 것이 아니다: 아무도 일하지 않는데 일이 남았을 수 있다
 */
export interface EndedLike { state: string; archived?: unknown; merged?: unknown }

/** 지금 일하거나 줄 섰거나 카드의 답을 기다린다 */
export const chatWorking = (c: Pick<EndedLike, 'state'>): boolean => c.state === 'running' || c.state === 'waiting' || c.state === 'queued'

export const chatEnded = (c: EndedLike): boolean => !chatWorking(c) && !!(c.archived || c.merged)
