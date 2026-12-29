import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 작업물이 열리는 곳 (명세 163): 설정 › 작업물에서 표를 「다른 앱으로 열기」로 바꾸면 네 자리(작업물 화면 · 받은편지함 · 대화의 카드 · 노트의 이름)에서
// 누를 때 여는 요청이 한 번 가고 탭은 열리지 않는지, 기다림은 그대로인지, 다른 기기의 주소에서는 같은 설정에서도 탭이 열리는지.
// 여는 요청은 가로채 진짜 앱을 띄우지 않는다. 리눅스에는 다른 앱으로 여는 길이 없어 맥의 브라우저로 알린다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/output-open.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/output-open.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/output-open')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id, at = `/api/researches/${encodeURIComponent(rid)}/outputs`
const project = `#/r/${encodeURIComponent(rid)}`, NOTE = 'workbench/notes/kempe-recoloring/note.md'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const chat = (await (await api.post('/api/agent-chats', { data: { rid, text: '표 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rw-output-open-'))
await fs.writeFile(path.join(dir, 'opens.csv'), 'n,m\n4,6\n')
const handed = await api.post(at, { data: { path: path.join(dir, 'opens.csv'), name: 'opens.csv', chat } })
await fs.rm(dir, { recursive: true, force: true })
assert(handed.ok(), `Handing over: ${handed.status()} ${await handed.text()}`)
const id = (await handed.json()).output.id
const browser = await caseBrowser(chromium)
let failed = false

const card = (page, inside) => page.locator(`${inside} [data-ui="작업물 카드"]`, { hasText: 'opens.csv' }).first()
const outputTab = (page) => page.locator('[data-ui="작업물 탭"][data-ui-item="opens.csv"]')

/** @param {string} name @param {(page: import('playwright-core').Page, opened: string[]) => Promise<void>} run @param {string} [host] 이 이름으로 연다 (다른 기기) */
async function caseOf(name, run, host) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', userAgent: MAC })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = [], opened = []
  page.on('pageerror', (error) => errors.push(error.message))
  // 다른 기기의 이름으로 온 요청은 이 서버의 답을 돌려준다
  if (host) await page.route((url) => url.hostname === host, async (route) => {
    const to = new URL(route.request().url())
    to.hostname = base.hostname
    return route.fulfill({ response: await route.fetch({ url: to.href, headers: { ...route.request().headers(), host: base.host, origin: base.origin } }) })
  })
  await page.route((url) => /\/outputs\/[^/]+\/open$/.test(url.pathname), (route) => { opened.push(decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-2) ?? '')); return route.fulfill({ json: { ok: true } }) })
  await page.route((url) => url.pathname === `/api/agent-chats/${chat}` && url.hostname === base.hostname, async (route) => {
    const response = await route.fetch(), body = await response.json()
    body.chat.items.push({ kind: 'text', at: new Date().toISOString(), text: '표를 건넸습니다.' }, { kind: 'result', at: new Date().toISOString(), ok: true, seconds: 3 })
    return route.fulfill({ response, json: body })
  })
  await page.route((url) => url.pathname.endsWith('/manuscript/part') && url.searchParams.get('file') === NOTE, async (route) => {
    const response = await route.fetch(), json = await response.json()
    return route.fulfill({ response, json: { ...json, content: `${json.content}\n\n표는 workbench/outputs/${id}/opens.csv 에 있다.\n` } })
  })
  try { await run(page, opened); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

const visit = (page, hash, host) => { const url = new URL(hash, base); if (host) url.hostname = host; return page.goto(url.href) }
const pickTable = async (page, name) => {
  await visit(page, '#/settings/formats')
  const row = page.locator('[data-ui="작업물 여는 곳 줄"][data-ui-item="openTable"]')
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && new URL(r.url()).pathname === '/api/settings')
  await row.locator('[role="radio"]', { hasText: name }).click()
  assert((await saved).ok(), 'Saving the setting failed')
}
/** 눌렀을 때 여는 요청이 한 번만 가고 화면이 그대로인지 */
const opensOutside = async (page, opened, target, what) => {
  await target.waitFor()
  const before = page.url(), count = opened.length
  await target.click()
  for (let i = 0; i < 50 && opened.length === count; i++) await page.waitForTimeout(100)
  await page.waitForTimeout(300)
  assert.deepEqual(opened.slice(count), [id], `${what}: expected one open request`)
  assert.equal(page.url(), before, `${what}: the screen moved`)
  assert.equal(await outputTab(page).count(), 0, `${what}: the tab opened`)
}
const INBOX = '[data-ui="작업물 받은편지함"]'

await caseOf('opens-in-app-at-first', async (page, opened) => {
  await visit(page, `${project}/outputs`)
  await card(page, '[data-ui="작업물 화면"]').click()
  await outputTab(page).waitFor()
  assert.deepEqual(opened, [])
})

await caseOf('opens-in-another-app', async (page, opened) => {
  await pickTable(page, '다른 앱으로 열기')
  await page.reload()
  await page.locator('[data-ui="작업물 여는 곳 줄"][data-ui-item="openTable"] [role="radio"][aria-checked="true"]', { hasText: '다른 앱으로 열기' }).waitFor()
  await page.screenshot({ path: `${out}/settings.png` })
  await visit(page, `${project}/outputs`)
  await opensOutside(page, opened, card(page, '[data-ui="작업물 화면"]'), 'Outputs')
  await visit(page, '#/agent/outputs')
  await opensOutside(page, opened, card(page, INBOX), 'Inbox')
  await visit(page, `#/agent/${chat}`)
  await opensOutside(page, opened, card(page, '[data-ui="대화 작업물"]'), 'Conversation')
  await visit(page, `${project}/w/${encodeURIComponent(NOTE)}`)
  await opensOutside(page, opened, page.locator('[data-ui="노트 본문"] .ob-output', { hasText: 'opens.csv' }), 'Note')
  const state = (await (await api.get(at)).json()).outputs.find((o) => o.id === id).state
  assert.equal(state, 'waiting', 'Opening must not mark the output checked')
  // ⋯의 「탭으로 열기」는 앱에서 연다
  await visit(page, `${project}/outputs`)
  await card(page, '[data-ui="작업물 화면"]').locator('[data-ui="작업물 메뉴"]').click()
  await page.locator('[data-ui="작업물 탭으로 열기"]').click()
  await outputTab(page).waitFor()
})

await caseOf('another-device-opens-in-app', async (page, opened) => {
  await visit(page, `${project}/outputs`, 'studio.test')
  await card(page, '[data-ui="작업물 화면"]').click()
  await outputTab(page).waitFor()
  assert.deepEqual(opened, [])
}, 'studio.test')

// 뒤의 검사는 처음 값에서 시작한다
await api.put('/api/settings', { data: { ui: { openTable: 'app' } } })
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
