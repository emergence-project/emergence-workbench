// 앱 고치기 대화를 클라우드에서 하는 장면 (명세 154): 예제 앱 고치기 대화의 답만 바꿔 보인다. 클라우드에는 아무것도 보내지 않는다
export async function showCloud(page, name, chat, en) {
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
  const task = en ? 'Keep the wait time on the queued line of the conversation list' : '대화 목록에서 기다리는 대화의 줄에 기다린 시간도 보이게 해 줘'
  const user = { kind: 'user', at: ago(4), text: task }
  const url = 'https://claude.ai/code'
  const pr = { number: 234, url: 'https://github.com/example/example/pull/234' }
  const answer = { kind: 'text', at: ago(1), text: en
    ? `Claude cloud opened pull request [#234](${pr.url}). All checks passed.\n\n## Description\nThe queued line now shows how long the conversation has waited.\n\n- Changed 2 files and added a test\n- Not checked: how it looks in the Mac app window`
    : `Claude 클라우드가 PR [#234](${pr.url})를 열었습니다. CI가 모두 통과했습니다.\n\n## PR 설명\n기다리는 대화의 줄에 기다린 시간을 보입니다.\n\n- 파일 2개를 고치고 시험을 더했습니다\n- 확인하지 못한 것: 맥 앱 창에서 보이는 모습` }
  const done = en ? 'Added the wait time to the line of the conversation list.' : '대화 목록의 줄에 기다린 시간을 더했습니다.'
  const next = en ? 'Adding a test and running the type check.' : '시험을 더하고 타입 검사를 돌립니다.'
  const ask = en ? 'Past one hour, should it say "1 h 20 min" or "80 min"?' : '1시간이 넘으면 「1시간 20분」으로 쓸까요, 「80분」으로 쓸까요?'
  const at = {
    // 하던 대화를 올리기 (명세 167): 메뉴 · 묻는 창, 정리하는 중, Enter 기다림
    'agent-cloud-lift': { branch: 'claude/app-sample', state: 'running', items: [user, { kind: 'text', at: ago(2), text: done }] },
    'agent-cloud-lift-ask': { branch: 'claude/app-sample', state: 'running', items: [user, { kind: 'text', at: ago(2), text: done }] },
    'agent-cloud-tidy': { state: 'running', cloud: { kind: 'claude', state: 'tidy', since: ago(1) }, items: [user, { kind: 'text', at: ago(2), text: done }] },
    'agent-cloud-lifted': { state: 'idle', cloud: { kind: 'claude', state: 'enter', since: ago(0), news: { done, next } }, pr, items: [user, { kind: 'text', at: ago(2), text: done }] },
    'agent-cloud-queued': { state: 'queued', queue: 3, queueWhy: 'memory', items: [user] },
    'agent-cloud-enter': { state: 'idle', cloud: { kind: 'claude', state: 'enter', since: ago(4) }, items: [user] },
    'agent-cloud-working': { state: 'idle', cloud: { kind: 'claude', state: 'working', since: ago(12), url, news: { done, next } }, pr, items: [user] },
    'agent-cloud-question': { state: 'idle', cloud: { kind: 'claude', state: 'working', since: ago(18), url, news: { done, next, ask } }, pr, asks: true, waiting: { kind: 'question', text: ask }, items: [user, { kind: 'text', at: ago(1), text: en ? `Claude cloud asks: ${ask}` : `Claude 클라우드가 묻습니다: ${ask}` }] },
    'agent-cloud-no-pr': { state: 'idle', cloud: { kind: 'claude', state: 'working', since: ago(16), url }, items: [user] },
    'agent-cloud-result': { state: 'idle', cloud: { kind: 'claude', state: 'ready', since: ago(24), url }, pr, ci: 'passed', checks: { state: 'passed' }, items: [user, answer] },
  }[name]
  // 예제 대화의 작업 폴더 · PR · 연 곳은 뺀다: 클라우드의 대화에는 이 컴퓨터의 폴더가 없다
  const { items, ...row } = at
  const swap = (c) => { const { branch, pr: _pr, ci, checks, spec, screen, added, removed, live, title: _title, ...rest } = c; return { ...rest, title: task, ...row } }
  await page.goto('about:blank')
  await page.route(/\/api\/agent-chats(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, chats: body.chats.map((c) => (c.id === chat ? swap(c) : c)) } })
  })
  await page.route(/\/api\/agent-chats\//, async (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() !== 'GET' || !pathname.endsWith(`/${encodeURIComponent(chat)}`)) return route.fallback()
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...swap(body.chat), items } } : body })
  })
}
