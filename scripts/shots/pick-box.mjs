import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 고른 글의 두 칸 (12/26 「기록을 남길지, 댓글을 달지 고르는 방식을 통일」, PickBox.tsx): 노트에서 글을 고르면 색 · 대화에 첨부 · 기록이 뜨고,
// 첨부는 적은 말과 고른 글을 한 덩어리로 고른 대화의 입력란에 붙이고(보내지 않는다), 기록은 @codex가 알약이 되고 오른쪽에 열린 대화를 바꾸지 않고 남는다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/pick-box.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/pick-box.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/pick-box')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const NOTE = `#/r/${rid}/w/${encodeURIComponent('workbench/notes/kempe-recoloring/note.md')}`
let failed = false

/** 기록 저장만 가로채 보낸 것을 모은다. 그 밖의 쓰기는 막는다 */
async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  // 격리 안의 브라우저는 창을 하나만 열 수 있어 사례마다 새로 띄운다 (boxed.mjs)
  const browser = await chromium.launch(chromiumLaunch([]))
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = [], posted = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/**`, (route) => {
    const r = route.request()
    if (['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fallback()
    if (r.method() === 'POST' && /\/comments\//.test(r.url())) {
      const body = r.postDataJSON()
      posted.push(body)
      return route.fulfill({ json: { entry: { id: 'c-20261226-1900', kind: '질문', state: '대기', body: body.text, answers: [], rects: [] }, hash: 'x' } })
    }
    return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
  })
  try { await run(page, posted); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await browser.close().catch(() => {}) }
}

/** 노트 본문에서 글 한 도막을 끌어 고른다 */
async function pickText(page, text = '바꾸기 코드는') {
  const para = page.locator('.note-ask p', { hasText: text }).filter({ visible: true }).first()
  await para.waitFor()
  await page.waitForTimeout(500) // 노트의 글꼴 · 수식이 자리를 잡은 뒤에 끈다
  const b = await para.boundingBox()
  assert(b, 'The sample paragraph is not on screen')
  await page.mouse.move(b.x + 2, b.y + 10)
  await page.mouse.down()
  await page.mouse.move(b.x + 74, b.y + 10, { steps: 6 })
  await page.mouse.up()
  await page.locator('[data-ui="고른 글 메뉴"]').waitFor()
}

await caseOf('pick-attach', async (page) => {
  await page.goto(new URL(NOTE, base).href)
  await pickText(page)
  const names = await page.locator('[data-ui="고른 글 메뉴"] > button').allInnerTexts()
  assert.deepEqual(names.map((s) => s.trim()), ['대화에 첨부', '기록'], 'The selection menu does not offer the two choices')
  await page.locator('[data-ui="대화에 첨부"]').click()
  const box = page.locator('[data-ui="고른 글 첨부 칸"]'), area = box.locator('textarea')
  await area.waitFor()
  const before = (await area.boundingBox()).height
  await area.fill('왜 이 코드인가?\n둘째 줄\n셋째 줄\n넷째 줄')
  assert((await area.boundingBox()).height > before * 2, 'The box does not grow with the text')
  // 받을 대화를 바꿔도 적던 말은 그대로
  await page.locator('[data-ui="받을 대화"]').click()
  await page.locator('.pick-chat-new').click()
  await page.locator('[data-ui="받을 대화"]', { hasText: '새 대화' }).waitFor()
  assert.match(await area.inputValue(), /^왜 이 코드인가/, 'Changing the conversation lost the text')
  await page.locator('[data-ui="첨부하기"]').click()
  const tile = page.locator('[data-ui="에이전트 패널"] [data-ui="첨부 칩"].has-note')
  await tile.waitFor()
  assert.match(await tile.innerText(), /바꾸기[\s\S]*왜 이 코드인가/, 'The tile does not show the text with the note')
  // 한 번 더 첨부하면 덩어리가 둘
  await pickText(page)
  await page.locator('[data-ui="대화에 첨부"]').click()
  await area.fill('다른 말')
  await area.press('Meta+Enter')
  await page.waitForFunction(() => document.querySelectorAll('[data-ui="에이전트 패널"] .ac-tile.has-note').length === 2)
})

// 붙인 칩을 눌러 적은 말을 고친다 (12/28): 치는 대로 칩에 들어가고 칸은 닫히지 않는다. 같은 글을 둘 붙여 말이 같아져도 누른 것만 바뀐다. ⌘↵는 보내지 않고 닫고, ×는 그 첨부를 뺀다
await caseOf('pick-edit-note', async (page) => {
  await page.goto(new URL(NOTE, base).href)
  const panel = page.locator('[data-ui="에이전트 패널"]'), tiles = panel.locator('[data-ui="첨부 칩"]', { hasText: '바꾸기' })
  const attached = page.locator('[data-ui="고른 글 첨부 칸"] textarea')
  for (const [i, note] of ['하나', ''].entries()) {
    await pickText(page)
    await page.locator('[data-ui="대화에 첨부"]').click()
    await attached.fill(note)
    await attached.press('Meta+Enter')
    await tiles.nth(i).waitFor()
  }
  const sent = []
  page.on('request', (r) => { if (r.method() === 'POST' && /agent-chats/.test(r.url())) sent.push(r.url()) })
  const peek = panel.locator('[data-ui="첨부 펼침"]'), area = peek.locator('textarea'), main = panel.locator('.ac-input textarea').last()
  // 말 없이 붙인 둘째에 말을 더한다. 첫째와 같은 말을 거쳐도 첫째는 그대로
  await tiles.nth(1).locator('.ac-tile-open').click()
  await area.waitFor()
  await page.keyboard.type('하나 더')
  assert.equal(await area.inputValue(), '하나 더', 'The box closed or lost focus while typing')
  assert.match(await tiles.nth(1).innerText(), /하나 더$/)
  assert.match(await tiles.nth(0).innerText(), /하나$/, 'Editing one attachment changed the other')
  await page.keyboard.press('Escape')
  await peek.waitFor({ state: 'detached' })
  assert.match(await tiles.nth(1).innerText(), /하나 더$/, 'Esc threw the words away')
  assert(await main.evaluate((el) => el === document.activeElement), 'The cursor did not go back to the input')
  // 커서는 적은 말의 끝에. ⌘↵는 보내지 않고 닫는다
  await tiles.nth(0).locator('.ac-tile-open').click()
  await area.waitFor()
  await page.keyboard.type(' 고침')
  assert.equal(await area.inputValue(), '하나 고침', 'The cursor does not start at the end')
  await page.keyboard.press('Meta+Enter')
  await peek.waitFor({ state: 'detached' })
  assert.deepEqual(sent, [], '⌘↵ in the box sent the message')
  assert.match(await tiles.nth(0).innerText(), /하나 고침$/)
  // 모두 지우면 고른 글만 남는다
  await tiles.nth(0).locator('.ac-tile-open').click()
  await area.fill('')
  assert.equal(await tiles.count(), 2)
  assert.equal(await panel.locator('.ac-tile.has-note').count(), 1, 'Clearing the words did not leave only the text')
  // 긴 말은 안에서 구르고 ×는 모서리에 걸친 채 잘리지 않는다
  await area.fill(Array.from({ length: 60 }, (_, i) => `줄 ${i}`).join('\n'))
  const x = peek.locator('.ac-thumb-x')
  const [xb, pb] = [await x.boundingBox(), await peek.boundingBox()]
  assert(xb && pb && xb.y < pb.y && xb.x + xb.width > pb.x + pb.width, 'The × is not on the corner')
  assert(await x.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.right - 5, r.top + 5)) }), 'The × is cut off')
  await page.screenshot({ path: `${out}/pick-edit-note.png` })
  await x.click()
  await peek.waitFor({ state: 'detached' })
  assert.equal(await tiles.count(), 1, 'The × did not remove one attachment')
  assert.match(await tiles.nth(0).innerText(), /하나 더$/, 'The × removed the wrong attachment')
  // 고친 말이 메시지에 실려 나간다
  await tiles.nth(0).locator('.ac-tile-open').click()
  await area.fill('보낼 말')
  await page.keyboard.press('Escape')
  const post = page.waitForRequest((r) => r.method() === 'POST' && /agent-chats/.test(r.url()))
  await main.press('Meta+Enter')
  const body = (await post).postDataJSON()
  assert(body.attach.some((a) => a.kind === 'selection' && a.note === '보낼 말'), JSON.stringify(body.attach))
})

// 오른쪽 사이드바를 가장 좁게(200px) 해도 첨부가 입력란 밖으로 나가지 않는다 (12/28 피드백 「첨부 칩이 대화 창을 뚫고 밖으로 나간다」): 말이 붙은 타일 · 타일 · 넓은 그림
await caseOf('pick-narrow-side', async (page) => {
  await page.addInitScript(() => localStorage.setItem('rw-right-width', '200'))
  await page.goto(new URL(NOTE, base).href)
  const panel = page.locator('[data-ui="에이전트 패널"]'), chips = panel.locator('[data-ui="첨부 칩"]')
  for (const note of ['이 가정이 꼭 필요한지 봐 줘', '']) {
    const had = await chips.count()
    await pickText(page)
    await page.locator('[data-ui="대화에 첨부"]').click()
    await page.locator('[data-ui="고른 글 첨부 칸"] textarea').fill(note)
    await page.locator('[data-ui="고른 글 첨부 칸"] textarea').press('Meta+Enter')
    await chips.nth(had).waitFor()
  }
  const wide = await page.evaluate(() => Object.assign(document.createElement('canvas'), { width: 900, height: 100 }).toDataURL('image/png').split(',')[1])
  await panel.locator('input[type="file"]').first().setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(wide, 'base64') })
  await panel.locator('.ac-thumb img').waitFor()
  const boxes = await panel.locator('.ac-tiles').evaluate((row) => {
    const inner = row.closest('[data-ui="에이전트 입력란"]').getBoundingClientRect()
    return { side: row.closest('[data-ui="에이전트 패널"]').getBoundingClientRect().width, right: inner.right,
      parts: [...row.querySelectorAll('.ac-tile, .ac-tile-open, .ac-thumb, .ac-thumb-open, .ac-thumb-open img, .ac-thumb-x')].map((el) => ({ name: el.className || el.tagName, right: el.getBoundingClientRect().right })) }
  })
  await page.screenshot({ path: `${out}/pick-narrow-side.png` })
  assert(boxes.side <= 201, `The sidebar is not at its narrowest: ${boxes.side}`)
  assert.deepEqual(boxes.parts.filter((p) => p.right > boxes.right), [], `An attachment goes out of the input (right edge ${boxes.right})`)
})

// 새 대화 화면은 입력란이 위쪽이라 펼친 칩이 아래로 열린다: 긴 말을 적어도 칸과 ×가 화면 안에 남는다 (12/28 피드백 「박스가 영역 밖으로 나가 버렸어」)
await caseOf('pick-peek-new-chat', async (page) => {
  await page.goto(new URL(NOTE, base).href)
  await pickText(page)
  await page.locator('[data-ui="대화에 첨부"]').click()
  await page.locator('[data-ui="고른 글 첨부 칸"] textarea').fill('하나')
  await page.locator('[data-ui="고른 글 첨부 칸"] textarea').press('Meta+Enter')
  await page.locator('[data-ui="에이전트 패널"] .ac-tile.has-note').waitFor()
  await page.goto(new URL('#/agent', base).href)
  const composer = page.locator('[data-ui="에이전트 입력란"]').filter({ visible: true }).first(), peek = composer.locator('[data-ui="첨부 펼침"]')
  await composer.locator('.ac-tile-open').click()
  await peek.locator('textarea').waitFor()
  const inside = async (when) => {
    const cut = await peek.evaluate((el) => [el, el.querySelector('.ac-thumb-x')].some((x) => {
      const r = x.getBoundingClientRect()
      return [r.top + 4, r.bottom - 4].some((y) => !el.contains(document.elementFromPoint(r.left + r.width / 2, y)))
    }))
    assert(!cut, `${when}: the opened attachment goes out of the page`)
  }
  await inside('Opened')
  await page.screenshot({ path: `${out}/pick-peek-new-chat.png` })
  await peek.locator('textarea').fill(Array.from({ length: 60 }, (_, i) => `줄 ${i}`).join('\n'))
  await inside('With a long text')
})

await caseOf('pick-on-other-pages', async (page) => {
  // 자기 메뉴가 없는 화면(소개)의 글도 고르면 「대화에 첨부」가 뜨고, 누르기 전에는 아무것도 붙지 않는다 (12/26, PagePick.tsx). 예제에는 대화가 없어 받을 대화를 하나 만든다
  const made = await api.post('/api/agent-chats', { data: { rid, text: '고른 글을 받을 대화', scope: { kind: 'project' }, mode: 'edit' } })
  assert(made.ok(), 'The sandbox conversation was not made')
  // 소개의 글 한 장은 앱 고치기 대화의 칸, 피드백은 모든 곳의 대화가 보이는 칸이다: 둘 다 붙인 것이 그 화면의 입력란에 보여야 한다
  // dy: 첫 줄 글자의 높이
  for (const [hash, text, dy] of [['#/about/agents/chat-input', page.locator('[data-ui="소개"] li', { hasText: '입력란 하나에서 다 합니다' }), 10], ['#/feedback', page.locator('.fbp-cell-text'), 21]]) {
    await page.goto(new URL(hash, base).href)
    await text.first().waitFor()
    await text.first().scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    const b = await text.first().boundingBox()
    assert(b, `The text is not on screen: ${hash}`)
    const before = await page.locator('.ac-tile.has-note').count()
    await page.mouse.move(b.x + 14, b.y + dy)
    await page.mouse.down()
    await page.mouse.move(b.x + 120, b.y + dy, { steps: 6 })
    await page.mouse.up()
    const menu = page.locator('[data-ui="고른 글 메뉴"]')
    await menu.waitFor()
    assert.deepEqual((await menu.locator('button').allInnerTexts()).map((s) => s.trim()), ['대화에 첨부'])
    // 앱 저장소의 main을 읽지 못하는 곳(CI)에서는 두 화면이 같은 칸을 쓴다: 앞 화면에서 붙인 칩이 남아 있으므로 화면마다 다른 말로 가린다
    const ask = `${hash}의 말이 무슨 뜻인가?`, tile = page.locator('[data-ui="에이전트 패널"] .ac-tile.has-note', { hasText: ask }).filter({ visible: true })
    assert.equal(await page.locator('.ac-tile.has-note').count(), before, 'Something was attached before the button was pressed')
    await menu.locator('button').click()
    await page.locator('[data-ui="고른 글 첨부 칸"] textarea').fill(ask)
    await page.locator('[data-ui="첨부하기"]').click()
    await tile.waitFor()
    await page.screenshot({ path: `${out}/pick-on-other-pages${hash.replace(/[#/]+/g, '-')}.png` })
  }
})

// 프로젝트에서 연 개념노트의 글은 옆에 있는 그 프로젝트의 대화에 붙고, 화면을 옮기지 않는다. 어느 저장소의 글인지 앞에 적는다
await caseOf('pick-concept', async (page) => {
  const at = `#/r/${rid}/c/planar-graph`
  await page.goto(new URL(at, base).href)
  const first = await page.locator('.note-ask p').filter({ visible: true }).first().innerText()
  await pickText(page, first.slice(0, 8))
  await page.locator('[data-ui="대화에 첨부"]').click()
  await page.locator('[data-ui="고른 글 첨부 칸"] textarea').fill('이 정의를 쓰나?')
  await page.locator('[data-ui="받을 대화"]').click()
  await page.locator('.pick-chat-new').click()
  await page.locator('[data-ui="첨부하기"]').click()
  const tile = page.locator('[data-ui="에이전트 패널"] [data-ui="첨부 칩"].has-note')
  await tile.waitFor()
  assert.match(await tile.innerText(), /이 정의를 쓰나/)
  assert.equal(new URL(page.url()).hash, at, 'Attaching moved away from the concept note')
  await page.screenshot({ path: `${out}/pick-concept.png` })
})

/** 노트의 문단에서 from 글의 처음부터 to 글의 끝까지 고르고 마우스를 뗀 것처럼 알린다. to가 null이면 문단을 세 번 누른다 */
async function pickRange(page, text, to) {
  const para = page.locator('.note-ask p', { hasText: text }).filter({ visible: true }).first()
  await para.waitFor()
  await page.waitForTimeout(500)
  if (to === null) { await para.click({ clickCount: 3, position: { x: 30, y: 10 } }); return }
  await para.evaluate((p, end) => {
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
    let last = null, at = 0
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = (n.textContent ?? '').lastIndexOf(end)
      if (i >= 0) { last = n; at = i + end.length }
    }
    if (!last) throw new Error(`No text ${end} in the paragraph`)
    getSelection()?.setBaseAndExtent(p, 0, last, at)
    p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  }, to)
}

// 인용 번호까지 고르거나 문단을 세 번 눌러도(고른 범위가 다음 문단 · 수식의 처음에 닿는다) 메뉴가 뜨고, 남긴 기록은 원문의 그 자리를 가리킨다 (12/26 22:16)
await caseOf('pick-ends', async (page, posted) => {
  const menu = page.locator('[data-ui="고른 글 메뉴"]')
  /** @type {[string, string | null, RegExp][]} */
  const cases = [
    ['차수 5인 꼭짓점', '[1]', /^차수 5인[\s\S]*다시 적는다 \[@doe2004structure\]$/],
    ['삼각분할에서 차수의', null, /^이고, 삼각분할에서[\s\S]*갈라진다\.$/],
    ['다시 칠한 색칠은', null, /^다시 칠한 색칠은[\s\S]*쓸 수 있다 \[@lorem1988sufficiency\]\./],
  ]
  for (const [text, to, quote] of cases) {
    await page.goto('about:blank')
    await page.goto(new URL(NOTE, base).href)
    await pickRange(page, text, to)
    await menu.waitFor().catch(() => { throw new Error(`No menu for ${text} → ${to ?? 'triple click'}`) })
    if (to) await page.screenshot({ path: `${out}/pick-ends.png` })
    await page.locator('[data-ui="기록 남기기"]').click()
    await page.locator('[data-ui="고른 글 기록 칸"] textarea').fill('확인')
    await page.locator('[data-ui="고른 글 기록 칸"] textarea').press('Meta+Enter')
    await page.getByText('기록에 남김').waitFor()
    const sent = posted.at(-1)
    assert.match(sent.quote, quote)
    assert(sent.line > 0, 'The record lost its place in the note')
  }
  // 원문에서 자리를 찾지 못하는 글(인용 번호만)은 줄 없이 보이는 글만 가리키고, 색은 칠하지 못한다
  await page.locator('.note-ask .ob-cite', { hasText: '[1]' }).filter({ visible: true }).first().evaluate((cite) => {
    getSelection()?.selectAllChildren(cite)
    cite.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  await menu.waitFor()
  assert(await menu.locator('button[disabled]').count() > 0, 'A highlight without a place in the note is offered')
  await page.locator('[data-ui="기록 남기기"]').click()
  await page.locator('[data-ui="고른 글 기록 칸"] textarea').fill('번호만')
  await page.locator('[data-ui="고른 글 기록 칸"] textarea').press('Meta+Enter')
  for (let i = 0; i < 50 && posted.length <= cases.length; i++) await page.waitForTimeout(100)
  assert.equal(posted.at(-1).quote, '[1]')
  assert.equal(posted.at(-1).line, undefined)
})

/** 기록 종류 알약을 열어 종류를 고른다 */
async function pickKind(page, box, kind) {
  await box.locator('[data-ui="기록 종류 고르기"]').click()
  await page.locator('[data-ui="기록 종류 고르기 항목"] button', { hasText: kind }).click()
  await page.locator('[data-ui="기록 종류 고르기 항목"]').waitFor({ state: 'detached' })
}

// 오른쪽 기록 칸이 숨은 채로 그려진 뒤 열려도 글 칸은 두 줄이고, 좁아도 아랫줄이 겹치지 않는다 (12/28: 글 칸이 높이 0으로 굳고 종류가 겹쳤다)
await caseOf('record-box-opened-late', async (page) => {
  await page.goto(new URL(NOTE, base).href)
  const rail = (mode) => page.locator(`[data-ui="오른쪽 레일"] button[data-mode="${mode}"]`)
  await rail('agent').click()
  await page.locator('[data-ui="에이전트 패널"]').waitFor()
  await page.locator('[data-ui="적기 칸"]').waitFor({ state: 'attached' })
  assert(!await page.locator('[data-ui="적기 칸"]').isVisible(), 'The record box is not hidden behind the agent panel')
  await rail('records').click()
  const box = page.locator('[data-ui="적기 칸"]'), area = box.locator('textarea')
  await area.waitFor()
  const look = () => box.evaluate((el) => {
    const area = el.querySelector('textarea'), line = parseFloat(getComputedStyle(area).lineHeight)
    const parts = [...el.querySelectorAll('.record-composer-actions > :not(.sp)')].map((x) => x.getBoundingClientRect())
    const pill = el.querySelector('[data-ui="기록 종류 고르기"]')
    return { lines: area.clientHeight / line, apart: parts.every((r, i) => !i || r.left >= parts[i - 1].right), cut: pill.scrollWidth > pill.clientWidth + 1 }
  })
  const check = async (when) => {
    const now = await look()
    assert(now.lines >= 2, `${when}: the text area shows ${now.lines} lines`)
    assert(now.apart && !now.cut, `${when}: the row below overlaps or cuts the kind`)
  }
  await check('Opened after another panel')
  await area.fill('하나\n둘\n셋\n넷')
  assert((await look()).lines >= 4, 'The text area does not grow')
  // 쓰던 글이 있는 채로 숨었다 열려도 높이가 남고, 비우면 두 줄로 돌아온다
  await rail('agent').click()
  await rail('records').click()
  await area.waitFor()
  assert((await look()).lines >= 4, 'The text area lost its height while hidden')
  await area.fill('')
  await check('Emptied')
  await pickKind(page, box, '질문')
  await box.locator('.record-agent-pill').waitFor()
  await check('Question')
  for (const width of [280, 322, 480]) {
    await box.evaluate((el, w) => { el.style.width = `${w}px` }, width)
    await check(`${width}px wide`)
  }
  await box.evaluate((el) => { el.style.width = '' })
  await page.screenshot({ path: `${out}/record-box-opened-late.png` })
})

// 댓글을 적다가 다른 칸을 열고 다른 노트에 다녀오면 댓글 입력란이 숨은 채로 그려진다. 그 뒤에 열어도 적던 글이 다 보인다 (12/28: 같은 까닭으로 높이 0이 되었다)
await caseOf('reply-box-opened-late', async (page) => {
  const there = new URL(`#/r/${rid}/w/${encodeURIComponent('workbench/topics/kempe/list-coloring/note.md')}`, base).href
  await page.goto(there)
  const rail = (mode) => page.locator(`[data-ui="오른쪽 레일"] button[data-mode="${mode}"]`)
  const reply = page.locator('[data-ui="적기 목록"] [data-ui="이어 쓰기"]'), area = reply.locator('textarea')
  await rail('records').click()
  await page.locator('[data-ui="적기 목록"] [data-ui="기록 펼치기"]').first().click()
  await area.waitFor()
  const lines = () => area.evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))
  assert(await lines() >= 1, 'The empty reply box shows less than one line')
  await area.fill('하나\n둘\n셋')
  await rail('agent').click()
  await page.locator('[data-ui="에이전트 패널"]').waitFor()
  await page.goto(new URL(NOTE, base).href)
  await reply.waitFor({ state: 'detached' })
  await page.goto(there)
  await reply.waitFor({ state: 'attached' })
  assert(!await reply.isVisible(), 'The reply box is not hidden behind the agent panel')
  await rail('records').click()
  await reply.waitFor()
  await page.waitForTimeout(100) // 보인 뒤 다시 재는 것은 다음 그리기 때
  assert.equal(await area.inputValue(), '하나\n둘\n셋', 'The unsent reply was lost')
  assert(await lines() >= 3, `The reply box shows ${await lines()} of 3 lines`)
  await area.fill('')
  assert(await lines() >= 1, 'The emptied reply box shows less than one line')
  await page.screenshot({ path: `${out}/reply-box-opened-late.png` })
})

await caseOf('pick-record', async (page, posted) => {
  await page.goto(new URL(NOTE, base).href)
  // 오른쪽에 에이전트를 펼쳐 둔다: 기록을 남겨도 그대로여야 한다
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
  await page.locator('[data-ui="에이전트 패널"]').waitFor()
  await pickText(page)
  await page.locator('[data-ui="기록 남기기"]').click()
  const box = page.locator('[data-ui="고른 글 기록 칸"]'), area = box.locator('textarea')
  await area.waitFor()
  // @ 목록은 에이전트와 글에 넣을 링크 두 묶음이고, ↓는 묶음을 건너 이어진다. 할 일이면 링크만, 이름 없이 (12/27)
  await page.keyboard.type('@')
  const groups = page.locator('[data-ui="붙이기 메뉴"] [role="group"]')
  await groups.nth(1).locator('[role="option"]').first().waitFor()
  assert.deepEqual(await groups.nth(0).locator('[role="option"]').allInnerTexts(), ['@Claude', '@Codex', '@Gemini'])
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  assert.equal(await groups.nth(1).locator('[role="option"]').first().getAttribute('aria-selected'), 'true', 'The arrow did not cross into the links')
  await area.fill('')
  await pickKind(page, box, '할 일')
  await area.pressSequentially('@')
  await page.locator('[data-ui="붙이기 메뉴"] [role="option"]').first().waitFor()
  assert.equal(await groups.count(), 0, 'A list of only links has group names')
  await area.fill('')
  await pickKind(page, box, '메모')
  await area.focus()
  await page.keyboard.type('@codex 왜 그런가?')
  await box.locator('.record-agent-pill', { hasText: 'Codex' }).waitFor()
  assert.equal(await area.inputValue(), '왜 그런가?', 'The call stayed in the text')
  assert.equal((await box.locator('[data-ui="기록 종류 고르기"]').innerText()).trim(), '질문')
  // 할 일로 바꾸면 알약이 빠지고, 질문으로 돌아오면 마지막에 부른 에이전트가 붙는다
  await pickKind(page, box, '할 일')
  assert.equal(await box.locator('.record-agent-pill').count(), 0, 'A to-do still calls an agent')
  await pickKind(page, box, '질문')
  await box.locator('.record-agent-pill', { hasText: 'Codex' }).waitFor()
  await area.press('Meta+Enter')
  await page.getByText('기록에 남김').waitFor()
  assert.equal(await box.count(), 0, 'The box stayed open')
  assert(await page.locator('[data-ui="에이전트 패널"]').isVisible(), 'Saving a record replaced the open conversation')
  assert.equal(posted.length, 1)
  assert.match(posted[0].text, /^@codex 왜 그런가\?/)
  assert.match(posted[0].quote, /바꾸기/)
})

// 프로젝트의 대화에서 고른 글도 「기록」으로 남는다 (12/26 「일반적인 대화에서도」): 색 없이 그 프로젝트의 기록에, 대화의 링크와 함께. 라이브러리의 대화는 첨부만
await caseOf('pick-chat', async (page, posted) => {
  const answerOf = async (body) => {
    const made = await api.post('/api/agent-chats', { data: { mode: 'edit', ...body } })
    assert(made.ok(), 'The sandbox conversation was not made')
    const { id } = (await made.json()).chat
    for (let i = 0; i < 100; i++) {
      const { chat } = await (await api.get(`/api/agent-chats/${id}`)).json()
      const ask = chat.items.find((x) => x.kind === 'ask' && !x.answer)
      if (ask) await api.post(`/api/agent-chats/${id}/answer`, { data: { ask: ask.id, answer: 'allow' } })
      if (chat.state === 'idle' || chat.state === 'done') break
      await page.waitForTimeout(150)
    }
    await page.goto(new URL(`#/agent/${id}`, base).href)
    const answer = page.locator('[data-ui="에이전트 답"] p').filter({ visible: true }).last()
    await answer.waitFor()
    await page.waitForTimeout(800)
    const b = await answer.boundingBox()
    assert(b, 'The answer is not on screen')
    await page.mouse.move(b.x + 2, b.y + 10)
    await page.mouse.down()
    await page.mouse.move(b.x + 90, b.y + 10, { steps: 6 })
    await page.mouse.up()
    await page.locator('[data-ui="고른 글 메뉴"]').waitFor()
    return id
  }
  const names = async () => (await page.locator('[data-ui="고른 글 메뉴"] > button').allInnerTexts()).map((s) => s.trim())
  await answerOf({ rid: '_library', text: '정의를 확인해 줘', scope: { kind: 'project' } })
  assert(!(await names()).includes('기록'), 'A conversation outside a project offers a record')
  const id = await answerOf({ rid, text: '확인 계산을 차수 5까지 돌려 줘', scope: { kind: 'project' } })
  assert.deepEqual((await names()).slice(0, 2), ['대화에 첨부', '기록'])
  await page.locator('[data-ui="기록 남기기"]').click()
  const box = page.locator('[data-ui="고른 글 기록 칸"]'), area = box.locator('textarea')
  await area.fill('차수 6도 확인')
  assert.equal(await box.locator('.record-attached button').count(), 0, 'A color is offered for conversation text')
  await area.press('Meta+Enter')
  await page.getByText('기록에 남김').waitFor()
  assert.equal(new URL(page.url()).hash, `#/agent/${id}`, 'Saving moved away from the conversation')
  assert.equal(posted.length, 1)
  assert(posted[0].quote, 'The selected text is missing')
  assert.equal(posted[0].color, undefined)
  assert(posted[0].text.startsWith('차수 6도 확인\n\n[') && posted[0].text.endsWith(`](#/agent/${id})`), posted[0].text)
  // 가로챈 그 글을 예제에 실제로 남기고, 기록 화면의 카드에서 링크를 누르면 그 대화가 열린다
  const kept = await api.post(`/api/researches/${rid}/comments/project`, { data: posted[0] })
  assert(kept.ok(), 'The sandbox record was not saved')
  await page.goto(new URL(`#/r/${rid}/records`, base).href)
  // 접힌 카드는 링크의 이름만 보이고, 누르면 펼쳐져 링크를 누를 수 있다
  const tile = page.locator('[data-ui="작은 기록 카드"]', { hasText: '차수 6도 확인' }).filter({ visible: true })
  await tile.waitFor()
  assert.doesNotMatch(await tile.innerText(), /#\/agent\//, 'The folded card shows the raw link')
  await page.screenshot({ path: `${out}/pick-chat-tile.png` })
  await tile.locator('[data-ui="기록 펼치기"]').click()
  const link = page.locator('[data-ui="기록 줄"]', { hasText: '차수 6도 확인' }).filter({ visible: true }).locator('a', { hasText: '대화 · ' })
  await link.waitFor()
  await page.screenshot({ path: `${out}/pick-chat-card.png` })
  await link.click()
  await page.waitForURL((url) => url.hash === `#/agent/${id}`)
  await page.locator('[data-ui="에이전트 답"]').filter({ visible: true }).first().waitFor()
})

// 크게 본 시안 옆 대화에서도 고른 글이 붙는다 (12/27 피드백): 메뉴가 창 위에 하나만 뜨고, 적은 말과 함께 창 안의 입력란에 붙고, 창을 닫으면 원래 입력란에 하나로 남는다
await caseOf('pick-in-picture-chat', async (page) => {
  const made = await api.post('/api/agent-chats', { data: { rid: '_app', text: '노트 머리줄의 내보내기 메뉴가 화면 오른쪽에서 잘린다', mode: 'edit' } })
  assert(made.ok(), 'The sandbox conversation was not made')
  const { id } = (await made.json()).chat
  for (let i = 0; i < 100 && (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) await page.waitForTimeout(150)
  await page.goto(new URL(`#/agent/${id}`, base).href)
  await page.locator('[data-ui="시안"] .ac-mockup-pic').first().click()
  const side = page.locator('[data-ui="그림 대화"]')
  await side.locator('textarea').waitFor()
  await page.waitForTimeout(800)
  const answer = side.locator('[data-ui="에이전트 답"] p').filter({ visible: true }).last()
  await answer.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // 늦게 뜬 그림이 줄을 밀 수 있다: 자리가 멈춘 뒤에 끈다
  let b = null
  for (let still = 0, i = 0; still < 4 && i < 50; i++) {
    await page.waitForTimeout(100)
    const now = await answer.boundingBox()
    still = b && now && b.x === now.x && b.y === now.y ? still + 1 : 0
    b = now
  }
  assert(b, 'The answer beside the picture is not on screen')
  await page.mouse.move(b.x + 2, b.y + 10)
  await page.mouse.down()
  await page.mouse.move(b.x + 90, b.y + 10, { steps: 6 })
  await page.mouse.up()
  const menu = page.locator('[data-ui="고른 글 메뉴"]')
  await menu.first().waitFor()
  assert.equal(await menu.count(), 1, 'The conversation behind the picture also offers its menu')
  await page.screenshot({ path: `${out}/pick-in-picture-chat-menu.png` })
  await menu.locator('[data-ui="대화에 첨부"]').click()
  const area = page.locator('[data-ui="고른 글 첨부 칸"] textarea')
  await area.fill('이것도 통일하자')
  await area.press('Meta+Enter')
  await side.locator('[data-ui="첨부 칩"].has-note', { hasText: '이것도 통일하자' }).waitFor()
  await page.locator('[data-ui="그림 크게 보기"] .gallery-head-side').getByRole('button', { name: '닫기', exact: true }).click()
  await side.waitFor({ state: 'detached' })
  const kept = page.locator('[data-ui="첨부 칩"].has-note', { hasText: '이것도 통일하자' })
  await kept.waitFor()
  assert.equal(await kept.count(), 1, 'The attachment did not stay once in the conversation')
})

// 피드백 보고서 아래와 오른쪽 사이드바에 같은 대화가 있으면, 보고서에서 고른 글은 사이드바의 입력란에만 붙는다 (12/31 피드백).
// 사이드바에 그 대화가 없으면 첨부가 거기서 열고 붙인다
for (const opened of [true, false]) await caseOf(opened ? 'pick-feedback-side-open' : 'pick-feedback-side-closed', async (page) => {
  const ITEM = '2026-10-04 14:30', title = '보고서 옆 대화'
  const made = await api.post('/api/agent-chats', { data: { rid: '_app', text: '카드 지우기 시안을 만들어 줘', mode: 'edit' } })
  assert(made.ok(), 'The sandbox conversation was not made')
  const { id } = (await made.json()).chat
  for (let i = 0; i < 100 && (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) await page.waitForTimeout(150)
  const patch = (url, change) => page.route(url, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch()
    return route.fulfill({ response: res, json: change(await res.json()) })
  })
  await patch(/\/api\/settings\/agents$/, (b) => ({ ...b, feedback: 'instant' }))
  await patch(/\/api\/agent-chats(\?|$)/, (b) => ({ ...b, chats: b.chats.map((c) => (c.id === id ? { ...c, title, feedback: `${ITEM} 홈 › 프로젝트 카드` } : c)) }))
  await page.route(/\/api\/feedback\/links\?/, (route) => route.fulfill({ json: { links: [{ chat: id, title, role: 'owner' }] } }))
  await page.goto(new URL('#/feedback', base).href)
  await page.locator(`[data-ui="피드백 줄"][data-ui-item^="${ITEM}"]`).first().click()
  const below = page.locator('.fbp-own'), side = page.locator('[data-ui="에이전트 사이드바"]')
  await below.locator('textarea').waitFor()
  if (opened) {
    await page.locator('[data-ui="관련 대화 링크"]').click()
    await side.locator('[data-ui="에이전트 대화"] textarea').waitFor()
  }
  const cell = page.locator('[data-ui="처리 요약"] dd').first()
  await cell.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await cell.evaluate((el) => {
    getSelection()?.selectAllChildren(el)
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  await page.locator('[data-ui="고른 글 메뉴"] [data-ui="대화에 첨부"]').click()
  if (!opened) {
    await page.locator('[data-ui="받을 대화"]').click()
    await page.locator('.pick-chats').getByRole('menuitemradio', { name: title }).click()
  }
  const area = page.locator('[data-ui="고른 글 첨부 칸"] textarea')
  await area.fill('이 줄이 이상하다')
  await area.press('Meta+Enter')
  await page.locator('[data-ui="첨부 칩"].has-note', { hasText: '이 줄이 이상하다' }).first().waitFor()
  await page.screenshot({ path: `${out}/${opened ? 'pick-feedback-side-open' : 'pick-feedback-side-closed'}.png` })
  assert.equal(await below.locator('[data-ui="첨부 칩"]').count(), 0, 'The attachment went to the input under the report')
  assert.equal(await side.locator('[data-ui="첨부 칩"].has-note').count(), 1, 'The attachment is not once in the sidebar input')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

process.exit(failed ? 1 : 0)
