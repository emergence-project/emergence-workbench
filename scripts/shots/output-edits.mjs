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
}

/** 막대의 단추가 모두 한 줄에 있고 화면 밖으로 나가지 않는가 */
const oneLine = (page) => tab(page).locator('[data-ui="알약 막대"]').first().evaluate((el) => {
  const shown = [...el.querySelectorAll('button')].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect())
  return shown.length > 0 && shown.every((b) => Math.abs((b.top + b.bottom) / 2 - (shown[0].top + shown[0].bottom) / 2) < 4 && b.left >= -1 && b.right <= innerWidth + 1)
})
/** 예제에 없는 형식을 임시 폴더에서 건넨다 */
async function hand(name, body) {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rw-output-edits-')), file = path.join(dir, name)
  await fs.writeFile(file, body)
  try { return (await (await ok(await api.post(at, { data: { path: file, name, description: 'Sample for the bar', kind: 'figure' } }), `Handing over ${name}`)).json()).output.id } finally { await fs.rm(dir, { recursive: true, force: true }) }
}
await caseOf('output-bar-one-line', async (page) => {
  const pdf = await fs.readFile(new URL('../../fixtures/sandbox-papers/pdf/doeStructurePlanar2004.pdf', import.meta.url))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const all = [['md', MD], ['csv', CSV], ['svg', SVG], ['html', HTML], ['tikz', await hand('bar.tikz', '\\coordinate (A) at (0,0);\n\\draw (A) -- (1,1);\n')], ['json', await hand('bar.json', '{"a": 1}\n')], ['png', await hand('bar.png', png)], ['pdf', await hand('bar.pdf', pdf)]]
  const edits = ['md', 'csv', 'svg', 'tikz', 'html']
  for (const [size, width] of [['wide', 1440], ['split', 1440], ['phone', 375]]) {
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
    // 틀 아래의 안내 줄이 나타나면 그림이 위로 밀리고, 놓은 뒤에는 단추를 다시 그린다. 자리가 멈춘 뒤에 읽는다
    await tab(page).locator('.svg-pv .tikz-note').waitFor()
    const settled = async (what) => {
      let last = { x: NaN, y: NaN, width: 0, height: 0 }, same = 0
      await eventually(async () => { const b = await what.boundingBox(); same = near(b, last) ? same + 1 : 0; if (b) last = b; return same >= 5 }, 'The part to drag does not stay in one place')
      return last
    }
    const drag = async (what, dx, dy) => {
      const was = await settled(what)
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
  await page.locator('img[src*="2026-12-01-color-swaps"]').last().scrollIntoViewIfNeeded()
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
