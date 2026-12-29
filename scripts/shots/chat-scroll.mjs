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
/** 답 41은 화면보다 길다: 한 줄(li) 안에서도 읽던 문단을 지키는지 본다 */
const body = (i) => (i === 41 ? Array.from({ length: 40 }, (_, k) => `문단 ${k} ${'긴 글 '.repeat(60)}`).join('\n\n') : '긴 글 '.repeat(80))
const items = Array.from({ length: 80 }, (_, i) => (i % 2
  ? { kind: 'text', at: at(i), text: `답 ${i}\n\n$$\\sum_{n=1}^{${i}} x_n$$\n\n${body(i)}` }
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
  // 언어를 미리 정해 둔다: 없으면 앱이 언어를 맞추려고 처음 한 번 새로 고쳐, 검사 도중에 화면이 다시 열린다
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* about:blank */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route((u) => u.pathname === `/api/agent-chats/${encodeURIComponent(id)}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'idle', items } } })
  })
  try { await run(page); assert.deepEqual(errors, []); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}
const settle = (page) => page.waitForTimeout(400)
const open = async (page) => { await page.goto(chatUrl); await page.locator(`${LIST} > li`).nth(70).waitFor({ state: 'attached' }); await settle(page) }
/** 맨 아래에서 떨어진 거리와, 칸 맨 위에 걸친 답 */
const where = (page, list = page.locator(LIST)) => list.evaluate((el) => {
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

// 맥 앱 창의 WebKit은 overflow-anchor가 있다고 답하면서 스크롤한 뒤에는 보던 줄을 지키지 않는다 (12/27).
// 그래서 앱이 그 기능을 끄고 스스로 지킨다. 꺼져 있어야 크롬에서 도는 이 검사가 맥 앱 창과 같은 길을 본다
await caseOf('chat-keeps-line-after-scroll', async (page) => {
  await open(page)
  assert.equal(await page.locator(LIST).evaluate((el) => getComputedStyle(el).getPropertyValue('overflow-anchor')), 'none', 'The browser holds the line, so this check does not see what the Mac app window does')
  await page.locator(LIST).hover()
  await page.mouse.wheel(0, -5000)
  await settle(page)
  const read = await where(page)
  assert(read.left > 1000, 'The wheel did not scroll the conversation')
  // 260 → 0: 크게 짧아지면 브라우저가 스크롤을 맨 아래로 당긴다. 사용자가 내린 것으로 읽으면 안 된다
  for (const px of [150, 60, 260, 0]) {
    await page.evaluate(({ list, px }) => { const s = document.createElement('style'); s.textContent = `${list} > li[data-at] { padding-bottom: ${px}px }`; document.head.append(s) }, { list: LIST, px })
    await settle(page)
    const now = await where(page)
    assert.deepEqual([now.line, now.off], [read.line, read.off], `Another line came up when the lines above became ${px}px longer`)
  }
  // 화면보다 긴 답을 읽는 중에 그 답의 앞 문단이 길어진다
  const paragraph = (/** @type {'go' | 'grow' | 'look'} */ act) => page.locator(LIST).evaluate((el, act) => {
    const all = [...el.querySelectorAll('p')].filter((p) => p.textContent.startsWith('문단 '))
    const top = () => Math.round(all[20].getBoundingClientRect().top - el.getBoundingClientRect().top)
    if (act === 'go') el.scrollTop += top() + 10
    if (act === 'grow') all[2].style.paddingBottom = '300px'
    return top()
  }, act)
  await paragraph('go')
  await settle(page)
  assert.equal(await paragraph('look'), -10, 'The long answer did not come up')
  await paragraph('grow')
  await settle(page)
  assert.equal(await paragraph('look'), -10, 'The paragraph being read moved when the same answer grew above it')
  const before = await where(page)
  await page.mouse.wheel(0, -700)
  await settle(page)
  assert((await where(page)).left > before.left, 'Holding the line stopped the user from scrolling')
  await leave(page); await back(page)
  await page.locator('[data-ui="최신으로"]').click()
  await settle(page)
  assert((await where(page)).left < 2, 'After the line was held, Latest did not go to the end')
})

/** 위로 올려 읽던 대화로 만든다: 다시 열면 「최신으로」가 보인다 */
async function readUp(page) {
  await open(page)
  await page.locator(LIST).evaluate((el) => { el.scrollTop = 0 })
  await settle(page)
  await leave(page)
}
/** 「최신으로」가 글자 폭이고 대화 칸 가운데에 있는지 (12/26: 입력란 자식의 width: 100%를 받아 칸 폭으로 늘어났다) */
async function latestFits(page, place, root) {
  const button = page.locator(`${root} [data-ui="최신으로"]`)
  await button.waitFor()
  const b = await button.evaluate((el) => {
    const r = el.getBoundingClientRect(), box = el.closest('.ac-chat').getBoundingClientRect(), range = document.createRange()
    range.selectNodeContents(el)
    return { width: r.width, content: range.getBoundingClientRect().width, off: Math.abs((r.left + r.right) / 2 - (box.left + box.right) / 2) }
  })
  assert(b.width - b.content < 40, `${place}: Latest is wider than its text (${Math.round(b.width)}px for ${Math.round(b.content)}px)`)
  assert(b.off < 2, `${place}: Latest is ${Math.round(b.off)}px off the middle of the conversation`)
  await page.screenshot({ path: `${out}/latest-${place}.png` }).catch(() => {}) // 보기용 그림이라 못 찍어도 검사는 통과한다
}

await caseOf('chat-latest-fits-text', async (page) => {
  await page.setViewportSize({ width: 1000, height: 760 })
  await readUp(page)
  await back(page)
  await latestFits(page, 'page', '.ac-page')
})

await caseOf('chat-latest-fits-text-side', async (page) => {
  const rid = registry.researches[0].id
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.addInitScript(({ rid, id }) => {
    localStorage.setItem(`rw-agent-panel-${rid}`, JSON.stringify(id))
    localStorage.setItem(`rw-ws-${rid}`, JSON.stringify({ panes: [{ tabs: [{ k: 'chat', chat: id }], active: null }, { tabs: [], active: null }], split: false, focus: 0, ctx: true, v: 2 }))
  }, { rid, id })
  await readUp(page)
  await page.goto(new URL(`#/r/${encodeURIComponent(rid)}/records`, base).href)
  const agent = page.locator('.rail-r [data-mode="agent"]')
  if (await agent.getAttribute('aria-pressed') !== 'true') await agent.click()
  await latestFits(page, 'side', '.ac-panel')
  await page.locator('[role="tab"]', { hasText: '스크롤 사례' }).click()
  await latestFits(page, 'tab', '.ac-tab')
})

// 피드백의 시안 크게 보기 창 옆 대화 (12/27 「시안 크게 보기 창도 한거야..?」): 그 항목을 맡은 대화를 이 대화로 바꿔 끼운다
await caseOf('chat-viewer-reopens-where-read', async (page) => {
  const key = (await (await api.get('/api/feedback/all')).json()).entries.find((x) => x.key.startsWith('2026-10-04 14:30')).key
  await page.route((u) => u.pathname === '/api/agent-chats', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, app: true, chats: body.chats.map((c) => (c.id === id ? { ...c, state: 'idle', feedback: key } : { ...c, feedback: undefined, bundle: undefined })) } })
  })
  await page.route((u) => u.pathname === '/api/settings/agents', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch()
    return route.fulfill({ response: res, json: { ...await res.json(), feedback: 'instant' } })
  })
  await page.goto(new URL(`#/feedback/${encodeURIComponent(key)}`, base).href)
  const viewer = page.locator('[data-ui="그림 크게 보기"]'), list = viewer.locator(LIST)
  const show = async () => { await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click(); await list.locator(':scope > li').nth(70).waitFor({ state: 'attached' }); await settle(page) }
  const spot = () => where(page, list)
  // 창은 열 때 옆에 둘 대화를 정한다: 보고서 아래에 그 대화가 뜬 뒤에 연다
  await page.locator(`.fbp-own ${LIST}`).waitFor({ state: 'attached' })
  await show()
  assert((await spot()).left < 2, 'The conversation beside the enlarged mockup did not open at the end')
  await list.hover()
  await page.mouse.wheel(0, -5000)
  await settle(page)
  const read = await spot()
  assert(read.left > 1000, 'The wheel did not scroll the conversation beside the mockup')
  await page.keyboard.press('ArrowRight')
  await settle(page)
  assert.deepEqual(await spot(), read, 'Turning to the next mockup moved the conversation')
  await page.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  await show()
  assert.deepEqual(await spot(), read, 'The conversation beside the mockup did not reopen where it was read')
})

await caseOf('chat-shown-after-hidden',async (page) => {
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.id = 'hide'; s.textContent = '.ac-chat { display: none !important }'; document.head.append(s) }))
  await open(page)
  await page.evaluate(() => document.getElementById('hide')?.remove())
  await settle(page)
  assert((await where(page)).left < 2, 'A conversation drawn while hidden started at the top')
})

// 12/28 피드백 「새 글이 오면 이상한 위치여서 최신으로를 눌러야 한다」: 이미 만진 대화에서 자리를 잃던 경우들
/** 서버의 대화를 items로 바꾸고 화면이 다시 받게 한다 (창이 다시 앞에 올 때처럼) */
async function serve(page, next, extra = {}) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route((u) => u.pathname === `/api/agent-chats/${encodeURIComponent(id)}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'idle', updated: at(200 + next.length), items: next, ...extra } } })
  })
  const got = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/agent-chats/${encodeURIComponent(id)}`)
  // 이벤트 하나로 대화를 다시 받게 한다: 같은 서버의 진짜 대화에 제목을 다시 적는다
  await api.post(`/api/agent-chats/${id}/title`, { data: { title: `스크롤 사례 ${next.length} ${Date.now()}` } })
  await got
  await settle(page)
}
const more = (n) => ({ kind: 'text', at: at(100 + n), text: `새 답 ${n}\n\n${body(1)}` })
/** 맨 아래에서 살짝 움직여, 앱이 처음 맞추는 때를 끝낸다 */
const touchEnd = async (page) => {
  await page.locator(LIST).hover()
  await page.mouse.wheel(0, -400); await settle(page)
  await page.mouse.wheel(0, 9000); await settle(page)
  assert((await where(page)).left < 2, 'The wheel did not reach the end')
}

await caseOf('chat-end-stays-when-sizes-change', async (page) => {
  await open(page); await touchEnd(page)
  // 입력란이 커지거나 「작업 중」 줄이 생겨 칸이 줄어든다
  await page.addStyleTag({ content: '.ac-compose { padding-top: 120px !important }' })
  await settle(page)
  assert((await where(page)).left < 2, 'The end was lost when the space for the lines became smaller')
  // 마지막 답의 그림이 늦게 뜬다
  await page.addStyleTag({ content: `${LIST} > li:last-child { padding-bottom: 300px }` })
  await settle(page)
  assert((await where(page)).left < 2, 'The end was lost when the last line grew')
  await serve(page, [...items, more(1)])
  assert.match(await page.locator(LIST).textContent(), /새 답 1/)
  assert((await where(page)).left < 2, 'The new line was not followed')
  assert.equal(await page.locator('[data-ui="최신으로"]').count(), 0, 'Latest shows at the end')
})

await caseOf('chat-end-follows-draft-not-opened-steps', async (page) => {
  // 마지막 줄은 과정: 펼치면 길어진다
  const steps = [...items, ...Array.from({ length: 40 }, (_, i) => ({ kind: i % 2 ? 'think' : 'step', at: at(90), tool: 'Bash', summary: `명령 ${i}`, text: '생각' }))]
  await open(page); await touchEnd(page)
  await serve(page, steps)
  for (const n of [1, 30]) {
    await serve(page, steps, { draft: '쓰는 중인 글 '.repeat(100 * n) })
    assert((await where(page)).left < 2, 'The draft being written was not followed')
  }
  await serve(page, steps)
  const toggle = page.locator(`${LIST} [data-ui="과정 표시"]`).last()
  const top = async () => Math.round((await toggle.boundingBox()).y)
  const before = await top()
  await toggle.click()
  await settle(page)
  assert(Math.abs(await top() - before) < 2, 'Opening the steps at the end moved the line that was pressed')
  await page.locator('[data-ui="최신으로"]').waitFor()
})

await caseOf('chat-end-stays-after-hidden', async (page) => {
  await open(page); await touchEnd(page)
  await page.evaluate(() => { const s = document.createElement('style'); s.id = 'hide'; s.textContent = '.ac-chat { display: none !important }'; document.head.append(s) })
  await settle(page)
  await serve(page, [...items, more(1), more(2)])
  await page.evaluate(() => document.getElementById('hide')?.remove())
  await settle(page)
  assert((await where(page)).left < 2, 'A conversation that got new lines while hidden came back somewhere else')
})

await caseOf('chat-keeps-line-when-lines-cut-or-folded', async (page) => {
  await open(page)
  await page.locator(LIST).hover()
  await page.mouse.wheel(0, -5000); await settle(page)
  const read = await where(page)
  // 긴 대화는 새 줄이 오면 앞줄이 잘린다 (마지막 400줄만 둔다)
  await serve(page, [...items.slice(6), more(1), more(2)])
  let now = await where(page)
  assert.deepEqual([now.line, now.off], [read.line, read.off], 'Another line came up when the first lines were cut')
  // 차례가 끝나 답이 말풍선으로 묶인다
  await serve(page, [...items.slice(6).flatMap((x) => (x.kind === 'text' ? [x, { kind: 'result', at: x.at, ok: true, turns: 1 }] : [x])), more(1), more(2)])
  now = await where(page)
  assert.equal(now.line, read.line, 'Another line came up when the turn was folded')
  assert(Math.abs(now.off - read.off) < 40, `The line moved ${now.off - read.off}px when the turn was folded`)
  await page.locator('[data-ui="최신으로"]').waitFor()
})

await api.post(`/api/agent-chats/${id}/stop`, { data: {} }).catch(() => {})
await api.dispose()
process.exit(failed ? 1 : 0)
