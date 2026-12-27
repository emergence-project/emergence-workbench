import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 피드백 답을 쓰는 중에 맡은 대화가 생기면 (12/23): 보고서 아래에서 쓰던 글과 커서는 그 대화의 입력란으로 옮겨지고,
// 크게 본 창에서 쓰다 둔 글은 그 창을 다시 열 때 옮겨지는지. 이미 보낸 글은 다시 들어가지 않는지.
// 화면의 쓰기 요청은 모두 막는다. 아직 pnpm test:browser의 목록(browser-check.mjs)에 없다. 떠 있는 예제 서버에 대고:node scripts/shots/feedback-draft.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/feedback-draft.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/feedback-draft')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const ITEM = '2026-10-04 14:30'

async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}

let failed = false
/** 자동 처리를 켠 피드백 화면을 열어 준다. link()를 부르면 그 항목을 맡은 대화가 생긴다 */
async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    const id = (await (await api.post('/api/agent-chats', { data: { rid: '_app', text: '카드 지우기 시안을 만들어 줘', mode: 'edit' } })).json()).chat.id
    await eventually(async () => (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state === 'idle', 'The sandbox app conversation did not finish')
    let linked = false
    await page.route(`${base.origin}/api/**`, (route) => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
      ? route.fallback() : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }))
    const patch = (url, change) => page.route(url, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const res = await route.fetch()
      return route.fulfill({ response: res, json: change(await res.json()) })
    })
    await patch(/\/api\/settings\/agents$/, (b) => ({ ...b, feedback: 'instant' }))
    await patch(/\/api\/agent-chats(\?|$)/, (b) => ({ ...b, chats: b.chats.map((c) => (linked && c.id === id ? { ...c, feedback: `${ITEM} 홈 › 프로젝트 카드` } : c)) }))
    await page.goto(new URL('#/feedback', base).href)
    await page.locator(`[data-ui="피드백 줄"][data-ui-item^="${ITEM}"]`).first().click()
    // 제목을 바꾸면 화면이 대화 목록을 다시 받는다
    await run(page, async () => { linked = true; await api.post(`/api/agent-chats/${id}/title`, { data: { title: '카드 지우기 시안' } }) })
    console.log(`PASS ${name}`)
  } catch (e) {
    failed = true
    await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {})
    console.error(`FAIL ${name}: ${e instanceof Error ? e.message : e}`)
  } finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close()
  }
}

await caseOf('feedback-draft-moves-to-conversation', async (page, link) => {
  const box = page.locator('[data-ui="그림 크게 보기"]')
  await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
  await box.locator('textarea').fill('여기를 크게')
  await page.keyboard.press('Escape')
  await eventually(async () => !(await box.count()), 'The gallery did not close')
  await page.locator('[data-ui="코멘트 입력란"] textarea').click()
  await page.keyboard.type('폴더는 남겨')
  await link()
  const input = page.locator('.fbp-own textarea')
  await input.waitFor()
  await eventually(async () => (await input.inputValue()) === '폴더는 남겨', 'The reply being written did not move to the conversation')
  await eventually(() => input.evaluate((el) => el === document.activeElement), 'The cursor did not move to the conversation')
  await page.keyboard.type(' 줘')
  assert.equal(await input.inputValue(), '폴더는 남겨 줘')
  await page.screenshot({ path: `${out}/moved.png` })
  await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
  const beside = box.locator('[data-ui="그림 대화"] textarea')
  await beside.waitFor()
  await eventually(async () => /^폴더는 남겨 줘\n\n시안 card-\S+: 여기를 크게$/.test(await beside.inputValue()), 'The text written beside the picture did not move to the conversation')
})

// 답을 받기 전에 대화가 먼저 열리는 때: 보낸 글이 새 입력란에 다시 들어가면 두 번 보내게 된다
await caseOf('feedback-sent-reply-does-not-come-back', async (page, link) => {
  /** @type {(v?: unknown) => void} */
  let answer = () => {}
  const held = new Promise((r) => { answer = r })
  let sent = 0
  await page.route(/\/api\/feedback\/comment$/, async (route) => { sent++; await held; await route.fulfill({ json: { ok: true } }).catch(() => {}) })
  await page.locator('[data-ui="코멘트 입력란"] textarea').click()
  await page.keyboard.type('폴더는 남겨 줘')
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
  await eventually(() => sent === 1, 'The reply was not sent')
  await link()
  const input = page.locator('.fbp-own textarea')
  await input.waitFor()
  await eventually(() => input.evaluate((el) => el === document.activeElement), 'The cursor did not move to the conversation')
  answer()
  assert.equal(await input.inputValue(), '', 'The reply already sent came back in the conversation')
})

await api.dispose()
process.exit(failed ? 1 : 0)
