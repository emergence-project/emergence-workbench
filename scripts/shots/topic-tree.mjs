import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 왼쪽 목차에서 주제를 만들고, 이름을 제자리에서 고치고, 노트를 다른 주제로 끌어 옮긴다. 확인한 노트의 ✓도 본다 (명세 156 C1).
// 바꾼 것은 끝에 되돌린다. 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/topic-tree.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/topic-tree.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/topic-tree')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href, extraHTTPHeaders: { origin: base.origin } })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = encodeURIComponent(registry.researches[0].id)
const CANON = '평면 그래프의 변 수', CHANGED = '차수가 작은 꼭짓점'
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, options, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const picture = (n) => (process.env.RW_TEST_PICTURES ? page.screenshot({ path: `${out}/${name}-${n}.png` }) : undefined)
  try {
    await page.goto(new URL(`#/r/${rid}/t/coloring`, base).href)
    await run(page, picture)
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

const topic = (page, title) => page.locator(`[data-ui="나무 주제"][data-ui-item="${title}"]`)
const note = (at, title) => at.locator(`[data-ui="나무 노트"][data-ui-item="${title}"]`)

const cards = async (page, picture) => {
  const card = (title) => page.locator('.doc-card', { hasText: title })
  await card(CANON).locator('[data-ui="확인한 날"]').waitFor()
  await card(CHANGED).locator('[data-ui="확인 뒤 고침"]').waitFor()
  assert.equal(await card('목록 색칠로 넓히기').locator('[data-ui="확인한 날"], [data-ui="확인 뒤 고침"]').count(), 0, 'A note not reviewed carries a mark')
  // 속성 줄이 카드 밖으로 넘치지 않는다
  for (const t of [CANON, CHANGED]) assert.equal(await card(t).evaluate((el) => { const r = el.getBoundingClientRect().right; return [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > r + 1 && !x.closest('[inert]')).length }), 0, `${t}: the card overflows`)
  await card(CANON).scrollIntoViewIfNeeded()
  await picture('cards')
}
await caseOf('canon-cards', {}, cards)
await caseOf('canon-cards-narrow', { viewport: { width: 760, height: 900 }, colorScheme: 'dark' }, cards)

await caseOf('tree-marks', {}, async (page) => {
  const here = topic(page, '5색 정리')
  await note(here, CANON).locator('.mark-ico').waitFor()
  assert.equal(await note(here, CHANGED).locator('.mark-ico').count(), 0)
})

await caseOf('tree-rename', {}, async (page, picture) => {
  const rename = async (from, to, key = 'Enter') => {
    await topic(page, from).locator('.tree-head').hover()
    await topic(page, from).locator('[data-ui="주제 이름 고치기"]').click()
    const input = page.locator('[data-ui="주제 이름 입력"]')
    await input.fill(to)
    await picture('input')
    await input.press(key)
    await input.waitFor({ state: 'detached' })
  }
  await rename('Kempe 사슬', '버릴 이름', 'Escape')
  await topic(page, 'Kempe 사슬').waitFor()
  await rename('Kempe 사슬', 'Kempe 바꾸기')
  await topic(page, 'Kempe 바꾸기').waitFor()
  await rename('Kempe 바꾸기', 'Kempe 사슬')
  await topic(page, 'Kempe 사슬').waitFor()
})

await caseOf('tree-move', {}, async (page, picture) => {
  const move = async (from, to) => {
    await note(topic(page, from), CANON).dragTo(topic(page, to).locator('.tree-head'))
    await note(topic(page, from), CANON).waitFor({ state: 'detached' })
  }
  const open = async (title) => { const chev = topic(page, title).locator('.tree-chev'); if (await chev.getAttribute('aria-expanded') !== 'true') await chev.click() }
  await note(topic(page, '5색 정리'), CANON).waitFor()
  await move('5색 정리', 'Kempe 사슬')
  await open('Kempe 사슬')
  await note(topic(page, 'Kempe 사슬'), CANON).waitFor()
  await picture('moved')
  await move('Kempe 사슬', '5색 정리')
  await note(topic(page, '5색 정리'), CANON).waitFor()
})

await caseOf('tree-create', {}, async (page) => {
  await page.locator('[data-ui="새 주제"]').first().click()
  await page.getByRole('dialog').getByRole('textbox').fill('목차에서 만든 주제')
  await page.getByRole('dialog').getByRole('button', { name: '만들기' }).click()
  await topic(page, '목차에서 만든 주제').waitFor()
  await page.locator('h1', { hasText: '목차에서 만든 주제' }).waitFor()
  // 되돌리기
  const { topics, hash } = await (await api.get(`/api/researches/${rid}/topics`)).json()
  const made = topics.find((x) => x.title === '목차에서 만든 주제')
  assert(made)
  const gone = await api.delete(`/api/researches/${rid}/topics/${encodeURIComponent(made.id)}?baseHash=${encodeURIComponent(hash)}`)
  assert(gone.ok(), await gone.text())
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
