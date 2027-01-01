import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 피드백 남기기 창에서 말로 적기 (12/31): 정지하면 글이 커서 자리에 들어가고 등록되지 않는지, 말하는 중의 Esc는 받아쓰기만 그만두는지,
// 받아쓴 글도 적던 글로 남는지, 받아쓰기를 끄면 마이크가 없는지.
// 받아쓰기는 맥의 로컬 앱 주소에서만 켜진다: 그 주소의 요청을 모두 가로채 예제 서버의 답을 주고, 보조 앱의 연결은 흉내 낸다. 실제 앱과 마이크에는 닿지 않는다.
// pnpm test:browser가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/feedback-voice.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/feedback-voice.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/feedback-voice')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const LOCAL = 'http://127.0.0.1:5174'
const browser = await caseBrowser(chromium)
let failed = false

async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}

/** 피드백 모드의 「부위 없이 적기」 창을 열고 그 창을 돌려준다 */
async function feedbackBox(page) {
  await page.goto(`${LOCAL}/#/feedback`)
  await page.locator('[data-feedback-ui].fb-toggle').click()
  await page.locator('[data-ui="부위 없이 적기"]').click()
  return page.locator('[data-feedback-ui].fb-pop')
}

/** open이 연 칸(처음은 피드백 창)에서 시작한다. said = 정지하면 돌려줄 말 */
async function caseOf(name, { on = true, continuous = true, said = '', open = feedbackBox }, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({
    viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce', serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const seen = { posts: 0, closed: 0, stops: 0, starts: 0 }
  try {
    await page.addInitScript((voice) => {
      localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' }))
      localStorage.setItem('rw-local-voice', JSON.stringify(voice))
    }, on ? 'on' : 'off')
    await page.route('**/*', async (route) => {
      const req = route.request(), url = new URL(req.url())
      if (url.origin !== LOCAL || url.pathname.includes('/events') || req.resourceType() === 'eventsource') return route.abort()
      if (!['GET', 'HEAD'].includes(req.method())) {
        if (url.pathname === '/api/feedback') seen.posts++
        return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
      }
      const res = await api.get(url.pathname + url.search)
      return route.fulfill({ response: res })
    })
    await page.routeWebSocket(/.*/, (ws) => {
      if (!ws.url().startsWith('ws://127.0.0.1:51749')) { void ws.close(); return }
      let recording = false
      ws.onMessage((m) => {
        if (typeof m === 'string' && m.startsWith('{')) {
          const msg = JSON.parse(m)
          assert.equal(msg.continuous, true)
          assert.equal(msg.action, 'start')
          seen.starts++; recording = true; ws.send(JSON.stringify({ phase: 'recording', level: 0.6, text: '듣는 중인 말' })) }
        if (m === 'stop') { seen.stops++; ws.send(JSON.stringify({ phase: 'review', text: said })) }
      })
      // 여기서 닫으면 onClose가 한 번 더 불린다: 녹음 하나를 한 번만 센다
      ws.onClose(() => { if (recording) { recording = false; seen.closed++ } void ws.close() })
      ws.send(JSON.stringify({ phase: 'ready', authorized: true, continuous, paired: true, challenge: 'a'.repeat(64) }))
    })
    const pop = await open(page)
    await pop.waitFor()
    await run(page, pop, seen)
    console.log(`PASS ${name}`)
  } catch (e) {
    failed = true
    await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {})
    console.error(`FAIL ${name}: ${e instanceof Error ? e.message : e}`)
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close()
  }
}

const mic = (pop) => pop.getByRole('button', { name: '받아쓰기', exact: true })
const stop = (pop) => pop.getByRole('button', { name: '정지하고 인식' })
const send = process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter'

await caseOf('feedback-voice-inserts-at-cursor', { said: '접어서 ' }, async (page, pop, seen) => {
  const area = pop.locator('textarea')
  await area.fill('완료된 항목은 보여 줘')
  await area.evaluate((el) => el.setSelectionRange(8, 8))
  await mic(pop).hover()
  await eventually(async () => await mic(pop).getAttribute('data-tip') === '받아쓰기', 'Microphone tooltip did not update')
  await pop.screenshot({ path: `${out}/ready.png` })
  await mic(pop).click()
  await stop(pop).waitFor()
  assert.equal(await area.isVisible(), false, 'The text box still shows while speaking')
  assert.equal(await pop.getByRole('button', { name: '의견 등록' }).isVisible(), false, 'Submit shows while speaking')
  await pop.screenshot({ path: `${out}/recording.png` })
  await stop(pop).focus()
  await page.keyboard.press(send)
  assert.equal(seen.posts, 0, 'The shortcut submitted while speaking')
  if (await stop(pop).isVisible()) await stop(pop).click()
  await eventually(async () => (await area.inputValue()) === '완료된 항목은 접어서 보여 줘', 'The words did not go in at the cursor')
  assert.equal(seen.posts, 0, 'Dictation submitted the feedback')
  // 창을 닫아도 적던 글로 남는다
  await page.keyboard.press('Escape')
  await pop.waitFor({ state: 'detached' })
  await page.locator('[data-ui="적던 글 이어 쓰기"]').click()
  assert.equal(await area.inputValue(), '완료된 항목은 접어서 보여 줘')
})

await caseOf('feedback-voice-escape-cancels-only-dictation', { said: '버릴 말' }, async (page, pop, seen) => {
  const area = pop.locator('textarea')
  await area.fill('적던 글')
  await mic(pop).click()
  await stop(pop).waitFor()
  await page.keyboard.press('Escape')
  await area.waitFor()
  assert.equal(await area.inputValue(), '적던 글')
  await eventually(() => seen.closed === 1, 'The recording connection stayed open')
  await page.keyboard.press('Escape')
  await pop.waitFor({ state: 'detached' })
})

await caseOf('feedback-voice-long', { said: '가운데' }, async (page, pop, seen) => {
  const area = pop.locator('textarea')
  await area.fill('앞뒤')
  await area.evaluate(el => el.setSelectionRange(1, 1))
  await page.clock.install()
  await mic(pop).click()
  await stop(pop).waitFor()
  await page.clock.fastForward(370000)
  assert.equal(await stop(pop).isVisible(), true)
  assert.equal(seen.stops, 0)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await eventually(async () => (await area.inputValue()) === '앞가운데뒤', 'Lost result on hide')
  assert.equal(seen.stops, 1)
  assert.equal(seen.posts, 0)
})

await caseOf('feedback-voice-old', { continuous: false }, async (page, pop, seen) => {
  await mic(pop).click()
  await pop.getByText('Workbench Dictation을 업데이트해 주세요.').waitFor()
  await pop.screenshot({ path: `${out}/update.png` })
  assert.equal(seen.starts, 0)
})

await caseOf('feedback-voice-suggestion', { said: '간격은 육점호 mm' }, async (page, pop) => {
  const area = pop.locator('textarea')
  await mic(pop).click()
  await stop(pop).click()
  const choices = pop.locator('.voice-choices')
  await choices.waitFor()
  await pop.screenshot({ path: `${out}/suggestion.png` })
  // 직접 작성의 Esc는 그 칸만 닫는다
  await choices.getByRole('button', { name: '직접 작성' }).click()
  await choices.locator('input').press('Escape')
  await choices.locator('input').waitFor({ state: 'detached' })
  assert.equal(await pop.count(), 1, 'Escape in the custom value closed the box')
  await choices.getByRole('button', { name: '6.5', exact: true }).click()
  assert.equal(await area.inputValue(), '간격은 6.5 mm')
})

await caseOf('feedback-voice-off-has-no-microphone', { on: false }, async (_page, pop) => {
  await pop.getByRole('button', { name: '의견 등록' }).waitFor()
  assert.equal(await mic(pop).count(), 0)
})

// 아래는 공용 부품 VoiceArea를 쓰는 칸 (12/31): 글 칸 안의 마이크(작업 창)와 저장 줄의 마이크(빠른 메모)
const rid = (await (await api.get('/api/researches')).json()).researches[0].id
const taskBox = async (page) => {
  await page.goto(`${LOCAL}/#/r/${encodeURIComponent(rid)}/tasks`)
  await page.locator('[data-ui="작업 추가"]').first().click()
  return page.getByRole('dialog')
}
const quickMemo = async (page) => {
  await page.goto(`${LOCAL}/#/r/${encodeURIComponent(rid)}`)
  await page.locator('[data-ui="프로젝트"], main').first().waitFor()
  const memo = page.locator('[data-ui="빠른 메모"]')
  await eventually(async () => { await page.keyboard.press('m'); return memo.isVisible() }, 'The quick memo did not open')
  // 화면이 늦게 떠 m을 여러 번 눌렀으면 글자로 들어간다
  await memo.locator('textarea').fill('')
  return memo
}

await caseOf('voice-area-in-dialog', { said: '격자 크기를 ' , open: taskBox }, async (page, dialog, seen) => {
  const field = dialog.locator('.field').filter({ has: page.locator('textarea') }).first(), area = field.locator('textarea')
  await area.fill('두 배로 한다')
  await area.evaluate((el) => el.setSelectionRange(0, 0))
  await dialog.screenshot({ path: `${out}/task.png` })
  // 마이크가 글 칸 안에 있다
  const at = await mic(field).boundingBox(), box = await area.boundingBox()
  assert(at && box && at.x > box.x && at.x + at.width <= box.x + box.width && at.y >= box.y && at.y + at.height <= box.y + box.height, 'The microphone is outside its text box')
  // 말하는 중의 Esc는 창을 닫지 않고, 초점은 글 칸으로 돌아온다
  await mic(field).click()
  await stop(field).waitFor()
  assert.equal(await area.isVisible(), false, 'The text box still shows while speaking')
  // label 안이라, 듣는 말을 눌러도 취소되지 않아야 한다
  await field.locator('.voice-caption').click()
  assert.equal(await stop(field).isVisible(), true, 'A press on the caption stopped the dictation')
  await dialog.screenshot({ path: `${out}/task-recording.png` })
  await page.keyboard.press('Escape')
  await area.waitFor()
  assert.equal(await dialog.count(), 1, 'Escape closed the dialog')
  assert.equal(await area.inputValue(), '두 배로 한다')
  await eventually(() => seen.closed === 1, 'The recording connection stayed open')
  await area.evaluate((el) => { el.focus(); el.setSelectionRange(0, 0) })
  await mic(field).click()
  await stop(field).click()
  await eventually(async () => (await area.inputValue()) === '격자 크기를 두 배로 한다', 'The words did not go in at the cursor')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
})

await caseOf('voice-area-quick-memo', { said: '떠오른 생각', open: quickMemo }, async (page, memo) => {
  await memo.screenshot({ path: `${out}/memo.png` })
  await mic(memo).click()
  await stop(memo).waitFor()
  assert.equal(await memo.getByRole('button', { name: '메모 저장' }).count(), 0, 'Save shows while speaking')
  await page.keyboard.press('Escape')
  await memo.locator('textarea').waitFor()
  await mic(memo).click()
  await stop(memo).click()
  await eventually(async () => (await memo.locator('textarea').inputValue()) === '떠오른 생각', 'The words did not go into the memo')
  assert.equal(await memo.getByRole('button', { name: '메모 저장' }).isEnabled(), true)
})

// 대화 입력란: 녹음 중에는 보내기 단추가 없고, 정지하면 글만 들어가고 보내지 않는다 (1/1)
const chatInput = async (page) => {
  await page.goto(`${LOCAL}/#/agent`)
  return page.locator('[data-ui="에이전트 입력란"]').first()
}
await caseOf('voice-chat-has-no-send-while-recording', { said: '이어서 확인해 줘', open: chatInput }, async (page, box) => {
  const area = box.locator('textarea'), sendButton = box.locator('.ac-send')
  await area.fill('앞의 일을 ')
  await mic(box).click()
  await stop(box).waitFor()
  await box.screenshot({ path: `${out}/chat-recording.png` })
  assert.equal(await sendButton.filter({ visible: true }).count(), 0, 'A send button shows while recording')
  const sent = []
  page.on('request', (req) => { if (req.method() === 'POST' && req.url().includes('/api/agent-chats')) sent.push(req.url()) })
  await stop(box).click()
  await eventually(async () => (await area.inputValue()) === '앞의 일을 이어서 확인해 줘', 'The words did not go into the chat')
  await sendButton.filter({ visible: true }).waitFor()
  await box.screenshot({ path: `${out}/chat-after.png` })
  assert.deepEqual(sent, [], 'Stopping the dictation sent the message')
})

await caseOf('voice-area-off-has-no-microphone', { on: false, open: taskBox }, async (_page, dialog) => {
  await dialog.locator('textarea').first().waitFor()
  assert.equal(await mic(dialog).count(), 0)
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
