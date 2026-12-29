const DAY = 864e5
/**
 * 공부 현황은 「어제 · 3주째 멈춤 · 최근 7일」을 보인다. 예제 책에 적힌 날은 그대로라 찍는 날마다 그림이 달라진다.
 * 목록 응답의 날을 모두 같은 만큼 옮겨, 가장 최근에 공부한 날이 늘 어제가 되게 한다
 */
export async function moveStudyDays(context) {
  await context.route('**/api/library/study', async (route) => {
    const res = await route.fetch(), json = await res.json()
    const all = json.books.flatMap((b) => b.parts.flatMap((p) => p.days)).sort()
    const now = new Date(), by = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - DAY - Date.parse(all.at(-1))
    for (const b of json.books) for (const p of b.parts) p.days = p.days.map((d) => new Date(Date.parse(d) + by).toISOString().slice(0, 10))
    await route.fulfill({ response: res, json })
  })
}
