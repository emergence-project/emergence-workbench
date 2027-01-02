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
// 맥에만 있던 일의 자리 (2027-01-02 사용자 승인 시안 phone-places): 만들기는 ＋와 프로젝트 ⋯, 글에 하는 일은 그 글의 ⋯
const ui = (name, item) => page.locator(`[data-ui="${name}"]${item ? `[data-ui-item="${item}"]` : ''}`).filter({ visible: true }).first()
const more = () => ui('폰 더 보기').tap()
const hashIs = (hash) => page.waitForFunction((h) => location.hash === h, hash)
const gone = (name) => page.locator(`[data-ui="${name}"]`).waitFor({ state: 'detached' })
const note = encodeURIComponent('workbench/notes/kempe-recoloring/note.md')
// 홈과 「내 차례」 (2027-01-02 사용자 승인 시안 phone-home-turns): 답할 것 셋과 프로젝트 셋이 첫 화면에 들고, 나머지는 한 페이지의 두 보기에서
await test('home-turns', async () => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.unroute(`${base.origin}/api/researches`)
  // 예제의 프로젝트는 둘이라 하나를 더 보인다
  const more = async (route) => { const res = await route.fetch(), body = await res.json(); return route.fulfill({ response: res, json: { ...body, researches: [{ ...body.researches[0], id: 'shot-more', title: '셋째 프로젝트' }, ...body.researches] } }) }
  await page.route(`${base.origin}/api/researches`, more)
  // 앞 사례가 남긴 허락 카드가 없는 때를 잰다: 열린 카드는 홈의 맨 위에 더 선다
  await page.route(/\/api\/agent-chats(\?.*)?$/, async (route) => { const res = await route.fetch(), body = await res.json(); return route.fulfill({ response: res, json: { ...body, chats: [] } }) })
  await page.route(`${base.origin}/api/researches/shot-more/**`, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace('shot-more', listed.researches[1].id) }) }))
  await open('#/')
  const projects = page.locator('[data-ui="홈의 프로젝트 줄"]')
  await page.locator('[data-ui="홈의 답할 것 줄"]').nth(2).waitFor()
  await projects.nth(2).waitFor()
  const tabs = await ui('폰 탭', 'home').boundingBox()
  assert.deepEqual([await page.locator('[data-ui="홈의 답할 것 줄"]').count(), await projects.count()], [3, 3])
  // 제목이 길어도 줄마다 한 줄이다 (글꼴이 넓은 기기에서 두 줄씩 접혀 프로젝트가 밀렸다)
  const heights = await page.locator('[data-ui="홈의 답할 것 줄"]').evaluateAll((all) => all.map((x) => x.getBoundingClientRect().height))
  assert(heights.every((h) => h < 66), `A row is taller than one title line: ${heights}`)
  const last = await projects.last().boundingBox()
  assert(last && tabs && last.y + last.height <= tabs.y, `The projects do not fit: ${JSON.stringify([last, tabs, await page.locator('.ph-home > *').evaluateAll((all) => all.map((x) => [x.getAttribute('data-ui'), x.getBoundingClientRect().height]))])}`)
  await page.screenshot({ path: `${out}/home-turns.png` })
  // 연 프로젝트가 다음부터 맨 앞이다
  const id = await projects.last().getAttribute('data-ui-item')
  await projects.last().tap()
  await hashIs(`#/projects/${id}`)
  await ui('뒤로').tap()
  await page.waitForFunction((want) => document.querySelector('[data-ui="홈의 프로젝트 줄"]')?.getAttribute('data-ui-item') === want, id)
  await ui('홈의 최근 프로젝트').locator('[data-ui="폰 모두 보기"]').tap()
  await hashIs('#/projects')
})
// 사례가 도중에 실패해도 다음 사례에 꾸민 목록이 남지 않게
await page.unroute(`${base.origin}/api/researches`)
await page.unroute(`${base.origin}/api/researches/shot-more/**`)
await page.unroute(/\/api\/agent-chats(\?.*)?$/)
await test('turn-page', async () => {
  // 승인만 남은 작업 둘. 승인은 서버에 쓰지 않고 목록에서만 뺀다
  const done = new Set(), tasks = new RegExp(`/api/researches/${rid}/tasks$`), judge = new RegExp(`/api/researches/${rid}/tasks/shot-[ab]/judge$`)
  await page.route(tasks, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json(), like = body.tasks.find((x) => !x.v2) ?? body.tasks[0]
    const extra = ['shot-a', 'shot-b'].filter((x) => !done.has(x)).map((x) => ({ ...like, v2: undefined, id: x, title: x, state: 'result', endCheck: 'pass', asks: [], answers: [] }))
    return route.fulfill({ response: res, json: { ...body, tasks: [...body.tasks.filter((x) => x.endCheck !== 'pass'), ...extra] } })
  })
  await page.route(judge, (route) => { done.add(route.request().url().split('/').at(-2)); return route.fulfill({ json: {} }) })
  await open('#/')
  await ui('홈의 답할 것 줄').waitFor()
  await ui('답할 것 모두').tap()
  await hashIs('#/turns')
  const row = (name) => page.locator('[data-ui="확인할 것 줄"]', { hasText: name }), view = ui('내 차례 보기')
  await ui('내 차례 줄').waitFor()
  await page.screenshot({ path: `${out}/turn-page.png` })
  await ui('오래된 답할 것 펼치기').tap()
  await page.locator('[data-ui="오래된 답할 것 펼치기"][aria-expanded="true"]').waitFor()
  await view.getByRole('tab').nth(1).tap()
  await row('shot-b').waitFor()
  await page.screenshot({ path: `${out}/turn-page-confirm.png` })
  const approve = page.locator('.ph-tab-row', { has: row('shot-a') }).locator('[data-ui="승인"]')
  assert(await pressHeight(approve) >= 42, 'Approve is hard to press')
  await approve.tap()
  await row('shot-a').waitFor({ state: 'detached' })
  assert.deepEqual([...done], ['shot-a'])
  await row('shot-b').tap()
  await ui('답 시트').waitFor()
  await page.waitForFunction(() => history.state?.sheet === true)
  await page.goBack()
  await gone('답 시트')
  // 고른 곳의 것만 세고 보인다
  const pick = ui('내 차례 곳 고르기'), other = await pick.locator('option').evaluateAll((all, own) => all.map((o) => o.getAttribute('value') ?? '').find((v) => v && v !== own), rid)
  assert(other, 'Only one place to pick')
  await pick.selectOption(other)
  await row('shot-b').waitFor({ state: 'detached' })
  await pick.selectOption(rid)
  await row('shot-b').waitFor()
  // 보기 · 곳을 바꿔도 뒤로 한 번이면 홈이다
  await ui('뒤로').tap()
  await ui('홈의 답할 것 줄').waitFor()
  // 「모두 승인」은 보이는 것을 모두 승인하고 빈 글을 보인다
  done.clear()
  await open('#/turns?confirm=1')
  await row('shot-a').waitFor()
  await ui('확인만 모두 승인').tap()
  await row('shot-b').waitFor({ state: 'detached' })
  assert.deepEqual([...done].sort(), ['shot-a', 'shot-b'])
  await page.getByText('지금 확인할 것이 없습니다').waitFor()
  await page.unroute(tasks)
  await page.unroute(judge)
})
await test('places-project', async () => {
  await open(`#/projects/${rid}`)
  await more()
  await ui('폰 새 작업').tap()
  await page.locator('[data-ui="맡기기 창"], [data-ui="작업 시작 창"]').first().waitFor()
  await page.goBack()
  await more()
  await ui('폰 새 주제').tap()
  await page.getByRole('dialog').getByRole('textbox').fill('폰에서 만든 주제')
  await page.getByRole('dialog').getByRole('button', { name: '만들기' }).tap()
  await page.waitForURL(`**/#/projects/${rid}/t/*`)
  await more()
  await ui('주제 고치기').tap()
  await page.getByRole('dialog').getByRole('textbox').first().waitFor()
  await page.goBack()
  await open(`#/projects/${rid}`)
  await more()
  await page.locator('[data-ui="폰 프로젝트 화면"]', { hasText: '정보와 현황' }).tap()
  await ui('폰 프로젝트 화면 줄', 'status').tap()
  await hashIs(`#/r/${rid}/status`)
  await page.locator('[data-ui="뒤로"]').tap()
  await hashIs(`#/projects/${rid}`)
})
await test('places-task-filter', async () => {
  await open(`#/projects/${rid}/tasks`)
  await page.locator('.ph-tasks .tk').first().waitFor()
  const all = await page.locator('.ph-tasks .tk').count()
  await more()
  await page.locator('[data-ui="폰 작업 거르기"]', { hasText: '내 차례' }).tap()
  await ui('폰 작업 거름').waitFor()
  assert(await page.locator('.ph-tasks .tk').count() < all, 'The filter changed nothing')
})
await test('places-note', async () => {
  await open(`#/r/${rid}/w/${note}`)
  await more()
  await ui('폰 절 목차').tap()
  await ui('절 목차 줄').waitFor()
  await page.locator('[data-ui="절 목차 줄"]').last().tap()
  await gone('절 목차 시트')
  await more()
  await ui('폰 노트 이름 수정').tap()
  await page.getByRole('dialog').getByRole('textbox').fill('폰에서 고친 이름')
  await page.getByRole('dialog').getByRole('button', { name: '저장' }).tap()
  await page.locator('.ph-bar-name', { hasText: '폰에서 고친 이름' }).waitFor()
  await more()
  await ui('이 글로 대화').tap()
  await ui('새 대화 시트').locator('[data-ui="첨부 칩"]').first().waitFor()
  await page.screenshot({ path: `${out}/places-note.png` })
})
await test('places-make', async () => {
  await open('#/')
  await ui('새로 만들기').tap()
  await ui('만들 것', '노트').tap()
  await ui('만들 프로젝트').tap()
  await page.getByRole('dialog').getByRole('textbox').fill('폰에서 만든 노트')
  await page.getByRole('dialog').getByRole('button', { name: '만들기' }).tap()
  await page.waitForURL(`**/#/r/*/w/*`)
  await open('#/')
  await ui('새로 만들기').tap()
  await ui('만들 것', '프로젝트').tap()
  await page.getByRole('dialog').first().waitFor()
  await gone('새로 만들기 시트')
  // 예제 서버에는 메모를 둘 개인 저장소가 없어 켜진 것처럼 답한다
  const added = []
  await page.route(`${base.origin}/api/memos`, (route) => {
    if (route.request().method() === 'POST') added.push(route.request().postDataJSON().text)
    return route.fulfill({ json: { on: true, memos: [] } })
  })
  await open('#/')
  await ui('새로 만들기').tap()
  await ui('만들 것', '메모').tap()
  const sheet = ui('폰 메모 시트')
  await sheet.locator('option[value="-"]').waitFor({ state: 'attached' })
  await sheet.locator('select').selectOption('-')
  await sheet.getByRole('textbox').fill('프로젝트 없는 메모')
  await sheet.getByRole('button', { name: '저장' }).tap()
  await gone('폰 메모 시트')
  assert.deepEqual(added, ['프로젝트 없는 메모'])
  await ui('폰 메모와 달력').tap()
  await hashIs('#/memos')
})
await test('places-paper-file', async () => {
  await open('#/papers/list')
  await page.locator('[data-ui="논문 더하기"] button').first().tap()
  const at = await ui('PDF 파일 고르기').boundingBox()
  assert(at && at.x >= 0 && at.x + at.width <= 360, `The PDF button is off the screen: ${JSON.stringify(at)}`)
  await page.screenshot({ path: `${out}/places-paper-file.png` })
})
await test('places-picture', async () => {
  const posted = []
  await page.route(`${base.origin}/api/feedback`, async (route) => { if (route.request().method() !== 'POST') return route.fallback(); posted.push(route.request().postDataJSON()); return route.fallback() })
  await open('#/feedback')
  await ui('새 피드백').tap()
  const sheet = ui('새 피드백 시트')
  await sheet.getByRole('textbox').fill('그림을 붙인 피드백')
  await sheet.locator('input[type="file"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: await page.screenshot() })
  await sheet.locator('[data-ui="붙인 그림"] img').waitFor()
  await page.screenshot({ path: `${out}/places-picture.png` })
  await sheet.getByRole('button', { name: '저장' }).tap()
  await gone('새 피드백 시트')
  assert.match(posted[0]?.image ?? '', /^data:image\/jpeg;base64,/)
})
await page.unrouteAll({ behavior: 'ignoreErrors' })
await context.close().catch(() => {})
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
