import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 에이전트 입력란에 파일 끌어 놓기 (12/2 「그림 파일 드롭이 안 된다」, chatDrop.ts): 끌고 들어오면 입력란이 놓을 곳으로 보이고,
// 놓으면 붙여넣기 · 「파일 · 그림 올리기」와 같은 그림 카드(정사각 작은 그림, 12/2)나 파일 타일(12/26)이 붙는다. 입력란이 든 대화 칸 어디에 놓아도 붙고, 그 밖에 놓으면 아무 일이 없다(창이 그 파일로 넘어가지 않음).
// 끌기는 브라우저의 실제 끌어 놓기 처리를 거치게 CDP Input.dispatchDragEvent로 파일 경로를 실어 보낸다(합성 DOM 사건은 dragenter · 놓을 자리 판단을 건너뛴다).
// 피드백 모드의 「열린 대화에 붙이기」(12/2 피드백 20:15): 프로젝트 밖 화면(저장소)에서도 오른쪽 사이드바에 열린 입력란에 화면 요소 칩이 붙고, 열린 입력란이 없으면 흐리다(openChats.ts).
// 쓰기 요청은 모두 막는다. 대화 하나만 예제 서버 API로 만든다(input-drafts.mjs의 대화 사례와 같게).
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/chat-drop.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/chat-drop.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
assert.equal(base.pathname, '/')
const out = path.resolve(process.argv[3] ?? 'shots/chat-drop')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const browser = await caseBrowser(chromium)
// 끌어 올 파일: 1×1 PNG 하나와 글 파일 하나 (실행마다 임시 폴더, 끝나면 지운다)
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-chat-drop-'))
const png = path.join(tmp, 'drop-shot.png')
await fs.writeFile(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const txt = path.join(tmp, 'notes.txt')
await fs.writeFile(txt, 'not an image')
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/**`, (route) => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
    ? route.fallback() : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }))
  try { await run(page, context); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

/** (x, y)로 파일을 끌고 들어와 두 번 움직인 뒤 hold면 멈추고, 아니면 놓는다. 놓기 전 모습을 보려면 hold */
async function dragFile(page, context, file, at, { hold = false } = {}) {
  const cdp = await context.newCDPSession(page)
  const data = { items: [], files: [file], dragOperationsMask: 1 }
  for (const type of ['dragEnter', 'dragOver', 'dragOver']) await cdp.send('Input.dispatchDragEvent', { type, ...at, data })
  if (hold) return () => cdp.send('Input.dispatchDragEvent', { type: 'drop', ...at, data })
  await cdp.send('Input.dispatchDragEvent', { type: 'drop', ...at, data })
  return undefined
}
const middle = async (locator) => { const b = await locator.boundingBox(); assert(b, 'The drop target is not on screen'); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
const composer = (page) => page.locator('[data-ui="에이전트 입력란"]').first()

await caseOf('drop-png-on-input', async (page, context) => {
  await page.goto(new URL('#/agent', base).href)
  const box = composer(page)
  await box.locator('textarea').waitFor()
  const drop = await dragFile(page, context, png, await middle(box.locator('textarea')), { hold: true })
  // 끄는 동안 입력란이 놓을 곳으로 보인다
  await box.locator('[data-ui="파일 놓을 곳"]').waitFor()
  await drop?.()
  await box.locator('[data-ui="첨부 칩"] img').waitFor()
  assert.equal(await box.locator('[data-ui="파일 놓을 곳"]').count(), 0, 'The drop target stayed after the drop')
  // 그림 첨부는 작은 그림 카드이고 이름은 툴팁 · 읽기 이름에 있다 (12/2 「그림 첨부가 너무 작다」)
  assert.match(await box.locator('[data-ui="첨부 칩"] .ac-thumb-open').getAttribute('aria-label') ?? '', /drop-shot\.png/, 'The image card does not name the dropped file')
  assert((await box.locator('[data-ui="첨부 칩"] img').boundingBox())?.height >= 48, 'The image card is too small to see')
  assert.equal(await box.locator('textarea').inputValue(), '', 'The file was dropped into the text instead of attached')
})

await caseOf('drop-png-on-conversation', async (page, context) => {
  // 대화 줄 위(입력란 밖)에 놓아도 그 대화의 입력란에 붙는다
  const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '끌어 놓기 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
  await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
  const box = composer(page)
  await box.locator('textarea').waitFor()
  await dragFile(page, context, png, await middle(page.locator('[data-ui="대화 줄들"]')))
  await box.locator('[data-ui="첨부 칩"] img').waitFor()
  assert.equal(page.url(), new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
})

await caseOf('drop-outside-does-nothing', async (page, context) => {
  // 대화 칸 밖(대화 목록)에 놓으면 붙지도, 창이 그 파일로 넘어가지도 않는다
  await page.goto(new URL('#/agent', base).href)
  const box = composer(page)
  await box.locator('textarea').waitFor()
  const before = page.url()
  await dragFile(page, context, png, await middle(page.locator('.ac-list').first()))
  await page.waitForTimeout(300)
  assert.equal(page.url(), before, 'The window left the app for the dropped file')
  assert.equal(await box.locator('[data-ui="첨부 칩"]').count(), 0, 'A drop outside the conversation attached the file')
  assert.equal(await box.locator('[data-ui="파일 놓을 곳"]').count(), 0)
})

await caseOf('drop-text-file-attaches-a-tile', async (page, context) => {
  // 그림이 아닌 파일은 종류 · 크기와 이름이 보이는 타일로 (12/26). 고르기 · 붙여넣기도 같은 타일이고, 그림과 함께 골라도 저마다의 모양이다
  await page.goto(new URL('#/agent', base).href)
  const box = composer(page), chips = box.locator('[data-ui="첨부 칩"]')
  await box.locator('textarea').waitFor()
  await dragFile(page, context, txt, await middle(box.locator('textarea')))
  await chips.filter({ hasText: 'notes.txt' }).filter({ hasText: 'TXT · ' }).waitFor()
  assert.equal(await box.locator('textarea').inputValue(), '', 'The file was dropped into the text instead of attached')
  await box.locator('input[type="file"]').setInputFiles([png, txt])
  await chips.locator('img').waitFor()
  await box.locator('textarea').evaluate((el) => { const d = new DataTransfer(); d.items.add(new File(['1,2'], 'pasted.csv', { type: 'text/csv' })); el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: d })) })
  await chips.filter({ hasText: 'pasted.csv' }).waitFor()
  assert.deepEqual([await chips.count(), await chips.filter({ hasText: 'notes.txt' }).count()], [4, 2])
})

await caseOf('eleventh-file-says-why', async (page) => {
  await page.goto(new URL('#/agent', base).href)
  const box = composer(page)
  await box.locator('textarea').waitFor()
  await box.locator('input[type="file"]').setInputFiles(Array.from({ length: 11 }, (_, i) => ({ name: `f${i}.csv`, mimeType: 'text/csv', buffer: Buffer.from('1') })))
  await page.locator('.ac-hint.error-text', { hasText: '10개까지' }).waitFor()
  assert.equal(await box.locator('[data-ui="첨부 칩"]').count(), 10)
})

await caseOf('plus-menu-groups', async (page) => {
  // ＋ 메뉴 (12/26 시안 A): 세 묶음 · 얇은 줄 둘, 「고른 글 추가」는 없다. 화면 고르기 핀은 바로 옆에 그대로
  await page.goto(new URL('#/agent', base).href)
  const box = composer(page)
  await box.locator('[data-ui="붙이기 버튼"]').click()
  const items = page.locator('.ac-add-item')
  await items.first().waitFor()
  assert.deepEqual(await items.locator('.ac-add-name').allInnerTexts(), ['파일 · 그림 올리기', '노트 · 프로젝트 파일 추가', '지금 화면 추가', '화면 녹화 (10초)', '명령 · 스킬 고르기'])
  assert.deepEqual(await items.evaluateAll((els) => els.map((e) => getComputedStyle(e).borderTopWidth !== '0px')), [false, false, true, false, true])
  assert.equal(await box.locator('[data-ui="화면 고르기"]').count(), 1)
})

await caseOf('record-screen', async (page) => {
  // 화면 녹화 (2027-01-01, screenRecord.ts): 누른 뒤에만 찍고, 다른 화면으로 옮겨 가도 막대가 남고, 멈추면 찍기가 끝나고, 그림이 처음 입력란에 붙는다.
  // 시험의 브라우저는 화면을 찍지 못하므로 그 스트림만 바꿔 넣는다: 0.8–1.1초에 글이 사라졌다 돌아오는 그림판
  await page.addInitScript(() => {
    MediaDevices.prototype.getDisplayMedia = async () => {
      const c = document.createElement('canvas'), x = c.getContext('2d'), from = performance.now()
      if (!x) throw new Error('canvas')
      c.width = 1440; c.height = 900
      const draw = () => {
        const s = (performance.now() - from) / 1000
        x.fillStyle = '#fff'; x.fillRect(0, 0, 1440, 900); x.fillStyle = '#123'
        if (s < 0.8 || s > 1.1) x.fillRect(200, 200, 600, 400)
        requestAnimationFrame(draw)
      }
      draw()
      const stream = c.captureStream(30)
      Reflect.set(window, '__recorded', stream)
      return stream
    }
  })
  await page.goto(new URL('#/agent', base).href)
  const box = composer(page), bar = page.locator('[data-ui="녹화 막대"]')
  await box.locator('[data-ui="붙이기 버튼"]').click()
  assert.equal(await page.evaluate(() => Reflect.get(window, '__recorded') === undefined), true, 'Recording started before the user chose it')
  await page.getByRole('menuitem', { name: '화면 녹화 (10초)' }).click()
  await bar.waitFor()
  await page.evaluate(() => { location.hash = '#/settings' })
  await box.waitFor({ state: 'detached' })
  await page.waitForTimeout(1800)
  assert.match(await bar.innerText(), /녹화 중 \d초/)
  await bar.getByRole('button', { name: '멈추기' }).click()
  await bar.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => Reflect.get(window, '__recorded').getTracks()[0].readyState), 'ended', 'The screen was still captured after Stop')
  await page.getByRole('button', { name: '입력란으로 가기' }).click()
  const card = box.locator('[data-ui="첨부 칩"] img')
  await card.waitFor()
  assert.equal(await card.count(), 1)
  // 장면 셋(있음 · 사라짐 · 돌아옴)은 두 칸 두 줄이다
  const size = await card.evaluate((el) => [el.naturalWidth, el.naturalHeight])
  assert(size[0] > 1500 && size[1] > 1000, `The scenes were not picked: ${size}`)
})

await caseOf('pick-attach-on-global-page', async (page) => {
  // 설정 › 저장소(프로젝트 밖, 옛 주소 #/repos로 연다): 오른쪽 사이드바의 중앙 입력란이 열려 있으면 고른 부위가 그 입력란에 붙는다
  await page.goto(new URL('#/repos', base).href)
  await page.locator('[data-ui="저장소 줄"]').first().waitFor()
  const toggle = page.getByRole('button', { name: '오른쪽 사이드바 켜고 끄기' })
  const pick = async () => {
    await page.getByRole('button', { name: /^피드백 모드/ }).click()
    await page.locator('[data-ui="저장소 줄"]').first().click()
    return page.getByRole('menuitem', { name: '열린 대화에 붙이기' })
  }
  await toggle.click()
  const box = page.locator('.agent-side [data-ui="에이전트 입력란"]')
  await box.locator('textarea').waitFor()
  const attach = await pick()
  assert.equal(await attach.isDisabled(), false, 'Attach to the open chat is faded while a chat input is open')
  await attach.click()
  await box.locator('[data-ui="첨부 칩"]', { hasText: '저장소 줄' }).waitFor()
  assert.equal(await page.locator('body.feedback-on').count(), 0, 'Feedback mode stayed on after attaching')
  // 열린 입력란이 없으면 흐리다
  await toggle.click()
  await box.waitFor({ state: 'detached' })
  assert.equal(await (await pick()).isDisabled(), true, 'Attach to the open chat is not faded without a chat input')
})

await caseOf('pick-attach-last-opened', async (page) => {
  // 같은 프로젝트의 입력란이 피드백 보고서 아래와 오른쪽 사이드바에 함께 있으면, 화면 차례가 앞선 보고서 아래가 아니라 마지막에 연 사이드바에 붙는다 (12/31 피드백)
  const ITEM = '2026-10-04 14:30', title = '마지막에 연 대화'
  const made = await api.post('/api/agent-chats', { data: { rid: '_app', text: '카드 지우기 시안을 만들어 줘', mode: 'edit' } })
  assert(made.ok(), 'The sandbox conversation was not made')
  const { id } = (await made.json()).chat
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
  await page.locator('[data-ui="관련 대화 링크"]').click()
  await side.locator('[data-ui="에이전트 대화"] textarea').waitFor()
  await page.getByRole('button', { name: /^피드백 모드/ }).click()
  await page.locator(`[data-ui="피드백 줄"][data-ui-item^="${ITEM}"]`).first().click()
  await page.getByRole('menuitem', { name: '열린 대화에 붙이기' }).click()
  await page.locator('[data-ui="첨부 칩"]').first().waitFor()
  await page.screenshot({ path: `${out}/pick-attach-last-opened.png` })
  assert.equal(await below.locator('[data-ui="첨부 칩"]').count(), 0, 'The part went to the input under the report, not the last opened one')
  assert.equal(await side.locator('[data-ui="첨부 칩"]').count(), 1, 'The part is not once in the sidebar input')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

await browser.close()
await fs.rm(tmp, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
