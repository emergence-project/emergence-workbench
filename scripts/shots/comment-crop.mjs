// 댓글로 고른 영역의 그림 (12/28): 크게 본 시안에서 영역 하나는 바로 보내고 하나는 모은다. 말풍선과 입력란에 그 영역의 그림이 보여야 한다.
// 보내기의 답만 지어낸다 (예제 대화가 한 차례 더 돌면 뒤 화면들의 대화가 달라진다). 영역 그림을 올리고 받는 것은 실제 서버가 한다

/**
 * @param {import('playwright-core').Page} page
 * @param {string} chat
 * @param {boolean} en
 */
export async function showCommentCrop(page, chat, en) {
  const messages = `**/api/agent-chats/${chat}/messages`
  await page.route(messages, async (route) => {
    const { text, attach } = route.request().postDataJSON()
    if (!attach?.[0]?.crop) throw new Error('the message has no picture of the area')
    const got = await (await fetch(new URL(`/api/agent-chats/${chat}`, page.url()))).json()
    await route.fulfill({ json: { chat: { ...got.chat, items: [...got.chat.items, { kind: 'user', at: new Date().toISOString(), text, attach }] } } })
  })
  const view = page.locator('[data-ui="그림 크게 보기"]')
  await view.locator('[data-ui="댓글"]').click({ timeout: 10_000 })
  /** 그림에서 (x0, y0)–(x1, y1)을 끌고 말을 적는다 (그림 대비 0–1) */
  const ask = async (x0, y0, x1, y1, words, button) => {
    const b = await view.locator('.gallery-media img').boundingBox()
    if (!b) throw new Error('hidden')
    await page.mouse.move(b.x + x0 * b.width, b.y + y0 * b.height)
    await page.mouse.down()
    await page.mouse.move(b.x + x1 * b.width, b.y + y1 * b.height, { steps: 6 })
    await page.mouse.up()
    await page.locator('[data-ui="댓글 칸"] textarea').fill(words, { timeout: 10_000 })
    await page.locator(`[data-ui="${button}"]`).click({ timeout: 10_000 })
  }
  await ask(0.6, 0.02, 0.99, 0.6, en ? 'This menu is too far from the button' : '이 메뉴는 단추와 너무 떨어져 있어', '댓글 보내기')
  const sent = view.locator('[data-ui="댓글의 영역"] img')
  await sent.waitFor({ timeout: 10_000 })
  // 누르면 그 영역만 크게 (잘라 둔 그림에는 댓글이 없다). 이름 칩으로 시안에 돌아온다
  await sent.click()
  await view.locator('.gallery-media img[src*="/files/crop"]').waitFor({ timeout: 10_000 })
  if (await view.locator('[data-ui="댓글"]').count()) throw new Error('the cut picture takes asks')
  await view.locator('.ac-crop .memo-path').click()
  await view.locator('.gallery-media img[src*="/agent-mockups/"]').waitFor({ timeout: 10_000 })
  await view.locator('[data-ui="댓글"]').click()
  await ask(0.01, 0.02, 0.4, 0.2, en ? 'Make this name bold' : '이 이름은 굵게', '댓글 모으기')
  await view.locator('.ac-thumb-n').waitFor({ timeout: 10_000 })
  if (!(await sent.evaluate((el) => el instanceof HTMLImageElement && el.naturalWidth > 0))) throw new Error('the picture of the area did not load')
  await sent.scrollIntoViewIfNeeded()
  await page.unroute(messages)
}
