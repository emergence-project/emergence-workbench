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
async function pickText(page) {
  const para = page.locator('.note-ask p', { hasText: '바꾸기 코드는' }).filter({ visible: true }).first()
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

await caseOf('pick-record', async (page, posted) => {
  await page.goto(new URL(NOTE, base).href)
  // 오른쪽에 에이전트를 펼쳐 둔다: 기록을 남겨도 그대로여야 한다
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
  await page.locator('[data-ui="에이전트 패널"]').waitFor()
  await pickText(page)
  await page.locator('[data-ui="기록 남기기"]').click()
  const box = page.locator('[data-ui="고른 글 기록 칸"]'), area = box.locator('textarea')
  await area.waitFor()
  await page.keyboard.type('@codex 왜 그런가?')
  await box.locator('.record-agent-pill', { hasText: 'Codex' }).waitFor()
  assert.equal(await area.inputValue(), '왜 그런가?', 'The call stayed in the text')
  assert.equal(await box.locator('[data-ui="기록 종류 고르기"] button.on').innerText(), '질문')
  // 할 일로 바꾸면 알약이 빠지고, 질문으로 돌아오면 마지막에 부른 에이전트가 붙는다
  await box.locator('[data-ui="기록 종류 고르기"] button', { hasText: '할 일' }).click()
  assert.equal(await box.locator('.record-agent-pill').count(), 0, 'A to-do still calls an agent')
  await box.locator('[data-ui="기록 종류 고르기"] button', { hasText: '질문' }).click()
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
})

process.exit(failed ? 1 : 0)
