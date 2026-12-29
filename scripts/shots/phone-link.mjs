import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰의 연결과 자판 (12/29): 소리 없이 죽은 실시간 연결이 돌아오면 다시 붙고 화면을 다시 읽는지, 끊긴 동안 머리줄 아래에 알리는지,
// 자판이 떠 있는 동안 시트의 입력란과 단추가 그 위에 남는지.
// 떠 있는 예제 서버에 대고: node scripts/shots/phone-link.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/phone-link.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/phone-link')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const browser = await caseBrowser(chromium)
let failed = false
const BANNER = '[data-ui="연결 끊김 띠"]'

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  try {
    await run(page)
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

// 서버로 잇지 않는 가짜 연결: 열리지만 아무 소식도 끊김도 오지 않는 죽은 연결과 같다
await caseOf('phone-dead-link', async (page) => {
  let links = 0, reads = 0, refuse = false
  await page.routeWebSocket(/\/api\/events/, (ws) => { links++; if (refuse) void ws.close() })
  page.on('request', (r) => { if (r.url().endsWith('/api/researches')) reads++ })
  await page.clock.install()
  await page.goto(base.href)
  await page.locator('[data-ui="폰 탭 바"]').waitFor()
  await page.waitForLoadState('networkidle')
  const before = links, read = reads
  const show = (v) => page.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }, v)
  await show('hidden'); await page.clock.fastForward(30_000); await show('visible')
  await page.waitForTimeout(500)
  assert.equal(links, before + 1, 'Coming back did not open a new connection')
  assert(reads > read, 'Coming back did not read the screen again')
  refuse = true
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await page.clock.runFor(6000)
  await page.locator(BANNER).waitFor()
  if (process.env.RW_TEST_PICTURES) await page.screenshot({ path: `${out}/phone-link-down.png` })
  refuse = false
  await page.clock.runFor(4000)
  await page.locator(BANNER).waitFor({ state: 'detached' })
})

await caseOf('phone-keyboard', async (page) => {
  // 데스크톱 크로뮴에는 화면 자판이 없어 보이는 창(visualViewport)만 줄인다
  await page.addInitScript(() => {
    const v = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: v, configurable: true })
  })
  const keyboard = (h) => page.evaluate((h) => { const v = window.visualViewport; if (v) Object.assign(v, { height: innerHeight - h }).dispatchEvent(new Event('resize')) }, h)
  await page.goto(base.href)
  await page.locator('[data-ui="새로 만들기"]').click()
  await page.locator('[data-ui="새로 만들기 시트"] .ph-line').first().click()
  const save = page.locator('.ph-memo-save'), text = page.locator('.ph-memo-text')
  await save.waitFor()
  await keyboard(336)
  const top = 844 - 336
  for (const [what, at] of [['save button', save], ['text', text]]) {
    const b = await at.boundingBox()
    assert(b && b.y >= 0 && b.y + b.height <= top, `The ${what} is behind the keyboard: ${JSON.stringify(b)}`)
  }
  if (process.env.RW_TEST_PICTURES) await page.screenshot({ path: `${out}/phone-keyboard-up.png` })
  await keyboard(0)
  const b = await save.boundingBox()
  assert(b && b.y > top, 'The sheet did not come back down')
})

await browser.close()
await api.dispose()
if (failed) process.exit(1)
