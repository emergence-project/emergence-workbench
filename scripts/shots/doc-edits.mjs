import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { appDocsReply } from './app-docs.mjs'
import { chromiumLaunch } from './boxed.mjs'

// 앱 문서에서 고치고 적는 칸 (명세 133 C24 · C27 · C43): 편집기의 보기 셋이 모두 듣고, 나갔다 와도 쓰던 글이 남고, 저장하면 「고치다 만 글」이 사라진다.
// 말을 쓰는 칸마다 그 말이 공개되는지 아닌지가 적혀 있다. 글은 지어낸 예제이고(app-docs.mjs), 저장은 요청만 본다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/doc-edits.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/doc-edits.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/doc-edits')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
let failed = false

const ui = (name) => `[data-ui="${name}"]`, doc = (p) => `#/docs/doc/${encodeURIComponent(p)}`
const GOAL = '.agents/goals/2026-12-01-fast-lists.md', DRAFT = '고치다 만 글이 이 컴퓨터에 있습니다'

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = [], sent = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route((url) => /^\/api\/app-docs(\/|$)/.test(url.pathname), (route) => {
    if (route.request().method() === 'GET') return route.fulfill(appDocsReply(new URL(route.request().url())))
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: { write: null, changed: null } })
  })
  try { await run(page, sent); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-failed.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await browser.close().catch(() => {}) }
}
const open = (page, hash) => page.goto(new URL(hash, base).href)

await caseOf('doc-edit-three-views', async (page, sent) => {
  await open(page, doc(GOAL))
  await page.locator(ui('고치기')).click()
  const views = page.locator(ui('편집 보기')).getByRole('radio'), editor = page.locator('.cm-content').first()
  await editor.waitFor()
  assert.deepEqual(await views.evaluateAll((els) => els.map((el) => el.getAttribute('aria-checked'))), ['false', 'false', 'true'], 'The editor does not open in the live view')
  // 보기마다 그 보기가 골라지고, 무엇이 보이는지가 다르다: 원문의 별표, 옆의 미리보기
  const seen = []
  for (let i = 0; i < 3; i++) {
    await views.nth(i).click()
    assert.equal(await views.nth(i).getAttribute('aria-checked'), 'true')
    await editor.waitFor()
    await page.waitForTimeout(300)
    seen.push({ name: await views.nth(i).innerText(), stars: (await editor.innerText()).includes('**목표.**'), preview: await page.locator('.ob-md:visible').count() > 0 })
    await page.screenshot({ path: `${out}/view-${i + 1}.png` })
  }
  assert.deepEqual(seen.map(({ stars, preview }) => [stars, preview]), [[true, false], [true, true], [false, false]])
  // 보기를 바꾸며 쓴 글이 이어진다
  await editor.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.type('더한 줄')
  await views.nth(0).click()
  await page.locator('.cm-content').first().getByText('더한 줄').waitFor()
  assert.deepEqual(sent, [], 'Switching the view sent a request')
})

await caseOf('doc-edit-kept-until-saved', async (page, sent) => {
  await open(page, doc(GOAL))
  await page.locator(ui('고치기')).click()
  const editor = page.locator('.cm-content').first()
  await editor.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.type('쓰다 만 줄')
  await page.locator(ui('남겨 둠')).waitFor()
  // 저장하지 않고 나갔다가 새로 연다
  await open(page, '#/docs'); await page.reload()
  await page.getByText('고치다 만 글', { exact: false }).first().waitFor()
  await open(page, doc(GOAL))
  await page.locator(ui('고치다 만 글')).getByText(DRAFT).waitFor()
  assert.deepEqual(sent, [], 'Leaving the editor sent a request')
  await page.locator(ui('고치기')).click()
  await editor.getByText('쓰다 만 줄').waitFor()
  await page.locator(ui('글 저장')).click()
  await page.locator(ui('고치기')).waitFor()
  assert.equal(sent.length, 1)
  const [saved] = sent
  assert.equal(saved?.op, 'save'); assert(saved?.body.includes('쓰다 만 줄'))
  // 저장하면 글 위와 문서 홈에서 모두 사라진다
  assert.equal(await page.locator(ui('고치다 만 글')).count(), 0)
  await open(page, '#/docs'); await page.locator('.h-title').first().waitFor()
  assert.equal(await page.getByText('고치다 만 글', { exact: false }).count(), 0)
})

await caseOf('doc-fields-say-public', async (page, sent) => {
  // 「아님」의 이유와 다르게 정한 말은 개인 저장소에만 남는다: 그 칸은 공개되지 않는다고 말한다
  const PUBLIC = '공개 저장소에 올라갑니다', PRIVATE = '이 글은 공개되지 않습니다'
  const fields = [
    { name: '아님 이유', at: doc('.agents/specs/11-empty-states.md'), press: ['아님'], notice: PRIVATE },
    { name: '다르게 정할 말', at: doc('.agents/specs/12-split-list.md'), press: ['에이전트의 판단', '다르게 정하기'], notice: PRIVATE },
    { name: '새 할 일 글', at: '#/docs/todo', press: ['할 일 더하기'], notice: PUBLIC },
  ]
  for (const { name, at, press, notice } of fields) {
    await open(page, at)
    for (const x of press) await page.locator(x === '에이전트의 판단' ? `${ui(x)} summary` : ui(x)).first().click()
    const field = page.locator(ui(name))
    await field.waitFor()
    const says = page.locator(ui('공개되는 글')).filter({ hasText: notice })
    await says.waitFor()
    if (notice === PRIVATE) assert(!(await says.innerText()).includes(PUBLIC), `The notice says both public and private: ${name}`)
    // 그 칸의 바로 아래에 보인다
    const a = await field.boundingBox(), b = await says.boundingBox()
    assert(a && b && b.y >= a.y && b.y - (a.y + a.height) < 80, `The notice is not next to the field: ${name}`)
    await page.screenshot({ path: `${out}/public-${press.at(-1)?.replace(/ /g, '-')}.png` })
  }
  assert.deepEqual(sent, [])
})

await api.dispose()
process.exit(failed ? 1 : 0)
