import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 논문 카드의 분야 묶음 (명세 153): 「묶지 않음」이 다시 열어도 남는지(C13), 「＋ 분류」로 붙인 논문이 그 분야로 옮겨 가고 저장되는지(C15),
// 폰 폭에서 끝까지 펴도 카드와 칩이 옆으로 넘치지 않는지(C9).
// 분류가 있는 예제(RW_SUBJECTS_FIXTURE=1)가 필요하다: pnpm test:browser (browser-check.mjs)가 그 예제로 서버를 따로 켜서 돌린다.
// 떠 있는 분류 예제 서버에 대고: node scripts/shots/paper-cards.mjs <url> [그림 폴더]. 예제의 분류를 실제로 고친다
assert(process.argv[2], 'Usage: node scripts/shots/paper-cards.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/paper-cards')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const browser = await caseBrowser(chromium)
let failed = false

const LIST = new URL('#/papers/list', base).href
const CARD = '[data-ui="논문 카드"]', GROUP = '[data-ui="논문 분야 묶음"]'
const groupOf = (page, id) => page.locator(`${GROUP}[data-ui-item="${id}"]`)
const cardOf = (at, key) => at.locator(`${CARD}[data-ui-item="${key}"]`)
/** 묶음의 머리에 적힌 수 */
const countOf = async (group) => Number(await group.locator('.count').first().innerText())
const picture = (page, name) => (process.env.RW_TEST_PICTURES ? page.screenshot({ path: `${out}/${name}.png` }) : undefined)

async function caseOf(name, viewport, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  try {
    await page.goto(LIST)
    await page.locator('[data-ui="보기 전환"] button', { hasText: '카드' }).click()
    await page.locator(GROUP).first().waitFor()
    await run(page)
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

const WIDE = { width: 1200, height: 800 }

// C13: 고르면 한 목록이 되고, 앱을 다시 읽어도 그대로다. 「분야」로 되돌린 것도 남는다
await caseOf('ungrouped-stays', WIDE, async (page) => {
  const pick = page.locator('[data-ui="논문 묶기"]')
  const papers = (await (await api.get('/api/papers')).json()).papers.length
  assert.equal(await pick.inputValue(), 'field', 'Cards do not start grouped by field')
  await pick.selectOption('none')
  const flat = async (when) => {
    await page.locator(CARD).first().waitFor()
    assert.equal(await pick.inputValue(), 'none', `The choice was lost ${when}`)
    assert.equal(await page.locator(GROUP).count(), 0, `Groups are shown ${when}`)
    assert.equal(await page.locator(CARD).count(), papers, `Not every paper is in the one list ${when}`)
  }
  await flat('after choosing')
  await page.reload()
  await flat('after a reload')
  await picture(page, 'ungrouped-stays')
  await pick.selectOption('field')
  await page.reload()
  await page.locator(GROUP).first().waitFor()
  assert.equal(await pick.inputValue(), 'field', 'Going back to fields was lost after a reload')
})

// C15: 분류 없는 논문에 하위 분야를 붙이면 「분류 없음」에서 빠져 그 위 분야의 묶음에 보이고, 다시 읽어도 남는다
await caseOf('classify-moves-card', WIDE, async (page) => {
  const loose = groupOf(page, '분류 없음'), math = groupOf(page, 'math')
  const looseNow = await countOf(loose) - 1, mathNow = await countOf(math) + 1
  const card = loose.locator(CARD).first()
  const key = await card.getAttribute('data-ui-item')
  assert(key)
  assert.equal(await cardOf(math, key).count(), 0)
  await picture(page, 'classify-before')
  await card.locator('[data-ui="분류 더하기"]').click()
  const menu = page.locator('[data-ui="분류 고르기 메뉴"]:popover-open')
  await menu.locator('input').fill('Combinatorics')
  await menu.locator('button[title="math/combinatorics"]').click()
  const moved = async (when) => {
    await cardOf(math, key).waitFor()
    assert.equal(await cardOf(loose, key).count(), 0, `The paper is still under no subject ${when}`)
    assert.deepEqual([await countOf(loose), await countOf(math)], [looseNow, mathNow], `Group counts are wrong ${when}`)
    assert.equal(await cardOf(math, key).locator('[data-ui="논문 카드 분류"][title="math/combinatorics"]').count(), 1, `The card has no subject chip ${when}`)
    const chips = await page.locator('[data-ui="분야 칩"] button').allInnerTexts()
    assert(chips.includes(`Mathematics ${mathNow}`) && chips.includes(`분류 없음 ${looseNow}`), `Field chips disagree ${when}: ${chips.join(', ')}`)
  }
  await moved('after choosing')
  assert.equal(await cardOf(math, key).getAttribute('aria-pressed'), 'false', 'Classifying also picked the card')
  await picture(page, 'classify-after')
  await page.reload()
  await moved('after a reload')
  const saved = (await (await api.get('/api/papers')).json()).papers.find((p) => p.key === key)
  assert.deepEqual(saved.subjects, ['math/combinatorics'], 'The subject was not saved')
})

// C9: 폰 폭에서 모든 카드(「＋ 분류」가 있는 것까지)와 칩이 화면 안에 있고, 목록이 옆으로 내려가지 않는다
await caseOf('phone-fits', { width: 390, height: 844 }, async (page) => {
  assert(await page.locator('[data-ui="분야 칩"] button').count() > 0 && await page.locator('[data-ui="논문 카드 분류"]').count() > 0 && await page.locator(`${CARD} [data-ui="분류 더하기"]`).count() > 0, 'The sample does not show every kind of chip')
  const over = await page.evaluate(() => {
    const scroll = document.querySelector('.pl-scroll')
    const wide = [...document.querySelectorAll('.pl-cards, .pl-cards *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) }).map((el) => `${el.className || el.tagName}`)
    return { wide, list: scroll ? scroll.scrollWidth - scroll.clientWidth : -1 }
  })
  assert.deepEqual(over, { wide: [], list: 0 }, 'Cards or chips run off the phone screen')
  await groupOf(page, '분류 없음').scrollIntoViewIfNeeded()
  await picture(page, 'phone-fits')
})

await api.dispose()
await browser.close()
process.exit(failed ? 1 : 0)
