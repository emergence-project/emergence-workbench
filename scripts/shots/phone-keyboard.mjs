import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 화면을 줄이지 않고 덮는 자판 (iOS 27.3 전의 사파리, phoneKeyboard.ts). 헤드리스에는 자판이 없어, 보이는 창(visualViewport)만 줄인 것으로 꾸민다:
// - 메모 시트의 저장 단추와 글칸이 자판 위에 있고, 자판이 내려가면 제자리로 돌아오는지
// - 대화가 딸린 그림 창(크게 본 시안)에서 닫기와 입력란이 함께 보이는지. 브라우저가 화면을 밀어 올렸을 때와, 자판을 연 채 확대했을 때도
assert(process.argv[2], 'Usage: node scripts/shots/phone-keyboard.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-keyboard')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')

const H = 844, KEYS = 336
const browser = await caseBrowser(chromium)
let failed = false
async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 390, height: H }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.addInitScript((height) => {
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 }) })
    try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ }
  }, H)
  try { await run(page); console.log(`PASS ${name}`) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) } finally { await context.close().catch(() => {}) }
}
/** 자판의 높이 · 브라우저가 화면을 밀어 올린 높이 · 확대 배율 */
const keyboard = (page, keys, offsetTop = 0, scale = 1) => page.evaluate(({ height, offsetTop, scale }) => {
  const v = window.visualViewport
  if (v) Object.assign(v, { height, offsetTop, scale }).dispatchEvent(new Event('resize'))
}, { height: (H - keys) / scale, offsetTop, scale })
/** 자판 위에 통째로 보이고, 다른 것에 덮이지 않는다 */
async function seen(at, top, what) {
  const b = await at.boundingBox()
  assert(b, `${what}: not on the screen`)
  assert(b.y >= top - 0.5 && b.y + b.height <= top + H - KEYS + 0.5, `${what}: ${Math.round(b.y)}–${Math.round(b.y + b.height)} is outside ${top}–${top + H - KEYS}`)
  assert(await at.evaluate((el) => { const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit && (el.contains(hit) || hit.contains(el)) }), `${what}: covered`)
}

await caseOf('memo-sheet', async (page) => {
  await page.goto(base.href)
  await page.locator('[data-ui="새로 만들기"]').click()
  await page.locator('[data-ui="새로 만들기 시트"] .ph-line').first().click()
  const save = page.locator('.ph-memo-save')
  await save.waitFor()
  for (const offset of [0, 100]) {
    await keyboard(page, KEYS, offset)
    await seen(save, offset, 'Save')
    await seen(page.locator('.ph-memo-text'), offset, 'The memo')
  }
  await keyboard(page, 0)
  const b = await save.boundingBox()
  assert(b && b.y > H - KEYS, 'The sheet did not come back down')
})

await caseOf('picture-with-chat', async (page) => {
  const id = (await (await api.post('/api/agent-chats', { data: { rid: '_app', text: '노트 머리줄의 내보내기 메뉴가 화면 오른쪽에서 잘린다', mode: 'edit' } })).json()).chat.id
  for (let i = 0; i < 200 && (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 50))
  await page.goto(new URL(`#/agent/${id}`, base).href)
  await page.locator('[data-ui="시안"] .ac-mockup-pic').first().click()
  const view = page.locator('[data-ui="그림 크게 보기"]'), close = view.getByRole('button', { name: '닫기', exact: true }), input = view.locator('[data-ui="에이전트 입력란"]')
  await input.waitFor()
  const before = await view.boundingBox()
  for (const [name, offset, scale, top] of /** @type {[string, number, number, number][]} */ ([['open', 0, 1, 0], ['pushed-up', 200, 1, 200], ['zoomed', 150, 2, 0]])) {
    await keyboard(page, KEYS, offset, scale)
    await seen(close, top, `Close (${name})`)
    await seen(input, top, `The message box (${name})`)
    await page.screenshot({ path: `${out}/picture-${name}.png` })
  }
  await keyboard(page, 0)
  assert.deepEqual(await view.boundingBox(), before, 'The window did not go back to its place')
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
