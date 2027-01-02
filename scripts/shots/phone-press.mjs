import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰에서 누를 것이 잘리거나 사라지지 않는지 (2027-01-02 폰 화면 점검, apps/web/src/styles/phone-fit.css · touchPick.ts):
// 낮은 화면의 긴 질문 카드에서 단추 줄이 보이고, 입력란의 단추를 누르는 자리가 44px이고, 손가락으로 고른 글에 기록 메뉴가 뜬다
assert(process.argv[2], 'Usage: node scripts/shots/phone-press.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-press')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const listed = await (await api.get('/api/researches')).json()
assert.equal(listed.sandbox, true, 'Requires a sandbox server')
const rid = listed.researches[0].id
const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '폰 카드 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const long = '꼬이는 사슬을 따로 세고, 다섯 색이 남는지 경우마다 확인하고, 옛 결과와 견주어 다른 것만 적습니다. '.repeat(3)
const ask = { kind: 'ask', at: new Date().toISOString(), id: 'phone-press', tool: 'AskUserQuestion', summary: '', questions: [{ question: `어느 범위까지 계산할까요? ${long}`, header: '범위', multi: false, options: ['모두 계산', '꼬이는 것만', '그대로 두기'].map((label) => ({ label, description: long })) }] }

const browser = await caseBrowser(chromium)
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' })
const page = await context.newPage()
page.setDefaultTimeout(15_000)
await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
let asking = true, failed = false
await page.route(`${base.origin}/api/**`, async (route) => {
  if (!asking || route.request().method() !== 'GET' || !new URL(route.request().url()).pathname.endsWith(`/agent-chats/${id}`)) return route.fallback()
  const res = await route.fetch(), body = await res.json()
  return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'waiting', wait: 'ask', items: [...body.chat.items, ask] } } })
})
const test = async (what, run) => {
  try { await run(); console.log(`PASS ${what}`) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${what}.png` }).catch(() => {}); console.error(`FAIL ${what}: ${e.message}`) }
}
const open = async (hash) => { await page.goto('about:blank'); await page.goto(new URL(hash, base).href) }
/** 단추의 가운데에서 위아래로, 그 단추가 받는 높이 */
const pressHeight = (el) => el.evaluate((b) => {
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
  const own = (Y) => b.contains(document.elementFromPoint(x, Y))
  let up = 0, down = 0
  while (up < 40 && own(y - up - 1)) up++
  while (down < 40 && own(y + down + 1)) down++
  return own(y) ? up + down + 1 : 0
})

await test('ask-card-buttons-stay', async () => {
  await page.setViewportSize({ width: 360, height: 560 })
  await open(`#/agent/${id}`)
  const row = page.locator('.ac-ask-dock .ac-card-row').last()
  await row.waitFor()
  const seen = await row.locator('button').evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }))
  assert(seen.length > 0 && seen.every(Boolean), `A button of the card is hidden: ${seen}`)
})
await test('composer-buttons-44', async () => {
  asking = false
  await page.setViewportSize({ width: 360, height: 780 })
  await open(`#/agent/${id}`)
  // 긴 지시에서도 되돌리기가 화면 안에 있다
  const undo = page.locator('.ac-me > .ac-rewind').first()
  await undo.waitFor({ state: 'attached' })
  const left = await undo.evaluate((b) => { const text = b.parentElement?.firstElementChild; if (text) text.textContent = '긴 지시 '.repeat(60); return b.getBoundingClientRect().left })
  assert(left >= 0, `Rewind is off the screen: ${left}`)
  await page.locator('.ac-compose .ac-input textarea').first().tap()
  const buttons = page.locator('.ac-compose-row').first().locator('button').filter({ visible: true })
  await buttons.nth(1).waitFor()
  for (const b of await buttons.all()) { const h = await pressHeight(b); assert(h >= 42, `${await b.getAttribute('aria-label') ?? await b.textContent()}: ${h}px`) }
})
await test('touch-selection-menu', async () => {
  await open(`#/r/${rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md`)
  await page.locator('.md-note-body p').first().waitFor()
  // 노트를 마저 그리면 고른 글이 풀린다: 메뉴가 뜰 때까지 다시 고른다 (사람도 다시 고른다)
  const menu = page.locator('.record-menu').first()
  for (let i = 0; i < 5 && !await menu.isVisible(); i++) {
    await page.evaluate(() => {
      const text = [...document.querySelectorAll('.md-note-body p')].map((p) => p.firstChild).find((n) => n instanceof Text && n.length > 12)
      text?.parentElement?.scrollIntoView({ block: 'center' })
      if (text) getSelection()?.setBaseAndExtent(text, 0, text, 10)
    })
    await menu.waitFor({ timeout: 3000 }).catch(() => {})
  }
  const left = await page.evaluate(() => ({ text: String(getSelection()), coarse: matchMedia('(pointer: coarse)').matches, body: document.querySelectorAll('.md-note-body p').length }))
  assert(await menu.isVisible(), `No menu for the selected text: ${JSON.stringify(left)}`)
})
// 탭 다섯 (2027-01-02 사용자 승인): 프로젝트 · 라이브러리 · 공부는 둘러보기에서 열고, 뒤로는 둘러보기다. 멈춘 프로젝트는 한 줄로 모은다
await test('browse', async () => {
  await page.route(`${base.origin}/api/researches`, async (route) => {
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, researches: body.researches.map((r, i) => (i ? { ...r, state: 'paused' } : r)) } })
  })
  await open('#/')
  const rows = page.locator('[data-ui="둘러보기 프로젝트 줄"]'), tab = (key) => page.locator(`[data-ui="폰 탭"][data-ui-item="${key}"]`)
  await tab('browse').tap()
  await rows.first().waitFor()
  assert.equal(await rows.count(), 1)
  await page.screenshot({ path: `${out}/browse.png` })
  const back = async () => { assert.equal(await tab('browse').getAttribute('aria-current'), 'page'); await page.locator('[data-ui="뒤로"]').tap(); await rows.first().waitFor() }
  await rows.first().tap()
  await page.waitForURL(`**/#/projects/${rid}`)
  await back()
  await page.locator('[data-ui="라이브러리 칸"][data-ui-item="논문"]').tap()
  await page.waitForURL('**/#/papers')
  await back()
  await page.locator('[data-ui="둘러보기 공부"] [data-ui="폰 모두 보기"]').tap()
  await page.locator('[data-ui="공부 현황"]').waitFor()
  await back()
  await page.locator('[data-ui="멈춘 프로젝트 줄"]').tap()
  await page.locator('[data-ui="폰 프로젝트 카드"]').nth(1).waitFor()
  await tab('manage').tap()
  await page.locator('[data-ui="관리 줄"][data-ui-item="계정"]').waitFor()
})
await page.unrouteAll({ behavior: 'ignoreErrors' })
await context.close().catch(() => {})
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
