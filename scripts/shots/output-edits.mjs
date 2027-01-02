import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 작업물 탭의 보기 · 수정 · 댓글 (명세 122 C1 · C3 · C5 · C6 · C7 · C10 · C11 · C12):
// 「보기」에서는 손으로 고쳐지지 않고, 표는 고친 칸만 바뀌고, svg의 레전드와 제목은 끈 만큼만 바뀌며 그 안의 스크립트는 돌지 않고,
// 노트에 넣은 그림이 그 노트에 보이고, 댓글은 위치와 함께 대화로만 가는지.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/output-edits.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/output-edits.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/output-edits')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id, at = `/api/researches/${encodeURIComponent(rid)}/outputs`
const MD = '2026-11-30-kempe-sec2', CSV = '2026-11-28-planar-graphs', SVG = '2026-12-01-color-swaps', HTML = '2026-12-02-recolor-mockup'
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
  finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}

const ok = async (response, what) => { assert(response.ok(), `${what}: ${response.status()} ${await response.text()}`); return response }
const row = async (id) => (await (await api.get(at)).json()).outputs.find((o) => o.id === id)
const text = async (id, v) => (await ok(await api.get(`${at}/${id}/file${v ? `?v=${v}` : ''}`), `Reading ${id}`)).text()
const put = async (id, body) => ok(await api.put(`${at}/${id}/text`, { data: { baseHash: (await row(id)).hash, text: body } }), `Writing ${id}`)
const eventually = async (check, message) => { for (let i = 0; i < 60; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)) } assert.fail(message) }
const tab = (page) => page.locator('[data-ui="작업물 탭"]')
const openTab = async (page, id) => { await page.goto(new URL(`#/r/${rid}/outputs/${id}`, base).href); await tab(page).locator('[data-ui="알약 막대"]').first().waitFor() }
const save = async (page, id, count) => {
  await tab(page).locator('[data-ui="작업물 저장"]').click()
  await eventually(async () => (await row(id)).versions.length > count, 'Saving did not make a version')
  assert.equal((await row(id)).versions.length, count + 1, 'Saving did not make exactly one version')
  // 서버에 판이 생겨도 앱은 아직 저장 중이다. 그때 다른 작업물을 열면 앞 탭이 남는다 (Workspace.tsx의 keep)
  await tab(page).locator('[data-ui="작업물 저장"]:disabled').filter({ hasText: /^저장$/ }).waitFor()
}
/**
 * 슬라이드 틀 안의 것이 화면에서 있는 자리. 틀은 줄여 그려져(transform) Playwright의 click이 자리를 잘못 잡는다.
 * 틀은 열린 뒤 칸에 맞춰 폭이 바뀐다: 안팎의 폭이 같고 자리가 더 움직이지 않을 때 잰다 (그 전에 재면 옆의 것을 누른다)
 */
const placeIn = async (page, x) => {
  let last = '', got = { x: 0, y: 0, width: 0, height: 0 }
  await eventually(async () => {
    const at = await x.evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, all: innerWidth } })
    const f = await tab(page).locator('iframe[src*="slide-frame"]').evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, all: e.clientWidth } })
    const k = f.w / f.all, was = last
    got = { x: f.x + at.x * k, y: f.y + at.y * k, width: at.w * k, height: at.h * k }
    last = JSON.stringify(got)
    return at.all === f.all && last === was
  }, 'The slide frame does not settle')
  return got
}
/**
 * 틀 안의 것을 누르고 그 자리를 돌려준다. 재고 누르는 사이에 틀이 움직이면 빈 곳을 누른다 (CI에서 막대의 굵게가 나타나지 않던 까닭).
 * 그래서 누른 뒤 다시 재어 자리가 달라졌을 때만 다시 누른다: 자리가 그대로인데 앱이 받지 않은 것은 가리지 않는다
 */
const press = async (page, x) => {
  for (let i = 0; i < 5; i++) {
    const b = await placeIn(page, x)
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    const now = await placeIn(page, x)
    if (Math.abs(now.x - b.x) < 1 && Math.abs(now.y - b.y) < 1 && Math.abs(now.width - b.width) < 1 && Math.abs(now.height - b.height) < 1) return now
  }
  assert.fail('The slide frame keeps moving while it is pressed')
}
/** 누른 글이 키를 받을 때까지: 글을 빗나가 눌렀거나 초점이 틀로 아직 넘어가지 않았으면 친 글이 사라진다 */
const takesKeys = (x) => eventually(() => x.evaluate((e) => document.hasFocus() && document.activeElement === e), 'The pressed text does not take the keys')

/** 막대의 단추가 모두 한 줄에 있고 화면 밖으로 나가지 않는가 */
const oneLine = (page) => tab(page).locator('[data-ui="알약 막대"]').first().evaluate((el) => {
  const shown = [...el.querySelectorAll('button')].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect())
  return shown.length > 0 && shown.every((b) => Math.abs((b.top + b.bottom) / 2 - (shown[0].top + shown[0].bottom) / 2) < 4 && b.left >= -1 && b.right <= innerWidth + 1)
})
/** 예제에 없는 형식을 임시 폴더에서 건넨다 */
async function hand(name, body, kind = 'figure') {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rw-output-edits-')), file = path.join(dir, name)
  await fs.writeFile(file, body)
  try { return (await (await ok(await api.post(at, { data: { path: file, name, description: 'Sample for the bar', kind } }), `Handing over ${name}`)).json()).output.id } finally { await fs.rm(dir, { recursive: true, force: true }) }
}
// 명세 169: 슬라이드는 장마다 한 쪽으로 인쇄하고, tex 슬라이드의 「수정」은 묻고 나서 부탁한다
await caseOf('slides-export-and-remake', async (page) => {
  const deck = (texts, meta) => `<!doctype html><html><head>${meta ? '<meta name="hz:slide-selector" content=".slide">' : ''}<style>body{margin:0;height:100vh;overflow:hidden}.slide{display:none;position:absolute;left:50%;top:50%;width:960px;height:540px;transform:translate(-50%,-50%) scale(.8)}.slide.on{display:flex}</style></head><body><nav>menu</nav><main>${texts.map((x, i) => `<section class="slide${i ? '' : ' on'}"><p${meta ? ` data-text-path="${i}"` : ''}>${x}</p></section>`).join('')}</main></body></html>`
  const id = await hand('deck-print.html', deck(['one', 'two', 'three'], true))
  await put(id, deck(['one', 'two changed', 'three'], true))
  const doc = await (await ok(await api.get(`${at}/${id}/file?view=print`), 'Print page')).text()
  const inner = (/srcdoc="([^"]*)"/.exec(doc)?.[1] ?? '').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
  const paper = await page.context().newPage()
  await paper.addInitScript(() => { window.print = () => { document.documentElement.dataset.printed = '1' } })
  await paper.route('**/print-page', (r) => r.fulfill({ contentType: 'text/html', body: inner }))
  await paper.goto(new URL('/print-page', base).href)
  await paper.locator('html[data-printed]').waitFor({ state: 'attached' })
  const pdf = await paper.pdf({ preferCSSPageSize: true, path: `${out}/deck.pdf` })
  assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length, 3, 'Each slide must be one page')
  assert.equal((await paper.locator('body').innerText()).replace(/\s+/g, ' ').trim(), 'one two changed three', 'Only the slides are printed, with the saved words')
  await paper.close()

  // 앱의 ⋯에서 누르면 보이지 않는 틀이 인쇄 창을 연다
  await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.printed = '1' } })
  await openTab(page, id)
  await tab(page).locator('[data-ui="막대 메뉴"]').first().click()
  await page.screenshot({ path: `${out}/slides-export-menu.png` })
  await page.locator('[data-ui="PDF로 내보내기"]').click()
  await eventually(async () => (await Promise.all(page.frames().map((f) => f.evaluate(() => document.documentElement.dataset.printed).catch(() => undefined)))).includes('1'), 'The print window did not open')

  const asked = []
  await page.route('**/api/agent-chats**', async (r) => { if (r.request().method() === 'POST') { asked.push(r.request().postDataJSON()); await r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stopped by the test"}' }) } else await r.continue() })
  const beamer = await hand('talk.tex', '\\documentclass{beamer}\n\\begin{document}\n\\end{document}\n', 'other')
  await openTab(page, beamer)
  await tab(page).locator('[data-ui="작업물 편집"]').click()
  const dialog = page.locator('[data-ui="고칠 수 있는 판 부탁 창"]')
  await dialog.waitFor()
  await page.screenshot({ path: `${out}/remake-dialog.png` })
  await dialog.getByRole('button', { name: '취소' }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.equal(asked.length, 0, 'Cancelling must not ask the agent')
  await tab(page).locator('[data-ui="작업물 편집"]').click()
  await dialog.locator('[data-ui="고칠 수 있는 판 보내기"]').click()
  await eventually(() => asked.length === 1, 'The request did not go out')
  assert.match(asked[0].text, /talk\.tex[\s\S]*class="slide"/)
  await dialog.locator('[data-ui="원본 글 수정"]').click()
  await tab(page).locator('.cm-editor').waitFor()
})
// 명세 169: 에이전트가 주소를 붙이지 않은 쪽도 앱이 글과 상자를 찾아 고친다. 시안은 댓글이 기본이고 ⋯의 「직접 수정」으로만 고친다
await caseOf('plain-page-edit', async (page) => {
  const css = 'body{margin:0;font-family:system-ui,sans-serif;background:#f6f7f9;color:#1f2937}main{max-width:760px;margin:48px auto}h1{font-size:28px}.row{display:flex;gap:16px}.card{flex:1;background:#fff;border:1px solid #d9dde3;border-radius:12px;padding:20px}button{padding:8px 16px;border-radius:8px;border:0;background:#25364f;color:#fff}'
  const mock = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><main><h1>설정 화면</h1><p>연구에서 쓰는 <b>기본값</b>을 고릅니다.</p><div class="row"><div class="card"><h2>보고서</h2><p>형식: 자동</p><button>바꾸기</button></div><div class="card"><h2>표</h2><p>형식: 자동</p><button>바꾸기</button></div></div></main></body></html>`
  const id = await hand('설정 시안.html', mock, 'mockup')
  await openTab(page, id)
  assert.equal(await tab(page).locator('[data-ui="작업물 편집"]').count(), 0, 'A mockup has no Edit in the bar')
  await tab(page).locator('[data-ui="막대 메뉴"]').first().click()
  await page.screenshot({ path: `${out}/mockup-menu.png` })
  await page.locator('[data-ui="시안 직접 수정"]').click()
  const inner = tab(page).frameLocator('iframe[src*="slide-frame"]').frameLocator('iframe')
  const bold = tab(page).locator('[data-ui="슬라이드 글 굵게"]'), undo = tab(page).locator('[data-ui="슬라이드 되돌리기"]')
  await inner.locator('h2[data-rw-n]').first().waitFor()
  assert.deepEqual([await bold.isVisible(), await undo.isVisible()], [false, false], 'Nothing is picked, so the bar has no text tools')
  const seat = await tab(page).locator('[data-ui="작업물 저장"]').boundingBox()
  await press(page, inner.locator('h2[data-rw-n]', { hasText: '보고서' }))
  await takesKeys(inner.locator('h2[data-rw-n]', { hasText: '보고서' }))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('문서')
  await bold.waitFor()
  await undo.waitFor()
  assert.equal((await tab(page).locator('[data-ui="작업물 저장"]').boundingBox()).x, seat.x, 'Save stays in place when the text tools appear')
  // 글의 테두리를 끌어 옮긴다
  const button = inner.locator('button[data-rw-n]').nth(1)
  const b = await press(page, button)
  await page.mouse.move(b.x + b.width / 2, b.y - 3); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 60, b.y + 27, { steps: 8 }); await page.mouse.up()
  await page.screenshot({ path: `${out}/mockup-edit.png` })
  await save(page, id, 1)
  const now = await text(id)
  assert(now.includes('<h2>문서</h2>') && !now.includes('data-text-path') && !now.includes('data-rw-'), `Only the words change: ${now}`)
  assert.match(now, /<button style="translate: \d+px \d+px">바꾸기<\/button><\/div><\/div><\/main>/, 'The box moved')
  assert.equal(now.replace('<h2>문서</h2>', '<h2>보고서</h2>').replace(/ style="translate: [^"]*"/, ''), mock, 'Nothing else changed')

  const deck = await hand('plain-slides.html', `<!doctype html><html><head><style>body{margin:0}.slide{position:relative;width:960px;height:540px}</style></head><body><section class="slide"><h1>one</h1></section><section class="slide"><h1>two</h1></section></body></html>`, 'mockup')
  await openTab(page, deck)
  await tab(page).locator('[data-ui="작업물 편집"]').click()
  await press(page, inner.locator('h1[data-rw-n]', { hasText: 'one' }))
  await takesKeys(inner.locator('h1[data-rw-n]', { hasText: 'one' }))
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('first')
  await tab(page).locator('[data-ui="슬라이드 줄"]').waitFor()
  await save(page, deck, 1)
  assert((await text(deck)).includes('<section class="slide"><h1>first</h1></section><section class="slide"><h1>two</h1></section>'), 'The slide text changed')
})
// 주소가 없는 쪽에서 글 전체를 굵게 하면 태그가 하나 는다. 그 뒤에 고른 상자를 지워도 그 상자만 없어진다 (12/30)
await caseOf('slide-bold-then-drop', async (page) => {
  const inner = tab(page).frameLocator('iframe[src*="slide-frame"]').frameLocator('iframe'), bold = tab(page).locator('[data-ui="슬라이드 글 굵게"]')
  const three = await hand('bold-slides.html', `<!doctype html><html><head><style>body{margin:0}.slide{position:relative;width:960px;height:540px}</style></head><body><section class="slide"><p>one</p><p>two</p><p>three</p><p>four</p></section></body></html>`, 'mockup')
  await openTab(page, three)
  await tab(page).locator('[data-ui="작업물 편집"]').click()
  await press(page, inner.locator('p[data-rw-n]', { hasText: 'one' }))
  await takesKeys(inner.locator('p[data-rw-n]', { hasText: 'one' }))
  await page.keyboard.press('ControlOrMeta+a')
  await bold.click()
  await inner.locator('p span', { hasText: 'one' }).waitFor()
  await press(page, inner.locator('p[data-rw-n]', { hasText: 'three' }))
  await tab(page).locator('[data-ui="슬라이드 추가"]').click()
  await page.locator('[data-ui="상자 삭제"]').click()
  await inner.locator('p', { hasText: 'three' }).waitFor({ state: 'detached' })
  await save(page, three, 1)
  assert((await text(three)).includes('<section class="slide"><p><span style="font-weight: 700">one</span></p><p>two</p><p>four</p></section>'), `Only the picked box is removed: ${await text(three)}`)
})
// 스크립트가 그린 글(수식 · 쪽 번호)은 고치지 않는다: 그려진 글이 원본을 덮지 않는다. 원본 그대로인 글은 고쳐진다 (2027-01-01)
await caseOf('slide-drawn-text-stays', async (page) => {
  const inner = tab(page).frameLocator('iframe[src*="slide-frame"]').frameLocator('iframe')
  const script = `<script>document.querySelector('#m').innerHTML = '<i>x</i> squared'</script>`
  const drawn = await hand('drawn-slides.html', `<!doctype html><html><head><style>body{margin:0}.slide{position:relative;width:960px;height:540px}</style></head><body><section class="slide"><p id="m">$x^2$</p><p>plain &lt;b&gt; <b>bold</b> text</p></section>${script}</body></html>`, 'mockup')
  const before = await text(drawn)
  await openTab(page, drawn)
  await tab(page).locator('[data-ui="작업물 편집"]').click()
  const math = inner.locator('p[data-rw-n]', { hasText: 'squared' }), plain = inner.locator('p[data-rw-n]', { hasText: 'plain' })
  await press(page, math)
  await inner.locator('#rw-box').waitFor()
  await page.keyboard.type('zzz')
  assert.equal(await math.evaluate((e) => e.isContentEditable), false, 'Text drawn by a script is not edited')
  assert.equal(await math.innerText(), 'x squared')
  await press(page, plain)
  await takesKeys(plain)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('changed')
  await save(page, drawn, 1)
  assert.equal(await text(drawn), before.replace(/plain &lt;b&gt; <b>bold<\/b> text/, 'changed'), 'Only the plain text changed')
})
await caseOf('output-bar-one-line', async (page) => {
  const pdf = await fs.readFile(new URL('../../fixtures/sandbox-papers/pdf/doeStructurePlanar2004.pdf', import.meta.url))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const all = [['md', MD], ['csv', CSV], ['svg', SVG], ['html', HTML], ['tikz', await hand('bar.tikz', '\\coordinate (A) at (0,0);\n\\draw (A) -- (1,1);\n')], ['json', await hand('bar.json', '{"a": 1}\n')], ['png', await hand('bar.png', png)], ['pdf', await hand('bar.pdf', pdf)]]
  const edits = ['md', 'csv', 'svg', 'tikz', 'html']
  for (const [size, width] of [['wide', 1440], ['split', 1440]]) {
    await page.setViewportSize({ width, height: 800 })
    if (size === 'split') { await openTab(page, MD); await page.locator('[data-ui="두 칸 켜고 끄기"]').click() }
    for (const [name, id] of all) {
      await openTab(page, id)
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${out}/bar-${name}-${size}.png` })
      assert(await oneLine(page), `The bar of ${name} is not one line (${size})`)
      assert.equal(await tab(page).locator('[data-ui="댓글"]').first().isVisible(), true, `${name} has no place to comment (${size})`)
      assert.equal(await tab(page).locator('[data-ui="작업물 편집"]').count(), edits.includes(name) ? 1 : 0, `Editing of ${name} (${size})`)
    }
  }
  // 폰은 막대 대신 머리줄의 ⋯에 같은 일이 있다 (2027-01-02)
  await page.setViewportSize({ width: 375, height: 800 })
  for (const [name, id] of all) {
    await page.goto(new URL(`#/r/${rid}/outputs/${id}`, base).href)
    await tab(page).locator('[data-ui="작업물 상태 줄"]').waitFor()
    await page.waitForTimeout(400)
    await page.locator('[data-ui="폰 더 보기"]').click()
    const sheet = page.getByRole('dialog')
    await sheet.waitFor()
    await page.screenshot({ path: `${out}/bar-${name}-phone.png` })
    assert.equal(await page.locator('[data-ui="댓글"]:visible').count(), 1, `${name} has no place to comment (phone)`)
    assert.equal(await sheet.locator('[data-ui="작업물 편집"]').count(), edits.includes(name) ? 1 : 0, `Editing of ${name} (phone)`)
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
  }
})

await caseOf('output-view-is-locked', async (page) => {
  const writes = []
  page.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && new URL(r.url()).pathname.startsWith(at)) writes.push(r.url()) })
  for (const [id, body] of [[MD, '[data-ui="작업물 글"]'], [CSV, '[data-ui="작업물 표"] td >> nth=1'], [SVG, '[data-ui="본문"] img']]) {
    const before = await text(id)
    await openTab(page, id)
    const target = tab(page).locator(body).first()
    await target.waitFor()
    await target.click()
    await page.keyboard.type('zz9')
    await target.dblclick()
    await page.keyboard.type('zz9')
    const b = await target.boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 200))
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + 60, b.y + Math.min(b.height / 2, 200) + 20, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.press('ControlOrMeta+s')
    await page.waitForTimeout(300)
    assert.equal(await tab(page).locator('[data-ui="작업물 저장"], [data-ui="작업물 표 칸 고치기"], .cm-content[contenteditable="true"]').count(), 0, `${id} became editable in View`)
    assert.equal(await text(id), before, `${id} changed in View`)
  }
  assert.deepEqual(writes, [], 'View wrote to an output')
})

await caseOf('output-table-changes-one-cell', async (page) => {
  const start = await text(CSV), odd = `${start.trimEnd()}\n901,"a, ""b""",007,1.50\n`
  try {
    await put(CSV, odd)
    const count = (await row(CSV)).versions.length
    await openTab(page, CSV)
    await tab(page).locator('[data-ui="작업물 편집"]').click()
    await tab(page).locator('[data-ui="작업물 표"] td', { hasText: /^27$/ }).first().click()
    const cell = tab(page).locator('[data-ui="작업물 표 칸 고치기"]')
    await cell.fill('28')
    await cell.press('Enter')
    assert.equal(await text(CSV), odd, 'The file changed before saving')
    await save(page, CSV, count)
    assert.equal(await text(CSV), odd.replace('1,11,27,5', '1,11,28,5'), 'Something other than the edited cell changed')
    assert.equal(await text(CSV, count), odd, 'The earlier version was not kept')
    assert.equal((await row(CSV)).versions.at(-1).by, 'me')
  } finally { await put(CSV, start) }
})

// matplotlib이 svg.fonttype: none으로 저장하는 짜임(묶음의 id와 자리)에 스크립트를 더한 것
const PLOT = `<?xml version="1.0" encoding="utf-8" standalone="no"?>
<svg xmlns:xlink="http://www.w3.org/1999/xlink" width="400pt" height="300pt" viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" version="1.1" onload="fetch('/api/researches?from=svg-onload')">
 <script>fetch('/api/researches?from=svg-script'); parent.postMessage({ svgFrame: 1, move: [0], dx: 9, dy: 9 }, '*')</script>
 <g id="figure_1">
  <g id="patch_1"><path d="M 0 300 L 400 300 L 400 0 L 0 0 z" style="fill: #ffffff"/></g>
  <g id="axes_1">
   <g id="matplotlib.axis_1"><g id="xtick_1"><g id="text_1"><text style="font: 10px sans-serif; text-anchor: middle" x="80" y="280">0.0</text></g></g></g>
   <g id="line2d_1"><path d="M 60 240 L 340 60" style="fill: none; stroke: #1f77b4"/></g>
   <g id="text_2"><text style="font: 12px sans-serif; text-anchor: middle" x="200" y="24">Swaps by degree</text></g>
   <g id="legend_1">
    <g id="patch_7"><path d="M 260 40 L 380 40 L 380 70 L 260 70 z" style="fill: #ffffff; stroke: #cccccc"/></g>
    <g id="text_9"><text style="font: 10px sans-serif" x="290" y="58">mean</text></g>
   </g>
  </g>
 </g>
</svg>
`
await caseOf('output-svg-drag-stays', async (page) => {
  const start = await text(SVG), leaked = []
  page.on('request', (r) => { if (r.url().includes('from=svg-')) leaked.push(r.url()) })
  try {
    await put(SVG, PLOT)
    const count = (await row(SVG)).versions.length
    await openTab(page, SVG)
    await tab(page).locator('[data-ui="작업물 편집"]').click()
    const frame = page.frameLocator('[data-ui="svg 끌기 틀"]')
    const legend = frame.locator('button[data-kind="legend"]'), title = frame.getByRole('button', { name: 'Swaps by degree' })
    await legend.waitFor()
    assert.equal(await frame.getByRole('button', { name: '0.0' }).count(), 0, 'A tick label can be dragged')
    const drag = async (what, dx, dy) => {
      // 안내 글이 나타나 틀의 크기가 바뀌면 틀이 단추를 모두 새로 만든다 (svgFrame.ts show): 자리가 멎은 뒤에 끈다
      let last = await what.boundingBox()
      await eventually(async () => { const b = await what.boundingBox(), same = !!b && !!last && b.x === last.x && b.y === last.y; last = b; return same }, 'The part to drag does not come to rest')
      const was = last
      assert(was)
      await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2)
      await page.mouse.down()
      await page.mouse.move(was.x + was.width / 2 + dx, was.y + was.height / 2 + dy, { steps: 5 })
      await page.mouse.up()
      const now = { x: was.x + dx, y: was.y + dy }
      await eventually(async () => near(await what.boundingBox(), now), 'The dragged part is not where it was dropped')
      return now
    }
    const near = (b, p) => !!b && Math.abs(b.x - p.x) < 3 && Math.abs(b.y - p.y) < 3
    const put1 = await drag(legend, -90, 60), put2 = await drag(title, 30, 25)
    await save(page, SVG, count)
    const saved = await text(SVG)
    assert.equal(saved.replace(/ transform="translate\([^"]*\)"/g, ''), PLOT, 'Something other than the moved groups changed')
    assert.deepEqual([...saved.matchAll(/<g transform="translate\([^"]*\)" id="([^"]+)"/g)].map((m) => m[1]).sort(), ['legend_1', 'text_2'])
    // 앱을 새로 열어도 놓은 자리에 있다
    await page.goto('about:blank')
    await openTab(page, SVG)
    await tab(page).locator('[data-ui="작업물 편집"]').click()
    await legend.waitFor()
    await eventually(async () => near(await legend.boundingBox(), put1) && near(await title.boundingBox(), put2), 'The moved parts are not in place after opening again')
    await page.screenshot({ path: `${out}/svg-moved.png` })
    assert.equal(await tab(page).locator('[data-ui="작업물 저장"]').isEnabled(), false, 'The script in the svg changed the source')
    assert.deepEqual(leaked, [], 'A script in the svg reached the app')
  } finally { await put(SVG, start) }
})

await caseOf('output-into-note', async (page) => {
  const notes = await (await ok(await api.get(`/api/researches/${encodeURIComponent(rid)}/notes`), 'Reading the notes')).json()
  const note = (Array.isArray(notes) ? notes : notes.notes).find((n) => n.format === 'md' && !n.locked)
  assert(note, 'The sample has no note to add to')
  await openTab(page, SVG)
  await tab(page).locator('[data-ui="알약 막대"] button').last().click()
  await page.getByRole('menuitem', { name: '노트에 넣기' }).click()
  const dialog = page.getByRole('dialog', { name: '노트에 넣기' })
  await dialog.getByPlaceholder('노트 이름').fill(note.title)
  await dialog.locator('[data-ui="넣을 노트 목록"] input').first().check()
  await dialog.getByRole('button', { name: '끝에 넣기' }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: '노트 열기' }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('img')].some((x) => x instanceof HTMLImageElement && decodeURIComponent(x.src).includes('2026-12-01-color-swaps') && x.naturalWidth > 0 && x.closest('.ob-md, .cm-content, [data-ui="노트 본문"]')))
  // 노트 본문은 한 덩어리로 그려져, 링크 · 작업물 이름이 늦게 오면 그림까지 새로 만든다: 잡아 둔 그림이 떨어졌으면 새 그림을 다시 찾는다
  await eventually(() => page.locator('img[src*="2026-12-01-color-swaps"]').last().evaluate((e) => {
    e.scrollIntoView({ block: 'center' })
    const b = e.getBoundingClientRect()
    return e.isConnected && e.naturalWidth > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight
  }), 'The picture in the note does not come into view')
  await page.screenshot({ path: `${out}/note.png` })
})

/** 대화로 가는 것은 답을 지어내고, 나머지 쓰기는 적어 둔다 */
async function catchAsks(page) {
  const asks = [], others = []
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const r = route.request(), p = new URL(r.url()).pathname
    if (['GET', 'HEAD'].includes(r.method())) return route.fallback()
    if (p.startsWith('/api/agent-chats')) { if (r.postData()?.includes('"text"')) asks.push(r.postDataJSON()); return route.fulfill({ status: 500, json: { error: 'Not sent in this check' } }) }
    others.push(p)
    return route.fallback()
  })
  return { asks, others }
}
await caseOf('output-comments-go-together', async (page) => {
  const { asks } = await catchAsks(page)
  await openTab(page, CSV)
  await tab(page).locator('[data-ui="댓글"]').click()
  const cells = tab(page).locator('[data-ui="작업물 표"] td'), box = page.locator('[data-ui="댓글 칸"]')
  const from = await cells.filter({ hasText: /^11$/ }).first().boundingBox(), to = await cells.filter({ hasText: /^36$/ }).first().boundingBox()
  await page.mouse.move(from.x + 5, from.y + 5); await page.mouse.down(); await page.mouse.move(to.x + 5, to.y + 5, { steps: 4 }); await page.mouse.up()
  await box.locator('textarea').fill('이 칸들을 확인해 줘')
  await box.locator('[data-ui="댓글 모으기"]').click()
  await cells.filter({ hasText: /^42$/ }).first().click()
  await box.locator('textarea').fill('이 수도 봐 줘')
  await page.screenshot({ path: `${out}/comments.png` })
  await box.locator('[data-ui="댓글 보내기"]').click()
  await eventually(() => asks.length > 0, 'The comments were not sent')
  const sent = JSON.stringify(asks[0])
  assert.equal(asks.length, 1, 'The comments did not go in one message')
  for (const part of ['이 칸들을 확인해 줘', '이 수도 봐 줘', '①', '②', '42']) assert(sent.includes(part), `The message has no ${part}: ${sent}`)
})

await caseOf('paper-comment-leaves-no-record', async (page) => {
  const { asks, others } = await catchAsks(page)
  await page.goto(new URL('#/papers/open/doeStructurePlanar2004', base).href)
  const pdf = page.locator('[data-ui="PDF"]')
  await page.locator('[data-ui="PDF 도구 막대"] [data-ui="댓글"]').click()
  const choose = async (text) => {
    const line = pdf.locator('.pdf-text span', { hasText: text }).first()
    await line.waitFor()
    const b = await line.boundingBox(), y = b.y + b.height / 2
    await page.mouse.move(b.x + 2, y); await page.mouse.down(); await page.mouse.move(b.x + b.width - 2, y, { steps: 6 }); await page.mouse.up()
  }
  others.length = 0
  await choose('Line 2:')
  const box = page.locator('[data-ui="댓글 칸"]')
  await box.locator('textarea').fill('이 말의 뜻은?')
  await page.screenshot({ path: `${out}/paper.png` })
  await box.locator('[data-ui="댓글 보내기"]').click()
  await eventually(() => asks.length > 0, 'The comment was not sent')
  const sent = JSON.stringify(asks[0])
  assert(sent.includes('이 말의 뜻은?') && sent.includes('p. 1, selected text'), `The message has no page: ${sent}`)
  assert.deepEqual(others, [], 'A comment to the agent wrote something besides the conversation')
  // 하이라이트는 전처럼 그 논문의 기록에 남는다
  await page.keyboard.press('Escape')
  if (await box.count()) await page.keyboard.press('Escape')
  await page.locator('[data-ui="PDF 도구 막대"] [data-ui="댓글"][aria-pressed="true"]').click({ timeout: 1000 }).catch(() => {})
  await choose('Line 6:')
  await page.locator('[data-ui="PDF 도구 막대"]').getByRole('button', { name: /하이라이트/ }).first().click()
  await eventually(() => others.length > 0, 'A highlight was not written to the record')
})

await api.dispose()
process.exit(failed ? 1 : 0)
