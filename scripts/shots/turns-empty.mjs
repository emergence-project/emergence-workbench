// 폰의 「답할 것」이 빈 장면 (12/28): 그 화면에 오는 것만 안내하는지 본다. 예제에는 늘 답할 것이 있어 목록들을 비워 보인다
/** @type {[RegExp, (body: any) => object][]} */
const EMPTY = [
  [/\/api\/researches$/, (b) => ({ ...b, researches: [] })],
  [/\/api\/feedback\/all$/, (b) => ({ ...b, entries: [] })],
  [/\/api\/agent-chats(\?|$)/, (b) => ({ ...b, chats: [] })],
  [/\/api\/record-turns$/, (b) => ({ ...b, turns: [], tidy: [] })],
  [/\/api\/research-issues$/, (b) => Object.fromEntries(Object.keys(b).map((k) => [k, {}]))],
  [/\/api\/concepts\/brief\?/, (b) => ({ ...b, check: { ...b.check, unchecked: { ...b.check.unchecked, count: 0 }, changedAfterCheck: { ...b.check.changedAfterCheck, count: 0 }, draftsToReview: { ...b.check.draftsToReview, count: 0 } } })],
  [/\/api\/proposals\/reports$/, (b) => ({ ...b, reports: [] })],
  [/\/records$/, (b) => ({ ...b, files: [] })],
]

/** 목록들을 비운다. 돌려준 함수를 부르면 되돌린다 */
export async function emptyTurnLists(page) {
  await page.goto('about:blank')
  for (const [url, change] of EMPTY) await page.route(url, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body && change(body) })
  })
  return async () => { for (const [url] of EMPTY) await page.unroute(url); await page.goto('about:blank') }
}
