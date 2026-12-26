// 긴 대화에서 잘린 앞줄을 펴는 장면 (12/26): 예제 대화는 400줄이 되지 않으므로, 끝난 예제 대화의 답에 앞줄 두 개가 저장된 것처럼 더한다
export async function showOlder(page, done, en) {
  const at = new Date(Date.now() - 900 * 3600_000).toISOString()
  await page.goto('about:blank')
  await page.route(/\/api\/agent-chats\//, async (route) => {
    const { pathname } = new URL(route.request().url()), chat = `/${encodeURIComponent(done)}`
    if (route.request().method() !== 'GET') return route.fallback()
    if (pathname.endsWith(`${chat}/older`)) return route.fulfill({ json: { items: [
      { kind: 'user', at, text: en ? 'Which degrees did the first run cover?' : '처음 계산은 차수 몇까지였어?' },
      { kind: 'text', at, text: en ? 'Up to degree 3. The table is in section 1 of the Kempe note.' : '차수 3까지입니다. 표는 Kempe 노트 1절에 있습니다.' },
    ] } })
    if (!pathname.endsWith(chat)) return route.fallback()
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, trimmed: 2, older: 2 } } : body })
  })
}
