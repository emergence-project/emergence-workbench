import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 대화를 열 때의 자리 (12/26 피드백 「매번 최상단에서 시작해서 내려가는 게 불편해」, chatPlace.ts):
// 처음이면 맨 아래, 늦게 뜬 그림으로 길어져도 맨 아래, 위로 올려 읽었으면 다시 열거나 새로 고쳐도 그 줄, 숨은 칸에서 떴다가 보여도 맨 아래.
// 예제 대화는 짧아서 대화 하나의 답을 긴 줄 80개로 바꿔 보인다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/chat-scroll.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/chat-scroll.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/chat-scroll')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const id = (await (await api.post('/api/agent-chats', { data: { rid: registry.researches[0].id, text: '스크롤 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const at = (i) => new Date(Date.UTC(2026, 9, 4, 1, i)).toISOString()
const items = Array.from({ length: 80 }, (_, i) => (i % 2
  ? { kind: 'text', at: at(i), text: `답 ${i}\n\n$$\\sum_{n=1}^{${i}} x_n$$\n\n${'긴 글 '.repeat(80)}` }
  : { kind: 'user', at: at(i), text: `물음 ${i}` }))
const chatUrl = new URL(`#/agent/${encodeURIComponent(id)}`, base).href
const LIST = '[data-ui="대화 줄들"]'
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  // 격리 안의 브라우저는 창을 하나만 열 수 있어 사례마다 새로 띄운다 (boxed.mjs)
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route((u) => u.pathname === `/api/agent-chats/${encodeURIComponent(id)}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'idle', items } } })
  })
  try { await run(page); assert.deepEqual(errors, []); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await browser.close().catch(() => {}) }
}
const settle = (page) => page.waitForTimeout(400)
const open = async (page) => { await page.goto(chatUrl); await page.locator(`${LIST} > li`).nth(70).waitFor({ state: 'attached' }); await settle(page) }
/** 맨 아래에서 떨어진 거리와, 칸 맨 위에 걸친 답 */
const where = (page) => page.locator(LIST).evaluate((el) => {
  const top = el.getBoundingClientRect().top
  const line = [...el.querySelectorAll(':scope > li[data-at]')].filter((l) => l.getBoundingClientRect().top <= top).pop()
  return { left: Math.round(el.scrollHeight - el.scrollTop - el.clientHeight), line: line?.textContent.slice(0, 5), off: line && Math.round(line.getBoundingClientRect().top - top) }
})
const leave = async (page) => { await page.evaluate(() => { location.hash = '#/agent' }); await page.locator(LIST).waitFor({ state: 'detached' }) }
const back = async (page) => { await page.evaluate((h) => { location.hash = h }, new URL(chatUrl).hash); await page.locator(LIST).waitFor({ state: 'attached' }); await settle(page) }

await caseOf('chat-opens-at-end', async (page) => {
  await open(page)
  assert((await where(page)).left < 2, 'A conversation opened for the first time is not at the end')
  // 늦게 뜬 그림처럼 앞줄이 길어진다
  await page.addStyleTag({ content: `${LIST} > li[data-at] { padding-bottom: 150px }` })
  await settle(page)
  assert((await where(page)).left < 2, 'The conversation did not stay at the end when its lines grew')
})

await caseOf('chat-reopens-where-read', async (page) => {
  await open(page)
  await page.locator(LIST).hover()
  await page.mouse.wheel(0, -5000)
  await settle(page)
  const read = await where(page)
  assert(read.left > 1000, 'The wheel did not scroll the conversation')
  await leave(page); await back(page)
  assert.deepEqual(await where(page), read, 'The conversation did not reopen where it was read')
  await page.reload(); await page.locator(LIST).waitFor(); await settle(page)
  assert.deepEqual(await where(page), read, 'The place was lost on reload')
  await page.addStyleTag({ content: `${LIST} > li[data-at] { padding-bottom: 150px }` })
  await settle(page)
  const grown = await where(page)
  assert.deepEqual([grown.line, grown.off], [read.line, read.off], 'Another line came up when the lines above grew')
  await page.locator('[data-ui="최신으로"]').click()
  await settle(page)
  assert((await where(page)).left < 2, 'Latest did not go to the end')
  await leave(page); await back(page)
  assert((await where(page)).left < 2, 'A conversation read to the end did not reopen at the end')
})

await caseOf('chat-shown-after-hidden', async (page) => {
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.id = 'hide'; s.textContent = '.ac-chat { display: none !important }'; document.head.append(s) }))
  await open(page)
  await page.evaluate(() => document.getElementById('hide')?.remove())
  await settle(page)
  assert((await where(page)).left < 2, 'A conversation drawn while hidden started at the top')
})

await api.post(`/api/agent-chats/${id}/stop`, { data: {} }).catch(() => {})
await api.dispose()
process.exit(failed ? 1 : 0)
