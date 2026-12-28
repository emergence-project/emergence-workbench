import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 개념노트의 그림 파일이 아직 없을 때 (피드백 12/27 19:04 「맥북이라 그림이 안 보인다」):
// 깨진 아이콘 대신 까닭과 파일 이름이 보이고, 파일이 오면 노트를 다시 열지 않아도 그림이 보이는지.
// 노트의 글과 그림 응답만 끼우고 예제의 파일은 바꾸지 않는다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/late-figure.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/late-figure.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/late-figure')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
await api.dispose()
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, status, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const state = { status }
  await page.route(/\/api\/concepts\/asset\?/, (route) => (state.status === 200
    ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><rect width="300" height="120" fill="#91a7b9"/></svg>' })
    : route.fulfill({ status: state.status, json: { error: 'no' } })))
  await page.route(/\/api\/concepts\/planar-graph$/, async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    return route.fulfill({ response, json: { ...json, body: `![[late.svg|300]]\n\n${json.body}` } })
  })
  try {
    await page.goto(new URL('#/library/t/planar-graph', base).href)
    await run(page, state)
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

const gap = (page) => page.locator('.ob-md .md-fig-gap')
const picture = (page) => page.locator('.ob-md img[alt="late.svg"]')

await caseOf('missing-figure-says-why-then-appears', 404, async (page, state) => {
  await page.locator('.ob-md .md-fig-gap[data-text^="그림 파일이 아직 없음 · late.svg"]').waitFor()
  assert.equal(await picture(page).isVisible(), false, 'The broken picture icon is still shown')
  assert.equal(await gap(page).evaluate((el) => el.textContent), '', 'The reason must not count as note text')
  // 파일이 오면: 창으로 돌아올 때나 파일 알림이 올 때 앱이 그림을 다시 읽는다
  state.status = 200
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await picture(page).waitFor({ state: 'visible' })
  assert.equal(await gap(page).count(), 0)
  assert.equal(await picture(page).evaluate((el) => el.naturalWidth), 300)
})

await caseOf('other-failure-is-not-called-missing', 500, async (page) => {
  await page.locator('.ob-md .md-fig-gap[data-text="그림을 불러오지 못함 · late.svg"]').waitFor()
  await page.waitForTimeout(300)
  assert.equal(await gap(page).getAttribute('data-text'), '그림을 불러오지 못함 · late.svg')
})

await browser.close()
process.exit(failed ? 1 : 0)
