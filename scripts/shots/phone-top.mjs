import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰의 상단 규칙과 작업 현황의 단추 (2027-01-02 사용자 승인 시안 phone-first-top):
// - 안쪽 화면마다 머리줄 하나, 이름은 왼쪽, 단추는 44px 이상, 화면에 ⋯는 하나, 탭 줄은 없다
// - 열린 탭은 ⋯의 「열린 탭」에서 고른다. 숨은 탭의 일은 ⋯에 섞이지 않는다
// - 작업 현황의 「물어보기」 · 「대화 열기」: 누르는 자리 44px, 칩과 커서, 시트가 닫힘, 뒤로 한 번에 돌아옴
assert(process.argv[2], 'Usage: node scripts/shots/phone-top.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-top')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const listed = await (await api.get('/api/researches')).json()
assert.equal(listed.sandbox, true, 'Requires a sandbox server')
const rid = listed.researches[0].id, note = 'workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md'
const start = async (to, text) => {
  const { id } = (await (await api.post('/api/agent-chats', { data: { rid: to, text } })).json()).chat
  for (let i = 0; i < 200 && (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 50))
  return id
}
const central = (await (await api.get('/api/agent-chats')).json()).chats.find((c) => c.rid === '_central' && !c.archived)?.id ?? await start('_central', '켐페 노트 2절 다듬어 줘')
const [a, b, c] = [await start(rid, '첫 계산'), await start(rid, '둘째 계산'), await start(rid, '셋째 계산')]

/** @type {[string, string, string][]} */
const pages = [
  ['note', `#/r/${rid}/w/${note}`, '노트 본문'],
  ['output', `#/r/${rid}/outputs/2026-11-30-kempe-sec2`, '작업물 상태 줄'],
  ['report', `#/r/${rid}/k/2026-10-05-list-coloring-bound`, '보고서 상태 줄'],
  ['settings', '#/settings/agents/permissions', '늘 묻는 것'],
]
const browser = await caseBrowser(chromium)
let failed = false
for (const { width, height } of [{ width: 360, height: 780 }, { width: 320, height: 568 }]) {
  const name = `${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const at = new Date().toISOString(), kid = (id, title) => ({ id, rid, title, state: 'idle', updated: at, archived: false, opened: 'central' })
  const row = (id, title, chats) => ({ id, title, stage: 'doing', said: [], brief: '요청 한 줄', ...(chats && { chats: chats.map((x) => ({ id: x })) }) })
  await page.route(/\/api\/agent-chats\/[^/]+\/board$/, async (r) => {
    const res = await r.fetch(), body = await res.json()
    return r.fulfill({ response: res, json: { ...body, kids: [kid(a, '첫 계산'), kid(b, '둘째 계산'), kid(c, '셋째 계산')], work: { loose: [], turns: 0, stale: 0, rows: [row('w1', '직접 하는 일'), row('w2', '대화 하나', [a]), row('w3', '대화 여럿', [a, b])] } } })
  })
  const test = async (what, run) => {
    try { await run(); console.log(`PASS ${name} ${what}`) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-${what}.png` }).catch(() => {}); console.error(`FAIL ${name} ${what}: ${e.message}`) }
  }
  const more = page.locator('[data-ui="폰 더 보기"]'), back = () => page.evaluate(() => history.back())
  const hashIs = (h) => page.waitForFunction((x) => location.hash === x && !history.state?.sheet, h)

  for (const [what, hash, ready] of pages) await test(`top-${what}`, async () => {
    await page.goto(new URL(hash, base).href)
    await page.locator(`[data-ui="${ready}"]`).filter({ visible: true }).first().waitFor()
    await more.waitFor()
    const seen = await page.evaluate(() => {
      const shown = (el) => el.getClientRects().length > 0, box = (el) => el.getBoundingClientRect()
      const bar = document.querySelector('.ph-bar'), title = document.querySelector('.ph-bar-name')
      if (!bar || !title) throw new Error('No header')
      return {
        dots: [...document.querySelectorAll('button[aria-label="더 보기"], button[aria-label="노트에 넣기 · 판 · 보관 · 삭제"]')].filter(shown).length,
        tabs: [...document.querySelectorAll('.ws-tabs-wrap')].filter(shown).length,
        bar: box(bar).height, left: getComputedStyle(title).textAlign, at: box(title).left,
        small: [...bar.querySelectorAll('button')].filter(shown).map((el) => [el.getAttribute('aria-label') ?? el.textContent, box(el).width, box(el).height]).filter(([, w, h]) => w < 43.5 || h < 43.5),
        wide: document.documentElement.scrollWidth - innerWidth,
        twice: [...document.querySelectorAll('h1, h2')].filter((h) => shown(h) && !bar.contains(h) && h.textContent.trim() === title.textContent.trim()).length,
      }
    })
    assert.equal(seen.dots, 1, `${seen.dots} ⋯ buttons`)
    assert.equal(seen.tabs, 0, 'The tab strip shows')
    assert(seen.bar <= 60, `The header is ${seen.bar}px tall`)
    assert(seen.left === 'start' && seen.at < 60, `The name is not at the left: ${seen.left} ${seen.at}`)
    assert.deepEqual(seen.small, [], 'Buttons under 44px')
    assert(seen.wide <= 0, `The page is ${seen.wide}px wider than the screen`)
    if (what !== 'note') assert.equal(seen.twice, 0, 'The name shows twice')
    await page.screenshot({ path: `${out}/${name}-${what}.png` })
  })

  await test('open-tabs', async () => {
    await page.goto(new URL(`#/r/${rid}/w/${note}`, base).href)
    await more.click()
    const rows = page.locator('[data-ui="더 보기 시트"] .ph-line'), names = await rows.allInnerTexts()
    assert.equal(new Set(names).size, names.length, `The ⋯ rows repeat: ${names.join(' | ')}`)
    await page.locator('[data-ui="열린 탭"]').click()
    const sheet = page.locator('[data-ui="열린 탭 시트"]')
    await sheet.waitFor()
    await page.screenshot({ path: `${out}/${name}-tabs.png` })
    await sheet.getByRole('button', { name: /^탭 닫기/ }).first().click()
    await sheet.waitFor({ state: 'detached' })
  })

  const board = async () => {
    await page.goto('about:blank')
    await page.goto(new URL('#/agent', base).href)
    await page.locator('[data-ui="폰 대화 목록"]').waitFor()
    await page.evaluate((h) => { location.hash = h }, `#/agent/${central}`)
    await page.locator('[data-ui="작업 현황 버튼"]').tap()
    await page.locator('[data-ui="작업 현황 시트"]').waitFor()
    await page.waitForFunction(() => !!history.state?.sheet)
  }
  const line = (title) => page.locator(`[data-ui="작업 설명 줄"][data-ui-item="${title}"]`), sheet = page.locator('[data-ui="작업 현황 시트"]')
  const ask = async (title) => { await line(title).locator('.cb-title').tap(); await line(title).locator('[data-ui="작업 현황 물어보기"]').tap() }
  /** 시트가 닫히고, 입력란에 칩이 보이고, 커서가 입력란에 남아 있다 */
  const asked = async (chat, title) => {
    await sheet.waitFor({ state: 'detached' })
    await hashIs(`#/agent/${chat}`)
    await page.locator('[data-ui="첨부 칩"]').filter({ visible: true, hasText: title }).waitFor()
    await page.waitForTimeout(300) // 시트가 이력을 거두는 동안 초점을 빼앗지 않는지
    assert(await page.evaluate(() => !!document.activeElement?.closest('[data-ui="에이전트 입력란"]')), 'The input lost the focus')
  }
  await test('board-sizes', async () => {
    await board()
    await line('직접 하는 일').locator('.cb-title').tap()
    const reach = await page.evaluate(() => [...document.querySelectorAll('[data-ui="작업 현황 물어보기"], [data-ui="작업 현황 대화 열기"], [data-ui="작업 목록 맡은 대화 펼치기"]')].map((el) => {
      el.scrollIntoView({ block: 'center' })
      const r =el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      const hit = (dy) => el.contains(document.elementFromPoint(x, y + dy))
      return [el.textContent, hit(-21), hit(21)]
    }))
    assert(reach.length >= 4, `Only ${reach.length} buttons`)
    assert.deepEqual(reach.filter(([, up, down]) => !up || !down), [], 'Buttons under 44px')
    await page.screenshot({ path: `${out}/${name}-board.png` })
  })
  await test('board-ask', async () => { await board(); await ask('직접 하는 일'); await asked(central, '직접 하는 일') })
  await test('board-ask-other', async () => { await board(); await ask('셋째 계산'); await asked(c, '셋째 계산'); await back(); await hashIs(`#/agent/${central}`) })
  await test('board-open', async () => {
    await board()
    await line('대화 하나').locator('[data-ui="작업 현황 대화 열기"]').tap()
    await sheet.waitFor({ state: 'detached' })
    await hashIs(`#/agent/${a}`)
    await back()
    await hashIs(`#/agent/${central}`)
    await back() // 닫힌 시트의 자리에서 헛돌지 않는다
    await hashIs('#/agent')
  })
  await test('board-open-many', async () => {
    await board()
    await line('대화 여럿').locator('[data-ui="작업 목록 맡은 대화 펼치기"]').tap()
    await line('대화 여럿').locator('[data-ui="작업 현황 대화 열기"]').nth(1).tap()
    await sheet.waitFor({ state: 'detached' })
    await hashIs(`#/agent/${b}`)
    await back()
    await hashIs(`#/agent/${central}`)
  })
  await context.close().catch(() => {})
}
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
