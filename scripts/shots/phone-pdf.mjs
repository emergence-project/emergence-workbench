import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰에서 논문 읽기 (2027-01-02 사용자 승인 시안 phone-pdf-menu B, apps/web/src/PdfView.tsx · pdfTouch.ts · phone/PdfPages.tsx):
// 머리줄 하나와 폭을 다 쓰는 쪽, 고른 글과 잡은 영역의 아래 칸, 벌리기, 쪽 시트, ⋯. 손가락은 CDP의 진짜 터치로 보낸다
assert(process.argv[2], 'Usage: node scripts/shots/phone-pdf.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-pdf')
await fs.mkdir(out, { recursive: true })

const browser = await caseBrowser(chromium)
const W = 360, H = 740
const context = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR', colorScheme: 'dark' })
const page = await context.newPage()
page.setDefaultTimeout(10_000)
await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
const listed = await (await context.request.get(new URL('/api/researches', base).href)).json()
assert.equal(listed.sandbox, true, 'Requires a sandbox server')
const cdp = await context.newCDPSession(page)
const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })

let failed = false
const test = async (what, run) => {
  try { await run(); console.log(`PASS ${what}`); await page.screenshot({ path: `${out}/${what}.png` }) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${what}.png` }).catch(() => {}); console.error(`FAIL ${what}: ${e.message}`) }
}
const ui = (name) => page.locator(`[data-ui="${name}"]:visible`)
const sheet = page.locator('.pdf-page').first(), menu = ui('고른 글 메뉴'), area = ui('잡은 영역'), box = (l) => l.boundingBox()
const open = async () => {
  await page.goto('about:blank'); await page.goto(new URL('#/papers/open/doeStructurePlanar2004', base).href)
  await page.locator('.pdf-page canvas').first().waitFor(); await page.locator('.pdf-text span', { hasText: 'Line 7:' }).waitFor()
}
const backTo = async (on) => page.waitForFunction((want) => (history.state?.sheet === true) === want, on)
/** 글을 고른다: 길게 누르기의 글 고르기는 기기가 하므로 선택을 만들고 손을 뗀 것으로 알린다 */
const pickText = async () => {
  await page.evaluate(() => {
    const span = [...document.querySelectorAll('.pdf-text span')].find((x) => x.textContent?.startsWith('Line 7:')), range = document.createRange(), now = getSelection()
    if (!span || !now) throw new Error('No text to select')
    range.selectNodeContents(span); now.removeAllRanges(); now.addRange(range)
  })
  await menu.waitFor()
}
/** 글이 없는 아래쪽에서 길게 누른 뒤 끈다 */
const pickArea = async () => {
  const p = await box(sheet), from = [p.x + 90, p.y + p.height * 0.86], to = [p.x + 250, p.y + p.height * 0.96]
  await touch('touchStart', from); await page.waitForTimeout(600)
  await touch('touchMove', [from[0] + 60, from[1] + 20]); await touch('touchMove', to)
  await page.screenshot({ path: `${out}/drawing.png` })
  await touch('touchEnd')
  await menu.waitFor(); await area.waitFor()
  return { from, to }
}
const near = (a, b, by, what) => assert(Math.abs(a - b) <= by, `${what}: ${a}, expected about ${b}`)
const scrollTop = () => page.locator('.pdf-area').evaluate((e) => e.scrollTop)
const docked = async (l, what) => {
  const r = await box(l)
  near(r.x, 0, 1, `${what} left`); near(r.width, W, 1, `${what} width`); near(r.y + r.height, H, 1, `${what} bottom`)
}

await test('one-bar-full-width', async () => {
  await open()
  const p = await box(sheet), bar = await box(page.locator('.ph-bar:visible, [data-ui="폰 머리줄"]:visible').first())
  near(p.x, 0, 1, 'page left'); near(p.width, W, 1, 'page width'); near(p.y, bar.y + bar.height, 2, 'the page starts under the bar')
  assert.equal(await page.locator('.pdf-tools:visible').count(), 0, 'The PDF tool bar is still there')
  assert.equal(await page.locator('.pl-open [data-ui="머리줄"]:visible').count(), 0, 'The crumb line is still there')
  assert.match(await page.locator('.ph-bar-name').innerText(), /Planar Graphs/)
})
await test('find', async () => {
  await ui('찾기 단추').tap()
  const input = page.locator('.pdf-find input'); await input.fill('separating')
  await page.locator('.pdf-find-hit.on').waitFor()
  await ui('찾기 단추').tap(); await input.waitFor({ state: 'detached' })
})
await test('page-sheet', async () => {
  await ui('쪽 번호').tap(); await ui('쪽 시트').waitFor()
  assert.equal(await page.locator('.pdf-page-go input').last().inputValue(), '1')
  await backTo(true); await page.screenshot({ path: `${out}/page-sheet-open.png` }); await page.goBack(); await ui('쪽 시트').waitFor({ state: 'detached' }); await backTo(false)
})
await test('more', async () => {
  await ui('폰 더 보기').tap()
  for (const name of ['에이전트와 대화', '논문 전체에 기록', '자세한 내용']) await page.locator('.ph-sheet').getByText(name, { exact: true }).waitFor()
  await backTo(true); await page.screenshot({ path: `${out}/more-open.png` }); await page.goBack(); await page.locator('.ph-sheet').waitFor({ state: 'detached' }); await backTo(false)
})
await test('text-menu', async () => {
  await pickText(); await docked(menu, 'menu')
  for (const name of ['댓글 달기', '대화에 첨부', '기록 남기기', '고른 글 복사', '아래 칸 닫기']) {
    const r = await box(menu.locator(`[data-ui="${name}"]`))
    assert(r && r.x >= 0 && r.x + r.width <= W && r.height >= 44 && r.width >= 44, `${name} is cut or small: ${JSON.stringify(r)}`)
  }
  assert.equal(await menu.locator('.record-swatch').count(), 4)
  assert.match(await menu.innerText(), /고른 글\s+Line 7:/)
  await page.screenshot({ path: `${out}/text-menu-open.png` })
  await menu.locator('[data-ui="아래 칸 닫기"]').tap(); await menu.waitFor({ state: 'detached' }); await backTo(false)
})
await test('ask-and-collect', async () => {
  await pickText(); await menu.locator('[data-ui="댓글 달기"]').tap()
  const ask = ui('댓글 칸'); await ask.waitFor(); await docked(ask, 'ask box')
  assert.equal(await menu.count(), 0, 'The menu stays under the writing box')
  assert.match(await ask.innerText(), /Line 7:/)
  await ask.locator('textarea').fill('왜 그런가요?'); await page.screenshot({ path: `${out}/ask-open.png` })
  await ask.getByRole('button', { name: '모으기' }).tap(); await ask.waitFor({ state: 'detached' }); await backTo(false)
  await ui('폰 더 보기').tap(); await ui('모은 댓글 열기').tap(); await ask.waitFor()
  assert.match(await ask.innerText(), /왜 그런가요/)
  await ask.getByRole('button', { name: /댓글 제거/ }).tap()
  await page.screenshot({ path: `${out}/ask-collected.png` })
  await ask.locator('[data-ui="아래 칸 닫기"]').tap(); await ask.waitFor({ state: 'detached' }); await backTo(false)
})
await test('swipe-scrolls', async () => {
  await open()
  await page.locator('.pdf-area').evaluate((e) => { e.style.height = '300px'; e.style.flex = 'none'; e.scrollTop = 0 })
  const r = await box(page.locator('.pdf-area')), x = W - 30
  await touch('touchStart', [x, r.y + 250])
  for (let i = 1; i <= 8; i++) await touch('touchMove', [x, r.y + 250 - i * 20])
  await touch('touchEnd'); await page.waitForTimeout(200)
  assert(await scrollTop() > 60, `A swipe does not scroll: ${await scrollTop()}`)
  assert.equal(await area.count(), 0)
})
await test('area-menu', async () => {
  await open()
  const { from, to } = await pickArea(), r = await box(area)
  near(r.x, from[0], 3, 'area left'); near(r.y, from[1], 3, 'area top'); near(r.x + r.width, to[0], 3, 'area right'); near(r.y + r.height, to[1], 3, 'area bottom')
  await docked(menu, 'menu'); assert.match(await menu.innerText(), /영역\s+1쪽/)
  const before = await scrollTop()
  // 오른쪽 아래의 동그라미를 끌어 키운다
  await touch('touchStart', [r.x + r.width, r.y + r.height]); await touch('touchMove', [r.x + r.width + 20, r.y + r.height]); await touch('touchMove', [r.x + r.width + 40, r.y + r.height]); await touch('touchEnd')
  await page.waitForTimeout(200)
  near((await box(area)).width, r.width + 40, 4, 'resized width'); assert(await menu.isVisible(), 'Resizing closed the menu'); assert.equal(await scrollTop(), before)
  await page.screenshot({ path: `${out}/area-open.png` })
  await backTo(true); await page.goBack(); await menu.waitFor({ state: 'detached' }); await area.waitFor({ state: 'detached' }); await backTo(false)
})
await test('area-highlight', async () => {
  const sent = []; page.on('request', (r) => { if (r.method() === 'POST' && /comments/.test(r.url())) sent.push(r.postDataJSON()) })
  const had = await page.locator('.pdf-paint-group').count()
  const { from } = await pickArea(); await menu.locator('.record-swatch').nth(1).tap(); await menu.waitFor({ state: 'detached' })
  for (let i = 0; i < 30 && !sent.length; i++) await page.waitForTimeout(100)
  assert(sent[0]?.rects?.length, `No highlight with its place was sent: ${JSON.stringify(sent[0])}`)
  // 예제를 처음대로: 칠한 곳을 눌러 지운다
  await page.waitForFunction((n) => document.querySelectorAll('.pdf-paint-group').length > n, had)
  await page.touchscreen.tap(from[0] + 20, from[1] + 20)
  const marked = ui('하이라이트 메뉴'); await marked.waitFor(); await docked(marked, 'highlight menu'); await page.screenshot({ path: `${out}/highlight-menu.png` })
  const count = await page.locator('.pdf-paint-group').count()
  await marked.getByRole('button', { name: /지우기|삭제|제거/ }).tap(); await marked.waitFor({ state: 'detached' })
  await page.waitForFunction((n) => document.querySelectorAll('.pdf-paint-group').length < n, count); await backTo(false)
})
await test('tap-outside-clears', async () => {
  await pickArea(); await page.touchscreen.tap(W - 60, 560); await area.waitFor({ state: 'detached' }); assert.equal(await menu.count(), 0); await backTo(false)
})
await test('hold-alone-does-nothing', async () => {
  const p = await box(sheet)
  await touch('touchStart', [p.x + 90, p.y + p.height * 0.86]); await page.waitForTimeout(650); await touch('touchEnd'); await page.waitForTimeout(300)
  assert.equal(await area.count() + await menu.count(), 0)
})
await test('pinch-and-double-tap', async () => {
  await open()
  const bar = await box(page.locator('.ph-bar-name'))
  await touch('touchStart', [140, 300], [220, 300])
  for (let i = 1; i <= 8; i++) await touch('touchMove', [140 - i * 5, 300], [220 + i * 5, 300])
  await touch('touchEnd'); await page.waitForTimeout(700)
  near((await box(sheet)).width, W * 2, 30, 'pinched page'); assert.deepEqual(await box(page.locator('.ph-bar-name')), bar, 'The header changed')
  assert.equal(await page.evaluate(() => visualViewport?.scale), 1, 'The whole screen was enlarged')
  const canvas = await page.locator('.pdf-page canvas').first().evaluate((c) => ({ w: c.getBoundingClientRect().width, page: c.closest('.pdf-page')?.getBoundingClientRect().width ?? 0 }))
  near(canvas.w, canvas.page, 2, 'canvas width')
  await page.screenshot({ path: `${out}/pinched.png` })
  const twice = async () => { for (let i = 0; i < 2; i++) { await touch('touchStart', [180, 420]); await touch('touchEnd'); await page.waitForTimeout(60) } await page.waitForTimeout(500) }
  await twice(); near((await box(sheet)).width, W, 1, 'double tap fits')
  await twice(); near((await box(sheet)).width, W * 2, 2, 'double tap enlarges')
  await twice()
})
/** 목차가 있는 여섯 쪽 PDF: 예제 논문은 한 쪽뿐이다 */
const longPdf = () => {
  const n = 6, at = (i) => 3 + i * 2, heads = ['Introduction', 'Kempe chains', 'The structure theorem'], first = at(n)
  const body = [
    `<< /Type /Catalog /Pages 2 0 R /Outlines ${first} 0 R >>`, `<< /Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${at(i)} 0 R`).join(' ')}] >>`,
    ...Array.from({ length: n }, (_, i) => { const text = `BT /F1 24 Tf 72 700 Td (Page ${i + 1}) Tj ET`; return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${at(i) + 1} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`] }).flat(),
    `<< /Type /Outlines /First ${first + 1} 0 R /Last ${first + 3} 0 R /Count 3 >>`,
    ...heads.map((h, i) => `<< /Title (${i + 1} ${h}) /Parent ${first} 0 R /Dest [${at(i * 2)} 0 R /XYZ 0 792 0]${i ? ` /Prev ${first + i} 0 R` : ''}${i < 2 ? ` /Next ${first + i + 2} 0 R` : ''} >>`),
  ]
  let out2 = '%PDF-1.4\n'
  const offsets = body.map((b, i) => { const o = out2.length; out2 += `${i + 1} 0 obj\n${b}\nendobj\n`; return o }), xref = out2.length
  return Buffer.from(`${out2}xref\n0 ${body.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${body.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`, 'latin1')
}
await test('pages-and-contents', async () => {
  await page.route(/\/papers\/[^/]+\/pdf/, (r) => r.fulfill({ contentType: 'application/pdf', body: longPdf() }))
  await page.goto('about:blank'); await page.goto(new URL('#/papers/open/doeStructurePlanar2004', base).href)
  const pill = ui('쪽 번호'); await pill.filter({ hasText: '/ 6' }).waitFor()
  await pill.tap(); await ui('쪽 시트').waitFor(); await backTo(true)
  await ui('쪽 시트').getByRole('button', { name: /Kempe chains/ }).tap(); await ui('쪽 시트').waitFor({ state: 'detached' })
  await pill.filter({ hasText: '3 / 6' }).waitFor(); await backTo(false)
  await pill.tap(); await ui('쪽 시트').waitFor(); await backTo(true)
  await ui('쪽 시트').locator('[aria-current]').filter({ hasText: 'Kempe chains' }).waitFor() // 부드럽게 구르는 동안은 지나는 쪽이다
  await page.screenshot({ path: `${out}/contents-open.png` })
  const number = ui('쪽 시트').locator('.pdf-page-go input').last()
  await number.tap(); await number.fill('5'); await number.press('Enter')
  await pill.filter({ hasText: '5 / 6' }).waitFor(); await backTo(false)
})
await browser.close()
if (failed) process.exitCode = 1
