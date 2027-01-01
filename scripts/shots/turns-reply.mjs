// 「내 차례」의 대화 카드 둘 (2027-01-01): 글로 묻는 중앙 대화(「ㄴ 답하기」)와 계획을 기다리는 대화(「ㄴ 대화에서 계획 보기 ›」).
// 예제에는 묻고 끝낸 대화가 없어 목록과 그 대화의 응답만 만들어 준다. 보내는 요청은 받지 않는다
export async function askingChats(page, en) {
  const at = '2026-12-31T09:00:00.000Z', id = 'shot-asking'
  const base = { rid: '_central', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', claims: [], changed: [], added: 0, removed: 0, archived: false, created: at, updated: at }
  const question = en
    ? 'Section 2 of the Kempe note can keep **one proof with both cases**, or split into two lemmas. The first is shorter; the second lets section 4 cite only the case it needs. Which one shall I write?'
    : '켐페 노트 2절은 **두 경우를 한 증명에** 둘 수도 있고, 보조정리 둘로 나눌 수도 있습니다. 앞의 것은 짧고, 뒤의 것은 4절이 필요한 경우만 인용할 수 있습니다. 어느 쪽으로 쓸까요?'
  const asking = { ...base, id, title: en ? 'Central' : '중앙', asks: true, byText: true, waiting: { kind: 'question', text: `${question.slice(0, 90)}…` } }
  const plan = { ...base, id: 'shot-plan', title: en ? 'Tidy the figure list' : '그림 목록 정리', state: 'waiting', wait: 'plan', waiting: { kind: 'plan', text: en ? 'Plan to tidy the figure list' : '그림 목록을 정리할 계획' } }
  const items = [{ kind: 'user', at, text: en ? 'Look over section 2' : '2절을 봐 줘' }, { kind: 'text', at, text: `${en ? 'I read section 2.' : '2절을 읽었습니다.'}\n\n${question}` }]
  await page.route(/\/api\/agent-chats(\?|\/|$)/, async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') return route.fallback()
    if (url.pathname.endsWith(`/${id}`)) return route.fulfill({ json: { chat: { ...asking, items, always: [], todos: [] } } })
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chats ? { ...body, chats: [asking, plan, ...body.chats] } : body })
  })
}
