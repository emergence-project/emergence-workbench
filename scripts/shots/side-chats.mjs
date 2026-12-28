import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 오른쪽 에이전트 칸의 대화 목록 (12/28 사용자 결정):
// 「모든 대화에서 찾기」가 이 프로젝트 · 다른 프로젝트 · 지식 · 앱 개발의 대화와 보관함을 제목과 글로 찾는지,
// 다른 곳의 대화를 누르면 주소와 가운데 화면은 그대로이고 이 칸에서 열리는지, 작업물을 건넨 대화와 앱 개발 대화가 중앙 바로 아래에 오는지.
// 대화는 예제 서버 API로 만든다. pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/side-chats.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/side-chats.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/side-chats')
const cases = ['side-chats-find', 'side-chats-open-elsewhere', 'side-chats-first']
if (process.env.RW_TEST_CASE && !cases.includes(process.env.RW_TEST_CASE)) process.exit(0)
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const [here, there] = registry.researches.map((r) => r.id)
assert(there, 'Requires two sample projects')

const WORD = '둘레찾기'
/** 대화 하나를 만들고 끝날 때까지 기다린다. 이름에 WORD가 없으면 처음 보낸 글로만 찾을 수 있다 */
async function make(rid, title) {
  const res = await api.post('/api/agent-chats', { data: { rid, text: `${WORD}: 예제 부탁`, mode: 'edit', ...(!rid.startsWith('_') && { scope: { kind: 'project' } }) } })
  assert(res.ok(), `Could not start a conversation in ${rid}: ${res.status()} ${await res.text()}`)
  const id = (await res.json()).chat.id
  for (let i = 0; (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) {
    assert(i < 150, `The sandbox conversation in ${rid} did not finish`)
    await new Promise((r) => setTimeout(r, 100))
  }
  assert((await api.post(`/api/agent-chats/${id}/title`, { data: { title } })).ok(), 'Could not rename the conversation')
  return id
}
const names = { here: `${WORD} 여기`, there: '저쪽 프로젝트의 대화', library: '지식의 대화', app: '앱 개발의 대화', archived: '보관한 저쪽 대화' }
const ids = { here: await make(here, names.here), there: await make(there, names.there), library: await make('_library', names.library), app: await make('_app', names.app), archived: await make(there, names.archived) }
assert((await api.post(`/api/agent-chats/${ids.archived}/archive`, { data: { archived: true } })).ok(), 'Could not archive the conversation')

const browser = await caseBrowser(chromium)
let failed = false
async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try { await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {}); console.error(`FAIL ${name}: ${e.stack ?? e}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

const panel = (page) => page.locator('[data-ui="에이전트 패널"]').filter({ visible: true })
const line = (at, title) => at.locator(`[data-ui="대화 줄"][data-ui-item="${title}"]`)
const group = (page, name) => panel(page).locator(`[data-ui="대화 묶음"][data-ui-item="${name}"]`)
const NOTE = `#/r/${encodeURIComponent(here)}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md`

async function openPanel(page, hash) {
  await page.goto(new URL(hash, base).href)
  const agent = page.locator('[data-ui="오른쪽 레일"] [data-mode="agent"]')
  await agent.waitFor()
  if (await agent.getAttribute('aria-pressed') !== 'true') await agent.click()
  await panel(page).locator('[data-ui="중앙 대화 줄"]').waitFor()
}

await caseOf('side-chats-find', async (page) => {
  await openPanel(page, NOTE)
  const find = panel(page).locator('[data-ui="대화 찾기"]')
  // 글: 이름에는 없고 처음 보낸 글에만 있는 말로 모든 곳과 보관함을 찾는다
  await find.fill(WORD)
  for (const title of [names.there, names.library, names.app]) await line(group(page, '다른 대화'), title).locator('[data-ui="찾은 줄"]', { hasText: WORD }).waitFor()
  await line(group(page, '이 프로젝트'), names.here).waitFor()
  await line(group(page, '보관함'), names.archived).locator('[data-ui="찾은 줄"]', { hasText: WORD }).waitFor()
  // 제목
  for (const [name, title] of [['다른 대화', names.there], ['다른 대화', names.library], ['다른 대화', names.app], ['보관함', names.archived]]) {
    await find.fill(title)
    await line(group(page, name), title).waitFor()
    await line(panel(page), names.here).waitFor({ state: 'detached' })
  }
})

await caseOf('side-chats-open-elsewhere', async (page) => {
  await openPanel(page, NOTE)
  const url = page.url()
  const tabs = () => page.locator('[role="tab"]').allInnerTexts()
  // 탭은 원고 목록이 오기 전에 파일 이름(note.md)으로 보인다: 제목이 온 뒤의 탭을 기준으로 삼는다 (12/28 CI)
  await page.locator('[role="tab"]', { hasText: 'Kempe 사슬로 다시 칠하기' }).first().waitFor()
  const before = await tabs()
  const opened = async (title) => {
    await panel(page).locator('[data-ui="에이전트 답"], [data-ui="대화 줄들"]').first().waitFor()
    await page.locator('[data-ui="오른쪽 사이드바 머리줄"], [data-ui="대화 헤더"]').filter({ visible: true, hasText: title }).first().waitFor()
    assert.equal(page.url(), url, `Opening "${title}" moved the screen`)
    assert.deepEqual(await tabs(), before, `Opening "${title}" changed the tabs`)
    await page.locator('[data-ui="대화 목록으로"]').filter({ visible: true }).click()
    await panel(page).locator('[data-ui="중앙 대화 줄"]').waitFor()
  }
  // 접힌 「다른 대화」에서
  for (const title of [names.there, names.library, names.app]) {
    await panel(page).locator('[data-ui="다른 대화 펼치기"]').click()
    await line(panel(page).locator('[data-ui="다른 대화"]'), title).click()
    await opened(title)
  }
  // 찾은 것에서, 보관한 대화도
  for (const title of [names.there, names.archived]) {
    await panel(page).locator('[data-ui="대화 찾기"]').fill(title)
    await line(panel(page), title).click()
    await opened(title)
  }
})

await caseOf('side-chats-first', async (page) => {
  const first = () => panel(page).locator('[data-ui="중앙 대화 줄"], [data-ui="대화 묶음"]').evaluateAll((els) => els.slice(0, 3).map((el) => el.getAttribute('data-ui-item') ?? el.getAttribute('data-ui')))
  // 예제 작업물은 앱 밖에서 왔다: 읽는 답에서 건넨 대화만 우리 대화로 바꾼다
  const output = '2026-11-28-planar-graphs'
  await page.route(`${base.origin}/api/researches/${encodeURIComponent(here)}/outputs`, async (route) => {
    const response = await route.fetch(), body = await response.json()
    const row = body.outputs.find((o) => o.id === output)
    assert(row, `The sample has no output ${output}`)
    row.chat = ids.here
    row.versions = row.versions.map((v) => ({ ...v, by: ids.here }))
    return route.fulfill({ response, json: body })
  })
  await openPanel(page, `#/r/${encodeURIComponent(here)}/outputs/${output}`)
  await line(group(page, '이 작업물의 대화'), names.here).waitFor()
  assert.deepEqual((await first()).slice(1, 2), ['이 작업물의 대화'], 'The conversation that handed over the output is not right under Central')
  await openPanel(page, '#/feedback')
  await line(group(page, '앱 개발'), names.app).waitFor()
  assert.deepEqual((await first()).slice(1, 2), ['앱 개발'], 'App development is not right under Central on the feedback screen')
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
