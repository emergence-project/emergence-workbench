import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 대화 답 속의 앱 안 링크 (12/23 피드백 「앱 안 링크가 작동을 안 해. 복사 첨부도 안 돼」):
// 프로젝트의 오른쪽 사이드바 대화에서 [작업물](#/r/<연구>/outputs)을 누르면 작업물 화면이 보이는지 — 주소가 이미 그 화면인데 대화 탭이 가린 때도.
// 링크를 복사해 입력란에 붙이면 이름만이 아니라 [작업물](#/…)로 들어가는지.
// 답 아래 「ㄴ 노트 n」의 링크가 노트를 가운데에 열고 오른쪽 대화를 남기는지, 대화가 오른쪽에 없으면 「수정 검토」 칸을 함께 여는지 (12/28).
// 「링크 복사」(12/28): 대화 머리줄 ⋯와 「이 대화」 기본정보에서 복사해 입력란에 붙이면 [대화 제목](#/agent/…)로, 글로는 주소로 들어가는지.
// 피드백 보고서의 「관련 대화」와 앱 고치기 대화의 「관련 피드백」이 서로를 여는지 (명세 155). 연결은 서버 답을 끼워 정한다 (찾는 규칙은 서버 feedbackLinks.test.ts).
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

// 끝난 차례가 연구노트 하나와 개념노트 하나를 고친 대화 (12/28 「ㄴ 노트 n」). 본문에는 에이전트가 단 개념노트 링크
const note = 'workbench/notes/kempe-recoloring/note.md'
const concept = 'planar-graph'
const noteHash = `#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(note)}`
const conceptHash = `#/r/${encodeURIComponent(rid)}/c/${concept}`
const now = () => new Date().toISOString()
const edited = () => [
  { kind: 'user', at: now(), text: '고쳐 줘' }, { kind: 'step', at: now(), tool: 'concept_edit', summary: concept }, { kind: 'edit', at: now(), file: note, parts: [], added: 1, removed: 0 },
  { kind: 'text', at: now(), text: `[평면 그래프](${conceptHash})를 고쳤습니다. 바로 가는 링크는 [작업물](${outputs})입니다.` }, { kind: 'result', at: now(), ok: true, seconds: 42 },
]
const waiting = { id: 'case-1', key: `note:${rid}:${note}`, target: { kind: 'note', rid, file: note }, title: 'Kempe', before: '확인: 최대 차수 4까지', after: '확인: 최대 차수 5까지', by: 'claude', at: now(), chat: id }

/** @param {string} name @param {(page: import('playwright-core').Page) => Promise<void>} run @param {{ layout?: object, items?: () => object[], suggestions?: object[] }} [options] */
async function caseOf(name, run, { layout, items, suggestions } = {}) {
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
    const { pathname } = new URL(req.url())
    if (suggestions && pathname === '/api/agent-edits') return route.fulfill({ json: { reviews: [], attempts: [], suggestions } })
    if (pathname !== `/api/agent-chats/${id}`) return route.fallback()
    const response = await route.fetch()
    const body = await response.json()
    if (items) body.chat.items = items()
    else body.chat.items.push({ kind: 'text', at: new Date().toISOString(), text: `바로 가는 링크는 [작업물](${outputs})입니다. 이 대화는 [링크 사례](#/agent/${id})입니다.` })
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

await caseOf('old-library-link-opens-note', async (page) => {
  // 라이브러리 대화가 예전에 적은 #/r/_library/c/<id>: 불러오는 중에 머물지 않고 그 개념노트를 연다 (12/28 피드백)
  await page.goto(new URL(`#/agent/${id}`, base).href)
  await page.locator('[data-ui="에이전트 답"] [data-ui="앱 안 링크"]').first().click()
  await page.locator('.cn-body').waitFor()
  await page.screenshot({ path: `${out}/old-library-link.png` })
}, { items: () => [{ kind: 'user', at: now(), text: '링크' }, { kind: 'text', at: now(), text: `[평면 그래프](#/r/_library/c/${concept})` }, { kind: 'result', at: now(), ok: true, seconds: 1 }] })

await caseOf('link-opens-covered-screen', async (page) => {
  // 주소는 작업물 화면인데 주소가 없는 대화 탭이 그 화면을 가린 때: 링크를 누르면 다시 보인다
  await openSide(page, outputs)
  await outputsPage(page).waitFor()
  await page.locator('[role="tab"]', { hasText: '링크 사례' }).click()
  await outputsPage(page).waitFor({ state: 'detached' })
  assert.equal(new URL(page.url()).hash, outputs)
  await link(page).click()
  await outputsPage(page).waitFor()
}, { layout: { panes: [{ tabs: [{ k: 'chat', chat: id }], active: null }, { tabs: [], active: null }], split: false, focus: 0, ctx: true, v: 2 } })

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

const hashNow = (page) => new URL(page.url()).hash
const side = (page) => page.locator('[data-ui="에이전트 패널"]')
const chips = (page) => page.locator('[data-ui="고친 노트 링크"]')
/** 오른쪽 레일에서 「수정 검토」 칸이 열려 있는지 (다른 칸을 보는 동안에도 카드는 숨은 채 남을 수 있어 카드로 세지 않는다) */
const reviewPane = (page) => page.locator('.rail-r [data-mode="review"][aria-pressed="true"]')

await caseOf('turn-notes-keep-side-chat', async (page) => {
  // 오른쪽 사이드바의 대화: 노트는 가운데에 열리고, 검토할 것이 있어도 대화가 그 자리에 남는다
  await openSide(page, `#/r/${encodeURIComponent(rid)}/records`)
  assert.equal(await chips(page).count(), 2)
  await chips(page).last().scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${out}/turn-notes-side.png` })
  for (const [chip, hash] of [[chips(page).last(), noteHash], [chips(page).first(), conceptHash], [page.locator('[data-ui="에이전트 답"] [data-ui="앱 안 링크"]').first(), conceptHash]]) {
    await chip.click()
    await page.waitForFunction((h) => location.hash === h, hash)
    await page.waitForTimeout(500)
    assert.equal(hashNow(page), hash)
    assert(await side(page).isVisible(), '대화가 오른쪽에 남아야 한다')
    assert.equal(await reviewPane(page).count(), 0)
  }
  // 접었다 펼 수 있다. 정보 줄은 늘 보인다
  await page.locator('[data-ui="고친 노트 접기"]').click()
  assert.equal(await chips(page).count(), 0)
  assert(await page.locator('[data-ui="차례 끝"]').isVisible())
}, { items: edited, suggestions: [waiting] })

await caseOf('turn-notes-open-review', async (page) => {
  // 에이전트 화면의 대화: 노트와 함께 오른쪽에 「수정 검토」 칸
  await page.goto(new URL(`#/agent/${id}`, base).href)
  await chips(page).last().click()
  await reviewPane(page).waitFor()
  await page.locator('[data-ui="제안"]').filter({ visible: true }).first().waitFor()
  assert.equal(hashNow(page), noteHash)
}, { items: edited, suggestions: [waiting] })

await caseOf('turn-notes-nothing-to-review', async (page) => {
  await page.goto(new URL(`#/agent/${id}`, base).href)
  await chips(page).last().click()
  await page.waitForFunction((h) => location.hash === h, noteHash)
  await page.waitForTimeout(700)
  assert.equal(await reviewPane(page).count(), 0)
}, { items: edited, suggestions: [] })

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

await caseOf('feedback-and-conversation-open-each-other', async (page) => {
  const maker = (await (await api.post('/api/agent-chats', { data: { rid: '_app', text: '만든 대화', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
  const { key } = (await (await api.get('/api/feedback/all')).json()).entries[0]
  await page.route(`${base.origin}/api/feedback/links?**`, (route) => route.fulfill({ json: { links: [{ key, chat: maker, title: '만든 대화', role: 'maker' }] } }))
  const report = `#/feedback/${encodeURIComponent(key)}`
  await page.goto(new URL(report, base).href)
  // 보고서에서 대화를: 피드백 화면은 그대로 두고 오른쪽에서 열린다
  const row = page.locator('[data-ui="피드백 관련 대화"]')
  await row.getByText('만듦').waitFor()
  await row.locator('[data-ui="관련 대화 링크"]').click()
  await side(page).getByText('만든 대화').first().waitFor()
  assert.equal(await row.count(), 1)
  // 대화에서 피드백을: 그 항목이 펼쳐지고 대화는 오른쪽에 남는다
  await page.goto(new URL(`#/agent/${maker}`, base).href)
  await page.locator('[data-ui="링크 칸 버튼"]').click()
  await page.locator('[data-ui="관련 피드백 링크"]').click()
  await page.locator(`[data-ui="피드백 항목"][data-fb-key="${key}"]`).waitFor()
  await side(page).getByText('만든 대화').first().waitFor()
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
