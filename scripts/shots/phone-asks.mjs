// 폰에서 허락 카드를 찾아가는 길의 그림 (2027-01-02): 중앙이 맡긴 대화 둘(앱 고치기의 합치기, 프로젝트의 계산)이 허락 카드에서 멈춘 것처럼
// 대화 목록 · 작업 현황 · 그 두 대화의 응답만 바꾼다. 서버에는 아무것도 쓰지 않는다
export const PHONE_ASKS = new Set(['phone-home-asks', 'phone-chats-asks', 'phone-central-board'])

const LIST = /\/api\/agent-chats(\?.*)?$/, BOARD = /\/api\/agent-chats\/[^/]+\/board$/, KIDS = /\/api\/agent-chats\/shot-ask-[a-z]+(\?.*)?$/

/** 돌려주는 함수가 되돌린다. central = 본으로 쓸 대화 */
export async function phoneAsks(phone, { base, central, rid, en }) {
  await phone.goto('about:blank')
  const like = (await (await fetch(`${base}api/agent-chats/${central}`)).json()).chat, at = new Date().toISOString()
  const kids = [
    { id: 'shot-ask-app', rid: '_app', title: en ? 'Tidy the export menu' : '내보내기 메뉴 정리', ask: { tool: 'app_merge', summary: en ? 'Merge PR (squash)' : 'PR 합치기 (squash)', does: 'outside', once: true, critical: 'merge' } },
    { id: 'shot-ask-calc', rid, title: en ? 'Kempe check calculation' : '켐페 확인 계산', ask: { tool: 'Bash', summary: 'python kempe.py --degree 7', does: 'run' } },
  ]
  const row = (k) => ({ id: k.id, rid: k.rid, title: k.title, state: 'waiting', wait: 'ask', archived: false, updated: at, waiting: { kind: 'ask', text: k.ask.summary } })
  const edit = (pattern, change) => phone.route(pattern, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body && change(body) })
  })
  // 일하는 대화 둘: 프로젝트의 것은 제 줄로, 앱 고치기는 한 줄로 묶인다
  const busy = (b, id, rid, title) => ({ ...b.chats.find((c) => c.id === central), id, rid, title, state: 'running', wait: undefined, waiting: undefined, asks: false, archived: false, updated: at })
  await edit(LIST, (b) => ({ ...b, chats: [busy(b, 'shot-busy-calc', rid, en ? 'Compute up to degree 7' : '차수 7까지 계산'), busy(b, 'shot-busy-app', '_app', en ? 'Widen the figure dialog' : '그림 창 넓히기'), ...kids.map((k) => ({ ...b.chats.find((c) => c.id === central), ...row(k) })), ...b.chats] }))
  await edit(BOARD, (b) => ({ ...b, kids: [...kids.map((k) => ({ ...row(k), opened: 'central', turn: true, ask: { id: `${k.id}-card`, critical: k.ask.critical } })), ...(b.kids ?? [])] }))
  await phone.route(KIDS, (route) => {
    const k = kids.find((x) => new URL(route.request().url()).pathname.endsWith(`/${x.id}`))
    return k ? route.fulfill({ json: { chat: { ...like, ...row(k), items: [{ kind: 'ask', at, id: `${k.id}-card`, ...k.ask }] } } }) : route.fallback()
  })
  return async () => { for (const p of [LIST, BOARD, KIDS]) await phone.unroute(p); await phone.goto('about:blank') }
}
