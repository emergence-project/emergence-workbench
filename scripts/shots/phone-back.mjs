import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰의 뒤로 가기는 화면 위에 뜬 것만 닫는다 (2027-01-02, apps/web/src/phoneBack.ts):
// 검색 · 덮는 목록 · 메뉴 · 창을 연 채 뒤로 가면 그것만 닫히고 주소는 그대로다. 그다음 뒤로는 헛돌지 않고 앞 화면으로 간다.
// 다른 길(×, 고르기)로 닫으면 이력에 자리가 남지 않는다
assert(process.argv[2], 'Usage: node scripts/shots/phone-back.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-back')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const listed = await (await api.get('/api/researches')).json()
assert.equal(listed.sandbox, true, 'Requires a sandbox server')
const rid = listed.researches[0].id
const home = '#/agent', note = `#/r/${rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md`

const browser = await caseBrowser(chromium)
let failed = false
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' })
const page = await context.newPage()
page.setDefaultTimeout(15_000)
await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })

const back = () => page.evaluate(() => history.back())
const held = () => page.waitForFunction(() => history.state?.sheet === true)
const plain = (h) => page.waitForFunction((x) => location.hash === x && !history.state?.sheet, h)
/** 앞 화면(home) 다음에 이 화면을 연 이력에서 시작한다 */
const start = async (hash) => {
  await page.goto('about:blank')
  await page.goto(new URL(home, base).href)
  await page.locator('[data-ui="폰 대화 목록"]').waitFor()
  await page.evaluate((h) => { location.hash = h }, hash)
}
const test = async (what, run) => {
  try { await run(); console.log(`PASS ${what}`) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${what}.png` }).catch(() => {}); console.error(`FAIL ${what}: ${e.message}`) }
}
const more = page.locator('[data-ui="폰 더 보기"]')
const sheetRow = (name) => page.locator('[data-ui="더 보기 시트"]').getByRole('button', { name }).first()

/** 뜬 것을 연 채 뒤로 → 그것만 닫힘, 다시 뒤로 → 앞 화면 */
const closesOnly = async (hash, layer) => {
  await layer.waitFor()
  await held()
  await back()
  await layer.waitFor({ state: 'hidden' })
  await plain(hash)
  await back()
  await plain(home)
}

await test('search', async () => {
  await start('#/')
  await page.locator('[data-ui="검색 버튼"]').filter({ visible: true }).first().tap()
  await closesOnly('#/', page.locator('[data-ui="검색 창"]'))
})
await test('side-list', async () => {
  await start(note)
  await more.tap()
  await sheetRow('목록').tap()
  await closesOnly(note, page.locator('.side-scroll').filter({ visible: true }).first())
})
await test('note-info', async () => {
  await start(note)
  await more.tap()
  await sheetRow('자세한 내용').tap()
  await closesOnly(note, page.locator('[data-ui="오른쪽 사이드바"]').filter({ visible: true }).first())
})
await test('register-window', async () => {
  await start('#/register')
  const box = page.getByRole('dialog').first()
  await box.waitFor()
  await held()
  await back()
  await box.waitFor({ state: 'detached' })
})
await test('search-pick-leaves-nothing', async () => {
  await start('#/')
  await page.locator('[data-ui="검색 버튼"]').filter({ visible: true }).first().tap()
  await held()
  await page.keyboard.press('Escape')
  await page.locator('[data-ui="검색 창"]').waitFor({ state: 'detached' })
  await plain('#/')
  await back()
  await plain(home)
})
await test('reload-is-not-cancelled', async () => {
  // 쪽을 새로 읽기 시작한 뒤 창이 닫혀도 뒤로 가지 않는다: 가면 새로 읽기가 취소된다 (phone-unlock의 disconnect)
  await start('#/register')
  await page.getByRole('dialog').first().waitFor()
  await held()
  const backs = await page.evaluate(async () => {
    let n = 0
    history.back = () => { n++ }
    window.dispatchEvent(new Event('beforeunload'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await new Promise((r) => { setTimeout(r, 300) })
    return n
  })
  assert.equal(await page.getByRole('dialog').count(), 0, 'The window did not close')
  assert.equal(backs, 0, 'It went back while the page was reloading')
})
await context.close().catch(() => {})
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
