import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { clearAgentEdits, seedAgentEdits } from './agent-edits.mjs'
import { chromiumLaunch } from './boxed.mjs'

// 「수정 검토」의 댓글을 받을 대화 (12/28 사용자 결정, 시안 comment-receiver-3): 받을 대화가 늘 보이고, 모든 대화에서 찾아 고르고, 새 대화면 모델을 고르며,
// 일하는 중인 대화면 기다린다고 알리고 그 댓글만 거두어 새 대화로 바꾸고, 답은 댓글 자리에 답한 대화의 이름과 붙고, 댓글과 대화의 말풍선이 서로 오가는지. 자리마다 그림을 남긴다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/comment-chat.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/comment-chat.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/comment-chat')
await fs.mkdir(out, { recursive: true })
const get = async (url) => (await fetch(new URL(url, base))).json()
const registry = await get('api/researches')
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const NOTE = 'workbench/notes/kempe-recoloring/note.md'

const stateOf = async (id) => (await get(`api/agent-chats/${encodeURIComponent(id)}`)).chat.state
const until = async (what, f) => { for (let i = 0; i < 120; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)) } throw new Error(`Timed out: ${what}`) }
/** 대화 하나를 열고 이름을 붙인다 */
async function chatOf(title, text, state, more = {}) {
  const made = await fetch(new URL('api/agent-chats', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rid, text, title, scope: { kind: 'project' }, mode: 'edit', ...more }) })
  const id = (await made.json()).chat.id
  await until(`${title} is ${state}`, async () => (await stateOf(id)) === state)
  return id
}

/** 이 검사가 만든 대화를 모두 멈추고 지운다: 일하는 중으로 남은 대화의 제목은 뒤 검사가 여는 대화의 지시문에 들어가, 예제 에이전트의 답을 바꾼다 */
const chatIds = async () => (await get('api/agent-chats')).chats.map((c) => c.id)
const before = new Set(await chatIds())
async function clearChats() {
  for (const id of (await chatIds()).filter((x) => !before.has(x))) {
    const url = new URL(`api/agent-chats/${encodeURIComponent(id)}`, base).href
    if ((await stateOf(id)) !== 'idle') await fetch(`${url}/stop`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    const res = await fetch(url, { method: 'DELETE' })
    if (!res.ok) throw new Error(`Could not delete the conversation ${id}: ${res.status}`)
  }
}

const browser = await chromium.launch(chromiumLaunch([]))
let failed = false, page
try {
  await clearAgentEdits(base.href)
  const quiet = await chatOf('댓글 시험: 사슬 정리', '바꾸기 단계를 풀어 써 줘', 'idle')
  // 허락 카드에서 멈춰 있는 대화 = 일하는 중
  await chatOf('댓글 시험: 계산', '차수 5로 계산을 돌려 줘', 'waiting', { mode: 'ask' })
  assert.equal(await seedAgentEdits(base.href, rid, 'ko', quiet), null)
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  await page.goto(new URL(`#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(NOTE)}`, base).href)
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="review"]').click()
  const item = page.locator('[data-ui="제안 검토 칸"] [data-ui="제안"]').first(), pill = item.locator('[data-ui="받을 대화"]'), box = item.locator('textarea'), send = item.locator('.ac-send')
  await item.locator('[data-ui="제안 의견"]').click()
  await page.waitForFunction(() => !document.querySelector('[data-ui="받을 대화"]')?.textContent?.includes('불러오는'))
  await page.screenshot({ path: `${out}/box.png` })

  // 1. 모든 대화에서 찾아 고른다. 메뉴의 줄은 하나씩만 있다
  const pick = async (name) => {
    await pill.click()
    const menu = page.locator('[data-ui="받을 대화 항목"]')
    await menu.waitFor()
    await menu.locator('input').fill(name)
    await menu.locator('[role="menuitemradio"]', { hasText: name }).first().click()
    await menu.waitFor({ state: 'detached' })
  }
  await pill.click()
  await page.locator('[data-ui="받을 대화 항목"] [role="menuitemradio"]').first().waitFor()
  assert.match(await page.locator('[data-ui="받을 대화 항목"]').innerText(), /새 대화[\s\S]*이 프로젝트/)
  await page.screenshot({ path: `${out}/menu.png` })
  await page.keyboard.press('Escape')

  // 2. 일하는 중인 대화: 기다린다고 알리고, 이 댓글만 거두어 새 대화로 바꾼다
  await pick('댓글 시험: 계산')
  await box.fill('성분을 여기서 말해도 되나요?')
  await send.click()
  const wait = item.locator('[data-ui="기다리는 댓글"]')
  await wait.waitFor()
  assert.match(await wait.innerText(), /기다리는 중 · 「댓글 시험: 계산」의 차례가 끝나면 답합니다/)
  await page.screenshot({ path: `${out}/waiting.png` })
  await wait.locator('[data-ui="새 대화로 바꾸기"]').click()
  await wait.waitFor({ state: 'detached' })
  assert.equal(await box.inputValue(), '성분을 여기서 말해도 되나요?', 'the comment came back to the box')
  assert.match(await pill.innerText(), /새 대화/)
  assert.equal(await item.locator('.fbp-compose-row .ac-pop').count(), 2, 'a new conversation has a model pick beside it')
  await page.screenshot({ path: `${out}/new.png` })

  // 3. 새 대화가 답하고, 답에 그 대화의 이름이 붙는다
  await send.click()
  const from = item.locator('[data-ui="에이전트 글"] [data-ui="댓글의 대화"]')
  await from.first().waitFor({ timeout: 20000 })
  await page.screenshot({ path: `${out}/answered.png` })

  // 4. 댓글에서 대화로: 오른쪽 칸에 그 댓글의 말풍선, 「댓글」 태그
  await from.first().click()
  const said = page.locator('[data-ui="에이전트 패널"] [data-ui="댓글로 온 말"]')
  await said.waitFor()
  assert.match(await said.innerText(), /제안 1의 댓글[\s\S]*성분을 여기서 말해도 되나요/)
  assert.equal(await page.locator('[data-ui="에이전트 패널"] [data-ui="대화 헤더"] [data-ui="댓글 태그"]').count(), 1)
  await said.locator('[data-ui="수정 검토에서 보기"]').waitFor()
  await page.screenshot({ path: `${out}/chat.png` })

  // 5. 대화에서 댓글로
  await said.locator('[data-ui="수정 검토에서 보기"]').click()
  await page.locator('[data-ui="제안 검토 칸"] [data-ui="제안"].is-on').first().waitFor()

  // 6. 정한 제안의 댓글은 기록으로 간다
  await clearAgentEdits(base.href)
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
  await said.locator('[data-ui="기록에서 보기"]').waitFor()
  await page.screenshot({ path: `${out}/decided.png` })
  assert.deepEqual(errors, [], 'Application threw during the browser regression')
  console.log('PASS comment-chat')
} catch (e) {
  failed = true
  await page?.screenshot({ path: `${out}/failed.png` }).catch(() => {})
  console.error(`FAIL comment-chat: ${e.message}`)
} finally {
  await clearAgentEdits(base.href).catch(() => {})
  await browser.close().catch(() => {})
  await clearChats().catch((e) => { failed = true; console.error(`FAIL comment-chat: ${e.message}`) })
}
process.exit(failed ? 1 : 0)
