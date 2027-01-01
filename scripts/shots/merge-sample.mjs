// 병합 편집기의 충돌 예시 (merge-editor.mjs와 screens.mjs가 함께 쓴다): 처음 · 가운데 · 끝에 흩어진 변경.
// 처음 글을 만들고, 창에서 내 초안을 적은 뒤, 다른 곳의 저장(theirs)을 API로 넣는다
const names = ['Limits', 'Continuity', 'Derivatives', 'Chain rule', 'Mean value theorem', 'Curve sketching', 'Integrals', 'Substitution', 'Integration by parts', 'Improper integrals', 'Sequences', 'Power series']
const plan = (title, i) => ({ title, group: i < 6 ? 'Part 1' : 'Part 2', state: '아직', goals: [`State the main result of "${title}"`, 'Solve the sample problems without notes'], read: [{ text: `Lecture notes, week ${i + 1}`, at: `pp. ${i * 12 + 1}–${i * 12 + 12}`, done: false }], concepts: [], do: [{ text: `Exercise set ${i + 1}`, done: false }] })
export const chapters = names.map(plan)

const ok = async (r, what) => { if (!r.ok()) throw new Error(`${what}: ${r.status()} ${await r.text()}`); return r }
export const bookOf = async (api, id) => (await ok(await api.get(`/api/library/study/${id}`), 'Reading')).json()
export const put = async (api, id, patch) => ok(await api.put(`/api/library/study/${id}`, { data: { ...patch, baseHash: (await bookOf(api, id)).hash } }), 'Writing')
export async function makeTopic(api, title = 'Calculus midterm') {
  const { id } = await (await ok(await api.post('/api/library/study', { data: { title, summary: 'Limits to power series', chapters: names.map((x) => ({ title: x })) } }), 'Creating')).json()
  await put(api, id, { chapters: chapters.map((c, was) => ({ ...c, was })), about: { goal: ['Pass the midterm'], scope: ['Chapters 1 to 12'] } })
  return id
}
/** 다른 곳의 저장: 첫 장 · 셋째 장 · 여섯째 장 · 아홉째 장(삭제) · 끝 장 */
export const theirs = (api, id) => put(api, id, { chapters: chapters.map((c, was) => ({ ...c, was,
  ...(was === 0 && { state: '끝' }), ...(was === 2 && { goals: [...c.goals, 'Differentiate implicitly'] }), ...(was === 5 && { title: 'Curve sketching and asymptotes' }), ...(was === 11 && { state: '끝' }) })).filter((c) => c.was !== 8) })

/** 「목차 수정」 창에서 내 초안을 적는다: 첫 장 · 넷째 장 · 여섯째 장 · 끝 장. 저장은 하지 않는다 */
export async function draftOutline(page) {
  await page.locator('button[data-ui="목차 고치기"]').first().click()
  const rows = page.locator('[data-ui="장 고치기 줄"]')
  const state = (i, name) => rows.nth(i).getByRole('button', { name, exact: true }).click()
  await state(0, '읽는 중')
  await rows.nth(3).locator('.st-edit-title').fill('Chain rule and inverses')
  await rows.nth(5).locator('.st-edit-title').fill('Curve sketching by hand')
  await state(11, '읽는 중')
}
export const saveDialog = (page) => page.locator('[data-ui="목차 고치기 창"]').getByRole('button', { name: '저장', exact: true }).click()

/** 촬영 (shots.mjs의 study-merge): 예제 주제의 초안을 적어 두고, 다른 곳에서 고친 것처럼 주제의 응답만 바꾼다. 예제는 그대로다 */
export async function showMerge(page, base) {
  const topic = 'graph-theory'
  await page.goto('about:blank')
  await page.goto(`${base}#/library/study/${topic}`)
  await page.locator('button[data-ui="목차 고치기"]').filter({ visible: true }).first().click()
  const title = page.locator('.st-edit-title').nth(1), was = await title.inputValue()
  await title.fill(`${was} (II)`)
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('rw-unsent-') && localStorage.getItem(k)?.includes('(II)')))
  await page.goto('about:blank')
  await page.route((url) => url.pathname === `/api/library/study/${topic}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), book = await res.json()
    return route.fulfill({ response: res, json: { ...book, hash: `${book.hash}-theirs`, chapters: book.chapters.map((c, i) => ({ ...c, ...(i === 1 && { title: `${c.title} *` }), ...(i === 3 && { title: `${c.title} *` }) })) } })
  })
}
