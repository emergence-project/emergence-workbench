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

const UNREAD = [/\/api\/feedback\/all$/, /\/api\/researches\/[^/]+\/records$/]
/** 이 장면이 일부러 낸 실패인가 */
export const unreadRefusal = (screen, m) => screen.endsWith('-unread') && UNREAD.some((url) => url.test(m.location().url ?? '')) && m.text().includes('500')

/** 피드백과 프로젝트의 기록을 읽지 못하게 한다. 돌려준 함수를 부르면 되돌린다 */
export async function failTurnLists(page) {
  await page.goto('about:blank')
  for (const url of UNREAD) await page.route(url, (route) => route.request().method() === 'GET' ? route.fulfill({ status: 500, json: { error: 'shot' } }) : route.fallback())
  return async () => { for (const url of UNREAD) await page.unroute(url); await page.goto('about:blank') }
}

/** 읽지 못함 알림이 그 화면에 오는 것만 말하는지 본다. 틀리면 까닭을 돌려준다 */
export async function unreadProblem(page, screen, en) {
  const alert = page.locator('[data-ui="내 차례"], [data-ui="홈의 답할 것"]').filter({ visible: true }).locator('.banner.danger')
  const text = await alert.first().innerText({ timeout: 10_000 }).catch(() => '')
  const feedback = en ? /feedback/ : /피드백/, records = en ? /records/ : /기록/
  const [own, other] = screen === 'phone-feedback-turns-unread' ? [feedback, records] : [records, feedback]
  return own.test(text) && !other.test(text) ? null : `읽지 못함 알림이 그 화면의 것이 아님: 「${text}」`
}
