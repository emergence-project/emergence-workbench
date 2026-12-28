import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 대화 답 속의 앱 안 링크 (12/23 피드백 「앱 안 링크가 작동을 안 해. 복사 첨부도 안 돼」):
// 프로젝트의 오른쪽 사이드바 대화에서 [작업물](#/r/<연구>/outputs)을 누르면 작업물 화면이 보이는지 — 주소가 이미 그 화면인데 대화 탭이 가린 때도.
// 링크를 복사해 입력란에 붙이면 이름만이 아니라 [작업물](#/…)로 들어가는지.
// 「링크 복사」(12/28): 대화 머리줄 ⋯와 「이 대화」 기본정보에서 복사해 입력란에 붙이면 [대화 제목](#/agent/…)로, 글로는 주소로 들어가는지.
// 대화 하나를 예제 서버 API로 만들고, 그 대화를 읽는 답에 링크가 든 글을 끼운다. 그 밖의 쓰기 요청은 막는다.
// 떠 있는 예제 서버에 대고 돌린다:node scripts/shots/chat-links.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/chat-links.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
assert.equal(base.pathname, '/')
const out = path.resolve(process.argv[3] ?? 'shots/chat-links')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const outputs = `#/r/${encodeURIComponent(rid)}/outputs`
const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '링크 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, run, layout) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(({ key, chat, ws, layout }) => {
    try {
      if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' }))
      localStorage.setItem(key, JSON.stringify(chat))
      if (layout) localStorage.setItem(ws, JSON.stringify(layout))
    } catch { /* ignore */ }
  }, { key: `rw-agent-panel-${rid}`, chat: id, ws: `rw-ws-${rid}`, layout })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/**`, async (route) => {
    const req = route.request()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
    if (new URL(req.url()).pathname !== `/api/agent-chats/${id}`) return route.fallback()
    const response = await route.fetch()
    const body = await response.json()
    body.chat.items.push({ kind: 'text', at: new Date().toISOString(), text: `바로 가는 링크는 [작업물](${outputs})입니다. 이 대화는 [링크 사례](#/agent/${id})입니다.` })
    return route.fulfill({ response, json: body })
  })
  try { await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

const link = (page) => page.locator('[data-ui="앱 안 링크"]', { hasText: '작업물' }).last()
const outputsPage = (page) => page.locator('[data-ui="작업물 화면"]')

/** 프로젝트 첫 화면에서 오른쪽 사이드바에 그 대화를 연다 */
async function openSide(page, hash) {
  await page.goto(new URL(hash, base).href)
  await page.locator('[data-ui="작업물 블록"]').waitFor()
  const agent = page.locator('.rail-r [data-mode="agent"]')
  if (await agent.getAttribute('aria-pressed') !== 'true') await agent.click()
  await link(page).waitFor()
}

await caseOf('link-opens-screen', async (page) => {
  await openSide(page, `#/r/${encodeURIComponent(rid)}/records`)
  await link(page).click()
  await outputsPage(page).waitFor()
  assert.equal(new URL(page.url()).hash, outputs)
})

await caseOf('link-opens-covered-screen', async (page) => {
  // 주소는 작업물 화면인데 주소가 없는 대화 탭이 그 화면을 가린 때: 링크를 누르면 다시 보인다
  await openSide(page, outputs)
  await outputsPage(page).waitFor()
  await page.locator('[role="tab"]', { hasText: '링크 사례' }).click()
  await outputsPage(page).waitFor({ state: 'detached' })
  assert.equal(new URL(page.url()).hash, outputs)
  await link(page).click()
  await outputsPage(page).waitFor()
}, { panes: [{ tabs: [{ k: 'chat', chat: id }], active: null }, { tabs: [], active: null }], split: false, focus: 0, ctx: true, v: 2 })

await caseOf('copied-link-keeps-address', async (page) => {
  await openSide(page, `#/r/${encodeURIComponent(rid)}/records`)
  await link(page).evaluate((el) => { const s = getSelection(); const r = document.createRange(); r.selectNode(el); s?.removeAllRanges(); s?.addRange(r) })
  await page.keyboard.press('ControlOrMeta+c')
  const input = page.locator('[data-ui="에이전트 입력란"] textarea').last()
  await input.click()
  await page.keyboard.type('여기: ')
  await page.keyboard.press('ControlOrMeta+v')
  await page.waitForTimeout(200)
  assert.equal(await input.inputValue(), `여기: [작업물](${outputs})`)
})

await caseOf('copy-conversation-link', async (page) => {
  await page.goto(new URL(`#/agent/${id}`, base).href)
  const head = page.locator('[data-ui="대화 헤더"]'), info = page.locator('[data-ui="이 대화 기본정보"]')
  const input = page.locator('[data-ui="에이전트 입력란"] textarea').last()
  await head.waitFor()
  if (!await info.count()) await page.locator('[data-ui="이 대화 칸 버튼"]').click()
  const copies = {
    menu: async () => { await head.locator('[data-ui="대화 더 보기"]').click(); await page.locator('[role="menu"] [data-ui="대화 링크 복사"], [role="menuitem"][data-ui="대화 링크 복사"]').first().click() },
    info: () => info.locator('[data-ui="대화 링크 복사"]').click(),
  }
  for (const [where, copy] of Object.entries(copies)) {
    await page.evaluate(() => navigator.clipboard.writeText('-'))
    await copy()
    await page.getByText('링크를 복사했습니다').first().waitFor()
    // 앞 복사의 알림이 아직 떠 있을 수 있어, 클립보드가 바뀌는 것을 기다린다
    await page.waitForFunction(async () => await navigator.clipboard.readText() !== '-')
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), new URL(`#/agent/${id}`, base).href, where)
    await input.fill('')
    await input.click()
    await page.keyboard.press('ControlOrMeta+v')
    await page.waitForTimeout(200)
    assert.equal(await input.inputValue(), `[링크 사례](#/agent/${id})`, where)
  }
})

await caseOf('conversation-link-opens', async (page) => {
  await openSide(page, `#/r/${encodeURIComponent(rid)}/records`)
  await page.locator('[data-ui="앱 안 링크"]', { hasText: '링크 사례' }).last().click()
  await page.locator('[data-ui="이 대화 칸 버튼"]').waitFor()
  assert.equal(new URL(page.url()).hash, `#/agent/${id}`)
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
