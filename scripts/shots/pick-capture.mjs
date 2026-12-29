import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 화면 고르기로 붙인 그림이 고른 자리를 담는지 (12/26 피드백 「내가 선택한 영역과 다른 곳이 캡쳐되는 것 같다」, screenCapture.ts):
// 화면을 내려 둔 채 한 곳을 골라 붙이고, 붙은 그림을 브라우저가 찍은 같은 자리와 견준다. 위아래로 밀어 가장 잘 맞는 자리가 0이어야 한다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/pick-capture.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/pick-capture.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/pick-capture')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '그림 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const at = (i) => new Date(Date.UTC(2026, 9, 4, 1, i)).toISOString()
const items = Array.from({ length: 60 }, (_, i) => (i % 2
  ? { kind: 'text', at: at(i), text: `## 답 ${i}\n\n첫 문단 ${i}: ${'긴 글 '.repeat(20 + (i % 7) * 12)}\n\n- 항목 가 ${i}\n- 항목 나 ${i}\n\n$$\\sum_{n=1}^{${i}} x_n$$\n\n| 이름 | 값 |\n|---|---|\n| 줄 ${i} | ${i * 7} |\n\n끝 문단 ${i}` }
  : { kind: 'user', at: at(i), text: `물음 ${i}` }))
/** 그림이 이만큼(px)까지 밀린 것은 글꼴을 옮기며 생기는 차이로 본다 */
const SLACK = 4
const CHIP = '[data-ui="첨부 칩"] .ac-tile-open'
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  // 격리 안의 브라우저는 창을 하나만 열 수 있어 사례마다 새로 띄운다 (boxed.mjs)
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 860 }, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(20000)
  // 화면 언어를 미리 정해 둔다(input-drafts.mjs와 같게): 비어 있으면 영어로 떴다가 설정을 받은 뒤 한 번 다시 읽혀, 그 전에 연 메뉴가 사라진다 (12/27 CI)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route((u) => /^\/api\/agent-chats\/[^/]+$/.test(u.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    if (!body.chat) return route.fulfill({ response: res })
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'idle', items } } })
  })
  try { await run(page, name); assert.deepEqual(errors, []); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}

/** 칸을 가운데쯤으로 내리고, 화면 가운데에 온 글 한 덩이의 자리를 돌려준다 */
async function scrollTo(page, inside, part) {
  // 열린 화면이 제자리를 되찾으며 칸을 다시 옮기기도 해, 글이 보일 때까지 몇 번 내린다
  for (let i = 0; i < 5; i++) { const p = await scrollOnce(page, inside, part); if (p) return p }
  throw new Error('No text is on screen after the scroll')
}
async function scrollOnce(page, inside, part) {
  await page.locator(inside).filter({ visible: true }).first().waitFor()
  await page.waitForTimeout(800)
  // 글 · 수식이 다 그려져 내릴 만큼 길어질 때까지 기다린다
  const spot = await (await page.waitForFunction(({ inside, part }) => {
    let box = [...document.querySelectorAll(inside)].find((e) => e.checkVisibility())
    while (box && !(box.scrollHeight > box.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
    if (!box) return null
    box.scrollTop = (box.scrollHeight - box.clientHeight) * part
    return { top: box.scrollTop }
  }, { inside, part })).jsonValue()
  assert(spot?.top > 300, `Nothing to scroll here (${JSON.stringify(spot)})`)
  await page.waitForTimeout(500)
  const p = await page.evaluate((inside) => {
    const mid = innerHeight / 2
    const seen = [...document.querySelectorAll(inside)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 40 && r.height > 8 && r.top > 120 && r.bottom < innerHeight - 200)
    const r = seen.sort((a, b) => Math.abs(a.top - mid) - Math.abs(b.top - mid))[0]
    return r && { x: r.left + Math.min(30, r.width / 2), y: r.top + Math.min(10, r.height / 2) }
  }, inside)
  return p
}

/** 한 프로세스로 도는 격리 안의 브라우저는 가끔 화면 찍기에서 멈춘다: 짧게 끊어 다시 찍는다 */
async function screenshot(page) {
  for (let i = 0; i < 3; i++) { const png = await page.screenshot({ timeout: 4000 }).catch(() => null); if (png) return png }
  return page.screenshot()
}

/** 그 자리의 칸을 굴린다 */
async function scrollBy(page, at, by) { await page.mouse.move(at.x, at.y); await page.mouse.wheel(0, by); await page.waitForTimeout(400) }

/** 그 자리를 골라(to가 있으면 거기까지 끌어 글을 골라) 붙이고, 붙은 그림과 화면이 위아래로 몇 px 어긋나는지 잰다 */
async function check(page, name, spot, to, wheel = 0) {
  if (wheel) await scrollBy(page, spot, wheel) // 견줄 사진은 다 내린 뒤의 화면
  await page.mouse.move(2, 2)
  // 격리 안의 브라우저는 앞서 그린 화면을 찍어 주기도 해 여러 장 찍고, 하나와 맞으면 된다
  const pngs = []
  for (let i = 0; i < 3; i++) { pngs.push(await screenshot(page)); await page.waitForTimeout(200) }
  if (wheel) await scrollBy(page, spot, -wheel)
  const before = await page.locator(CHIP).count()
  await page.locator('[data-ui="화면 고르기"]').filter({ visible: true }).last().click()
  await page.mouse.move(spot.x, spot.y)
  if (to) {
    const head = await page.evaluate(({ x, y }) => { const r = document.caretRangeFromPoint(x, y); return r?.startContainer.textContent?.slice(r.startOffset, r.startOffset + 6) }, spot)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 6 })
    if (wheel) { await scrollBy(page, to, wheel); await page.mouse.move(to.x + 1, to.y) }
    const got = await page.evaluate(() => getSelection()?.toString().trimStart())
    assert(head?.trim() && got?.startsWith(head.trim()), `The drag does not start where it was pressed: ${head} / ${got?.slice(0, 20)}`)
  }
  const box = page.locator('.fb-box').first()
  await box.waitFor()
  await page.waitForTimeout(200) // 상자가 옮겨 가는 움직임(.06s)이 끝난 뒤 잰다
  const b = await box.boundingBox(), r = { x: b.x + 2, y: b.y + 2, width: b.width - 4, height: b.height - 4 } // 상자는 부위보다 2px 크다
  const list = to && await page.locator('[data-ui="대화 줄들"]').boundingBox()
  if (list) assert(r.y >= list.y - 1 && r.y + r.height <= list.y + list.height + 1 && r.width <= list.width, `The picked area leaves the list (${JSON.stringify({ r, list })})`)
  if (to) await page.mouse.up()
  else await page.mouse.click(spot.x, spot.y)
  await page.locator('[data-ui="보낼 곳 메뉴"] [role="menuitem"]').first().click()
  // 저절로 붙은 노트의 칩이 앞에 있을 수 있어, 하나 더 붙은 칩을 연다
  await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > n, [CHIP, before])
  await page.locator(CHIP).last().click()
  const thumb = page.locator('[data-ui="첨부 펼침"] img').filter({ visible: true }).first()
  await thumb.waitFor()
  const shot = await thumb.evaluate((el) => el.src)
  const compare = (png) => page.evaluate(async ({ shot, real, r }) => {
    const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i }
    const [a, b] = [await load(shot), await load(real)]
    // cropShot(screenCapture.ts)과 같은 자리: 둘레 40px, 폭 800까지
    const x = Math.max(0, Math.floor(r.x - 40)), y = Math.max(0, Math.floor(r.y - 40)), w = Math.min(innerWidth, Math.ceil(r.x + r.width + 40)) - x, h = Math.min(innerHeight, Math.ceil(r.y + r.height + 40)) - y
    const rows = (img, sy, sh, sx, sw) => {
      const c = document.createElement('canvas'); c.width = w; c.height = Math.round(sh === null ? h : sh)
      const g = c.getContext('2d'); if (!g) return []
      g.drawImage(img, sx, sy, sw, sh === null ? img.height : sh, 0, 0, w, c.height)
      const d = g.getImageData(0, 0, w, c.height).data
      return Array.from({ length: c.height }, (_, j) => { let s = 0; for (let i = 0; i < w; i++) s += d[(j * w + i) * 4 + 1] ?? 0; return s / w })
    }
    const mine = rows(a, 0, null, 0, a.width), all = rows(b, 0, innerHeight, x, w)
    const diff = (k) => { let s = 0, n = 0; for (let j = 0; j < mine.length; j++) { const p = mine[j], q = all[y + j + k]; if (p !== undefined && q !== undefined) { s += Math.abs(p - q); n++ } } return n > mine.length * 0.7 ? s / n : Infinity }
    let best = 0
    for (let k = -300; k <= 300; k++) if (diff(k) < diff(best) - 0.01) best = k
    return { best, at0: diff(0), atBest: diff(best), size: [a.width, a.height], want: [w, h], spread: Math.max(...mine) - Math.min(...mine) }
  }, { shot, real: `data:image/png;base64,${png.toString('base64')}`, r })
  const all = []
  for (const png of pngs) all.push({ png, ...await compare(png) })
  const { png, ...got } = all.sort((a, b) => a.at0 - b.at0)[0]
  await fs.writeFile(`${out}/${name}-attached.jpg`, Buffer.from(shot.split(',')[1], 'base64'))
  await fs.writeFile(`${out}/${name}-screen.png`, png)
  if (process.env.RW_TEST_LOG) console.log(name, JSON.stringify(got))
  assert(got.spread > 3, `The attached picture is empty (${JSON.stringify(got)})`)
  assert(Math.abs(got.best) <= SLACK && got.at0 < 5, `The attached picture shows another place (${JSON.stringify(got)})`)
}

await caseOf('pick-capture-chat', async (page, name) => {
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  await page.locator('[data-ui="대화 줄들"] > li').nth(50).waitFor({ state: 'attached' })
  await check(page, name, await scrollTo(page, '[data-ui="대화 줄들"] li p', 0.5))
})

await caseOf('pick-capture-note', async (page, name) => {
  await page.goto(new URL(`#/r/${rid}/w/${encodeURIComponent('workbench/notes/kempe-recoloring/note.md')}`, base).href)
  await page.locator('.note-ask p').filter({ visible: true }).first().waitFor()
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
  await check(page, name, await scrollTo(page, '.note-ask p', 0.8))
})

/** 그 자리에 피드백 창을 열어 등록할 준비까지 한다. post는 등록 단추, posted()는 눌러서 함께 보낸 그림 (저장하지는 않는다) */
async function feedbackAt(page, name, spot) {
  let image = ''
  await page.route(/\/api\/feedback$/, (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    image = route.request().postDataJSON().image
    return route.fulfill({ status: 500, json: { error: 'Not saved in this test' } })
  })
  await page.locator('[data-feedback-ui].fb-toggle').first().click()
  await page.mouse.click(spot.x, spot.y)
  await page.locator('[data-ui="보낼 곳 메뉴"] [role="menuitem"]').filter({ hasText: '피드백으로' }).click()
  const pop = page.locator('[data-feedback-ui].fb-pop')
  await pop.locator('textarea').fill('시험')
  await pop.locator('.fb-kind [role="radio"]').first().click()
  const post = pop.locator('button[data-tip="⌘↵"]')
  return { post, async posted() {
    await post.click()
    for (let i = 0; i < 80 && !image; i++) await page.waitForTimeout(250)
    assert(image, 'The feedback was not posted with a picture')
    await fs.writeFile(`${out}/${name}-posted.jpg`, Buffer.from(image.split(',')[1] ?? '', 'base64'))
    return image
  } }
}

// 피드백을 등록할 때 가리킨 「등록」 단추의 말풍선이 뒤 화면의 글을 덮고 찍혔다 (12/26)
await caseOf('feedback-capture-no-tip', async (page, name) => {
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  await page.locator('[data-ui="대화 줄들"] > li').nth(50).waitFor({ state: 'attached' })
  const { post, posted } = await feedbackAt(page, name, await scrollTo(page, '[data-ui="대화 줄들"] li p', 0.5))
  await post.hover()
  const tip = page.locator('.tip-layer')
  await tip.waitFor()
  const r = await tip.boundingBox(), dark = await tip.evaluate((el) => getComputedStyle(el).backgroundColor)
  const image = await posted()
  // 말풍선 자리에서 말풍선 바탕색인 점의 비율: 말풍선이 찍히면 절반을 넘고, 뒤 화면의 글자만으로는 넘지 않는다
  const part = await page.evaluate(async ({ image, r, dark }) => {
    const img = new Image(); img.src = image; await img.decode()
    const c = document.createElement('canvas'); c.width = Math.floor(r.width); c.height = Math.floor(r.height)
    const g = c.getContext('2d'); if (!g) return 1
    g.drawImage(img, -Math.round(r.x), -Math.round(r.y))
    const [R = 0, G = 0, B = 0] = (dark.match(/[\d.]+/g) ?? []).map(Number), d = g.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (Math.abs((d[i] ?? 0) - R) + Math.abs((d[i + 1] ?? 0) - G) + Math.abs((d[i + 2] ?? 0) - B) < 60) n++
    return n / (d.length / 4)
  }, { image, r, dark })
  if (process.env.RW_TEST_LOG) console.log(name, JSON.stringify({ part, dark, r }))
  assert(part < 0.4, `The tooltip of the post button is in the picture (${Math.round(part * 100)}%)`)
})

// 대화에서 시안을 크게 연 채 남긴 그림 (12/29): 크게 보기 창이 대화 칸에 잘리고, 큰 그림(html 시안)이 빈 칸으로 찍혔다.
// 색 하나로 칠한 시안이 큰 칸 · 뒤 대화의 작은 그림에 그 색으로 찍히고, 창 밖은 막으로 어두운지 본다
await caseOf('feedback-capture-gallery', async (page, name) => {
  const paint = (w, h, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${color}"/></svg>`
  await page.route((u) => u.pathname.startsWith('/api/agent-mockups/'), (route) => {
    const file = new URL(route.request().url()).pathname.split('/')[4]
    if (!file) return route.fulfill({ json: { files: ['page.html', 'page.svg', 'plain.svg'] } })
    // 위 600px는 빨강, 아래는 초록인 쪽을 600px 내려 둔다: 그림도 내린 만큼 올라가 초록만 보여야 한다
    if (file === 'page.html') return route.fulfill({ contentType: 'text/html', body: `<body style="margin:0;height:3000px;background:linear-gradient(#c00000 600px,#00c000 600px)"><script>onload = () => setInterval(() => { scrollTo(0, 600); parent.postMessage({ rwPlace: { x: 0, y: scrollY, vw: innerWidth, vh: innerHeight, w: 1440, h: 3000 } }, '*') }, 100)</script>` })
    return route.fulfill({ contentType: 'image/svg+xml', body: file === 'page.svg' ? paint(1440, 3000, '#00c000').replace('</svg>', '<rect width="1440" height="600" fill="#c00000"/></svg>') : paint(1440, 1200, '#c000c0') })
  })
  await page.route((u) => /^\/api\/agent-chats\/[^/]+$/.test(u.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    const withMockups = items.map((x, i) => (i === 31 ? { ...x, text: '시안: mockups/page.html mockups/plain.svg' } : x))
    return route.fulfill({ response: res, json: body.chat ? { ...body, chat: { ...body.chat, state: 'idle', items: withMockups } } : body })
  })
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  const pics = page.locator('.ac-mockup-pic').filter({ visible: true })
  for (const [n, part, color] of /** @type {[number, string, number[]][]} */ ([[0, '.gallery-html', [0, 192, 0]], [1, '.gallery-media img', [192, 0, 192]]])) {
    await pics.nth(n).scrollIntoViewIfNeeded()
    await pics.nth(n).click()
    const gallery = page.locator('[data-ui="그림 크게 보기"]')
    const big = await gallery.locator(part).boundingBox(), dialog = await gallery.boundingBox()
    assert(big && dialog)
    // 시안이 600px 내려간 뒤에 찍는다. load 때 한 번만 내리면 가끔 0으로 남아 위의 빨강이 찍혔다 (그래서 위 쪽은 되풀이해 내린다)
    if (n === 0) await gallery.locator(`${part} iframe[data-top="600"]`).waitFor({ state: 'attached' })
    await page.waitForTimeout(500)
    await fs.writeFile(`${out}/${name}-${n}-screen.png`, await screenshot(page))
    const { posted } = await feedbackAt(page, `${name}-${n}`, { x: dialog.x + 40, y: dialog.y + 20 }) // 큰 그림의 틀(iframe)은 누름을 받지 않는다: 창 머리를 고른다
    const image = await posted()
    // 큰 그림의 네 귀퉁이 가까이, 그리고 창 왼쪽 밖의 막 (화면 왼쪽 가운데)
    const spots = [[big.x + 20, big.y + 20], [big.x + big.width - 20, big.y + 20], [big.x + 20, big.y + big.height - 20], [big.x + big.width - 20, big.y + big.height - 20], [Math.max(2, dialog.x / 2), 430]]
    const got = await page.evaluate(async ({ image, spots }) => {
      const img = new Image(); img.src = image; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); if (!g) return []
      g.drawImage(img, 0, 0)
      return spots.map(([x = 0, y = 0]) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3))
    }, { image, spots })
    if (process.env.RW_TEST_LOG) console.log(name, n, JSON.stringify({ big, dialog, got }))
    const veil = got.pop() ?? []
    got.forEach((p, i) => assert(p.every((v, k) => Math.abs(v - (color[k] ?? 0)) < 30), `Corner ${i} of the large picture ${n} is ${p}, not ${color}`))
    assert(veil.length && Math.max(...veil) < 235, `The veil behind the dialog is missing (${veil})`)
    await page.unroute(/\/api\/feedback$/)
    await page.goto('about:blank')
    await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  }
})

// 표의 줄이 실제보다 높게 찍혀 줄 끝의 단추와 어긋났다 (12/27): 칸이 접히는 좁은 폭에서 그림 속 줄의 자리 · 높이를 화면과 견준다.
// 늘어난 것은 WebKit뿐이고 이 검사는 크롬으로 돌아서, 그 원인인 칸의 높이가 그림에 남지 않았는지도 본다
await caseOf('feedback-capture-table', async (page, name) => {
  await page.setViewportSize({ width: 1000, height: 860 })
  await page.addInitScript(() => {
    const real = XMLSerializer.prototype.serializeToString
    XMLSerializer.prototype.serializeToString = function (node) { const s = real.call(this, node); if (s.includes('foreignObject')) document.documentElement.dataset.shot = s; return s }
  })
  await page.goto(new URL('#/feedback', base).href)
  await page.locator('[data-ui="피드백 갈래"] [role="radio"]').nth(1).click()
  await page.locator('[data-ui="제안 검수"]').first().click()
  await page.locator('[data-ui="제안 검수 고르기"] [role="menuitemradio"]').nth(3).click()
  await page.locator('[data-ui="제안 줄"]').nth(2).waitFor()
  await page.waitForTimeout(500)
  const head = await page.locator('[data-ui="에이전트 제안 표"] thead').boundingBox()
  assert(head)
  const { posted } = await feedbackAt(page, name, { x: head.x + 60, y: head.y + 10 })
  await posted()
  const got = await page.evaluate(async () => {
    const rows = (root) => [...root.querySelectorAll('table[data-ui="에이전트 제안 표"] tr')].map((tr) => { const r = tr.getBoundingClientRect(); return { top: r.top, height: r.height } })
    const real = rows(document)
    const frame = document.createElement('iframe')
    frame.style.cssText = `position:fixed;left:0;top:0;width:${innerWidth}px;height:${innerHeight}px;border:0`
    document.documentElement.append(frame)
    const doc = frame.contentDocument
    if (!doc) return null
    doc.open(); doc.write('<!doctype html><body style="margin:0"></body>'); doc.close()
    const body = new DOMParser().parseFromString(document.documentElement.dataset.shot ?? '', 'image/svg+xml').querySelector('foreignObject > *')
    if (!body) return null
    doc.body.append(doc.adoptNode(body))
    await doc.fonts.ready
    return { real, shot: rows(doc), sized: [...doc.querySelectorAll('td, th')].filter((c) => c instanceof (doc.defaultView ?? window).HTMLElement && c.style.height !== 'auto').length }
  })
  assert(got && got.real.length > 3, 'No table in the picture')
  if (process.env.RW_TEST_LOG) console.log(name, JSON.stringify(got))
  assert.equal(got.shot.length, got.real.length)
  got.real.forEach((r, i) => assert(Math.abs(r.top - (got.shot[i]?.top ?? NaN)) < 1.5 && Math.abs(r.height - (got.shot[i]?.height ?? NaN)) < 1.5, `Row ${i} of the picture is at another place (${JSON.stringify({ screen: r, picture: got.shot[i] })})`))
  assert.equal(got.sized, 0, 'Table cells keep a fixed height in the picture: WebKit adds the baseline shift to it')
})

// 글을 끌어서 고른 그림 (12/26 반려 「드래그했는데 넓이는 맞고 시작점과 끝점이 잘못됨」): 짧게 끌기 · 끄는 채로 굴리기(시작한 글자가 그대로) ·
// 목록을 벗어나 입력란 위에서 놓기(끝점이 목록 안에 남음)
for (const [name, end, wheel] of /** @type {[string, number, number][]} */ ([['pick-capture-drag', 90, 0], ['pick-capture-drag-wheel', 90, 200], ['pick-capture-drag-out', 0, 0]])) {
  await caseOf(name, async (page) => {
    await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
    await page.locator('[data-ui="대화 줄들"] > li').nth(50).waitFor({ state: 'attached' })
    const p = await scrollTo(page, '[data-ui="대화 줄들"] li[data-at] ul li', 0.5)
    const input = await page.locator('.ac-composer textarea').filter({ visible: true }).first().boundingBox()
    assert(input)
    await check(page, name, p, { x: p.x + 60, y: end ? p.y + end : input.y + 10 }, wheel)
  })
}

// 옆으로만 구르는 칸(코드 · 넓은 표)에서 시작한 끌기 (12/27): 그 칸을 벗어나 아래 글까지 고른다
await caseOf('pick-drag-out-of-code', async (page) => {
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  const p = await scrollTo(page, '[data-ui="대화 줄들"] li[data-at] ul li', 0.5)
  const bottom = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)?.closest('li')
    if (!el) return 0
    el.style.overflowX = 'auto'
    return el.getBoundingClientRect().bottom
  }, p)
  await page.locator('[data-ui="화면 고르기"]').filter({ visible: true }).last().click()
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.mouse.move(p.x + 60, p.y + 90, { steps: 6 })
  const end = await page.evaluate(() => getSelection()?.getRangeAt(0).getBoundingClientRect().bottom ?? 0)
  await page.mouse.up()
  assert(bottom && end > bottom + 10, `The selection stops at the block it started in (${end} / ${bottom})`)
})

// 고르고 바로 보내기 (12/27): 그림을 찍는 동안 보내도 고른 부위와 그림이 그 메시지에 실리고, 입력란에 칩이 남지 않는다
await caseOf('pick-capture-send', async (page) => {
  /** @type {any} */
  let sent
  await page.route(/\/api\/agent-chats\/[^/]+\/[a-z]+$/, (route) => {
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null
    if (body?.text === '이 부분 고쳐 줘') sent ??= body
    return route.fallback()
  })
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  const p = await scrollTo(page, '[data-ui="대화 줄들"] li[data-at] ul li', 0.5)
  const input = page.locator('.ac-composer textarea').filter({ visible: true }).first()
  await input.fill('이 부분 고쳐 줘')
  await page.locator('[data-ui="화면 고르기"]').filter({ visible: true }).last().click()
  await page.mouse.move(p.x, p.y)
  await page.mouse.click(p.x, p.y)
  await page.locator('[data-ui="보낼 곳 메뉴"] [role="menuitem"]').first().click()
  await input.press('Meta+Enter')
  for (let i = 0; i < 100 && !sent; i++) await page.waitForTimeout(100)
  assert(sent, 'The message was not sent')
  assert.deepEqual([sent.attach?.map((a) => a.kind), sent.images?.length], [['element'], 1])
  await page.locator(CHIP).first().waitFor({ state: 'detached' })
})

// 수식이 든 글을 끌거나 눌러 고르면 수식은 $TeX$로 한 번만 실린다 (12/28 피드백): KaTeX가 겹쳐 그린 글자까지 읽어 같은 식이 세 번 들어갔다
for (const drag of [true, false]) await caseOf(drag ? 'pick-math-drag' : 'pick-math-click', async (page, name) => {
  const text = '간선은 $e \\le 3n-6$개를 넘지 않는다.'
  await page.route((u) => /^\/api\/agent-chats\/[^/]+$/.test(u.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: body.chat ? { ...body, chat: { ...body.chat, state: 'idle', items: [{ kind: 'user', at: at(0), text: '물음' }, { kind: 'text', at: at(1), text }] } } : body })
  })
  /** @type {any} */
  let sent
  await page.route(/\/api\/agent-chats\/[^/]+\/[a-z]+$/, (route) => {
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null
    if (body?.text === '이 식을 봐 줘') sent ??= body
    return route.fallback()
  })
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  const line = page.locator('[data-ui="대화 줄들"] p', { hasText: '간선은' }).filter({ visible: true }).first()
  await line.locator('.katex').waitFor()
  const input = page.locator('.ac-composer textarea').filter({ visible: true }).first()
  await input.fill('이 식을 봐 줘')
  await page.waitForTimeout(800)
  // 첫 글자의 왼쪽 끝과 마지막 글자의 오른쪽 끝
  const spot = await line.evaluate((p) => {
    const r = document.createRange()
    r.selectNodeContents(p)
    const all = [...r.getClientRects()].filter((x) => x.width > 0), a = all[0], b = all[all.length - 1]
    return a && b && { from: { x: a.left + 1, y: a.top + a.height / 2 }, to: { x: b.right - 1, y: b.top + b.height / 2 } }
  })
  assert(spot)
  await page.locator('[data-ui="화면 고르기"]').filter({ visible: true }).last().click()
  await page.mouse.move(spot.from.x, spot.from.y)
  if (drag) {
    await page.mouse.down()
    await page.mouse.move(spot.to.x, spot.to.y, { steps: 6 })
    await page.screenshot({ path: `${out}/${name}.png` })
    await page.mouse.up()
  } else await page.mouse.click(spot.from.x, spot.from.y)
  await page.locator('[data-ui="보낼 곳 메뉴"] [role="menuitem"]').first().click()
  await input.press('Meta+Enter')
  for (let i = 0; i < 100 && !sent; i++) await page.waitForTimeout(100)
  const got = sent?.attach?.[0]?.text ?? ''
  if (drag) assert.equal(got.split('\n')[1], text)
  else assert(got.split('$e \\le 3n-6$').length === 2 && !got.includes('≤'), `The formula is not read once as TeX: ${got}`)
})

// 피드백 표 안에 펼친 대화에서 끌기 (반려한 화면): 목록이 아니라 바깥 화면이 내려간다
await caseOf('pick-capture-feedback', async (page, name) => {
  const res = await api.post('/api/feedback/hand-off', { data: { key: '2026-10-04 10:15 사이드바 › 목차' } })
  assert(res.ok(), `hand-off ${res.status()}`)
  // 자동 처리를 켠 앱에서는 맡은 대화가 항목 안에 그대로 펼쳐진다
  await page.route((u) => u.pathname === '/api/settings/agents', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const r = await route.fetch()
    return route.fulfill({ response: r, json: { ...await r.json(), feedback: 'instant' } })
  })
  await page.goto(new URL(`#/feedback/${encodeURIComponent('2026-10-04 10:15 사이드바 › 목차')}`, base).href)
  const p = await scrollTo(page, '[data-ui="대화 줄들"] li[data-at] ul li', 1)
  await check(page, name, p, { x: p.x + 60, y: p.y + 90 })
})

process.exit(failed ? 1 : 0)
