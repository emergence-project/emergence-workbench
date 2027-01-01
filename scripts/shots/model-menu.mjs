import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 모델 메뉴의 이전 버전과 계정 팝업 (피드백 12/22 17:57): 갈래마다 최신 하나만 보이는지, 접어도 쓰는 이전 버전은 남는지,
// 계정 팝업이 단추 위에 뜨고 메뉴 크기를 바꾸지 않는지, 고르기 · Esc · 바깥 누르기가 팝업만 닫는지.
// 쓰기 요청은 모두 막는다. pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/model-menu.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/model-menu.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/model-menu')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const NEWEST = ['Opus 5.6', 'Fable 5.2', 'Sonnet 5.6', 'Haiku 5.5']

async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}

let failed = false
async function caseOf(name, viewport) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    await page.route(`${base.origin}/api/**`, (route) => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
      ? route.fallback() : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }))
    // 계정 넷 (사용자가 스크롤해야 했던 수)
    await page.route(`${base.origin}/api/claude-accounts`, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const res = await route.fetch()
      const got = await res.json()
      const accounts = ['가 계정', '나 계정', '다 계정', '라 계정'].map((n, i) => ({ ...got.accounts[0], ...got.accounts[i], id: got.accounts[i]?.id ?? `extra-${i}`, name: n, login: true }))
      return route.fulfill({ response: res, json: { ...got, accounts } })
    })
    await page.goto(new URL(`#/r/${encodeURIComponent(rid)}`, base).href)
    const box = page.locator('[data-ui="에이전트 입력란"] textarea').first()
    await page.locator('[data-ui="오른쪽 레일"]').waitFor()
    if (!await box.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
    await box.waitFor()
    const menu = page.locator('[data-ui="모델 고르기 항목"]')
    const models = menu.getByRole('group', { name: '모델', exact: true }).getByRole('menuitemradio')
    await page.locator('[data-ui="모델 고르기"]').first().click()
    const older = menu.locator('[data-ui="이전 모델 버전"]')
    await older.waitFor()
    assert.deepEqual(await models.allInnerTexts(), NEWEST, 'The model column shows more than the newest of each line')
    await older.click()
    assert.equal(await models.count(), 6, 'Older versions did not unfold')
    await menu.getByRole('menuitemradio', { name: 'Opus 5', exact: true }).click()
    await older.click()
    assert.deepEqual(await models.allInnerTexts(), [...NEWEST, 'Opus 5'], 'The older version in use is hidden while folded')

    const button = menu.locator('[data-ui="계정 직접 고르기"]')
    const popup = page.locator('[data-ui="계정 직접 고르기 항목"]')
    const onlyMenu = async (how) => {
      await eventually(async () => await popup.count() === 0, `${how} did not close the account popup`)
      assert.equal(await menu.count(), 1, `${how} closed the menu too`)
    }
    const before = await menu.boundingBox()
    await button.click()
    await popup.waitFor()
    await page.screenshot({ path: `${out}/${name}.png` })
    assert.deepEqual(await menu.boundingBox(), before, 'The menu moved or changed size when the account popup opened')
    const at = await popup.boundingBox(), under = await button.boundingBox()
    assert.ok(at && under && at.y + at.height <= under.y + 1, 'The account popup is not above its button')
    assert.ok(await popup.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'The account popup scrolls')
    assert.equal(await popup.getByRole('menuitemradio').count(), 5, 'Not every account shows')
    await page.keyboard.press('Escape')
    await onlyMenu('Esc')
    await button.click()
    await menu.getByText('노력', { exact: true }).click()
    await onlyMenu('A click inside the menu')
    await button.click()
    await page.mouse.click(5, 5)
    await onlyMenu('A click outside both')
    await button.click()
    await popup.getByRole('menuitemradio', { name: /^나 계정/ }).click()
    await onlyMenu('Picking an account')
    assert.match(await button.innerText(), /나 계정/, 'The button does not show the picked account')
    await page.keyboard.press('Escape')
    await eventually(async () => await menu.count() === 0, 'Esc did not close the menu after the popup')
    console.log(`PASS ${name}`)
  } catch (e) {
    failed = true
    await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {})
    console.error(`FAIL ${name}: ${e instanceof Error ? e.message : e}`)
  } finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close()
  }
}
await caseOf('model-menu-folds-older-and-account-popup-closes-alone', { width: 1900, height: 933 })
await api.dispose()
process.exit(failed ? 1 : 0)
