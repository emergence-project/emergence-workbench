import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { chromiumLaunch, isBoxed } from './boxed.mjs'

// 폰에서 연 앱의 연결과 화면 틀 (12/29):
// - 컴퓨터에 닿지 않을 때(연결 끊김 · 502) 브라우저의 오류 쪽 대신 다시 잇는 쪽이 보이고, 닿으면 보던 주소의 앱으로 저절로 돌아오는지
// - 끊겼다는 알림 없이 죽은 실시간 연결을 폰이 돌아올 때 새로 잇는지
// - 열어 둔 화면에서 끊기면 머리줄 아래에 알리고, 이어지면 거두는지. 자판이 화면을 덮는 폰(iOS 27.3 전)에서도 저장 단추가 보이는지
// - 눕힌 폰도 폰 화면이고, 노치 · 홈 막대 자리에 단추가 가리지 않고, 자판이 올라오면 저장 단추가 보이는지. 태블릿은 그대로인지
// 폰의 이름(phone.test)으로 들어온 요청을 받게 RW_ALLOWED_HOSTS=phone.test로 켠 예제 서버가 필요하다 (browser-check.mjs)
assert(process.argv[2], 'Usage: node scripts/shots/phone-link.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-link')
await fs.mkdir(out, { recursive: true })
if (isBoxed()) { console.log('SKIP phone-link: a sandboxed single-process browser has no service worker'); process.exit(0) }

// Tailscale 자리: 앱 서버로 그대로 이어 주다가, 끊거나(down) 앱이 꺼진 것처럼 502를 준다(bad)
let mode = 'up'
const app = net.createServer((phone) => {
  if (mode === 'down') { phone.destroy(); return }
  const server = net.connect(Number(base.port), '127.0.0.1')
  const join = (/** @type {net.Socket} */ a, /** @type {net.Socket} */ b) => { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); a.pipe(b) }
  join(phone, server); join(server, phone)
})
const open = new Set()
const bad = http.createServer((_req, res) => { res.writeHead(502); res.end('bad gateway') })
const front = net.createServer((s) => { open.add(s); s.on('close', () => open.delete(s)); (mode === 'bad' ? bad : app).emit('connection', s) })
await new Promise((r) => front.listen(0, '127.0.0.1', () => r(undefined)))
const port = /** @type {net.AddressInfo} */ (front.address()).port
const phoneUrl = `http://phone.test:${port}/`
const turn = (to) => { mode = to; for (const s of open) s.destroy() }

const browser = await chromium.launch(chromiumLaunch(['--no-proxy-server', '--host-resolver-rules=MAP phone.test 127.0.0.1', `--unsafely-treat-insecure-origin-as-secure=${phoneUrl.slice(0, -1)}`]))
let failed = false
async function caseOf(name, viewport, run, screen = viewport) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport, screen, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  try { await run(page, context); console.log(`PASS ${name}`) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) } finally {
    if (process.env.RW_TEST_PICTURES) await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {})
    mode = 'up'
    await context.close().catch(() => {})
  }
}
const UP = { width: 390, height: 844 }, FLAT = { width: 844, height: 390 }
const box = async (at) => { const b = await at.boundingBox(); assert(b, 'Not on the screen'); return b }

await caseOf('comes-back', UP, async (page) => {
  await page.goto(`${phoneUrl}#/projects`)
  await page.locator('[data-ui="폰 탭 바"]').waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  for (const how of ['down', 'bad']) {
    turn(how)
    await page.reload()
    await page.locator('[data-ui="연결 기다리는 쪽"]').waitFor()
    await page.screenshot({ path: `${out}/offline.png` })
    turn('up')
    await page.getByRole('button', { name: '다시 연결' }).click({ timeout: 3000 }).catch(() => undefined) // 그 사이 스스로 돌아왔으면 단추가 없다
    await page.locator('[data-ui="폰 탭 바"]').waitFor()
    assert.equal(new URL(page.url()).hash, '#/projects', `The screen was lost after ${how}`)
  }
})

await caseOf('dead-socket', UP, async (page) => {
  let sockets = 0
  // 붙기만 하고 답하지 않는다: 폰이 잠든 사이 죽은 연결
  await page.routeWebSocket(/\/api\/events$/, () => { sockets++ })
  await page.goto(phoneUrl)
  await page.locator('[data-ui="폰 탭 바"]').waitFor()
  await page.waitForLoadState('networkidle')
  assert.equal(sockets, 1)
  const fresh = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/researches')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await fresh
  assert.equal(sockets, 2, 'The dead connection was not replaced once')
})

await caseOf('link-down', UP, async (page) => {
  await page.goto(phoneUrl)
  await page.locator('[data-ui="폰 탭 바"]').waitFor()
  const banner = page.locator('[data-ui="연결 끊김 띠"]')
  assert.equal(await banner.count(), 0)
  turn('down')
  await banner.waitFor()
  await page.screenshot({ path: `${out}/link-down-banner.png` })
  turn('up')
  await banner.waitFor({ state: 'detached' })
})

// 화면을 줄이지 않고 덮는 자판: 보이는 창(visualViewport)만 줄인다
await caseOf('keyboard-covers', UP, async (page) => {
  await page.addInitScript(() => Object.defineProperty(window, 'visualViewport', { configurable: true, value: Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 }) }))
  await page.goto(phoneUrl)
  await page.locator('[data-ui="새로 만들기"]').click()
  await page.locator('[data-ui="새로 만들기 시트"] .ph-line').first().click()
  const save = page.locator('.ph-memo-save')
  await save.waitFor()
  const keyboard = (/** @type {number} */ h) => page.evaluate((h) => { const v = window.visualViewport; if (v) Object.assign(v, { height: innerHeight - h }).dispatchEvent(new Event('resize')) }, h)
  await keyboard(336)
  for (const at of [save, page.locator('.ph-memo-text')]) { const b = await box(at); assert(b.y >= 0 && b.y + b.height <= 508, 'A field is behind the keyboard') }
  await keyboard(0)
  assert((await box(save)).y > 508, 'The sheet did not come back down')
})

// 화면만 바뀐 새 버전 (12/29): 폰은 가려진 동안 멈춰 알림을 놓친다. 돌아오면 새 화면을 읽고, 적던 글이 있으면 머리줄의 단추로 남는다
await caseOf('new-screen', UP, async (page) => {
  let running = 'aaaaaaa1'
  await page.route(/\/api\/app\/status/, (route) => route.fulfill({ json: { enabled: true, status: { running, head: running, started: 'aaaaaaa1', branch: 'main', upstream: 'origin/main', behind: 0, blocked: null, incoming: [], resolved: [], prepared: false } } }))
  const open = async () => { const read = page.waitForResponse(/\/api\/app\/status/); await page.goto(`${phoneUrl}#/projects`); await read; await page.locator('[data-ui="폰 탭 바"]').waitFor(); await page.evaluate(() => { Reflect.set(window, '__old', true) }) }
  const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const button = page.locator('[data-ui="새 화면 읽기"]')
  await open()
  assert.equal(await button.count(), 0, 'The reload button shows without a new screen')
  running = 'bbbbbbb2'
  await back()
  await page.waitForFunction(() => !Reflect.get(window, '__old'))
  await page.locator('[data-ui="폰 탭 바"]').waitFor()
  await page.reload()
  await open()
  await page.locator('[data-ui="새로 만들기"]').click()
  await page.locator('[data-ui="새로 만들기 시트"] .ph-line').first().click()
  await page.locator('.ph-memo-text').fill('적던 메모')
  running = 'ccccccc3'
  await back()
  await button.waitFor({ state: 'attached' })
  assert.equal(await page.evaluate(() => Reflect.get(window, '__old')), true, 'The app reloaded over typed text')
  assert.equal(await page.locator('.ph-memo-text').inputValue(), '적던 메모')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: `${out}/new-screen-button.png` })
  await button.click()
  await page.waitForFunction(() => !Reflect.get(window, '__old'))
})

await caseOf('lying-down', FLAT, async (page, context) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } })
  await page.goto(phoneUrl)
  const tabs = page.locator('[data-ui="폰 탭"]')
  await tabs.first().waitFor()
  assert.equal(await page.locator('.rail').first().isVisible(), false, 'The desktop rail shows on a phone lying down')
  const first = await box(tabs.first()), lastTab = await box(tabs.last())
  assert(first.x >= 59 && lastTab.x + lastTab.width <= 844 - 59, 'A tab is under the notch')
  assert(first.y + first.height <= 390 - 21, 'The tabs are under the home bar')
  await page.locator('[data-ui="새로 만들기"]').click()
  await page.locator('[data-ui="새로 만들기 시트"] .ph-line').first().waitFor()
  assert((await box(page.locator('[data-ui="새로 만들기 시트"] .ph-line').first())).x >= 59, 'The sheet is under the notch')
})

// 자판은 헤드리스에 없다: 자판만큼 낮아진 화면(안드로이드 크롬 · 사파리 27.3의 resizes-content)으로 본다
await caseOf('keyboard', UP, async (page) => {
  await page.goto(`${phoneUrl}#/projects`)
  await page.locator('[data-ui="폰 탭 바"]').waitFor()
  assert.match(await page.locator('meta[name="viewport"]').getAttribute('content') ?? '', /interactive-widget=resizes-content/)
  await page.locator('[data-ui="새로 만들기"]').click()
  await page.locator('[data-ui="새로 만들기 시트"] .ph-line').first().click()
  const text = page.locator('.ph-memo-text')
  await text.waitFor()
  await page.setViewportSize({ width: 390, height: 508 })
  const save = await box(page.locator('.ph-memo-save'))
  assert(save.y >= 0 && save.y + save.height <= 508, 'The save button is behind the keyboard')
  assert(await text.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)) >= 16, 'Safari zooms in on this input')
  assert.equal(await page.locator('[data-ui="폰 탭 바"]').isVisible(), false, 'The tabs take the room above the keyboard')
})

await caseOf('tablet', { width: 1133, height: 744 }, async (page) => {
  await page.goto(phoneUrl)
  await page.locator('.rail').first().waitFor()
  assert.doesNotMatch(await page.locator('meta[name="viewport"]').getAttribute('content') ?? '', /interactive-widget/)
})

await browser.close()
front.close()
for (const s of open) s.destroy()
process.exit(failed ? 1 : 0)
