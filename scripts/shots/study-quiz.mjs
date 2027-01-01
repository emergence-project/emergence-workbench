import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 공부의 문제와 복습 (명세 181 PR 4): 답하기 전에는 정답과 풀이가 없는지, 푼 결과와 복습 날짜가 다시 열어도 남는지, 노트는 펼친 뒤에만 고르는지, 글이 길거나 비었을 때 넘치지 않는지.
// 문제는 새 주제에 넣어 본다. 복습은 예제 주제(graph-theory)에서 노트 하나만 끝낸다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/study-quiz.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/study-quiz.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/study-quiz')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const LONG = 'A very long line that has to wrap or be cut because no column is wide enough to hold all of it at once'
const topic = async (title) => {
  const made = await api.post('/api/library/study', { data: { title, chapters: [{ title: 'Sample part 1' }, { title: LONG }] } })
  assert(made.ok(), await made.text())
  return (await made.json()).id
}
const problemsOf = async (id) => (await api.get(`/api/library/study/${id}/problems`)).json()
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, options, body) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const ui = (n) => page.locator(`[data-ui="${n}"]`)
  const open = (hash) => page.goto(new URL(`#/library/study${hash}`, base).href)
  try { await body({ page, ui, open }); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}

// 직접 더한 문제를 틀리면 정답 · 풀이가 그때 보이고, 결과와 날짜가 다시 열어도 남는다 (C13)
await caseOf('study-solve', {}, async ({ page, ui, open }) => {
  const id = await topic('Solve sample')
  await open(`/${id}/quiz`)
  await page.getByText('기출이나 과제를 더하거나, 에이전트에게 문제를 부탁합니다.').waitFor()
  await ui('문제 더하기').click()
  const dialog = ui('문제 고치는 창'), save = dialog.locator('[data-ui="문제 저장"]')
  await dialog.getByLabel('묶음 이름').fill('Sample set')
  await dialog.getByLabel('문제', { exact: true }).fill('Which one is right?')
  await dialog.getByLabel('1번 선택지').fill('Wrong one')
  await dialog.getByLabel('2번 선택지').fill('Right one')
  await save.click()
  await dialog.getByRole('alert').getByText('정답인 선택지를 골라 주세요.').waitFor()
  await dialog.getByLabel('2번이 정답').check()
  await dialog.getByLabel('풀이 (선택)').fill('Hidden reason')
  await save.click()
  await dialog.waitFor({ state: 'detached' })
  await ui('문제 풀기 시작').click()
  const card = ui('공부 문제')
  await card.getByText('Which one is right?').waitFor()
  const before = await card.innerHTML()
  assert(!before.includes('Hidden reason') && !before.includes('정답'), 'The answer shows before answering')
  await ui('문제 선택지').first().click()
  // 틀리면 대화가 먼저 되묻는다 (study-solve.mjs). 풀이는 사용자가 연다
  await ui('풀이 보기').click()
  await card.getByText('Hidden reason').waitFor()
  await page.getByText('내일 다시 나옵니다.').waitFor()
  await ui('다음 문제').click()
  await ui('풀이 결과').getByText('1개 가운데 0개를 맞혔습니다').waitFor()
  await page.goto('about:blank')
  await open(`/${id}/quiz`)
  await ui('틀린 문제 줄').getByText('Which one is right?').waitFor()
  await ui('문제 묶음 줄').getByText('맞음 0/1').waitFor()
  const p = (await problemsOf(id)).problems[0]
  assert.deepEqual([p.right, p.wrong, !!p.on], [false, 1, true])
})

// 저장하지 못한 답은 맞았다고 보이지 않는다
await caseOf('study-solve-offline', {}, async ({ page, ui, open }) => {
  const id = await topic('Failed answer sample')
  await api.post(`/api/library/study/${id}/problems`, { data: { set: { title: 'S' }, problems: [{ q: 'Q', choices: ['A', 'B'], answer: '1' }] } })
  await page.route(/\/try$/, (route) => route.fulfill({ status: 500, json: { error: 'browser test' } }))
  await open(`/${id}/quiz`)
  await ui('문제 풀기 시작').click()
  await ui('문제 선택지').first().click()
  await page.getByText('browser test').first().waitFor()
  assert.equal(await ui('다음 문제').count(), 0)
  assert.equal((await problemsOf(id)).problems[0].on, undefined)
})

// 노트는 이름만 먼저 보이고, 펼친 뒤에 고른다. 그만두어도 고른 것까지 남는다
await caseOf('study-review', {}, async ({ page, ui, open }) => {
  const due = (await problemsOf('graph-theory')).review.length
  assert(due > 1, 'The sample has nothing to review')
  await open('/graph-theory/3')
  await ui('위의 복습 시작').click()
  const note = ui('복습 노트')
  await note.waitFor()
  assert.equal(await ui('기억남').count(), 0, 'Rated before opening the note')
  await ui('노트 펼치기').click()
  await ui('기억남').click()
  await ui('문제 차례').getByText(`2/${due}`, { exact: true }).waitFor()
  await ui('문제 화면에서 돌아가기').click()
  await ui('풀던 문제').getByText('안 풂').first().waitFor()
  await page.reload()
  await ui('오늘 복습 줄').first().waitFor()
  assert.equal((await problemsOf('graph-theory')).review.length, due - 1)
})

/** 옆으로 넘친 칸의 이름. 글을 말줄임으로 자르는 칸과 옆으로 미는 수식은 넘친 것이 아니다 */
const spilled = (page) => page.evaluate(() => {
  const main = document.querySelector('[data-ui="공부"]:is(main)')
  if (!main) return ['no study screen']
  const right = main.getBoundingClientRect().right
  return [document.documentElement, ...main.querySelectorAll('*')].filter((el) => {
    if (el === document.documentElement) return el.scrollWidth > window.innerWidth
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.right > right + 1 && !el.closest('.st-name, .st-title, .st-ref-name, .st-due, small, b, .katex-display')
  }).map((el) => el.className || el.tagName).slice(0, 5)
})
const many = await topic(`Many problems. ${LONG}`)
const filled = await api.post(`/api/library/study/${many}/problems`, { data: { set: { title: LONG }, problems: Array.from({ length: 12 }, (_, i) => ({ q: `${i + 1}. ${LONG}`, choices: [LONG, 'B', `${LONG} ${LONG}`], answer: '3', why: LONG, chapter: 1 })) } })
assert(filled.ok(), await filled.text())
const none = await topic('No problems')
const SIZES = { wide: { width: 1440, height: 900 }, narrow: { width: 900, height: 735 }, phone: { width: 390, height: 844 } }
for (const [size, viewport] of Object.entries(SIZES)) for (const colorScheme of size === 'narrow' ? ['light'] : ['light', 'dark']) {
  await caseOf(`study-quiz-fits-${size}-${colorScheme}`, { viewport, colorScheme }, async ({ page, ui, open }) => {
    const see = async (at) => { assert.deepEqual(await spilled(page), [], `at ${at}`); await page.screenshot({ path: `${out}/${at}-${size}-${colorScheme}.png` }) }
    await open(`/${none}/quiz`)
    await page.getByText('오늘 복습할 것이 없습니다.').waitFor()
    await see('empty')
    await open(`/${many}/2`)
    await ui('장 문제').getByText('12문항').waitFor()
    await see('chapter')
    await open(`/${many}/quiz`)
    await ui('문제 풀기 시작').click()
    await ui('문제 선택지').first().click()
    await ui('풀이 보기').click()
    await ui('다음 문제').waitFor()
    await see('answered')
    // 하단 띠의 단추는 카드의 오른쪽 끝에 맞는다
    const gap = await page.evaluate(() => { const r = (n) => document.querySelector(`[data-ui="${n}"]`)?.getBoundingClientRect().right ?? 0; return r('공부 문제') - r('다음 문제') })
    assert(Math.abs(gap) < 32, `The next button is ${gap}px from the right edge`)
    if (size === 'phone') await ui('뒤로').click(); else await ui('문제 화면에서 돌아가기').click()
    if (size === 'phone') await open(`/${many}/quiz`)
    await ui('틀린 문제 줄').first().waitFor()
    await see('list')
  })
}
// 읽지 못하는 문제 파일은 까닭을 보이고, 장의 나머지는 그대로 쓴다
await caseOf('study-quiz-broken', {}, async ({ page, ui, open }) => {
  await page.route(/\/problems$/, (route) => route.fulfill({ status: 409, json: { error: 'Broken file' } }))
  await open(`/${many}/quiz`)
  await page.getByText('Broken file').first().waitFor()
  assert(await ui('문제 더하기').isDisabled())
  await open(`/${many}/1`)
  await ui('장 문제').waitFor()
})
await api.dispose()
await browser.close()
process.exit(failed ? 1 : 0)
