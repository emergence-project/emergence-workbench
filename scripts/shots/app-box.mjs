import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 앱 개발 대화의 격리를 켜는 줄 (명세 134 C11): 켤 수 없는 앱은 단추 대신 이유를 보이고,
// 켜다 실패해 격리를 끄고 다시 켜졌으면 이유를 볼 곳과 기기를 다시 이어야 할 수 있음을 알린다. 서버의 답은 지어낸다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/app-box.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/app-box.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/app-box')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try { await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-failed.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await browser.close().catch(() => {}) }
}


/** 서버의 답을 지어내고 설정의 그 줄을 연다 */
async function open(page, state) {
  const box = { now: state, on: 0 }
  await page.route((url) => url.pathname === '/api/app-box', (route) => route.fulfill({ json: box.now }))
  await page.route((url) => url.pathname === '/api/app-box/on', (route) => { box.on++; box.now = { state: 'restarting', chats: 0 }; return route.fulfill({ json: box.now }) })
  await page.goto(new URL('#/settings/agents/conversation', base).href)
  const row = page.locator('[data-ui="앱 개발 격리"]')
  await row.waitFor()
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  return { box, row, button: row.locator('button[data-ui="격리 켜기"]') }
}

await caseOf('app-box-cannot-shows-why', async (page) => {
  const why = '이 앱은 저장소에서 돌지 않아 켤 수 없습니다. (지어낸 이유)'
  const { row, button } = await open(page, { state: 'cannot', chats: 0, why })
  await row.getByText(why).waitFor()
  assert.equal(await button.count(), 0, 'The button is shown for an app that cannot turn isolation on')
  await page.screenshot({ path: `${out}/cannot.png` })
})

await caseOf('app-box-failure-is-told', async (page) => {
  const { box, row, button } = await open(page, { state: 'off', chats: 0 })
  await button.click()
  await page.getByRole('dialog', { name: '앱 개발 대화의 격리 켜기' }).getByRole('button', { name: '격리 켜기' }).click()
  await row.getByText('앱을 다시 시작하는 중입니다').waitFor()
  assert.equal(box.on, 1)
  assert.equal(await button.count(), 0, 'The button stays while the app restarts')
  // 앱이 격리를 켠 채 뜨지 못해 끄고 다시 켜졌다
  box.now = { state: 'off', chats: 0 }
  const told = row.locator('.error-text')
  await told.waitFor()
  for (const part of ['켜지지 않아 격리를 껐습니다', '다시 이어야 할 수 있습니다', 'pnpm service:logs']) assert((await told.innerText()).includes(part), `The message does not say: ${part}`)
  await button.waitFor()
  await page.screenshot({ path: `${out}/undone.png` })
})

await api.dispose()
process.exit(failed ? 1 : 0)
