// 지금 화면에 열린 대화 입력란 (12/2 피드백 20:15 「저장소 화면에서 「열린 대화에 붙이기」가 흐리다」).
// 프로젝트 밖 화면(저장소 · 설정 · 피드백 · 소개 …)에는 주소에 프로젝트가 없어, 피드백 모드의 「열린 대화에 붙이기」는
// 화면에 보이는 입력란(오른쪽 사이드바의 중앙 · 앱 고치기 대화 등) 중 가장 늦게 열린 것으로 보낸다. 입력란은 ChatChips의 useInbox가 적는다

type Open = { rid: string; el: () => Element | null }
const opened: Open[] = []

/** 입력란 하나를 적는다. 돌려주는 함수로 뺀다 */
export function addOpenChat(rid: string, el: () => Element | null): () => void {
  const o = { rid, el }
  opened.push(o)
  return () => { const i = opened.indexOf(o); if (i >= 0) opened.splice(i, 1) }
}

/** 붙일 대화의 rid: 화면이 프로젝트에 속하면 그 프로젝트(그 입력란은 패널을 열면 생긴다), 아니면 보이는 입력란 중 가장 늦게 열린 것. 없으면 undefined (메뉴가 흐리다) */
export function chatTarget(routeRid: string | undefined, open: readonly { rid: string; shown: boolean }[]): string | undefined {
  if (routeRid) return routeRid
  for (let i = open.length - 1; i >= 0; i--) if (open[i]!.shown) return open[i]!.rid
  return undefined
}

const isShown = (el: Element | null) => !!el && el.getClientRects().length > 0

/** 적힌 입력란들과 지금 화면에 보이는지 (붙은 차례) */
export const openChats = () => opened.map((o) => ({ rid: o.rid, shown: isShown(o.el()) }))

/** rid로 보낸 것을 이 입력란(el)이 받는지: 같은 rid의 입력란이 여럿이면 보이는 것 중 가장 늦게 열린 하나만 받는다. 보이는 것이 없으면 가장 늦게 열린 것 (12/31 피드백) */
export function receives(rid: string, el: Element | null): boolean {
  const els = opened.filter((o) => o.rid === rid).map((o) => o.el())
  return (els.filter(isShown).at(-1) ?? els.at(-1)) === el
}
