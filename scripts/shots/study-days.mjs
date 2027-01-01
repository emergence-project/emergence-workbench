const DAY = 864e5
/**
 * 공부 화면은 「어제 · 3주째 멈춤 · 최근 7일 · 137일 남음」을 보인다. 예제에 적힌 날은 그대로라 찍는 날마다 그림이 달라진다.
 * 목록과 주제 하나의 응답에서 날을 모두 같은 만큼 옮겨, 가장 최근에 공부한 날이 늘 어제가 되게 한다
 */
export async function moveStudyDays(context) {
  let by = null
  const move = (d) => new Date(Date.parse(d) + by).toISOString().slice(0, 10)
  const moveAll = (book, chapters) => { if (book.due) book.due.date = move(book.due.date); for (const c of chapters) c.days = c.days.map(move) }
  const measure = (books) => {
    const now = new Date(), last = books.flatMap((b) => b.parts.flatMap((p) => p.days)).sort().at(-1)
    by = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - DAY - Date.parse(last)
  }
  await context.route('**/api/library/study', async (route) => {
    const res = await route.fetch(), json = await res.json()
    if (!json.books?.length) return route.fulfill({ response: res })
    measure(json.books)
    for (const b of json.books) { moveAll(b, b.parts); if (b.reviewed) b.reviewed = move(b.reviewed) }
    await route.fulfill({ response: res, json })
  })
  const know = async (route, up) => { if (by === null) measure((await (await route.fetch({ url: route.request().url().replace(up, '') })).json()).books) }
  // 푼 날과 마지막으로 공부한 날 (명세 181 PR 4). 다시 나올 날은 서버가 오늘로 센 수라 그대로 둔다
  await context.route('**/api/library/study/*/problems', async (route) => {
    const res = await route.fetch()
    if (!res.ok() || route.request().method() !== 'GET') return route.fulfill({ response: res })
    const json = await res.json()
    await know(route, /\/[^/]*\/problems$/)
    for (const p of json.problems) if (p.on) p.on = move(p.on)
    for (const x of json.review) if (x.last) x.last = move(x.last)
    await route.fulfill({ response: res, json })
  })
  await context.route('**/api/library/study/*', async (route) => {
    const res = await route.fetch()
    if (!res.ok() || route.request().method() !== 'GET') return route.fulfill({ response: res })
    const json = await res.json()
    await know(route, /\/[^/]*$/)
    moveAll(json, json.chapters)
    await route.fulfill({ response: res, json })
  })
}
