// 댓글로 고른 영역의 그림 (12/28): 크게 본 시안에서 고른 영역의 그림이 말풍선과 입력란에 보여야 한다. 차례로 본다:
//   하나를 바로 보내기 → 둘을 모아 보내기 → 같은 이름으로 다시 그려도 그대로 → 시안 html은 비율이 같은 그림 파일에서 → 하나를 모은 채 찍기
// 보낸 말만 지어낸다 (예제 대화가 한 차례 더 돌면 뒤 화면들의 대화가 달라진다). 영역 그림을 올리고 받는 것은 실제 서버가 한다
import fs from 'node:fs'
import path from 'node:path'

const FILE = 'export-menu'
/** 다시 그린 시안: 바탕은 희고 한 곳만 붉다. 크기가 html의 쪽과 같으면 붉은 칸도 같은 자리다 */
const redrawn = (w, h, cell = '#f00') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/><rect x="144" y="300" width="288" height="300" fill="${cell}"/></svg>`
/** 칸의 자리와 색이 :root의 변수 · rem이고 svg 아이콘의 크기 규칙이 있다: 쪽이 넘긴 모습(mockupPlace.ts)에도 그대로 먹어야 한다 */
const HTML = '<!doctype html><html data-theme="a"><style>:root[data-theme="a"]{--cell:#f00}html{font-size:10px}svg{width:16px;height:16px}</style><body style="margin:0;height:3000px;position:relative;background:#fff"><!-- a -- b --><div style="position:absolute;left:14.4rem;top:30rem;width:28.8rem;height:30rem;background:var(--cell)"></div></body></html>'

/**
 * 보이는 그림의 파일: 전체를 견줄 값. 화면에서 푼 픽셀로 견주지 않는다: CI에서 같은 그림의 픽셀이 열 때마다 달라
 * 다시 그리지 않은 그림도 바뀌었다고 했다 (12/28)
 */
const fileOf = (img) => img.evaluate(async (el) => {
  await el.decode()
  const got = await fetch(el.currentSrc, { cache: 'no-store' })
  if (!got.ok) throw new Error(`picture ${got.status}`)
  const sum = await crypto.subtle.digest('SHA-256', await got.arrayBuffer())
  return `${el.naturalWidth}x${el.naturalHeight} ${[...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
})

/** 그림 가운데의 색 */
const middle = (img) => img.evaluate(async (el) => {
  await el.decode()
  const c = document.createElement('canvas')
  c.width = el.naturalWidth; c.height = el.naturalHeight
  const g = c.getContext('2d')
  if (!g) throw new Error('no canvas')
  g.drawImage(el, 0, 0)
  return [...g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)]
})

/**
 * @param {import('playwright-core').Page} page 시안을 크게 연 화면
 * @param {string} chat
 * @param {boolean} en
 * @param {string} mockups 그 대화의 시안 폴더 (예제)
 */
export async function showCommentCrop(page, chat, en, mockups) {
  const at = page.url()
  const said = []
  const withSaid = async () => {
    const got = await (await fetch(new URL(`/api/agent-chats/${chat}`, at))).json()
    return { ...got, chat: { ...got.chat, items: [...got.chat.items, ...said] } }
  }
  const one = new RegExp(`/api/agent-chats/${chat}(\\?.*)?$`), messages = `**/api/agent-chats/${chat}/messages`
  await page.route(one, async (route) => (route.request().method() === 'GET' ? route.fulfill({ json: await withSaid() }) : route.fallback()))
  await page.route(messages, async (route) => {
    const { text, attach } = route.request().postDataJSON()
    said.push({ kind: 'user', at: new Date().toISOString(), text, attach })
    await route.fulfill({ json: { chat: (await withSaid()).chat } })
  })

  const view = page.locator('[data-ui="그림 크게 보기"]')
  const crops = view.locator('[data-ui="댓글의 영역"] img')
  const comment = () => view.locator('[data-ui="댓글"]').click({ timeout: 10_000 })
  /** 그림에서 (x0, y0)–(x1, y1)을 끌고 말을 적는다. 자리는 그림 대비 0–1, html이면 쪽의 폭 대비 */
  const ask = async (x0, y0, x1, y1, words, button, html = false) => {
    const b = await view.locator(html ? '.pc-marks' : '.gallery-media img').boundingBox()
    if (!b) throw new Error('hidden')
    const h = html ? b.width : b.height
    await page.mouse.move(b.x + x0 * b.width, b.y + y0 * h)
    await page.mouse.down()
    await page.mouse.move(b.x + x1 * b.width, b.y + y1 * h, { steps: 6 })
    await page.mouse.up()
    await page.locator('[data-ui="댓글 칸"] textarea').fill(words, { timeout: 10_000 })
    await page.locator(`[data-ui="${button}"]`).click({ timeout: 10_000 })
  }
  /** 화면을 새로 열고 시안을 크게 본다: 그림은 주소가 같으면 브라우저가 들고 있던 것을 보일 수 있다 */
  const reopen = async () => {
    await page.goto('about:blank')
    await page.goto(at)
    await page.locator(`[data-ui="시안"][data-ui-item="${FILE}"] .ac-mockup-pic`).first().click({ timeout: 10_000 })
    await view.waitFor({ timeout: 10_000 })
  }
  const count = async (n) => {
    await page.waitForFunction((want) => document.querySelectorAll('[data-ui="그림 크게 보기"] [data-ui="댓글의 영역"] img').length === want, n, { timeout: 10_000 })
      .catch(async () => {
        // CI에서만 나는 실패를 글로 가릴 수 있게: 마지막으로 보낸 자리와, 지금 받는 그림 파일의 크기
        const still = await page.evaluate(async (src) => { const i = new Image(); i.src = src; return i.decode().then(() => `${i.naturalWidth}x${i.naturalHeight}`, String) }, `/api/agent-mockups/${chat}/${FILE}.svg`)
        throw new Error(`pictures of areas: ${await crops.count()}, not ${n} · sent ${said.length} · last ${JSON.stringify(said.at(-1)?.attach)} · picture file ${still}`)
      })
  }

  // 1. 영역 하나를 바로 보낸다
  await comment()
  await ask(0.6, 0.02, 0.99, 0.6, en ? 'This menu is too far from the button' : '이 메뉴는 단추와 너무 떨어져 있어', '댓글 보내기')
  await count(1)
  if (!said[0]?.attach?.[0]?.crop) throw new Error('the message has no picture of the area')
  // 누르면 그 영역만 크게 (잘라 둔 그림에는 댓글이 없다). 이름 칩으로 시안에 돌아온다
  await crops.click()
  await view.locator('.gallery-media img[src*="/files/crop"]').waitFor({ timeout: 10_000 })
  if (await view.locator('[data-ui="댓글"]').count()) throw new Error('the cut picture takes asks')
  await view.locator('.ac-crop .memo-path').click()
  await view.locator('.gallery-media img[src*="/agent-mockups/"]').waitFor({ timeout: 10_000 })

  // 2. 둘을 모아 한 번에 보낸다: 말풍선 하나에 그림 둘이 제 번호와 함께
  await comment()
  await ask(0.01, 0.02, 0.4, 0.2, en ? 'Make this name bold' : '이 이름은 굵게', '댓글 모으기')
  await ask(0.01, 0.85, 0.6, 0.98, en ? 'Drop this line' : '이 줄은 빼 줘', '댓글 모으기')
  await view.locator('[data-ui="지시 보내기"]').click({ timeout: 10_000 })
  await count(3)
  const chips = await view.locator('.ac-crop').allInnerTexts()
  if (said.length !== 2 || !chips[1]?.includes('①') || !chips[2]?.includes('②')) throw new Error(`two areas in one message: ${JSON.stringify(chips)}`)
  const before = await Promise.all([0, 1, 2].map((i) => fileOf(crops.nth(i))))
  if (new Set(before).size !== 3) throw new Error('different areas have the same picture')

  const svg = path.join(mockups, `${FILE}.svg`), html = path.join(mockups, `${FILE}.html`), first = fs.readFileSync(svg)
  try {
    // 3. 같은 이름으로 다시 그려도 보낸 그림은 그대로다
    fs.writeFileSync(svg, redrawn(1440, 3000)); fs.writeFileSync(html, HTML)
    await reopen()
    await count(3)
    for (const [i, was] of before.entries()) {
      const now = await fileOf(crops.nth(i))
      if (now !== was) throw new Error(`redrawing the mockup changed picture ${i + 1}: ${was} → ${now}`)
    }
    // 4. html 시안: 쪽과 비율이 같은 그림 파일의 같은 자리(붉은 칸)를 자른다. 비율이 다르면 쪽이 넘긴 지금 모습에서 (27/1/1 피드백: 전에는 칩만 남았다)
    const red = async (h, color) => {
      // 틀이 먼저 붙고 쪽은 늦게 열린다: 쪽이 자리를 알릴 수 있을 때까지 기다린다
      const cell = view.frameLocator('iframe').locator('body > div')
      await cell.waitFor({ timeout: 10_000 })
      // 앱이 주는 쪽의 폭은 1440이다. 2배 화면을 흉내 내는 CI의 크롬에서는 틀의 폭이 절반(720)이었다: 있는 폭에 맞춰 그린다
      const { w, dpr } = await cell.evaluate(() => ({ w: innerWidth, dpr: devicePixelRatio }))
      if (w !== 1440) console.log(`  시안 html의 폭 ${w} (화면 배율 ${dpr}, 앱 ${await page.evaluate(() => devicePixelRatio)})`)
      fs.writeFileSync(svg, redrawn(w, h, color))
      await comment()
      await ask(180 / w, 320 / w, 400 / w, 480 / w, 'red', '댓글 보내기', true)
      return `${w}x3000`
    }
    await red(3000)
    await count(4)
    const isRed = async (i) => {
      const mid = await middle(crops.nth(i))
      if (!(mid[0] > 200 && mid[1] < 60 && mid[2] < 60)) throw new Error(`the html area was cut elsewhere (${i}): ${mid}`)
    }
    await isRed(3)
    await reopen()
    await count(4)
    // 비율이 다른 그림 파일의 칸은 파랗다: 거기서 잘랐으면 드러난다
    const size = await red(2100, '#00f')
    await count(5)
    if (!said[3]?.attach[0].text.includes(size)) throw new Error('the html page did not tell its place')
    await isRed(4)
    // 누르면 크게 보고, 이름 칩으로 처음 연 html 시안에 돌아온다
    await crops.nth(4).click()
    await view.locator('.gallery-media img[src*="/files/crop"]').waitFor({ timeout: 10_000 })
    await view.locator('.ac-crop .memo-path').last().click()
    await view.locator('.gallery-html iframe').waitFor({ timeout: 10_000 })
  } finally { fs.writeFileSync(svg, first); fs.rmSync(html, { force: true }) }

  // 5. 피드백의 그림 창에서 보낸 말: 서버가 첨부의 경로를 대화가 읽는 사본으로 바꿔 적어도 이름 칩으로 그 그림이 열린다 (1/2)
  const fb = '2027-01-01-1119-mockup-a.png', isPicture = (/** @type {URL} */ u) => u.pathname === '/api/feedback/picture'
  await page.route(isPicture, (route) => route.fulfill({ contentType: 'image/svg+xml', body: redrawn(600, 600) }))
  said.push({ kind: 'user', at: new Date().toISOString(), text: 'copy', attach: [{ kind: 'file', ref: `/tmp/rw/0123456789abcdef/${fb}`, label: 'a ①' }] })
  await reopen()
  await view.locator('.memo-path', { hasText: 'a ①' }).last().click({ timeout: 10_000 })
  await view.locator(`.gallery-media img[src*="/api/feedback/picture"][src*="${fb}"]`).waitFor({ timeout: 10_000 })
  await page.unroute(isPicture)

  // 6. 찍을 모습: 바로 보낸 것, 모아 보낸 것, 입력란에 모은 것
  said.length = 2
  await reopen()
  await count(3)
  await comment()
  await ask(0.6, 0.02, 0.99, 0.6, en ? 'Two columns here' : '여기는 두 줄로', '댓글 모으기')
  await view.locator('.ac-thumb-n').waitFor({ timeout: 10_000 })
  await crops.last().scrollIntoViewIfNeeded()
  await page.unroute(messages); await page.unroute(one)
}
