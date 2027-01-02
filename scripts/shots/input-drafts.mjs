import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// Browser regressions; every write from the page is intercepted. Only the conversation cases (changes draft, say box) create sandbox conversations through the API.
// pnpm test:browser (browser-check.mjs) builds, starts a fresh sandbox and runs this; CI runs it on every PR.
// Against a sandbox that is already running: node scripts/shots/input-drafts.mjs <url> <output-directory>.
assert(process.argv[2], 'Usage: node scripts/shots/input-drafts.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
assert.equal(base.pathname, '/')
assert.equal(base.search + base.hash, '')
const out = path.resolve(process.argv[3] ?? 'shots/input-drafts')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const taskId = '2026-10-05-list-coloring-bound'
const tasksPath = `/api/researches/${encodeURIComponent(rid)}/tasks`
const source = await (await api.get(tasksPath)).json()
const original = source.tasks.find((t) => t.id === taskId)
assert(original && original.asks.length >= 2, 'Requires the two-question sandbox task')
const browser = await caseBrowser(chromium)
const checks = []
const delay = (ms) => new Promise((r) => setTimeout(r, ms))
function deferred() { let resolve = /** @type {(value?: unknown) => void} */ (() => {}); const promise = new Promise((r) => { resolve = r }); return { promise, resolve } }
const CASE_LIMIT_MS = 90_000
/**
 * 약속이 ms 안에 끝나지 않으면 message로 던진다 (약속은 뒤에서 끝나게 둔다)
 * @param {number} ms @param {Promise<unknown>} promise @param {string} message
 */
function within(ms, promise, message) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(message)), ms) })]).finally(() => clearTimeout(timer))
}
async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await delay(50) }
  throw new Error(message)
}
async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  // 화면 언어를 미리 정해 둔다(shots.mjs와 같게): 비어 있으면 브라우저 언어(영어)로 떴다가 설정을 받은 뒤 한 번 다시 읽혀, 그 전에 누른 것이 사라진다
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/**`, (route) => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
    ? route.fallback() : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }))
  // 사례마다 시간 한도 (11/26): page.evaluate 등은 한도가 없어, 한 사례가 멈추면 작업 전체가 10분을 다 쓰고 취소됐다 (어느 사례인지도 남지 않았다)
  try { await within(CASE_LIMIT_MS, run(page), `The case did not finish in ${CASE_LIMIT_MS / 1000} s`); assert.deepEqual(errors, [], 'Application threw during the browser regression'); checks.push({ name, ok: true }); console.log(`PASS ${name}`) }
  catch (e) { await within(15000, page.screenshot({ path: `${out}/${name}.png` }), 'screenshot').catch(() => {}); checks.push({ name, ok: false, error: e.message }); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await within(15000, page.unrouteAll({ behavior: 'ignoreErrors' }), 'unroute').catch(() => {})
    await within(15000, context.close(), 'close').catch(() => {})
  }
}
async function taskPage(page, answers = [], responseGate, asks = original.asks) {
  let task = { ...original, asks, answers, hash: 'browser-original' }
  let writes = 0
  let reads = 0
  const started = deferred()
  await page.route(`${base.origin}${tasksPath}`, async (route) => {
    assert.equal(route.request().method(), 'GET')
    reads++
    await route.fulfill({ json: { ...source, tasks: source.tasks.map((t) => t.id === taskId ? task : t) } })
  })
  await page.route(`${base.origin}${tasksPath}/${taskId}/answer`, async (route) => {
    assert.equal(route.request().method(), 'POST')
    const input = route.request().postDataJSON()
    writes++
    started.resolve()
    if (responseGate) await responseGate.promise
    if (input.baseHash !== task.hash) return route.fulfill({ status: 409, json: { error: 'Injected concurrent answer conflict', currentHash: task.hash } })
    task = { ...task, hash: `browser-answer-${writes}`, answers: [...task.answers.filter((a) => a.n !== input.n), { ...input, at: '2026-10-07 12:00' }] }
    await route.fulfill({ json: { task } })
  })
  await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/k/${taskId}`)
  await page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true }).waitFor()
  return { started, reads: () => reads, writes: () => writes, task: () => task, change: (patch) => { task = { ...task, ...patch } } }
}
/** 한글을 친 직후의 ⌘↵: 조합 중인 글자 → ⌘↵ → 조합 끝 (실제 입력기의 차례). 키는 isComposing으로 간다 */
async function sendKeyWhileComposing(page, syllable) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: syllable, selectionStart: syllable.length, selectionEnd: syllable.length })
  for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 4 })
  await cdp.send('Input.insertText', { text: syllable })
  await cdp.detach()
}
/** 화면이 보낸 쓰기 요청을 모은다 (서버에는 닿지 않는다) */
/** 프로젝트를 열면 앱이 스스로 주 대화를 만든다 (#1320): 입력란이 보낸 쓰기가 아니므로 세지 않는다 */
const byApp = (r) => ['/api/agent-chats/main', '/api/app-key/page'].includes(new URL(r.url()).pathname) // 뒤엣것: 화면이 열릴 때 받는 앱 열쇠 (명세 58)
async function catchWrites(page) {
  const sent = []
  await page.route(`${base.origin}/api/**`, (route) => {
    const r = route.request()
    if (['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fallback()
    if (byApp(r)) return route.fallback()
    sent.push({ path: new URL(r.url()).pathname, body: r.postDataJSON() })
    return route.fulfill({ status: 500, json: { error: 'Injected write failure' } })
  })
  return sent
}
/** 앱 업데이트 상태를 흉내 낸다 (예제 모드는 업데이트를 쓰지 않는다). swap: 화면만 바꿔 끼운 새 버전, restart: 서버가 새 버전으로 다시 켜짐 */
async function appStatus(page) {
  let running = 'aaaaaaa1', started = 'aaaaaaa1', behind = 0, head = /** @type {string | null} */ (null), restarts = 0
  const status = () => ({ running, head: head ?? running, branch: 'main', upstream: 'origin/main', behind, blocked: null, incoming: behind ? ['새 커밋'] : [], resolved: [], prepared: head !== null, started })
  await page.addInitScript(() => {
    const Native = window.WebSocket
    window.WebSocket = class extends Native {
      constructor(...args) { super(.../** @type {[string]} */ (args)); /** @type {any} */ (window).__events = this }
    }
  })
  await page.route(`${base.origin}/api/app/status*`, (route) => route.fulfill({ json: { enabled: true, status: status() } }))
  // 「업데이트하고 다시 시작」: 받은 것으로 치고 서버가 새 버전으로 다시 켜진다
  await page.route(`${base.origin}/api/app/update`, (route) => { running = started = 'ddddddd4'; behind = 0; return route.fulfill({ json: { status: status(), restarting: true, message: '업데이트했습니다' } }) })
  // 쉴 때의 다시 시작: 받아 둔 새 버전으로 서버가 다시 켜진다
  await page.route(`${base.origin}/api/app/restart`, (route) => { restarts++; running = started = head ?? running; head = null; return route.fulfill({ json: { restarting: true } }) })
  /** 서버의 앱 알림: 화면이 상태를 다시 읽는다 */
  const notify = () => page.evaluate(() => /** @type {any} */ (window).__events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'app', research: null }) })))
  return {
    swap: async (v) => { running = v; await notify() },
    restart: async (v) => { running = started = v; await notify() },
    /** 받을 새 버전이 생김: 레일에 새 버전 버튼이 뜬다 */
    offer: async () => { behind = 1; await notify() },
    mark: () => page.evaluate(() => { /** @type {any} */ (window).__same = true }),
    /** 서버가 바뀐 새 버전을 받아 빌드해 둠: 쉴 때 다시 시작한다 */
    prepare: async (v) => { head = v; await notify() },
    restarts: () => restarts,
    notify,
    /** 이 창이 가려진 것으로: 새 화면은 가려진 창을 바로 새로 고친다. 새로 고쳐지면 표시(__same)가 사라진다 */
    hide: () => page.evaluate(() => { /** @type {any} */ (window).__same = true; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }) }),
    same: () => page.evaluate(() => /** @type {any} */ (window).__same === true).catch(() => false),
  }
}
async function searchPage(page, handler) {
  await page.route(`${base.origin}/api/search/catalog`, (route) => route.fulfill({ json: { items: [], library: true } }))
  await page.route(`${base.origin}/api/search/papers?*`, (route) => route.fulfill({ json: { items: [], total: 0 } }))
  await page.route(`${base.origin}/api/concepts/list?*`, handler)
  await page.goto(base.href)
  await page.locator('[data-ui="검색 버튼"]').click()
  const input = page.getByRole('combobox', { name: '찾을 말', exact: true })
  await input.waitFor()
  return input
}
try {
  await caseOf('task-other-answer-keeps-unsaved-note', async (page) => {
    const state = await taskPage(page)
    const note = page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true })
    await note.fill('둘째 질문의 아직 고르는 중인 초안')
    await page.getByRole('group', { name: '1번 답', exact: true }).getByRole('button', { name: '예', exact: true }).click()
    await eventually(() => state.reads() >= 2, 'Answer did not reload the task')
    await delay(100)
    assert.equal(await note.inputValue(), '둘째 질문의 아직 고르는 중인 초안')
    await page.screenshot({ path: `${out}/task-other-answer-keeps-unsaved-note-retained.png` })
  })
  await caseOf('task-late-answer-keeps-newer-note', async (page) => {
    const gate = deferred()
    try {
      const state = await taskPage(page, [{ n: 1, answer: '예', note: '처음 말', at: '2026-10-07 11:00' }], gate)
      const note = page.getByRole('textbox', { name: '1번에 덧붙일 말', exact: true })
      await note.fill('저장에 보낸 말')
      await page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true }).focus()
      await state.started.promise
      await note.fill('답을 기다리는 동안 더 고친 말')
      gate.resolve()
      await eventually(() => state.reads() >= 2, 'Late answer did not reload')
      await delay(100)
      assert.equal(await note.inputValue(), '답을 기다리는 동안 더 고친 말')
      assert.equal(state.task().answers.find((a) => a.n === 1).note, '저장에 보낸 말')
    } finally { gate.resolve() }
  })
  await caseOf('task-late-answer-keeps-reverted-note', async (page) => {
    const gate = deferred()
    try {
      const state = await taskPage(page, [{ n: 1, answer: '예', note: '처음 말', at: '2026-10-07 11:00' }], gate)
      const note = page.getByRole('textbox', { name: '1번에 덧붙일 말', exact: true })
      await note.fill('저장에 보낸 말')
      await page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true }).focus()
      await state.started.promise
      await note.fill('처음 말')
      gate.resolve()
      await eventually(() => state.reads() >= 2, 'Late answer did not reload after reverting')
      await delay(100)
      assert.equal(await note.inputValue(), '처음 말', 'The late answer replaced the note reverted while saving')
      assert.equal(state.task().answers.find((a) => a.n === 1).note, '저장에 보낸 말')
      await page.screenshot({ path: `${out}/task-late-answer-keeps-reverted-note-retained.png` })
    } finally { gate.resolve() }
  })
  await caseOf('task-overlapping-answer-conflict-keeps-reverted-note', async (page) => {
    const gate = deferred()
    try {
      const state = await taskPage(page, [{ n: 1, answer: '예', note: '처음 말', at: '2026-10-07 11:00' }], gate)
      const note = page.getByRole('textbox', { name: '1번에 덧붙일 말', exact: true })
      await note.fill('저장에 보낸 말')
      await page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true }).focus()
      await state.started.promise
      await note.fill('처음 말')
      await page.getByRole('group', { name: '1번 답', exact: true }).getByRole('button', { name: '예', exact: true }).click()
      await eventually(() => state.writes() >= 2, 'The overlapping answer did not start')
      gate.resolve()
      await eventually(() => state.reads() >= 3, 'Both answer completions did not reload')
      await delay(100)
      assert.equal(await note.inputValue(), '처음 말', 'The conflict reload replaced the reverted note')
      assert.equal(state.task().answers.find((a) => a.n === 1).note, '저장에 보낸 말')
      await page.screenshot({ path: `${out}/task-overlapping-answer-conflict-keeps-reverted-note-retained.png` })
    } finally { gate.resolve() }
  })
  await caseOf('task-duplicate-removal-keeps-unassigned-drafts', async (page) => {
    await page.addInitScript(() => {
      const Native = window.WebSocket
      window.WebSocket = class extends Native {
        constructor(...args) { super(.../** @type {[string]} */ (args)); /** @type {any} */ (window).__taskEvents = this }
      }
    })
    const state = await taskPage(page, [], undefined, [original.asks[0], original.asks[0]])
    await page.getByRole('textbox', { name: '1번에 덧붙일 말', exact: true }).fill('앞 질문 초안')
    await page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true }).fill('뒤 질문 초안')
    state.change({ asks: [original.asks[0]], hash: 'browser-removed-duplicate' })
    await page.evaluate(({ rid, id }) => /** @type {any} */ (window).__taskEvents.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'tasks', research: rid, id }) })), { rid, id: taskId })
    await eventually(() => state.reads() >= 2, 'The external question change did not reload')
    await eventually(async () => await page.getByRole('textbox', { name: '2번에 덧붙일 말', exact: true }).count() === 0, 'The duplicate was not removed')
    assert.equal(await page.getByRole('textbox', { name: '1번에 덧붙일 말', exact: true }).inputValue(), '', 'A removed duplicate draft was attached to the remaining question')
    await page.getByText('연결하지 않은 초안 2개', { exact: true }).click()
    assert.equal(await page.getByRole('textbox', { name: '1번 보관 초안', exact: true }).inputValue(), '앞 질문 초안')
    assert.equal(await page.getByRole('textbox', { name: '2번 보관 초안', exact: true }).inputValue(), '뒤 질문 초안')
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { /** @type {any} */ (window).__copiedDraft = text } } }))
    await page.getByRole('button', { name: '2번 보관 초안 복사', exact: true }).click()
    assert.equal(await page.evaluate(() => /** @type {any} */ (window).__copiedDraft), '뒤 질문 초안', 'The recovery copy did not preserve the exact draft')
    assert.equal(state.writes(), 0, 'External refresh wrote a draft to the task file')
    await page.screenshot({ path: `${out}/task-duplicate-removal-keeps-unassigned-drafts-retained.png` })
  })
  await caseOf('search-new-query-cannot-open-old-hit', async (page) => {
    const gate = deferred()
    try {
      const input = await searchPage(page, async (route) => {
        const q = new URL(route.request().url()).searchParams.get('q')
        if (q === 'zz-no-hit') { await gate.promise; return route.fulfill({ json: { items: [] } }) }
        return route.fulfill({ json: { items: [{ id: 'planar-graph', title: 'Planar Graph', subject: 'Mathematics', aliases: [] }] } })
      })
      await input.fill('Planar')
      await page.getByRole('option', { name: /Planar Graph/ }).waitFor()
      await input.fill('zz-no-hit')
      await page.screenshot({ path: `${out}/search-new-query-cannot-open-old-hit-pending.png` })
      assert.equal(await page.getByRole('option', { name: /Planar Graph/ }).count(), 0, 'Previous query hit remains selectable')
      assert((await page.locator('.sr-list').innerText()).includes('찾는 중'), 'Pending concept search is reported as no hits')
      await input.press('Enter')
      assert.equal(new URL(page.url()).hash, '', 'Enter opened an obsolete concept hit')
      gate.resolve()
      await page.getByText('"zz-no-hit"와 맞는 것이 없습니다', { exact: true }).waitFor()
    } finally { gate.resolve() }
  })
  await caseOf('search-late-old-response-cannot-replace-current-hits', async (page) => {
    const gate = deferred()
    const started = deferred()
    const returned = deferred()
    try {
      const input = await searchPage(page, async (route) => {
        const q = new URL(route.request().url()).searchParams.get('q')
        if (q === 'old-query') {
          started.resolve()
          await gate.promise
          await route.fulfill({ json: { items: [{ id: 'old-note', title: 'Old query note', subject: 'Mathematics', aliases: [] }] } })
          returned.resolve()
          return
        }
        return route.fulfill({ json: { items: [{ id: 'new-note', title: 'New query note', subject: 'Mathematics', aliases: [] }] } })
      })
      await input.fill('old-query')
      await started.promise
      await input.fill('new-query')
      await page.getByRole('option', { name: /New query note/ }).waitFor()
      gate.resolve()
      await returned.promise
      await delay(100)
      assert.equal(await page.getByRole('option', { name: /Old query note/ }).count(), 0)
      assert.equal(await page.getByRole('option', { name: /New query note/ }).count(), 1)
    } finally { gate.resolve() }
  })
  await caseOf('search-failure-is-not-no-hits', async (page) => {
    const input = await searchPage(page, (route) => route.fulfill({ status: 500, json: { error: 'Injected read failure' } }))
    await input.fill('failed-query')
    await eventually(async () => (await page.locator('.sr-list').innerText()).includes('개념노트를 찾지 못했습니다'), 'Search failure was presented as no hits')
    assert.equal(await page.getByText('"failed-query"와 맞는 것이 없습니다', { exact: true }).count(), 0)
  })
  // 기록 찾기 (11/29): 「보관 포함」을 켠 뒤 늦게 온 보관 뺀 답이 결과를 바꾸지 않고, 칩을 눌러도 찾는 칸에 그대로 적는다
  await caseOf('search-records-late-answer-after-archive-toggle', async (page) => {
    const gate = deferred()
    const started = deferred()
    const returned = deferred()
    try {
      const hit = (id, text, extra = {}) => ({ rid, target: 'project', place: '예제', id, kind: '메모', state: null, text, field: 'body', ...extra })
      await page.route(`${base.origin}/api/search/records?*`, async (route) => {
        if (new URL(route.request().url()).searchParams.get('archived') !== '1') {
          started.resolve()
          await gate.promise
          await route.fulfill({ json: { items: [hit('c-open', 'Open record only')], total: 1, archived: 1 } })
          returned.resolve()
          return
        }
        return route.fulfill({ json: { items: [hit('c-archived', 'Archived record', { archived: true })], total: 1, archived: 0 } })
      })
      const input = await searchPage(page, (route) => route.fulfill({ json: { items: [] } }))
      await input.fill('record-query')
      await started.promise
      await page.locator('[data-ui="보관 포함"]').click()
      await page.getByRole('option', { name: /Archived record/ }).waitFor()
      assert.equal(await page.locator('[data-ui="보관 포함"]').getAttribute('aria-pressed'), 'true')
      assert((await page.getByRole('option', { name: /Archived record/ }).innerText()).includes('보관'), 'Archived hit does not say it is archived')
      await page.keyboard.type('!')
      assert.equal(await input.inputValue(), 'record-query!', 'The chip took the focus away from the search field')
      await input.fill('record-query')
      gate.resolve()
      await returned.promise
      await delay(100)
      assert.equal(await page.getByRole('option', { name: /Open record only/ }).count(), 0, 'A late answer without archived records replaced the current hits')
      assert.equal(await page.getByRole('option', { name: /Archived record/ }).count(), 1)
    } finally { gate.resolve() }
  })
  // 「n개 더 보기」를 누르고 답을 기다리는 동안 기록 묶음이 사라지거나 고른 줄이 움직이지 않는다 (11/29)
  await caseOf('search-records-more-keeps-current-hits', async (page) => {
    const gate = deferred()
    try {
      const hit = (i) => ({ rid, target: 'project', place: '예제', id: `c-2026111${i}-0900`, kind: '메모', state: null, text: `More record ${i}`, field: 'body' })
      await page.route(`${base.origin}/api/search/records?*`, async (route) => {
        const limit = Number(new URL(route.request().url()).searchParams.get('limit'))
        if (limit > 6) await gate.promise
        const n = Math.min(limit, 9)
        return route.fulfill({ json: { items: Array.from({ length: n }, (_, i) => hit(i)), total: 9, archived: 0 } })
      })
      const input = await searchPage(page, (route) => route.fulfill({ json: { items: [] } }))
      await input.fill('more-query')
      await page.getByRole('option', { name: /More record 5/ }).waitFor()
      await input.press('ArrowDown')
      const selected = await page.locator('.sr-row.on').innerText()
      await page.locator('[data-ui="기록 더 보기"]').click()
      await delay(300)
      assert.equal(await page.getByRole('option', { name: /More record \d/ }).count(), 6, 'Records vanished while more were loading')
      assert.equal(await page.locator('.sr-row.on').innerText(), selected, 'The selected row moved while more were loading')
      gate.resolve()
      await page.getByRole('option', { name: /More record 8/ }).waitFor()
      assert.equal(await page.locator('[data-ui="기록 더 보기"]').count(), 0)
    } finally { gate.resolve() }
  })
  // 전체 검색에서 논문을 고르면 논문 라이브러리의 그 논문이 열린다. bib를 읽지 못하면 까닭을 보이고 다른 묶음은 그대로다 (12/26)
  await caseOf('search-paper-opens-in-library', async (page) => {
    await page.goto(base.href)
    await page.locator('[data-ui="검색 버튼"]').click()
    const input = page.getByRole('combobox', { name: '찾을 말', exact: true })
    await input.fill('example.2004.001')
    await page.getByRole('option', { name: /Structure of Planar Graphs/ }).waitFor()
    assert.equal(await page.getByRole('option', { name: /Structure of Planar Graphs/ }).count(), 1, 'One paper took two rows')
    await input.press('Enter')
    await page.locator('[data-ui="논문 열기"]').waitFor()
    assert.equal(new URL(page.url()).hash, '#/papers/open/doeStructurePlanar2004')
    await page.route(`${base.origin}/api/search/papers?*`, (route) => route.fulfill({ json: { items: [{ id: 'only-note', title: '설정을 읽은 노트', authors: ['Roe'], noteOnly: true }], total: 1, error: 'references.bib를 읽지 못했습니다' } }))
    await page.locator('[data-ui="검색 버튼"]').click()
    await input.fill('설정')
    await page.getByRole('option', { name: /설정을 읽은 노트.*문헌노트/ }).waitFor()
    await page.getByText('논문은 문헌노트에서만 찾았습니다. references.bib를 읽지 못했습니다', { exact: true }).waitFor()
    assert(await page.locator('.sr-head', { hasText: '화면' }).count() === 1, 'A broken paper list hid the other groups')
  })
  // 변경사항 칸의 코멘트 초안은 그 대화에만 남는다. 이 사례만 예제에 대화 둘을 만든다(화면이 아니라 여기서 API로)
  await caseOf('changes-draft-stays-in-its-chat', async (page) => {
    const edited = async (text) => {
      const id = (await (await api.post('/api/agent-chats', { data: { rid, text, scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
      await eventually(async () => {
        const c = (await (await api.get(`/api/agent-chats/${id}`)).json()).chat
        const ask = c.items.find((x) => x.kind === 'ask' && !x.answer)
        if (ask) await api.post(`/api/agent-chats/${id}/answer`, { data: { ask: ask.id, answer: 'allow' } })
        return !ask && c.state === 'idle' && c.items.some((x) => x.kind === 'edit')
      }, 'The sandbox conversation did not finish with an edit')
      return id
    }
    const first = await edited('켐페 확인 계산을 차수 5까지 돌려 줘'), second = await edited('켐페 확인 계산을 차수 6까지 돌려 줘')
    const open = async (id) => { await page.goto(`${base.href}#/agent/${encodeURIComponent(id)}`); await page.locator('[data-ui="바뀐 곳"]').waitFor() }
    await page.goto(base.href)
    await page.evaluate(() => { localStorage.setItem('rw-right-side', '{"chat":{"open":true,"mode":"info"}}'); localStorage.setItem('rw-agent-pane-tab', '"changes"') })
    await page.goto('about:blank') // 열림은 앱을 열 때 읽으므로 새로 연다
    // 둘째 대화를 먼저 열어 받아 둔다: 받아 둔 대화로 옮길 때 칸이 그대로 이어져 초안이 넘어갔다
    await open(second)
    await open(first)
    await page.locator('[data-ui="바뀐 파일 펼치기"]').first().click()
    await page.locator('[data-ui="바뀐 곳 코멘트"]').first().click()
    await page.locator('.ac-diff [data-ui="코멘트 입력란"] textarea').fill('첫 대화에 쓴 코멘트 초안')
    await open(second)
    await delay(200)
    assert.equal(await page.locator('.ac-diff [data-ui="코멘트 입력란"], .ac-diff-note').count(), 0, 'The comment draft followed into another conversation')
    assert.equal(await page.locator('[data-ui="코멘트 보내기"]').isDisabled(), true)
    assert.equal(await page.locator('[data-ui="에이전트"] .ac-chat').count(), 1, 'The previous conversation stayed on screen')
  })
  // 검토 카드의 받을 대화 고르기 (12/1, 12/8 고르자마자 넘김): 다른 대화를 고르면 그 대화에 쓰던 글을 지우지 않고 뒤에 붙이고, 보내지는 않는다
  await caseOf('review-pass-keeps-the-other-draft', async (page) => {
    const made = async (text) => {
      const id = (await (await api.post('/api/agent-chats', { data: { rid, text, scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
      await eventually(async () => {
        const c = (await (await api.get(`/api/agent-chats/${id}`)).json()).chat
        const ask = c.items.find((x) => x.kind === 'ask' && !x.answer)
        if (ask) await api.post(`/api/agent-chats/${id}/answer`, { data: { ask: ask.id, answer: 'allow' } })
        return !ask && c.state === 'idle'
      }, 'The sandbox conversation did not finish')
      return id
    }
    const from = await made('켐페 확인 계산을 차수 8까지 돌려 줘'), to = await made('켐페 확인 계산을 차수 9까지 돌려 줘')
    await api.post(`/api/agent-chats/${from}/review`, { data: {} })
    await eventually(async () => (await (await api.get(`/api/agent-chats/${from}`)).json()).chat.items.some((x) => x.kind === 'review' && x.text), 'The sandbox review did not finish')
    const sent = await catchWrites(page)
    const box = page.locator('[data-ui="에이전트"] .ac-chat textarea').first()
    await page.goto(`${base.href}#/agent/${encodeURIComponent(to)}`)
    await box.fill('받을 대화에 쓰던 글')
    await page.goto(`${base.href}#/agent/${encodeURIComponent(from)}`)
    const card = page.locator('[data-ui="검토 카드"]').last()
    await card.locator('[data-ui="받을 대화 고르기"]').click()
    // 12/8 (#924): 메뉴에서 고르면 바로 넘긴다. 기본은 검토가 붙은 이 대화
    const rows = page.locator('[data-ui="받을 대화"]')
    assert.match(await rows.first().innerText(), /기본/, 'The conversation of the review was not the default')
    await rows.filter({ hasText: '차수 9까지' }).click()
    await page.waitForURL((u) => u.hash.includes(encodeURIComponent(to)))
    await eventually(async () => (await box.inputValue()).startsWith('받을 대화에 쓰던 글\n\n'), 'The draft of the receiving conversation was replaced')
    assert.match(await box.inputValue(), /Codex.*검토/, 'The review did not reach the receiving conversation')
    assert.deepEqual(sent.filter((w) => /\/(messages|side|review)$/.test(w.path)), [], 'Passing a review sent something by itself')
  })
  // 한글을 친 직후 ⌘↵: 조합 중이라고 키를 버리면 보내지지 않는다. 조합이 끝난 글까지 넣어 보낸다
  await caseOf('central-talk-sends-after-korean-composition', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/settings/update`)
    await page.locator('[data-ui="맥락 칸 켜고 끄기"]').click()
    const box = page.locator('[data-ui="중앙에게 말하기"] textarea')
    await box.click()
    await page.keyboard.type('중앙에게 ')
    await sendKeyWhileComposing(page, '말')
    await eventually(() => sent.length > 0, '⌘↵ right after Korean composition did not send to Central')
    assert.equal(sent[0].body.text, '중앙에게 말')
  })
  // 작은 입력란도 큰 입력란과 같은 둥근 ↑ 보내기 (11/29): 비었으면 눌리지 않고, 적으면 그 글을 보낸다
  await caseOf('central-talk-round-send-button', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/settings/update`)
    await page.locator('[data-ui="맥락 칸 켜고 끄기"]').click()
    const talk = page.locator('[data-ui="중앙에게 말하기"]')
    const send = talk.getByRole('button', { name: '보내기', exact: true })
    assert.equal(await send.isDisabled(), true, 'The round send button worked with an empty box')
    await talk.locator('textarea').fill('둥근 단추로 보냄')
    await send.click()
    await eventually(() => sent.length > 0, 'The round send button did not send to Central')
    assert.equal(sent[0].body.text, '둥근 단추로 보냄')
  })
  // 작은 입력란도 큰 입력란처럼 목록을 잇는다 (11/30 피드백 「대화 입력란」): Enter 다음 항목 · 번호 하나 늘림, Tab 들여쓰기, 빈 항목 Enter로 끝
  await caseOf('central-talk-continues-lists', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/settings/update`)
    await page.locator('[data-ui="맥락 칸 켜고 끄기"]').click()
    const box = page.locator('[data-ui="중앙에게 말하기"] textarea')
    await box.click()
    await page.keyboard.type('- 하나')
    await page.keyboard.press('Enter')
    await page.keyboard.type('둘')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('1. 가')
    await page.keyboard.press('Enter')
    await page.keyboard.type('나')
    // 줄 맨 앞의 「- 」는 글머리 「• 」로 보이고, 보낼 때는 「- 」로 간다 (11/30)
    assert.equal(await box.inputValue(), '• 하나\n• 둘\n1. 가\n2. 나', 'The Talk to Central box did not continue the list')
    assert.equal(sent.length, 0, 'Enter in a list line sent the message')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await eventually(() => sent.length > 0, '⌘↵ did not send the list')
    assert.equal(sent[0].body.text, '- 하나\n- 둘\n1. 가\n2. 나')
  })
  // 크게 본 시안 옆 입력란의 초안은 크게 보기를 닫거나 다른 화면에 다녀와도 남는다 (11/30, #802 검토: 부품 안에만 있어 사라졌다).
  // 12/18부터 그 입력란은 그 대화의 입력란이라 초안도 대화의 것 (그림 + 대화)
  await caseOf('mockup-instruction-draft-survives-leaving', async (page) => {
    await catchWrites(page)
    const id = (await (await api.post('/api/agent-chats', { data: { rid: '_app', text: '노트 머리줄의 내보내기 메뉴가 화면 오른쪽에서 잘린다', mode: 'edit' } })).json()).chat.id
    await eventually(async () => (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state === 'idle', 'The sandbox app conversation did not finish')
    const open = async () => {
      await page.locator('[data-ui="시안"] .ac-mockup-pic').first().click()
      return page.locator('[data-ui="그림 대화"] textarea')
    }
    await page.goto(new URL(`#/agent/${id}`, base).href)
    await (await open()).fill('버튼을 왼쪽으로')
    await page.keyboard.press('Escape')
    await eventually(async () => !(await page.locator('[data-ui="그림 크게 보기"]').count()), 'The gallery did not close')
    assert.equal(await (await open()).inputValue(), '버튼을 왼쪽으로', 'The mockup instruction draft was lost when the gallery closed')
    await page.keyboard.press('Escape')
    await page.goto(new URL('#/settings', base).href)
    await delay(500)
    await page.goto(new URL(`#/agent/${id}`, base).href)
    assert.equal(await (await open()).inputValue(), '버튼을 왼쪽으로', 'The mockup instruction draft was lost after visiting another screen')
    // 그림에 댓글 (명세 122): 켜고 그림 위를 끌면 ①과 댓글 칸이 뜨고, 「모으기」는 옆 입력란에 말과 「이름 ①」 붙임을 넣는다
    await page.locator('[data-ui="그림 크게 보기"] [data-ui="댓글"]').click()
    const layer = page.locator('[data-ui="찍은 위치"]')
    const r = await layer.boundingBox()
    await page.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.2)
    await page.mouse.down()
    await page.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.4, { steps: 4 })
    await page.mouse.up()
    await eventually(async () => (await layer.locator('.pc-mark.area').count()) === 1, 'Dragging on the picture did not mark an area')
    await page.locator('[data-ui="댓글 칸"] textarea').fill('여기를 넓게')
    await page.locator('[data-ui="댓글 모으기"]').click()
    await eventually(async () => (await page.locator('[data-ui="그림 대화"] [data-ui="첨부 칩"]').getByText('①').count()) === 1, 'The marked area was not attached to the input')
    assert.equal(await page.locator('[data-ui="그림 대화"] textarea').inputValue(), '버튼을 왼쪽으로\n\n① 여기를 넓게', 'The collected comment did not join the draft')
  })
  // 크게 본 창 옆 대화는 마지막 글에서 시작한다 (12/23 피드백): 열 때도, 접었다 펼 때도
  await caseOf('feedback-viewer-starts-at-last-message', async (page) => {
    await page.setViewportSize({ width: 1200, height: 400 })
    await page.goto(new URL('#/feedback', base).href)
    await page.locator('[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]').first().click()
    await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
    const thread = page.locator('[data-ui="시안 옆 대화"]')
    const place = () => thread.evaluate((el) => {
      const last = el.querySelector('ol > li:last-child').getBoundingClientRect()
      return { over: el.scrollHeight - el.clientHeight, left: el.scrollHeight - el.clientHeight - el.scrollTop, top: last.top - el.getBoundingClientRect().top }
    })
    // 끝까지 내려가 있거나, 마지막 글이 칸보다 길면 그 글의 첫 줄이 칸 맨 위
    const atLast = ({ left, top }) => Math.abs(left) <= 1 || Math.abs(top) <= 1
    const opened = await place()
    assert(opened.over > 20, `The sample conversation does not overflow, so this case checks nothing: ${JSON.stringify(opened)}`)
    assert(atLast(opened), `The conversation did not open at the last message: ${JSON.stringify(opened)}`)
    await thread.evaluate((el) => { el.scrollTop = 0 })
    await page.locator('[data-ui="크게 보기 대화 접기"]').click()
    await page.locator('[data-ui="접은 대화"]').click()
    const again = await place()
    assert(atLast(again), `The conversation did not reopen at the last message: ${JSON.stringify(again)}`)
  })
  // 피드백 시안도 같은 그림 + 대화 (12/18 PR2): 위치를 찍고 논의를 보내면 글 끝에 그 위치가 붙는다
  await caseOf('feedback-mockup-mark-sends-position', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(new URL('#/feedback', base).href)
    await page.locator('[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]').first().click()
    await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
    await page.locator('[data-ui="그림 크게 보기"] [data-ui="댓글"]').click()
    const layer = page.locator('[data-ui="찍은 위치"]')
    const r = await layer.boundingBox()
    await page.mouse.click(r.x + r.width * 0.5, r.y + r.height * 0.25)
    await page.locator('[data-ui="댓글 칸"] textarea').fill('제목이 작다')
    await page.locator('[data-ui="댓글 모으기"]').click()
    await eventually(async () => (await page.locator('[data-ui="찍은 위치 칩"]').getByText('①').count()) === 1, 'The marked point did not show as a chip')
    await page.locator('[data-ui="시안 결정"] textarea').fill('여기를 크게')
    await page.locator('button[data-ui="시안 논의"]').click()
    await eventually(() => sent.length > 0, 'Sending the discussion did not write')
    assert.match(sent[0].body.note, /여기를 크게\n\n- .+ ①: point at x 50%, y 25%.* — 제목이 작다/, 'The sent discussion did not carry the marked position')
    // 댓글 칸에서 바로 보내도 논의로만 간다: 시안으로 진행하지 않는다
    await page.locator('[data-ui="그림 크게 보기"] [data-ui="닫기"], [data-ui="그림 크게 보기"] [aria-label="닫기"]').first().click()
    await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
    await page.locator('[data-ui="그림 크게 보기"] [data-ui="댓글"]').click()
    const again = await layer.boundingBox()
    await page.mouse.click(again.x + again.width * 0.25, again.y + again.height * 0.5)
    await page.locator('[data-ui="댓글 칸"] textarea').fill('왼쪽을 비워')
    await page.locator('[data-ui="댓글 보내기"]').click()
    await eventually(() => sent.length > 1, 'Sending the comment did not write')
    assert.equal(sent[1].body.verdict, sent[0].body.verdict, 'A comment on a mockup must go as a discussion')
    assert.match(sent[1].body.note, /왼쪽을 비워\n\n- .+ ①: point at x 25%, y 50%/, 'The sent comment did not carry its place')
  })
  // 긴 시안 html을 스크롤하고 표시하면 위치는 쪽 전체 기준이고 그곳의 글이 함께 간다. 다시 스크롤하면 표시도 따라 움직인다 (12/27 피드백)
  await caseOf('mockup-mark-follows-scroll', async (page) => {
    const sent = await catchWrites(page)
    await page.route(/\/api\/feedback\/picture\?.*card-delete\.html/, async (route) => {
      const res = await route.fetch()
      await route.fulfill({ response: res, body: `${await res.text()}<style>body{margin:0}div{position:absolute;left:100px;width:600px;height:40px}</style><div style="top:200px">위쪽 제목</div><div id="low" style="top:2400px">아래쪽 제목</div><div style="top:3960px">끝</div>` })
    })
    await page.goto(new URL('#/feedback', base).href)
    await page.locator('[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]').first().click()
    await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
    const inside = page.frameLocator('[data-ui="시안 html"] iframe')
    // 틀은 줄여 그린다. Chrome이 틀을 다른 프로세스에 두면 boundingBox가 그 축척을 빼먹을 수 있어, 화면의 자리는 틀의 크기로 셈한다
    const scrollTo = async (top) => {
      await eventually(() => inside.locator('#low').evaluate((_, y) => { window.scrollTo(0, y); return document.readyState === 'complete' && scrollY === y }, top), `The mockup did not scroll to ${top}`)
      const f = await page.locator('[data-ui="시안 html"] iframe').boundingBox(), k = f.width / 1440
      return { x: f.x + 100 * k, y: f.y + (2400 - top) * k, width: 600 * k, height: 40 * k }
    }
    const low = await scrollTo(2200)
    await page.locator('[data-ui="그림 크게 보기"] [data-ui="댓글"]').click()
    await page.mouse.move(low.x - 5, low.y - 5)
    await page.mouse.down()
    await page.mouse.move(low.x + low.width + 5, low.y + low.height + 5, { steps: 4 })
    await page.mouse.up()
    const mark = page.locator('[data-ui="찍은 위치"] .pc-mark.area')
    await page.locator('[data-ui="댓글 칸"] textarea').fill('여기를 줄여')
    const drawn = await mark.boundingBox()
    assert(Math.abs(drawn.y - (low.y - 5)) < 3, `The mark is not where it was drawn: ${drawn.y} vs ${low.y - 5}`)
    await page.screenshot({ path: `${out}/mockup-mark-follows-scroll.png` })
    await page.locator('[data-ui="댓글 모으기"]').click()
    const moved = await scrollTo(2100)
    await eventually(async () => Math.abs((await mark.boundingBox()).y - (moved.y - 5)) < 3, 'The mark did not follow the scrolled page')
    await page.locator('button[data-ui="시안 논의"]').click()
    await eventually(() => sent.length > 0, 'Sending the discussion did not write')
    const got = /box x .* y (\d+)-(\d+)% from the top left \(px (\d+)-(\d+), (\d+)-(\d+) of 1440x4000\) of the whole html page .*text there: "아래쪽 제목"/.exec(sent[0].body.note)
    assert(got, `The position is not of the whole page: ${sent[0].body.note}`)
    assert(Math.abs(Number(got[5]) - 2392) < 12 && Math.abs(Number(got[6]) - 2448) < 12, `Wrong place on the page: ${sent[0].body.note}`)
  })
  // 자동 처리를 켜면 의견 대신 맡은 대화 (12/23 피드백): 종류 고르기가 없고, 의견 보내기는 쓸 수 없고, 이대로 진행은 남는다. 크게 본 창도 같은 대화.
  // 예제에서 정말 켜면 다른 항목까지 저절로 맡기므로 설정의 답만 켠 것으로 바꾸고, 앱 고치기 대화 하나를 그 항목의 대화로 보인다
  await caseOf('feedback-auto-talks-in-conversation', async (page) => {
    const sent = await catchWrites(page)
    const id = (await (await api.post('/api/agent-chats', { data: { rid: '_app', text: '카드 지우기 시안을 만들어 줘', mode: 'edit' } })).json()).chat.id
    await eventually(async () => (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state === 'idle', 'The sandbox app conversation did not finish')
    let linked = false, working = false
    const patch = (url, change) => page.route(url, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const res = await route.fetch()
      const body = await res.json()
      return route.fulfill({ response: res, json: change(body) })
    })
    await patch(/\/api\/settings\/agents$/, (b) => ({ ...b, feedback: 'instant' }))
    await patch(/\/api\/agent-chats(\?|$)/, (b) => ({ ...b, chats: b.chats.map((c) => (linked && c.id === id ? { ...c, feedback: '2026-10-04 14:30 홈 › 프로젝트 카드', ...(working && { state: 'running' }) } : c)) }))
    const open = async () => {
      await page.goto('about:blank')
      await page.goto(new URL('#/feedback', base).href)
      await page.locator('[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]').first().click()
      await page.locator('[data-ui="이대로 진행"]').waitFor()
    }
    // 맡은 대화가 아직 없으면: 종류 없는 입력란의 첫 글이 코멘트로 가고, 저장하는 순간 서버가 대화를 연다
    await open()
    await eventually(() => page.locator('[data-ui="의견 남기기"]').isDisabled(), 'Send a reply stayed enabled with auto handling on')
    assert.equal(await page.locator('[data-ui="의견 종류"]').count(), 0, 'The kind picker showed with auto handling on')
    await page.locator('[data-ui="코멘트 입력란"] textarea').fill('폴더는 남겨 줘')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await eventually(() => sent.length === 1, 'The first message was not sent')
    assert.deepEqual([sent[0].path, sent[0].body.note], ['/api/feedback/comment', '폴더는 남겨 줘'])
    // 크게 본 창을 연 동안 맡은 대화가 생겨도 보던 그림 · 모으던 댓글 · 쓰던 글이 그대로다 (12/23 독립 검토)
    await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
    const early = page.locator('[data-ui="그림 크게 보기"]')
    // 시안은 제목을 눌러 펼친 목록에서 고른다 (1/1)
    const picked = early.locator('[data-ui="크게 보기 고르기"]')
    await picked.click()
    await page.locator('[data-ui="시안 목록"] .gp-row').filter({ hasText: 'card-keep' }).click()
    await picked.filter({ hasText: 'card-keep' }).waitFor()
    await early.locator('[data-ui="댓글"]').click()
    const spot = await page.locator('[data-ui="찍은 위치"]').boundingBox()
    await page.mouse.click(spot.x + spot.width * 0.5, spot.y + spot.height * 0.25)
    await page.locator('[data-ui="댓글 칸"] textarea').fill('제목이 작다')
    await page.locator('[data-ui="댓글 모으기"]').click()
    const chip = early.locator('[data-ui="찍은 위치 칩"]').getByText('①')
    await chip.waitFor()
    await early.locator('textarea').fill('여기를 크게')
    linked = true
    const listed = page.waitForResponse((r) => /\/api\/agent-chats(\?|$)/.test(r.url()) && r.request().method() === 'GET')
    await api.post(`/api/agent-chats/${id}/title`, { data: { title: '카드 지우기 시안' } })
    await listed
    // 창 뒤의 보고서가 맡은 대화로 바뀌었으면 화면이 새 목록을 받은 것이다
    await page.locator('.fbp-own').waitFor({ state: 'attached' })
    assert.match(await picked.innerText(), /card-keep/, 'The picture went back to the first one when the conversation opened')
    assert.equal(await chip.count(), 1, 'The collected comment was lost when the conversation opened')
    assert.equal(await early.locator('textarea').inputValue(), '여기를 크게', 'The typed text was lost when the conversation opened')
    await early.locator('textarea').press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await eventually(() => sent.length === 2, 'The text written while the conversation opened was not sent')
    assert.equal(sent[1].path, '/api/feedback/comment')
    assert.match(sent[1].body.note, /여기를 크게\n\n- .+ ①: point at .+ — 제목이 작다/)
    // 맡은 대화가 있으면: 보고서 아래에 그 대화 그대로
    await open()
    const talk = page.locator('.fbp-own')
    await talk.locator('textarea').waitFor()
    assert.equal(await page.locator('[data-ui="코멘트 입력란"]').count(), 0, 'The reply box showed beside the conversation')
    await page.locator('.fbp-foot').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: `${out}/feedback-auto-talk.png` })
    // 맡은 대화가 일하는 동안에는 이대로 진행만 누를 수 없고, 마치면 새로 고치지 않아도 다시 눌린다 (12/26 피드백 21:49)
    const goButton = page.locator('.fbp-foot [data-ui="이대로 진행"]')
    const relist = (/** @type {string} */ title) => api.post(`/api/agent-chats/${id}/title`, { data: { title } })
    working = true
    await relist('카드 지우기 시안 고치는 중')
    await eventually(() => goButton.isDisabled(), 'Go ahead stayed enabled while the conversation worked')
    assert.equal(await talk.locator('textarea').isEnabled(), true, 'The message box was blocked while the conversation worked')
    working = false
    await relist('카드 지우기 시안')
    await eventually(() => goButton.isEnabled(), 'Go ahead stayed blocked after the conversation finished')
    // 크게 본 시안: 같은 대화가 옆에, 이대로 진행은 그림 쪽 위 줄에. 누르면 보던 시안의 이름이 적힌다
    await page.locator('[data-ui="피드백 시안"] .ac-mockup-pic').first().click()
    const box = page.locator('[data-ui="그림 크게 보기"]')
    await box.locator('[data-ui="그림 대화"] textarea').waitFor()
    assert.equal(await box.locator('[data-ui="시안으로 진행"]').count(), 0)
    // 「왼쪽에 고정」하면 목록이 창 안에 남고, 풀면 제목을 눌러 펼치는 것으로 돌아간다 (1/1)
    await box.locator('[data-ui="크게 보기 고르기"]').click()
    await page.locator('[data-ui="시안 목록 고정"]').click()
    await box.locator('[data-ui="시안 목록"] .gp-row').filter({ hasText: 'card-keep' }).click()
    assert.equal(await box.locator('[data-ui="시안 목록"] .gp-row.on').filter({ hasText: 'card-keep' }).count(), 1, 'The pinned list did not follow the picture')
    await box.locator('[data-ui="시안 목록 고정"]').click()
    await box.locator('[data-ui="크게 보기 고르기"]').waitFor()
    await page.screenshot({ path: `${out}/feedback-auto-viewer.png` })
    const go = await box.locator('[data-ui="이대로 진행"]').boundingBox(), side = await box.locator('.gallery-head-side').boundingBox()
    assert(go.x + go.width <= side.x, 'Go ahead was not on the picture side')
    // 버튼에 보이는 시안 이름이 그대로 적히고, 보던 판의 시각이 함께 간다 (1/2)
    const label = (await box.locator('[data-ui="이대로 진행"]').innerText()).trim()
    assert.match(label, /^card-keep\S* 진행$/, 'The go-ahead button did not name the mockup')
    await box.locator('[data-ui="이대로 진행"]').click()
    await eventually(() => sent.length === 3, 'Go ahead was not sent')
    assert.deepEqual([sent[2].path, sent[2].body.verdict, sent[2].body.note], ['/api/feedback/review', '진행', `시안 ${label}`])
    assert(sent[2].body.base, 'Go ahead did not say which version the user saw')
    // 접으면 오른쪽 끝에 띠만 남고, 다시 펼친다
    await box.locator('[data-ui="크게 보기 대화 접기"]').click()
    assert.equal(await box.locator('[data-ui="그림 대화"]').count(), 0, 'Folding left the conversation open')
    await page.screenshot({ path: `${out}/feedback-auto-folded.png` })
    await box.locator('[data-ui="접은 대화"]').click()
    await box.locator('[data-ui="그림 대화"] textarea').waitFor()
    // 좁은 창: 대화가 그림 아래로 가도 위 줄의 단추가 창 안에 남는다
    await page.setViewportSize({ width: 390, height: 844 })
    await eventually(async () => {
      const b = await box.locator('[data-ui="이대로 진행"]').boundingBox(), s = await box.locator('.gallery-head-side').boundingBox()
      return b.x >= 0 && b.x + b.width <= s.x && s.x + s.width <= 390
    }, 'Go ahead was covered or cut off in a narrow window')
    await eventually(async () => {
      const c = await box.locator('[data-ui="에이전트 입력란"]').boundingBox(), w = await box.boundingBox()
      return c.y + c.height <= w.y + w.height + 1
    }, 'The message box was cut off in a narrow window')
    await page.screenshot({ path: `${out}/feedback-auto-narrow.png` })
    // 화면이 모르는 새 판이 있으면 서버가 거절하고(409), 화면은 새 판을 다시 읽어 「새 판 보기」를 보인다 (1/2)
    await page.setViewportSize({ width: 1200, height: 760 })
    await patch(/\/api\/feedback\/all$/, (b) => ({ ...b, entries: b.entries.map((x) => (x.key === '2026-10-04 14:30 홈 › 프로젝트 카드' ? { ...x, status: { ...x.status, handled_at: '2099-01-01T00:00' } } : x)) }))
    await page.route(/\/api\/feedback\/review$/, (route) => route.fulfill({ status: 409, json: { error: '그 사이 새 판이 생겨 보내지 않았습니다' } }))
    await box.locator('[data-ui="이대로 진행"]').click()
    await box.getByText('새 판 보기').waitFor()
    assert.equal(await box.locator('[data-ui="이대로 진행"]').isDisabled(), true, 'Go ahead stayed enabled on an old version')
    await page.screenshot({ path: `${out}/feedback-auto-new-version.png` })
  })
  // 피드백 카드 (12/1 「올리기 전에 그 대화에서 카드로 묻기」): 「수정하기」로 고치던 글은 다른 화면에 다녀와도 남고, 남아 있는 동안 저절로 하는 새로 고침을 미루며,
  // 「올리기」는 고친 유형 · 위치 · 본문 그대로 보낸다. 카드를 여는 것만으로는 피드백에 아무것도 생기지 않는다
  await caseOf('feedback-card-edit-draft-survives-leaving', async (page) => {
    const count = async () => (await (await api.get('/api/feedback/all')).json()).entries.length
    const before = await count()
    const central = (await (await api.post('/api/agent-central/messages', { data: { text: '피드백 카드 사례' } })).json()).chat.id
    await eventually(async () => (await (await api.get(`/api/agent-chats/${central}`)).json()).chat.state === 'idle', 'The sandbox central conversation did not finish')
    const card = (await (await api.post('/api/agent-central/feedback/add', { data: { kind: '수정', target: '설정 › 에이전트 › 계정', text: '처음 글' } })).json()).card
    assert(card, 'The central feedback tool did not open a card')
    try {
      assert.equal(await count(), before, 'Opening the card wrote a feedback item before the user answered')
      const app = await appStatus(page)
      const first = page.waitForResponse((r) => r.url().includes('/api/app/status'))
      await page.goto(new URL(`#/agent/${central}`, base).href)
      await first
      await page.locator('[data-ui="피드백 수정하기 버튼"]').click()
      const text = page.locator('[data-ui="피드백 카드 본문"]')
      await text.fill('고친 글')
      await page.locator('[data-ui="피드백 카드"]').getByRole('radio', { name: '질문', exact: true }).click()
      // 다른 화면에 가 있는 동안: 서버가 새 버전으로 다시 켜져도 이 창은 고치던 글 때문에 저절로 새로 고치지 않는다
      await page.goto(new URL('#/settings/update', base).href)
      await page.locator('[data-ui="앱 업데이트"]').waitFor()
      await app.hide()
      await app.restart('eeeeeee5')
      await eventually(async () => !(await app.same()) || await page.locator('[data-ui="새 버전 버튼"]').count() > 0, 'The restarted status was not read')
      await delay(300)
      assert.equal(await app.same(), true, 'The window reloaded itself over an edited feedback card')
      await page.goto(new URL(`#/agent/${central}`, base).href)
      assert.equal(await text.inputValue(), '고친 글', 'The edited feedback card text was lost after visiting another screen')
      assert.equal(await page.locator('[data-ui="피드백 카드"]').getByRole('radio', { name: '질문', exact: true }).getAttribute('aria-checked'), 'true', 'The edited kind was lost after visiting another screen')
      const sent = await catchWrites(page)
      await page.locator('[data-ui="고친 피드백 올리기"]').click()
      await eventually(() => sent.some((w) => w.path.endsWith('/feedback-card')), 'Filing the edited card did not call the card route')
      assert.deepEqual(sent.find((w) => w.path.endsWith('/feedback-card')).body, { card, answer: 'file', edit: { kind: '질문', target: '설정 › 에이전트 › 계정', text: '고친 글' } })
      // 보내기가 실패했다: 고치던 글과 카드는 그대로 남는다
      await delay(200)
      assert.equal(await text.inputValue(), '고친 글', 'The edited text was lost when filing failed')
      assert.equal(await count(), before, 'A feedback item appeared although the user\'s press never reached the server')
      // 다른 창에서 그 카드에 답했다(올리지 않기): 이 창의 카드는 접히고, 남은 초안이 저절로 하는 새로 고침을 더는 붙들지 않는다
      await api.post(`/api/agent-chats/${central}/feedback-card`, { data: { card, answer: 'drop' } })
      await eventually(async () => await text.count() === 0, 'The card answered in another window stayed open here')
      await app.hide()
      await app.swap('fffffff6')
      await eventually(async () => !(await app.same()), 'A draft of an already answered card still held the reload')
    } finally {
      // 뒤 검사(알림 배너)가 답할 카드를 보지 않게 닫아 둔다 (올리지 않기)
      await api.post(`/api/agent-chats/${central}/feedback-card`, { data: { card, answer: 'drop' } })
    }
  })
  // 작업 현황에서 하위 대화의 허락에 바로 답하기 (12/1): 줄 아래 카드의 답은 그 대화의 카드와 같은 길(그 대화의 /answer, 그 물음 id)로 가고,
  // 카드가 그려지며 초점을 가져가지 않아 누르지 않은 키(Enter · 1)로는 답이 가지 않는다.
  // 예제 대화(허락 카드에서 멈춘 것)를 중앙의 하위 대화인 것처럼 작업 현황에 올린다: 작업 현황(/board)과 대화 응답만 바꾸고, view를 고친 뒤 서버 알림을 흉내 내 다시 받게 한다
  /** 가로챈 요청의 서버 응답과 몸. 페이지가 닫혀 응답이 버려졌으면 null */
  async function fetched(route) {
    try { const res = await route.fetch(); return { res, body: await res.json() } } catch { return null }
  }
  async function boardPage(page) {
    const central = (await (await api.post('/api/agent-central/messages', { data: { text: '작업 현황 사례' } })).json()).chat.id
    await eventually(async () => (await (await api.get(`/api/agent-chats/${central}`)).json()).chat.state === 'idle', 'The sandbox central conversation did not finish')
    const made = /** @type {string[]} */ ([])
    const kidOf = async () => {
      const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '켐페 확인 계산을 차수 7까지 돌려 줘', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
      made.push(id)
      let ask = ''
      await eventually(async () => { ask = (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.items.find((x) => x.kind === 'ask' && !x.answer)?.id ?? ''; return !!ask }, 'The sandbox conversation did not ask')
      return { id, ask }
    }
    /** kids = 작업 현황에 올릴 하위 대화, rename = 그 대화의 물음 id를 바꿔 보이기, summary = 물은 명령 바꿔 보이기, own = 중앙 자신의 답할 카드 */
    const view = { kids: /** @type {{ id: string, ask: string, title: string, run?: boolean }[]} */ ([]), rename: /** @type {Record<string, string>} */ ({}), summary: /** @type {Record<string, string>} */ ({}), own: /** @type {object | null} */ (null) }
    const askOf = (k) => view.rename[k.id] ?? k.ask
    await page.addInitScript(() => {
      const Native = window.WebSocket
      window.WebSocket = class extends Native {
        constructor(...args) { super(.../** @type {[string]} */ (args)); /** @type {any} */ (window).__events = this }
      }
    })
    await page.route(`${base.origin}/api/agent-chats/${central}/board`, async (route) => {
      // 사례가 끝나 페이지를 닫는 사이에 온 요청은 응답이 이미 버려져 읽을 수 없다: 그 요청은 그냥 둔다 (12/1, 앞 사례들과 이어서 돌 때 멈췄다)
      const got = await fetched(route)
      if (!got) return
      const { res, body } = got
      const kids = view.kids.map((k) => ({ id: k.id, rid, title: k.title, ...(k.run ? { state: 'running', turn: false } : { state: 'waiting', wait: 'ask', ask: { id: askOf(k), critical: '외부로 내보내기' }, turn: true }), archived: false, updated: new Date().toISOString() }))
      return route.fulfill({ response: res, json: { ...body, kids: [...body.kids, ...kids] } })
    })
    await page.route(new RegExp(`/api/agent-chats/[^/]+$`), async (route) => {
      const id = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '')
      const k = view.kids.find((x) => x.id === id)
      if (route.request().method() !== 'GET' || (!k && !(id === central && view.own))) return route.fallback()
      const got = await fetched(route)
      if (!got) return
      const { res, body } = got
      const items = k
        ? body.chat.items.map((x) => (x.kind === 'ask' && x.id === k.ask ? { ...x, id: askOf(k), ...(view.summary[k.id] && { summary: view.summary[k.id] }) } : x))
        : [...body.chat.items, view.own]
      return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, ...(!k && { state: 'waiting', wait: 'ask' }), items } } })
    })
    /** 서버의 대화 알림: 화면이 작업 현황과 그 대화를 다시 받는다 */
    const notify = (id) => page.evaluate(([r, i]) => /** @type {any} */ (window).__events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'agent-chat', research: r, id: i }) })), [rid, id])
    const toBody = () => page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
    const active = () => page.evaluate(() => (document.activeElement === document.body ? 'body' : document.activeElement?.closest('[data-ui="작업 현황 허락 답하기"]') ? 'board-card' : document.activeElement?.tagName ?? ''))
    /** 허락 카드에서 멈춘 예제 대화를 멈춰 둔다: 기다리는 대화가 쌓이면 뒤 사례의 대화가 줄을 서서 묻지 못한다 */
    const cleanup = async () => { for (const id of made) await api.post(`/api/agent-chats/${id}/stop`, { data: {} }) }
    return { central, kidOf, view, notify, toBody, active, cleanup }
  }
  await caseOf('central-board-answers-kid-permission', async (page) => {
    const b = await boardPage(page)
    try {
    const [k1, k2] = [{ ...(await b.kidOf()), title: '켐페 확인 계산' }, { ...(await b.kidOf()), title: '둘째 확인 계산' }]
    const sent = await catchWrites(page)
    const answers = () => sent.filter((w) => w.path.endsWith('/answer'))
    await page.goto(new URL(`#/agent/${b.central}`, base).href)
    // 오른쪽 사이드바는 어느 화면에서나 닫힌 채 시작한다 (12/27): 레일의 단추로 작업 현황을 연다
    await page.locator('[data-ui="작업 현황 칸 버튼"]').click()
    await page.locator('[data-ui="작업 현황"]').first().waitFor()
    const cards = page.locator('[data-ui="작업 현황 허락 답하기"]')
    const keys = async (...ks) => { for (const k of ks) await page.keyboard.press(k); await delay(200) }
    // 1) 초점이 어디에도 없을 때(body) 카드가 뜬다: 허락 카드는 이때 첫 답에 초점을 주려 한다. 그 초점을 거두는 길을 시험한다
    await b.toBody()
    assert.equal(await b.active(), 'body', 'The test did not start with the focus on body')
    b.view.kids = [k1]
    await b.notify(b.central)
    await eventually(async () => await cards.count() === 1, 'The board did not show the permission card')
    await delay(200)
    assert.equal(await b.active(), 'body', 'The board card took the keyboard focus when it appeared')
    await keys('Enter', '1')
    assert.equal(answers().length, 0, 'A key the user did not aim at the card answered the permission')
    // 2) 입력란에 치는 중에 둘째 줄의 카드가 늦게 뜬다: Enter는 답이 되지 않고 글자는 입력란에 남는다
    const box = page.locator('[data-ui="에이전트 입력란"] textarea').first()
    await box.click()
    await page.keyboard.type('적는 중')
    b.view.kids = [k1, k2]
    await b.notify(b.central)
    await eventually(async () => await cards.count() === 2, 'The second row did not show its card')
    await delay(200)
    await keys('Enter')
    assert.equal(answers().length, 0, 'Enter typed in the input answered a permission that appeared meanwhile')
    assert.match(await box.inputValue(), /^적는 중/, 'The text typed in the input was lost when a card appeared')
    await box.fill('')
    // 3) 허락 줄 둘: 초점이 body여도 키로는 어느 쪽에도 답이 가지 않고, 누른 카드의 답은 그 대화 · 그 물음으로만 간다
    await b.toBody()
    await keys('Enter', '1', '2')
    assert.equal(answers().length, 0, 'A key answered one of two permission cards nobody clicked')
    await cards.nth(await cards.nth(0).evaluate((el, title) => !!el.closest('[data-ui="작업 설명 줄"]')?.textContent?.includes(title), k2.title) ? 0 : 1).locator('[data-ui="허락 버튼"]').click()
    await eventually(() => answers().length === 1, 'Allowing on the second row did not send an answer')
    assert.deepEqual(answers()[0], { path: `/api/agent-chats/${k2.id}/answer`, body: { ask: k2.ask, answer: 'allow' } })
    // 4) 같은 줄에서 물음이 다른 것으로 바뀌어 카드가 다시 그려진다: 다시 그려질 때도 초점을 가져가지 않고, 답은 새 물음 id로 간다
    b.view.kids = [k1]
    b.view.rename[k1.id] = 'renamed-ask'
    await b.toBody()
    await b.notify(k1.id)
    await b.notify(b.central)
    await eventually(async () => await cards.count() === 1, 'The board did not settle on the re-asked card')
    await delay(400)
    assert.equal(await b.active(), 'body', 'The re-drawn board card took the keyboard focus')
    await keys('Enter', '1')
    assert.equal(answers().length, 1, 'A key answered the re-asked permission')
    await cards.locator('[data-ui="다르게 말하기"]').click()
    await cards.locator('[data-ui="코멘트 입력란"] textarea').fill('푸시는 내일')
    await cards.locator('[data-ui="다르게 말하기 보내기"]').click()
    await eventually(() => answers().length === 2, 'Declining on the board did not send an answer')
    assert.deepEqual(answers()[1], { path: `/api/agent-chats/${k1.id}/answer`, body: { ask: 'renamed-ask', answer: 'deny', note: '푸시는 내일' } })
    // 5) 중앙 자신의 답할 카드와 함께: 입력란 위 카드는 제 초점을 갖지만(그 대화의 카드), 줄 아래 카드는 갖지 않는다. 키로 가는 답은 하위 대화로 가지 않는다
    b.view.own = { kind: 'ask', at: new Date().toISOString(), id: 'central-own', tool: 'Bash', summary: 'ls', does: 'run' }
    await b.toBody()
    await b.notify(b.central)
    await page.locator('[data-ui="답할 카드"]').waitFor()
    await delay(300)
    assert.notEqual(await b.active(), 'board-card', 'The board card holds the focus next to Central\'s own card')
    const before = answers().length
    await keys('1')
    for (const w of answers().slice(before)) assert.deepEqual([w.path, w.body.ask], [`/api/agent-chats/${b.central}/answer`, 'central-own'], 'A key meant for Central\'s own card answered a sub-conversation')
    // 줄을 펼치면 「대화 열기 ›」로 그 대화에 간다 (2027-01-01: 「내 차례」 절을 작업 목록에 합침)
    const row1 = page.locator('[data-ui="작업 설명 줄"]').filter({ hasText: k1.title })
    await row1.locator('[data-ui="작업 설명 줄 펼치기"]').click()
    await row1.locator('[data-ui="작업 현황 대화 열기"]').click()
    await eventually(() => page.url().includes(`#/agent/${encodeURIComponent(k1.id)}`) || page.url().includes(`#/agent/${k1.id}`), 'The opened row did not lead to the conversation')
    // 진행 중인 줄을 펼쳐 누르는 물어보기는 그 대화를 열고 입력란에 그 작업을 붙인다 (12/23, 명세 127. 12/26부터 펼친 줄에)
    b.view.kids = [{ ...k1, run: true }]
    await page.goBack()
    await b.notify(k1.id)
    await page.locator('[data-ui="작업 설명 줄 펼치기"]').filter({ hasText: k1.title }).click()
    await page.locator('[data-ui="작업 현황 물어보기"]').first().click()
    await eventually(() => page.url().includes(k1.id), 'Ask did not open the conversation')
    await page.getByText(`작업 · ${k1.title}`).first().waitFor()
    } finally { await b.cleanup() }
  })
  // 작업 현황이 팝오버로 뜰 때(좁은 폭 · 칸을 닫음): 「아니요」 할 말을 적는 중에는 바깥을 눌러도 닫히지 않아 적던 글이 남고, 긴 명령은 카드 안에서 줄을 바꾼다
  await caseOf('central-board-popover-keeps-decline-note', async (page) => {
    await page.setViewportSize({ width: 800, height: 760 })
    const b = await boardPage(page)
    try {
    const k1 = { ...(await b.kidOf()), title: '켐페 확인 계산' }
    b.view.kids = [k1]
    b.view.summary[k1.id] = 'git push --set-upstream origin claude/kempe-note-section-2-recoloring-argument-with-a-long-branch-name && gh pr create --fill --draft'
    await catchWrites(page)
    await page.goto(new URL(`#/agent/${b.central}`, base).href)
    await page.locator('[data-ui="작업 현황 버튼"]').filter({ visible: true }).first().click()
    const pop = page.locator('[data-ui="작업 현황 팝오버"]')
    const card = pop.locator('[data-ui="작업 현황 허락 답하기"]')
    await card.waitFor()
    assert.equal(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true, 'The long command overflows the card in the popover')
    assert.equal(await pop.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true, 'The card overflows the popover sideways')
    // 팝오버 바깥 누르기 (다른 단추를 건드리지 않게 문서에 바로 보낸다)
    const outside = () => page.evaluate(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })) })
    await card.locator('[data-ui="다르게 말하기"]').click()
    const note = card.locator('[data-ui="코멘트 입력란"] textarea')
    await note.fill('푸시는 내일 아침에')
    await page.screenshot({ path: `${out}/central-board-popover.png` })
    await outside()
    await delay(200)
    assert.equal(await pop.count(), 1, 'Clicking outside closed the popover over a typed decline note')
    assert.equal(await note.inputValue(), '푸시는 내일 아침에', 'The decline note was lost when clicking outside')
    // 적던 글을 비우면 전처럼 바깥을 눌러 닫는다
    await note.fill('')
    await outside()
    await eventually(async () => await pop.count() === 0, 'The popover no longer closes on an outside click')
    } finally { await b.cleanup() }
  })
  await caseOf('ask-say-box-sends-after-korean-composition', async (page) => {
    const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '켐페 확인 계산을 차수 7까지 돌려 줘', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
    await eventually(async () => (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.items.some((x) => x.kind === 'ask' && !x.answer), 'The sandbox conversation did not ask')
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/agent/${encodeURIComponent(id)}`)
    await page.locator('[data-ui="다르게 말하기"]').click()
    await page.locator('[data-ui="코멘트 입력란"] textarea').click()
    await page.keyboard.type('다르게 ')
    await sendKeyWhileComposing(page, '해')
    await eventually(() => sent.some((w) => w.path.endsWith('/answer')), '⌘↵ right after Korean composition did not send the answer')
    assert.equal(sent.find((w) => w.path.endsWith('/answer')).body.note, '다르게 해')
  })
  await caseOf('work-composer-saves-after-korean-composition', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.click()
    await page.keyboard.type('기록 ')
    await sendKeyWhileComposing(page, '글')
    await eventually(() => sent.length > 0, '⌘↵ right after Korean composition did not save the record')
    assert.equal(sent[0].body.text, '기록 글')
  })
  // 글머리 목록 쓰기는 모든 여러 줄 입력란에 같다 (12/1 「다른 것도 다 통일하자」): 기록 적기 칸에서 「- 」는 「• 」로 보이고, Enter는 다음 •,
  // 들여쓴 빈 •에서 Enter는 내어쓰기, 빈 •에서 Enter는 목록 끝이고, 저장하는 글은 마크다운 「- 」
  await caseOf('record-composer-bullets-save-as-markdown', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.click()
    await page.keyboard.type('- 하나')
    assert.equal(await box.inputValue(), '• 하나', 'A leading "- " did not show as a bullet in the record input')
    await page.keyboard.press('Enter')
    await page.keyboard.type('둘')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('끝')
    assert.equal(await box.inputValue(), '• 하나\n  • 둘\n끝', 'The record input did not continue and end the list')
    assert.equal(sent.length, 0, 'Enter in a list line saved the record')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await eventually(() => sent.length > 0, '⌘↵ did not save the list record')
    assert.equal(sent[0].body.text, '- 하나\n  - 둘\n끝', 'The saved record was not a Markdown list')
  })
  // 피드백 답 입력란도 같다 (12/1 피드백 「- 가 바뀌지 않고 아랫줄에 반복」): 접었다 다시 편 입력란(되살린 초안)도 「- 」가 아니라 「• 」로 보이고
  // Enter가 다음 •를 잇는다. 보내는 글은 마크다운 「- 」
  await caseOf('feedback-reply-bullets-survive-reopen', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/feedback`)
    const row = page.getByText('할 일 목록의 글자가 너무 작다.').first()
    await row.click()
    await page.locator('[data-ui="의견 남기기"]').click()
    const box = page.locator('[data-ui="코멘트 입력란"] textarea').first()
    await box.click()
    await page.keyboard.type('- 하나')
    assert.equal(await box.inputValue(), '• 하나', 'A leading "- " did not show as a bullet in the feedback reply')
    await page.keyboard.press('Enter')
    assert.equal(await box.inputValue(), '• 하나\n• ', 'Enter did not continue the bullet list in the feedback reply')
    // 접었다 다시 펴면 적던 답이 되살아난다: 그 글도 • 로 보이고, Enter가 - 가 아니라 • 를 잇는다
    await row.click()
    await box.waitFor({ state: 'detached' })
    await row.click()
    const opinion = page.locator('[data-ui="의견 남기기"]')
    if (await opinion.count()) await opinion.click()
    await box.waitFor()
    assert.equal(await box.inputValue(), '• 하나\n• ', 'The restored feedback reply showed "- " instead of bullets')
    await box.evaluate((el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await page.keyboard.type('둘')
    await page.keyboard.press('Enter')
    await page.keyboard.type('셋')
    assert.equal(await box.inputValue(), '• 하나\n• 둘\n• 셋', 'The restored feedback reply did not continue with bullets')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await eventually(() => sent.length > 0, '⌘↵ did not send the feedback reply')
    assert.equal(sent[0].body.note, '- 하나\n- 둘\n- 셋', 'The sent feedback reply was not a Markdown list')
  })
  // 붙여 넣은 「- 」 목록도 「• 」로 보이고 저장은 「- 」다 (12/26). 붙인 뒤 커서는 끝에 있고, ⌘Z로 되돌린다
  await caseOf('pasted-list-shows-bullets', async (page) => {
    const sent = await catchWrites(page)
    const paste = (/** @type {import('playwright-core').Locator} */ box, /** @type {string} */ text) => box.evaluate((el, value) => {
      const data = new DataTransfer()
      data.setData('text/plain', value)
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    }, text)
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.click()
    await paste(box, '- 하나\n  - 둘')
    assert.equal(await box.inputValue(), '• 하나\n  • 둘', 'A pasted "- " list did not show as bullets in the record input')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
    assert.equal(await box.inputValue(), '', 'Undo did not take the pasted list back')
    await paste(box, '- 하나\n  - 둘')
    await page.keyboard.press('Enter')
    await page.keyboard.type('셋')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
    await eventually(() => sent.length > 0, '⌘↵ did not save the pasted list')
    assert.equal(sent[0].body.text, '- 하나\n  - 둘\n  - 셋', 'The pasted list was not saved as Markdown')
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}`)
    const chat = page.locator('[data-ui="에이전트 입력란"] textarea').first()
    if (!await chat.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
    await chat.click()
    await paste(chat, '- 하나\n- 둘')
    assert.equal(await chat.inputValue(), '• 하나\n• 둘', 'A pasted "- " list did not show as bullets in the conversation input')
  })
  // 주제 설명은 여섯 줄까지 보이고 「더 보기」로 모두 편다 (12/26). 짧은 설명에는 단추가 없고, 다른 주제에 다녀오면 다시 접힌다
  await caseOf('topic-description-folds-at-six-lines', async (page) => {
    const open = (/** @type {string} */ topic) => page.evaluate((hash) => { location.hash = hash }, `#/r/${encodeURIComponent(rid)}/t/${topic}`)
    const desc = page.locator('[data-ui="주제 설명"]')
    const more = page.locator('[data-ui="설명 더 보기"]')
    const size = () => desc.locator('.clamp').evaluate((el) => {
      const body = el.querySelector('p, li') ?? el
      return { shown: el.clientHeight, full: el.scrollHeight, line: parseFloat(getComputedStyle(body).lineHeight) }
    })
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/t/coloring`)
    await more.waitFor()
    const folded = await size()
    assert.ok(folded.full > folded.shown + 1, 'The long topic description was not folded')
    assert.equal(Math.round(folded.shown / folded.line), 6, `The folded topic description does not show six lines: ${JSON.stringify(folded)}`)
    await more.click()
    await eventually(async () => { const now = await size(); return now.shown >= folded.full - 1 && now.full <= now.shown + 1 }, '「더 보기」 did not show the whole topic description')
    assert.match(await more.innerText(), /접기/, 'The opened topic description has no fold button')
    await open('kempe')
    await desc.getByText('색 바꾸기와 Kempe 사슬').waitFor()
    assert.equal(await more.count(), 0, 'A short topic description has a 「더 보기」 button')
    await open('coloring')
    await eventually(async () => (await more.count()) === 1 && (await size()).shown === folded.shown, 'The topic description stayed open after visiting another topic')
  })
  // 표에서 펼친 피드백이 주소에 남는다 (12/26): 링크로 연 항목의 주소에 머물러, 에이전트에게 가는 「지금 화면」이 다른 항목을 가리켰다
  await caseOf('feedback-address-follows-open-row', async (page) => {
    await page.goto(`${base.href}#/feedback`)
    const rows = page.locator('[data-ui="피드백 줄"]')
    await rows.nth(1).waitFor()
    const keys = await rows.evaluateAll((els) => els.slice(0, 2).map((el) => el.getAttribute('data-fb-key')))
    const at = () => page.evaluate(() => decodeURIComponent(location.hash))
    const row = (/** @type {number} */ i) => page.locator(`[data-ui="피드백 줄"][data-fb-key=${JSON.stringify(keys[i])}]`)
    const opened = (/** @type {number} */ i) => eventually(async () => (await row(i).locator('[aria-expanded="true"]').count()) === 1, `Row ${i} is not open`)
    const link = (/** @type {number} */ i) => page.evaluate((key) => { location.hash = `#/feedback/${encodeURIComponent(key ?? '')}` }, keys[i])
    await link(0)
    await opened(0)
    const visits = await page.evaluate(() => history.length)
    await row(1).click()
    await opened(1)
    assert.equal(await at(), `#/feedback/${keys[1]}`, 'The address stayed on the item opened before')
    assert.equal(await page.evaluate(() => history.length), visits, 'Opening a row added a visit')
    // 앞에 링크로 연 항목의 링크를 다시 눌러도 그 항목이 열린다
    await link(0)
    await opened(0)
    await row(0).click()
    assert.equal(await at(), '#/feedback', 'Folding the row left its address')
    await row(1).click()
    await opened(1)
    await page.evaluate(() => { location.hash = '#/feedback' })
    await eventually(async () => (await page.locator('[data-ui="피드백 줄"] [aria-expanded="true"]').count()) === 0, 'Going to the list kept the item open')
  })
  // 피드백 보고서 고치기 (12/2 PR1b): 고치던 글은 항목을 접었다 펴도 남고, 한글 조합 중 ⌘↵는 조합이 끝난 뒤 한 번만 저장한다.
  // 저장은 고친 칸만 보고서 고치기 길(/api/feedback/report-edit)로, 고치기 시작할 때 본 판(base)과 함께
  await caseOf('feedback-report-edit-survives-fold-and-saves-after-composition', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/feedback`)
    const row = page.locator('tr[data-ui="피드백 줄"][data-ui-item^="2026-10-04 16:00"]')
    await row.click()
    await page.locator('[data-ui="보고서 수정"]').click()
    const line = page.getByRole('textbox', { name: '완료 조건 3', exact: true })
    await line.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' 더')
    await row.click()
    await line.waitFor({ state: 'detached' })
    await row.click()
    await line.waitFor()
    assert.match(await line.inputValue(), / 더$/, 'The report edit was lost after folding and reopening the item')
    // 한 줄 칸의 Enter는 줄을 바꾸지 않고 다음 조건을 더한다
    await line.evaluate((el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await page.keyboard.press('Enter')
    assert.equal(await page.getByRole('textbox', { name: '완료 조건 4', exact: true }).inputValue(), '', 'Enter in a done-when line did not add an empty condition after it')
    assert.equal(await line.inputValue().then((v) => v.includes('\n')), false, 'Enter put a line break into a one-line done-when field')
    await page.locator('[data-ui="조건 제거"]').nth(3).click()
    await line.evaluate((el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await sendKeyWhileComposing(page, '끝')
    await eventually(() => sent.length > 0, '⌘↵ right after Korean composition did not save the report edit')
    await delay(200)
    assert.equal(sent.length, 1, 'The report edit was saved more than once')
    assert.equal(sent[0].path, '/api/feedback/report-edit', 'The report edit did not go to the report edit route')
    assert.equal(sent[0].body.base, '2026-10-04T16:20', 'The report edit did not carry the version it was made on')
    assert.deepEqual(sent[0].body.edit, { done_when: ['기록 칸을 한 번 열 때 서버가 기록 파일을 한 번만 읽는다.', '예제 큰 프로젝트에서 칸이 0.3초 안에 열린다.', '기록을 고치면 칸이 1초 안에 새 글을 보인다. 더끝'] }, 'The report edit did not send only the changed field with the composed text')
  })
  // 피드백 원문 고치기 (12/2 피드백 「편집할 때 itemize/enumerate 환경이 깨진다」): 번호 목록과 들여쓴 글머리 목록이 있는 원문을 연필로 열면
  // 입력란이 세 줄 상자에 갇혀 목록이 보이지 않았다. 입력란은 글 전체를 보이고(높이가 글에 맞음), 들여쓰기 · 줄바꿈은 그대로이며,
  // 고치지 않고 저장하면 원문 그대로, 끝에 덧붙이면 그만큼만 바뀐 마크다운을 보낸다
  await caseOf('feedback-original-edit-keeps-nested-lists', async (page) => {
    const text = '이름 규칙을 두자.\n\n(맞춘 안)\n1. 제목 규칙 — 지금은 첫 메시지 첫 줄을 60자로 잘라 제목으로 쓴다.\n   - 명사구, 20자 안팎. 물음표 같은 말끝 없음.\n   - 첫 답을 마칠 때 한 번 짓는다.\n2. 대화 줄 앞에 대상 표지.\n   - 프로젝트는 레일과 같은 표지.\n2는 시안을 먼저 보이고 기다린다'
    await page.route(`${base.origin}/api/feedback/all`, async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      await route.fulfill({ response: res, json: { ...body, entries: body.entries.map((e) => (e.date === '2026-10-04' && e.time === '13:05' ? { ...e, text } : e)) } })
    })
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/feedback`)
    await page.locator('[data-ui="피드백 차례"]').click()
    await page.getByRole('menuitemradio', { name: /^모두/ }).click()
    await page.locator('tr[data-ui="피드백 줄"][data-ui-item^="2026-10-04 13:05"]').click()
    await page.getByRole('button', { name: '수정: 2026-10-04 13:05 피드백', exact: true }).click()
    const box = page.locator('[data-ui="피드백 원문"] textarea.fbp-input')
    // 저장 단추는 툴팁(⌘↵)이 뜨면 이름이 길어진다
    const save = page.locator('[data-ui="피드백 원문"]').getByRole('button', { name: /^저장/ })
    assert.equal(await box.inputValue(), text.replace(/^(\s*)- /gm, '$1• '), 'The edit box did not show the original text with its numbered and indented lists')
    const fits = await box.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)
    assert(fits, 'The edit box hid part of the original (the lists were cut off in a small scrolling box)')
    await save.click()
    await eventually(() => sent.length > 0, 'Save did not send the original text')
    assert.equal(sent[0].body.text, text, 'Saving without a change did not keep the lists and their indentation as they were')
    await box.evaluate((el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await page.keyboard.type(' 끝')
    await save.click()
    await eventually(() => sent.length > 1, 'Save did not send the edited text')
    assert.equal(sent[1].body.text, `${text} 끝`, 'Saving an edit changed the lists of the original')
  })
  // 조합 중 ⌘↵를 그 자리에서 바로 보내던 입력란 (11/26): 보내고 입력란을 비운 뒤에 조합이 끝나, 마지막 글자가 빈 입력란에 다시 들어가거나 한 번 더 보내질 수 있었다.
  // 조합이 끝난 뒤 한 번만 보내고, 보낸 뒤 입력란이 비어 있어야 한다
  await caseOf('memo-box-is-empty-after-korean-composition-send', async (page) => {
    const posts = []
    await page.route(`${base.origin}/api/**`, (route) => {
      const r = route.request()
      if (['GET', 'HEAD', 'OPTIONS'].includes(r.method()) || byApp(r)) return route.fallback()
      posts.push({ path: new URL(r.url()).pathname, body: r.postDataJSON() })
      return route.continue()
    })
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.click()
    await page.keyboard.type('조합 뒤 ')
    await sendKeyWhileComposing(page, '끝')
    await eventually(() => posts.length > 0, '⌘↵ right after Korean composition did not save the memo')
    await eventually(async () => (await box.inputValue()) === '', 'The last syllable came back into the emptied memo box')
    await delay(300)
    assert.equal(await box.inputValue(), '', 'The last syllable came back into the emptied memo box')
    assert.deepEqual(posts.map((w) => w.body.text), ['조합 뒤 끝'], 'The memo was not sent exactly once with the whole text')
  })
  // 기록 카드의 답하기 (12/26): 카드를 펼치면 댓글 끝에 입력란이 있고, 적던 답이 있는 카드는 다른 화면을 보고 와도 펼쳐진 채로 그 글이 남는다
  await caseOf('record-reply-draft-reopens-its-box', async (page) => {
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const list = page.locator('[data-ui="기록 화면"]')
    const open = list.locator('[data-ui="기록 펼치기"]').first()
    await open.waitFor()
    assert.equal(await list.locator('[data-ui="이어 쓰기"]').count(), 0, 'A reply box was open before a card was opened')
    await open.click()
    const box = list.locator('[data-ui="이어 쓰기"] textarea')
    await box.fill('적다 만 답')
    await page.goto(`${base.href}#/settings/update`)
    await page.locator('[data-ui="기록 화면"]').waitFor({ state: 'detached' })
    await page.goBack()
    await eventually(async () => (await box.count()) === 1 && (await box.inputValue()) === '적다 만 답', 'The typed reply was not kept open after visiting another screen')
  })
  // 답이 칸보다 길어도 댓글 입력란이 보인다 (12/28 피드백: 입력란이 답 끝에 있어 화면 밖으로 밀렸다). 「ㄴ」의 가로선은 말풍선에 닿는다
  await caseOf('record-reply-stays-in-view-under-long-answer', async (page) => {
    const id = 'c-20261014-1010'
    await page.route(`${base.origin}/api/researches/${encodeURIComponent(rid)}/comments/project`, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const res = await route.fetch(), body = await res.json()
      body.comments.find((c) => c.id === id).answers = [{ by: 'claude', at: '2026-10-14 10:40', body: Array.from({ length: 60 }, (_, i) => `- 긴 답의 ${i + 1}번째 줄`).join('\n') }]
      return route.fulfill({ response: res, json: body })
    })
    await page.route(`${base.origin}/api/researches/${encodeURIComponent(rid)}/records`, async (route) => {
      const res = await route.fetch(), body = await res.json()
      for (const f of body.files) for (const c of f.comments) if (c.id === id) c.answers = [{ by: 'claude', at: '2026-10-14 10:40', body: Array.from({ length: 60 }, (_, i) => `- 긴 답의 ${i + 1}번째 줄`).join('\n') }]
      return route.fulfill({ response: res, json: body })
    })
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}`)
    const list = page.locator('[data-ui="적기 목록"]')
    if (!await list.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="records"]').click()
    await list.locator(`[data-ui="작은 기록 카드"][data-ui-item="${id}"] [data-ui="기록 펼치기"]`).click()
    const reply = list.locator('[data-ui="이어 쓰기"]')
    await reply.waitFor()
    await list.evaluate((el) => { el.scrollTop = 0 })
    const at = await list.evaluate((el) => {
      const box = (/** @type {string} */ s) => { const e = el.querySelector(s); if (!e) throw new Error(`No ${s}`); return e.getBoundingClientRect() }
      const say = el.querySelector('.kcard-thread-say'), l = getComputedStyle(say ?? el, '::before'), seen = el.getBoundingClientRect()
      return { answer: box('.kcard-thread-say').bottom, top: box('[data-ui="이어 쓰기"]').top, bottom: box('[data-ui="이어 쓰기"]').bottom, listTop: seen.top, listBottom: seen.bottom, gap: -(parseFloat(l.left) + parseFloat(l.width)) }
    })
    assert(at.answer > at.listBottom, `The answer is not longer than the list, so this case checks nothing: ${JSON.stringify(at)}`)
    assert(at.top >= at.listTop && at.bottom <= at.listBottom, `The reply box is out of view under a long answer: ${JSON.stringify(at)}`)
    assert(Math.abs(at.gap) <= 0.5, `The thread line does not reach the bubble: ${JSON.stringify(at)}`)
    await page.screenshot({ path: `${out}/record-reply-stays-in-view.png` })
  })
  // 보낸 댓글이 기록에 남고 화면에 보인다 (12/28): 차례가 바뀌어 카드가 아래로 옮겨 가면 방금 쓴 댓글이 화면 밖에 남았다. 이 사례만 예제에 질문 하나를 만들고 지운다
  await caseOf('record-reply-shows-the-sent-comment', async (page) => {
    const comments = `/api/researches/${encodeURIComponent(rid)}/comments/project`
    const id = (await (await api.post(comments, { data: { kind: '질문', title: '예제', text: '긴 답을 받을 질문' } })).json()).entry.id
    const saved = async () => (await (await api.get(comments)).json()).comments.find((c) => c.id === id)
    try {
      await api.post(`${comments}/${id}/answers`, { data: { by: 'claude', body: Array.from({ length: 60 }, (_, i) => `- 긴 답의 ${i + 1}번째 줄`).join('\n') } })
      await page.route(`${base.origin}${comments}/${id}/reply`, (route) => route.continue())
      await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}`)
      const list = page.locator('[data-ui="적기 목록"]')
      if (!await list.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="records"]').click()
      await list.locator(`[data-ui="작은 기록 카드"][data-ui-item="${id}"] [data-ui="기록 펼치기"]`).click()
      const reply = list.locator('[data-ui="이어 쓰기"] textarea')
      await reply.fill('이어서 묻는 댓글')
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
      await eventually(async () => (await saved()).answers.some((a) => a.by === '사용자' && a.body === '이어서 묻는 댓글'), 'The comment was not saved under the question')
      const mine = list.locator('[data-ui="사용자 글"]').filter({ hasText: '이어서 묻는 댓글' })
      const seen = async () => {
        const m = await mine.boundingBox(), l = await list.boundingBox(), r = await list.locator('[data-ui="이어 쓰기"]').boundingBox().catch(() => null)
        return !!m && !!l && m.y >= l.y && m.y + m.height <= (r ? r.y : l.y + l.height)
      }
      await mine.waitFor()
      await eventually(seen, 'The comment that was just sent is out of view')
      await page.screenshot({ path: `${out}/record-reply-shows-the-sent-comment.png` })
    } finally {
      const { hash } = await (await api.get(comments)).json()
      const gone = await api.delete(`${comments}/${id}?baseHash=${encodeURIComponent(hash)}&answers=true`)
      assert(gone.ok(), 'The question of this case was not removed')
    }
  })
  // 홈 달력 아래 메모 (12/1): 입력란은 「메모 적기」를 눌러야 열리고, 적던 메모는 다른 화면을 보고 와도 열린 채로 남으며
  // 그동안 서버가 새 버전으로 다시 켜져도 창이 저절로 새로 고치지 않는다. 저장이 실패하면 글이 그대로 남는다
  await caseOf('home-memo-draft-survives-leaving', async (page) => {
    const app = await appStatus(page)
    const first = page.waitForResponse((r) => r.url().includes('/api/app/status'))
    await page.goto(`${base.href}#/`)
    await first
    const memos = page.locator('[data-ui="달력 메모"]')
    await memos.waitFor()
    const box = memos.locator('textarea')
    assert.equal(await box.count(), 0, 'The memo box was open before 메모 적기 was pressed')
    await memos.locator('[data-ui="메모 적기"]').click()
    await box.fill('적다 만 메모')
    await page.goto(`${base.href}#/settings/update`)
    await page.locator('[data-ui="앱 업데이트"]').waitFor()
    await app.hide()
    await app.restart('fffffff6')
    await eventually(async () => !(await app.same()) || await page.locator('[data-ui="새 버전 버튼"]').count() > 0, 'The restarted status was not read')
    await delay(300)
    assert.equal(await app.same(), true, 'The window reloaded itself over an unsent home memo')
    await page.goto(`${base.href}#/`)
    await eventually(async () => (await box.count()) === 1 && (await box.inputValue()) === '적다 만 메모', 'The typed memo was not kept open after visiting another screen')
    const sent = await catchWrites(page)
    await memos.getByRole('button', { name: '저장', exact: true }).click()
    await eventually(() => sent.some((w) => w.path === '/api/memos'), 'Saving the memo did not call the memo route')
    assert.deepEqual(sent.find((w) => w.path === '/api/memos').body, { text: '적다 만 메모' })
    await delay(200)
    assert.equal(await box.inputValue(), '적다 만 메모', 'The memo text was lost when saving failed')
  })
  // 메모 페이지 (12/26): 홈의 메모를 누르면 그 메모가 열리고, 고치던 글은 다른 화면을 보고 와도 남으며, 저장이 실패해도 남는다
  await caseOf('memo-page-edit-survives-leaving', async (page) => {
    await page.goto(`${base.href}#/`)
    await page.locator('[data-ui="달력 메모"] [data-ui="메모 열기"]').first().click()
    const body = page.locator('[data-ui="메모 본문"]')
    await body.locator('[data-ui="메모 수정"]').click()
    assert.match(page.url(), /#\/memos\/m-/, 'Clicking a home memo did not open its page')
    const url = page.url()
    const box = body.locator('textarea')
    await box.fill('고치다 만 메모')
    await page.goto(`${base.href}#/settings/update`)
    await body.waitFor({ state: 'detached' })
    await page.goto(url)
    await eventually(async () => (await box.count()) === 1 && (await box.inputValue()) === '고치다 만 메모', 'The edited memo was not kept after visiting another screen')
    const sent = await catchWrites(page)
    await body.getByRole('button', { name: '저장', exact: true }).click()
    await eventually(() => sent.some((w) => w.path.startsWith('/api/memos/m-')), 'Saving the memo did not call the memo route')
    assert.equal(sent.find((w) => w.path.startsWith('/api/memos/m-')).body.text, '고치다 만 메모')
    await delay(200)
    assert.equal(await box.inputValue(), '고치다 만 메모', 'The memo text was lost when saving failed')
  })
  // 카드 고치기 창(주제 · 프로젝트)은 조합 중인 키를 모두 버려, 한글을 친 직후의 ⌘↵가 저장되지 않았다 (11/26)
  await caseOf('card-dialog-saves-after-korean-composition', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/t/coloring`)
    await page.locator('[data-ui="주제 고치기"]').click()
    const title = page.locator('[data-ui="주제 고치기 창"] input[type="text"], [data-ui="주제 고치기 창"] input:not([type])').first()
    await title.click()
    await page.keyboard.press('End')
    await sendKeyWhileComposing(page, '끝')
    await eventually(() => sent.length > 0, '⌘↵ right after Korean composition did not save the card dialog')
    assert.match(JSON.stringify(sent[0].body), /끝/, 'The saved card did not include the last syllable')
  })
  // 저절로 하는 새로 고침은 적던 글이 있으면 기다린다 (새 화면 · 다시 켜진 서버 둘 다). 글이 없어지면 새로 고친다
  await caseOf('screen-update-waits-for-typed-draft', async (page) => {
    const app = await appStatus(page)
    const first = page.waitForResponse((r) => r.url().includes('/api/app/status'))
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    await first
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.fill('아직 보내지 않은 글')
    await app.hide()
    await app.swap('bbbbbbb2')
    await eventually(async () => !(await app.same()) || await page.locator('[data-ui="새 버전 버튼"]').count() > 0, 'The new screen status was not read')
    await delay(300)
    assert.equal(await app.same(), true, 'The window reloaded itself over a typed draft')
    assert.equal(await box.inputValue(), '아직 보내지 않은 글')
    await box.fill('')
    await app.notify()
    await eventually(async () => !(await app.same()), 'The window did not reload once the draft was gone')
  })
  await caseOf('typed-draft-survives-a-reload', async (page) => {
    await page.goto(`${base.href}#/agent`)
    const box = page.locator('[data-ui="에이전트 입력란"] textarea')
    await box.fill('새로 고쳐도 남을 글')
    await page.reload()
    await eventually(async () => await box.inputValue() === '새로 고쳐도 남을 글', 'The typed text was gone after a reload')
    await box.fill('')
    await page.reload()
    await box.waitFor()
    assert.equal(await box.inputValue(), '', 'A cleared draft came back')
  })
  /** 같은 브라우저의 다른 창. 이 창에서 나가는 쓰기도 막는다 */
  const nextWindow = async (context) => {
    const p = await context.newPage()
    p.setDefaultTimeout(10000)
    await p.route(`${base.origin}/api/**`, (route) => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
      ? route.fallback() : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }))
    return p
  }
  // 앱이 갑자기 꺼지는 것: 렌더러를 죽여 창을 닫을 때의 저장(pagehide)이 돌지 않게 한다
  await caseOf('typed-draft-survives-a-crash-while-typing', async (page) => {
    await page.goto(`${base.href}#/agent`)
    const box = page.locator('[data-ui="에이전트 입력란"] textarea')
    await box.click()
    for (let i = 0; i < 30; i++) { await page.keyboard.insertText('가'); await delay(100) }
    const next = await nextWindow(page.context())
    const crashed = page.waitForEvent('crash')
    page.goto('chrome://crash').catch(() => undefined)
    await crashed
    await next.goto(`${base.href}#/agent`)
    const kept = (await next.locator('[data-ui="에이전트 입력란"] textarea').inputValue()).length
    assert.ok(kept >= 5, `Only ${kept} of 30 characters were left after a crash while typing`)
    await next.close()
  })
  await caseOf('two-windows-keep-both-drafts', async (page) => {
    const boxOf = (p) => p.locator('[data-ui="에이전트 입력란"] textarea')
    const context = page.context(), other = await nextWindow(context)
    for (const p of [page, other]) { await p.goto(`${base.href}#/agent`); await boxOf(p).waitFor() }
    await boxOf(page).fill('첫 창에서 쓴 글')
    await delay(500)
    await boxOf(other).fill('둘째 창에서 쓴 글')
    await delay(500)
    await page.close(); await other.close()
    const again = await nextWindow(context)
    await again.goto(`${base.href}#/agent`)
    await eventually(async () => await boxOf(again).inputValue() === '둘째 창에서 쓴 글', 'The later draft was not restored')
    await again.getByText('다른 창에서 쓴 글도 남아 있습니다').waitFor()
    await again.getByRole('button', { name: '그 글 복사' }).click()
    await again.getByText('복사했습니다').waitFor()
    await boxOf(again).fill('')
    await again.reload()
    await eventually(async () => await boxOf(again).inputValue() === '첫 창에서 쓴 글', 'The other window lost its draft')
    await again.close()
  })
  await caseOf('restart-reload-waits-for-kept-draft', async (page) => {
    const app = await appStatus(page)
    const first = page.waitForResponse((r) => r.url().includes('/api/app/status'))
    await page.goto(`${base.href}#/agent`)
    await first
    const box = page.locator('[data-ui="에이전트 입력란"] textarea')
    await box.fill('다른 화면에 가 있는 동안의 초안')
    // 입력란이 화면에서 내려가도 초안은 대화마다 남는다: 그 글도 지키는지
    await page.goto(`${base.href}#/settings/update`)
    await page.locator('[data-ui="앱 업데이트"]').waitFor()
    await app.hide()
    await app.restart('ccccccc3')
    await eventually(async () => !(await app.same()) || await page.locator('[data-ui="새 버전 버튼"]').count() > 0, 'The restarted status was not read')
    await delay(300)
    assert.equal(await app.same(), true, 'The window reloaded itself over a draft kept for another screen')
    await page.goto(`${base.href}#/agent`)
    assert.equal(await box.inputValue(), '다른 화면에 가 있는 동안의 초안')
  })
  await caseOf('update-click-keeps-unsent-text', async (page) => {
    const app = await appStatus(page)
    const first = page.waitForResponse((r) => r.url().includes('/api/app/status'))
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    await first
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.fill('업데이트를 누를 때 적혀 있던 글')
    await app.mark()
    await app.offer()
    const button = page.locator('[data-ui="새 버전 버튼"]')
    await button.click()
    // 다시 켜진 뒤 이 창은 스스로 읽지 않고, 버튼이 새로 고침으로 남는다
    await eventually(async () => !(await app.same()) || await button.getAttribute('aria-label').catch(() => null) === '새 화면 · 새로 고침', 'The update did not finish')
    assert.equal(await app.same(), true, 'The window reloaded itself over a typed draft after the update')
    assert.equal(await box.inputValue(), '업데이트를 누를 때 적혀 있던 글')
    await button.click()
    await eventually(async () => !(await app.same()), 'The reload button did not reload')
  })
  // 새 화면 읽기를 미룬 창도 쉴 때의 다시 시작은 건다 (서버가 다시 켜져도 이 창의 글은 남는다). 시계는 흉내 낸다
  await caseOf('idle-restart-is-not-held-by-a-draft', async (page) => {
    const app = await appStatus(page)
    await page.clock.install()
    const first = page.waitForResponse((r) => r.url().includes('/api/app/status'))
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    await first
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.fill('쉬는 동안에도 남아야 하는 글')
    await app.mark()
    const button = page.locator('[data-ui="새 버전 버튼"]')
    await app.swap('bbbbbbb2')
    await button.waitFor()
    await app.prepare('eeeeeee5')
    await eventually(async () => await button.getAttribute('aria-label') === '새 버전 · 다시 시작', 'The prepared version was not read')
    // 5분 넘게 입력이 없다: 쉬는지 보는 시계(30초마다)가 한 번 돈다
    await page.clock.fastForward(6 * 60_000)
    // 5분마다의 새 버전 확인과 겹친 차례는 건너뛰므로 다음 차례(30초 뒤)까지 본다
    for (let i = 0; i < 4 && app.restarts() === 0; i++) { await delay(200); if (app.restarts() === 0) await page.clock.runFor(31_000) }
    await eventually(() => app.restarts() === 1, 'The idle restart was held back by a draft')
    // 다시 켜졌는지 1초마다 본다
    for (let i = 0; i < 5 && await button.getAttribute('aria-label').catch(() => null) !== '새 화면 · 새로 고침'; i++) { await page.clock.runFor(1100); await delay(100) }
    assert.equal(await app.same(), true, 'The window reloaded itself over a typed draft after the idle restart')
    assert.equal(await button.getAttribute('aria-label'), '새 화면 · 새로 고침')
    assert.equal(await box.inputValue(), '쉬는 동안에도 남아야 하는 글')
  })

  // 소개 정보 칸의 머리줄 연필(11/30부터 켜고 끄는 단추): 이미 켜져 있으면 누르지 않는다(다시 누르면 기본정보로 돌아간다)
  const openAboutFix = async (tabs) => {
    const pencil = tabs.getByRole('button', { name: /^수정/ })
    if (await pencil.getAttribute('aria-pressed') !== 'true') await pencil.click()
  }
  // 소개 › 수정 탭: 담은 곳 · 바라는 점은 절 · 쪽 · 탭을 바꿔도 남는다 (전에는 절을 넘기면 탭이 새로 만들어져 사라졌다)
  await caseOf('about-fix-basket-survives-section-change', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/about/intro', base).href)
    const tabs = page.locator('[data-ui="소개 사이드바 갈래"]')
    if (!await tabs.isVisible().catch(() => false)) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]').click()
    await openAboutFix(tabs)
    await page.locator('[data-ui="정의"] .about-lead').click()
    await page.locator('[data-ui="고친 글"]').fill('고쳐 쓴 첫 문장')
    await page.locator('[data-ui="담기"]').click()
    const basket = page.locator('[data-ui="담은 곳"]')
    await eventually(async () => (await basket.locator('b').first().innerText()) === '담은 곳 1', 'The spot was not added')
    await page.locator('[data-ui="바라는 점"]').fill('표에 줄 하나 추가')
    // 다음 쪽으로: 수정 탭이 새로 만들어진다
    await page.locator('[data-ui="소개 앞뒤"] .about-step.next').click()
    await eventually(async () => new URL(page.url()).hash !== '#/about/intro', 'The next page did not open')
    assert.equal(await basket.locator('b').first().innerText(), '담은 곳 1', 'The collected spot was lost when the page changed')
    assert.equal(await page.locator('[data-ui="바라는 점"]').inputValue(), '표에 줄 하나 추가', 'The wish was lost when the page changed')
    // 다른 보기(이력)에 다녀와도
    await tabs.getByRole('button', { name: /^버전 기록/ }).click()
    await openAboutFix(tabs)
    assert.equal(await basket.locator('b').first().innerText(), '담은 곳 1', 'The collected spot was lost when the tab changed')
    assert.equal(await basket.locator('li').count(), 1)
  })

  // 소개 › 수정 탭: 담기 전에 적던 고친 글도 절을 넘기고 돌아와도 남는다 (11/27: 다른 절을 보면 말없이 사라졌다)
  await caseOf('about-fix-typed-edit-survives-section-change', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/about/intro', base).href)
    const tabs = page.locator('[data-ui="소개 사이드바 갈래"]')
    if (!await tabs.isVisible().catch(() => false)) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]').click()
    await openAboutFix(tabs)
    await page.locator('[data-ui="정의"] .about-lead').click()
    await page.locator('[data-ui="고친 글"]').fill('담기 전에 적던 글')
    await page.locator('[data-ui="소개 앞뒤"] .about-step.next').click()
    await eventually(async () => new URL(page.url()).hash !== '#/about/intro', 'The next page did not open')
    assert.equal(await page.locator('[data-ui="고친 글"]').inputValue(), '담기 전에 적던 글', 'The typed edit was lost when the page changed')
    // 담으면 처음 고른 쪽의 이름으로 담긴다
    await page.locator('[data-ui="담기"]').click()
    await eventually(async () => (await page.locator('[data-ui="담은 곳"] li').count()) === 1, 'The typed edit was not added')
    assert.match(await page.locator('[data-ui="담은 곳"] li').first().innerText(), /›/, 'The spot from another page should carry its page name')
  })
  await caseOf('edit-dialog-keeps-typed-fields-after-escape', async (page) => {
    // 고치기 창을 Esc로 닫아도 고치던 칸이 남는다 (11/27 결정: 맡기기 창처럼). 저장이 실패하면 그대로 남는다
    await catchWrites(page)
    await page.goto(new URL('#/r/sample-research/t/coloring', base).href)
    const dialog = page.locator('[data-ui="주제 고치기 창"]')
    await page.locator('[data-ui="주제 고치기"]').first().click()
    const name = dialog.locator('input').first()
    const before = await name.inputValue()
    await name.fill(`${before} 고치던 이름`)
    await page.keyboard.press('Escape')
    await eventually(async () => !(await dialog.count()), 'Escape did not close the dialog')
    await page.locator('[data-ui="주제 고치기"]').first().click()
    assert.equal(await dialog.locator('input').first().inputValue(), `${before} 고치던 이름`, 'The typed name was lost after Escape')
    // 되돌려 적으면 남긴 것이 없어진다: 다시 열면 원래 이름
    await dialog.locator('input').first().fill(before)
    await page.keyboard.press('Escape')
    await page.locator('[data-ui="주제 고치기"]').first().click()
    assert.equal(await dialog.locator('input').first().inputValue(), before, 'An unchanged field should open with the saved value')
  })
  // 그림 정보 칸에서 고치던 설명은 오른쪽 사이드바를 닫았다 열어도 남는다 (11/29: 칸이 화면에서 내려가며 초안이 말없이 사라졌다)
  await caseOf('figure-info-draft-survives-closing-the-sidebar', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/figures/list', base).href)
    await page.locator('[data-ui="그림 카드"]').first().click()
    const info = page.locator('[data-ui="그림 정보"]')
    await info.waitFor()
    await info.locator('[data-ui="정보 고치기"]').click()
    await page.locator('#fg-desc').fill('닫아도 남아야 하는 설명')
    const rail = page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]')
    await rail.click()
    await eventually(async () => !(await info.count()), 'The info column did not close')
    await rail.click()
    await info.waitFor()
    assert.equal(await page.locator('#fg-desc').inputValue(), '닫아도 남아야 하는 설명', 'The typed description was lost when the sidebar closed')
    // 취소하면 남긴 것이 없어진다
    await info.locator('.fg-rs-row .btn.ghost').click()
    await rail.click(); await rail.click()
    await info.waitFor()
    assert.equal(await page.locator('#fg-desc').count(), 0, 'A cancelled draft came back')
  })
  // 노트 정보의 요약 (11/30부터 기본정보의 한 칸): 머리줄 연필을 끌 때 저장하고, 저장하지 못하면 고치는 채로 적던 글이 남는다
  await caseOf('note-info-summary-kept-when-saving-fails', async (page) => {
    const sent = await catchWrites(page)
    await page.goto(new URL(`#/r/${encodeURIComponent(rid)}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md`, base).href)
    const info = page.locator('[data-ui="노트 정보"]')
    const railInfo = page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]')
    await railInfo.waitFor()
    if ((await railInfo.getAttribute('aria-pressed')) !== 'true') await railInfo.click()
    await info.waitFor()
    // Markdown 노트의 연필은 「기본정보」 줄 끝에 있다 (명세 70 정보 패널: 머리줄에는 보기 단추)
    const pencil = info.locator('[data-ui="기본정보"] [data-ui="정보 고치기"]')
    await pencil.click()
    const box = info.locator('[data-ui="요약"] textarea')
    await box.fill('저장하지 못해도 남아야 하는 요약')
    await pencil.click()
    await eventually(() => sent.length > 0, 'Turning the pencil off did not try to save the summary')
    await delay(300)
    assert.equal(await pencil.getAttribute('aria-pressed'), 'true', 'Editing ended although the summary was not saved')
    assert.equal(await box.inputValue(), '저장하지 못해도 남아야 하는 요약', 'The typed summary was lost when saving failed')
  })
  // 바깥에서 지운 그림의 초안은 버린다 (11/29: 남으면 저절로 하는 새로 고침이 끝없이 미뤄졌다).
  // 목록에서 그 그림이 빠진 것을 알게 된 뒤 다시 돌아와도 초안이 살아나지 않아야 한다
  await caseOf('figure-draft-dropped-when-the-figure-is-gone', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/figures/list', base).href)
    await page.locator('[data-ui="그림 카드"]').first().click()
    await eventually(() => page.url().includes('#/figures/open/'), 'The figure did not open')
    const id = decodeURIComponent(page.url().split('#/figures/open/')[1])
    const info = page.locator('[data-ui="그림 정보"]')
    await info.waitFor()
    await info.locator('[data-ui="정보 고치기"]').click()
    await page.locator('#fg-desc').fill('지운 그림에 남은 설명')
    const rail = page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]')
    await rail.click()
    await eventually(async () => !(await info.count()), 'The info column did not close')
    // 그 그림이 빠진 목록을 한 번 보인다 (Finder에서 지운 것처럼)
    let served = 0
    const listPath = `${base.origin}/api/figures`
    await page.route(listPath, async (route) => {
      const res = await route.fetch()
      const list = await res.json()
      served++
      await route.fulfill({ json: { ...list, figures: list.figures.filter((f) => f.id !== id) } })
    })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await eventually(() => served > 0, 'The figure list was not read again')
    await delay(300)
    await page.unroute(listPath)
    // 그림이 돌아와도(같은 이름으로 다시 둔 것) 지운 그림의 초안은 없다
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await delay(2000)
    await page.goto(new URL(`#/figures/open/${encodeURIComponent(id)}`, base).href)
    await rail.click()
    await info.waitFor()
    assert.equal(await page.locator('#fg-desc').count(), 0, 'The draft of a removed figure came back')
  })
  // 그림 찾기 칸은 본문 맨 위에 있다 (11/29 결정: 사이드바에서 옮김). 첫 화면에서 적으면 목록으로 가고, 적던 글과 초점이 목록의 칸으로 이어진다.
  // 한글을 조합하는 중에는 옮기지 않는다: 「고린」처럼 앞 글자가 끝나자마자 뒤 글자 조합이 시작되면 그 조합이 끝날 때까지 기다린다(칸이 바뀌며 글자가 갈라지지 않게)
  await caseOf('figure-search-from-home-keeps-typing-on-the-list', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/figures', base).href)
    const box = page.locator('[data-ui="그림 찾기"] input')
    await box.click()
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.imeSetComposition', { text: '고', selectionStart: 1, selectionEnd: 1 })
    await delay(300)
    assert(!page.url().includes('/figures/list'), 'Moved to the list in the middle of a Korean composition')
    // 한 키에 「고」가 끝나고 「린」 조합이 시작된다
    await cdp.send('Input.insertText', { text: '고' })
    await cdp.send('Input.imeSetComposition', { text: '린', selectionStart: 1, selectionEnd: 1 })
    await delay(300)
    assert(!page.url().includes('/figures/list'), 'Moved to the list while the next syllable was being composed')
    await cdp.send('Input.insertText', { text: '린' })
    await eventually(() => page.url().includes('/figures/list'), 'Typing on the home page did not open the list')
    const listBox = page.locator('[data-ui="그림 찾기"] input')
    await eventually(async () => (await listBox.inputValue()) === '고린', 'The typed text did not carry over whole to the list search')
    assert(await listBox.evaluate((el) => el === document.activeElement), 'The list search did not keep the focus')
    // 「고리」는 고리 지도의 이름과 원판의 설명에 든다 (이름 · 설명 · 파일 이름으로 찾는 것은 사이드바에 있을 때와 같다)
    await page.keyboard.press('Backspace')
    await page.keyboard.type('리')
    await eventually(async () => (await page.locator('[data-ui="그림 카드"]').count()) === 2, 'The list was not filtered by the search')
    assert.equal(await page.locator('[data-ui="그림 카드"][data-ui-item="고리 지도 (ring map)"]').count(), 1, 'The matching figure is missing')
    await page.goto(new URL('#/figures', base).href)
    assert.equal(await page.locator('[data-ui="그림 찾기"] input').inputValue(), '고리', 'The search was not remembered on the home page')
  })
  // 첫 화면의 찾기 칸에서 Esc는 기억한 글을 비우지 않고 칸에서 나가기만 하고, 칸을 비워도 목록으로 가지 않는다 (사이드바 입력란일 때와 같게)
  await caseOf('figure-search-escape-on-home-stays-home', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/figures', base).href)
    await page.locator('[data-ui="그림 찾기"] input').click()
    await page.keyboard.type('ring')
    await eventually(() => page.url().includes('/figures/list'), 'Typing on the home page did not open the list')
    await page.goto(new URL('#/figures', base).href)
    const box = page.locator('[data-ui="그림 찾기"] input')
    assert.equal(await box.inputValue(), 'ring')
    await box.click()
    await page.keyboard.press('Escape')
    await delay(300)
    assert(!page.url().includes('/figures/list'), 'Esc on the home search opened the list')
    assert.equal(await box.inputValue(), 'ring', 'Esc cleared the remembered search')
    assert(!(await box.evaluate((el) => el === document.activeElement)), 'Esc did not leave the search field')
    await box.fill('')
    await delay(300)
    assert(!page.url().includes('/figures/list'), 'Clearing the home search opened the list')
  })
  // 사람 수정 창의 분야 찾기 칸에서 Esc: 찾던 글만 비우고 창은 그대로 (11/29: 창 전체가 닫혔다)
  await caseOf('person-dialog-field-search-escape-keeps-the-dialog', async (page) => {
    await catchWrites(page)
    await page.goto(new URL('#/network/ada-e-example', base).href)
    await page.locator('[data-ui="저자 정보 고치기"]').click()
    const dialog = page.locator('[data-ui="사람 고치기 창"]')
    await dialog.waitFor()
    await dialog.locator('[data-ui="분야 이름표"] .net-pick > button').click()
    // 분야 메뉴는 띄움 층(body)에 뜬다 (12/14 Popover)
    const find = page.locator('.net-pick-menu .net-pick-input')
    await find.fill('gra')
    await find.press('Escape')
    assert.equal(await dialog.count(), 1, 'Escape in the field search closed the whole dialog')
    assert.equal(await find.inputValue(), '', 'Escape did not clear the search')
    await find.press('Escape')
    assert.equal(await dialog.count(), 1, 'The second Escape closed the dialog instead of the menu')
    assert.equal(await find.count(), 0, 'The second Escape did not close the menu')
  })
  // 에이전트 · 모델 · 노력 메뉴 (12/23): 한 번 열어 셋을 고르고, 설정이 덜 된 에이전트에서 설정에 다녀와도 쓰던 글이 남는다
  await caseOf('model-menu-picks-three-and-settings-keeps-draft', async (page) => {
    await catchWrites(page)
    const kinds = [{ id: 'claude-code', name: 'Claude', installed: true, login: true }, { id: 'codex', name: 'Codex', installed: true, login: true }, { id: 'gemini', name: 'Gemini CLI', installed: false, login: false, install: 'npm i' }]
    await page.route(`${base.origin}/api/agent-chats/agents`, (route) => route.fulfill({ json: { agents: kinds } }))
    await page.route(`${base.origin}/api/agent-chats/models?*`, (route) => route.request().url().includes('codex')
      ? route.fulfill({ json: { models: [{ value: 'default', name: 'Default', desc: '', resolved: 'gpt-a/medium' }, ...['a', 'b'].flatMap((m) => ['low', 'medium', 'high'].map((d) => ({ value: `gpt-${m}/${d}`, name: `GPT ${m.toUpperCase()} (${d})`, desc: '', resolved: `gpt-${m}/${d}` })))] } })
      : route.fallback())
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}`)
    const box = page.locator('[data-ui="에이전트 입력란"] textarea').first()
    if (!await box.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
    await box.click()
    await page.keyboard.type('쓰던 글')
    const pill = page.locator('[data-ui="모델 고르기"]').first()
    const menu = page.locator('[data-ui="모델 고르기 항목"]')
    const row = (name) => menu.getByRole('menuitemradio', { name, exact: true })
    await pill.click()
    await row('Codex').click()
    await row('GPT B').click()
    await row('높음').click()
    assert.equal(await menu.count(), 1, 'The menu closed after a pick')
    assert.match(await pill.innerText(), /GPT B · 높음/, 'The pill does not show the three picks')
    // 깔리지 않은 에이전트: 고른 것은 그대로, 까닭과 설정 링크만
    await menu.getByRole('menuitemradio', { name: /Gemini/ }).click()
    assert.equal(await row('Codex').getAttribute('aria-checked'), 'true', 'An agent that is not installed was picked')
    await menu.getByRole('link', { name: 'Gemini CLI 설치 안 됨' }).click()
    await eventually(() => page.url().includes('#/settings/agents/permissions'), 'The link did not open the settings page that fixes it')
    assert.equal(await menu.count(), 0, 'The menu stayed open over the settings page')
    await page.goBack()
    await box.waitFor()
    assert.equal(await box.inputValue(), '쓰던 글', 'The draft was lost on the way to settings')
    await pill.click()
    await page.keyboard.press('Escape')
    await eventually(async () => await menu.count() === 0, 'Esc did not close the menu')
  })
  // API 키 없는 Gemini CLI를 전에 골라 둔 브라우저 (12/30 검토): 고른 것과 글은 그대로 두고 새 대화를 보내지 않는다. 다른 에이전트를 고르면 보낸다
  await caseOf('keyless-gemini-holds-new-chat', async (page) => {
    const sent = await catchWrites(page)
    const kinds = [{ id: 'claude-code', name: 'Claude', installed: true, login: true }, { id: 'codex', name: 'Codex', installed: true, login: true }, { id: 'gemini', name: 'Gemini CLI', installed: true, login: true, existingOnly: true }]
    await page.route(`${base.origin}/api/agent-chats/agents`, (route) => route.fulfill({ json: { agents: kinds } }))
    await page.addInitScript(() => localStorage.setItem('rw-agent-settings', JSON.stringify({ agent: 'gemini' })))
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}`)
    await page.reload()
    const composer = page.locator('[data-ui="에이전트 입력란"]').first(), box = composer.locator('textarea')
    if (!await box.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
    const opened = () => sent.filter((x) => x.path === '/api/agent-chats')
    await box.click()
    await page.keyboard.type('쓰던 글')
    const why = composer.locator('[data-ui="보내지 못하는 까닭"]')
    await why.waitFor()
    assert.match(await why.innerText(), /Gemini API 키가 필요합니다/)
    await page.screenshot({ path: path.join(out, 'keyless-gemini.png') })
    assert(await composer.locator('[data-ui="지시 보내기"]').isDisabled(), 'Send is enabled without a key')
    await page.keyboard.press('ControlOrMeta+Enter')
    await page.waitForTimeout(300)
    assert.deepEqual(opened(), [], 'A keyless Gemini conversation was sent')
    assert.equal(await box.inputValue(), '쓰던 글', 'The draft was lost')
    const pill = composer.locator('[data-ui="모델 고르기"]')
    await pill.click()
    const menu = page.locator('[data-ui="모델 고르기 항목"]')
    assert.equal(await menu.getByRole('menuitemradio', { name: /Gemini CLI/ }).getAttribute('aria-checked'), 'true', 'The pick was changed')
    await menu.getByRole('menuitemradio', { name: 'Codex', exact: true }).click()
    await page.keyboard.press('Escape')
    await eventually(async () => await why.count() === 0, 'The reason stayed after another agent was picked')
    await composer.locator('[data-ui="지시 보내기"]').click()
    await eventually(() => opened().length === 1, 'Another agent could not be sent')
    assert.equal(opened()[0].body.agent, 'codex')
  })
  // 기기 정보를 읽는 동안의 에이전트 계정 화면 (12/30 검토): here=1 없이 물으면 서버가 답한다. 이 컴퓨터의 설정에 그 목록과 삭제 단추가 나오지 않는다
  await caseOf('agent-accounts-never-show-server-list-while-loading', async (page) => {
    const row = (name) => ({ id: `x-${name}`, name, installed: true, custom: true, command: 'x acp' })
    let release = /** @type {(value?: unknown) => void} */ (() => {})
    const held = new Promise((done) => { release = done })
    await page.route(`${base.origin}/api/chat-place`, async (route) => { await held; await route.fallback() })
    await page.route(`${base.origin}/api/agent-chats/agents`, (route) => route.fulfill({ json: { agents: [row('ServerOnly')] } }))
    await page.route(`${base.origin}/api/agent-chats/agents?here=1`, (route) => route.fulfill({ json: { agents: [row('HereOnly')] } }))
    try {
      await page.goto(`${base.href}#/settings/agents/accounts`)
      const table = page.locator('[data-ui="기기의 에이전트"]')
      await table.getByText('HereOnly', { exact: true }).waitFor()
      assert.equal(await table.getByText('ServerOnly').count(), 0, "The server's agents showed in this computer's settings")
      assert.equal(await table.locator('[data-ui="에이전트 삭제"]').count(), 1, 'Only the agent on this computer can be deleted')
    } finally { release() }
  })
  // 상단바 「서버 화면 열기」 (11/30 저장 · 서버 1단계, 9b 추천안): 보내지 않은 글이 있으면 다른 출처(서버)로 넘어가지 않고 알린다.
  // 예제 모드는 이 컴퓨터가 서버라 버튼이 없으므로, 다른 컴퓨터가 서버이고 닿는다고 답을 바꾼다
  await caseOf('server-link-keeps-unsent-draft', async (page) => {
    await catchWrites(page)
    const left = []
    await page.route('https://mini.example.ts.net/**', (route) => { left.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>server</p>' }) })
    await page.route(`${base.origin}/api/chat-place`, (route) => route.request().method() === 'GET'
      ? route.fulfill({ json: { server: { machine: 'mini', label: 'Mac mini', this: false }, remote: true, live: true, checked: true, url: 'https://mini.example.ts.net', open: false } })
      : route.fallback())
    await page.route(`${base.origin}/api/chat-place/go`, (route) => route.fulfill({ json: { url: 'https://mini.example.ts.net' } }))
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.click()
    await page.keyboard.type('아직 보내지 않은 글')
    const open = page.locator('[data-ui="서버 화면 열기"]')
    await open.click()
    await page.locator('.toast.show').filter({ hasText: '넘어가지 않았습니다' }).waitFor()
    await delay(300)
    assert.equal(left.length, 0, 'Opened the server screen while a draft was unsent')
    assert(page.url().startsWith(base.origin), 'Left this computer\'s screen with an unsent draft')
    assert.equal(await box.inputValue(), '아직 보내지 않은 글', 'The draft was lost')
    // 글을 비우면 넘어간다
    await box.fill('')
    await open.click()
    await eventually(() => left.length > 0, 'Did not open the server screen once the draft was empty')
  })
  // 다른 컴퓨터의 창 안에서 서버 화면을 보다가 「이 컴퓨터로」 (11/30 재검토): 서버 화면에 적은 초안도 잃지 않는다.
  // 창(desktop/)이 넣는 이 컴퓨터 주소(window.__rwServer)를 지금 출처와 다르게 흉내 낸다
  await caseOf('back-to-this-computer-keeps-unsent-draft', async (page) => {
    await catchWrites(page)
    const home = 'http://127.0.0.1:9/'
    const left = []
    await page.route(`${home}**`, (route) => { left.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>this computer</p>' }) })
    await page.addInitScript((h) => { Reflect.set(window, '__rwServer', h) }, home)
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/log`)
    const box = page.locator('[data-ui="기록 화면"] [data-ui="적기 칸"] textarea')
    await box.click()
    await page.keyboard.type('서버 화면에 적은 글')
    const back = page.locator('[data-ui="이 컴퓨터로"]')
    await back.click()
    await page.locator('.toast.show').filter({ hasText: '돌아가지 않았습니다' }).waitFor()
    await delay(300)
    assert.equal(left.length, 0, 'Went back to this computer while a draft was unsent')
    assert.equal(await box.inputValue(), '서버 화면에 적은 글', 'The draft was lost')
    await box.fill('')
    await back.click()
    await eventually(() => left.length > 0, 'Did not go back once the draft was empty')
  })

  // 제안의 의견 (12/1 「카드 통일」 › 제안, 「의견 보내기 → 다시 제안」): 오른쪽 레일 「수정 검토」 칸에서 적다 만 의견이 다른 칸에 다녀와도 남고,
  // 보내면 서버가 그 제안을 만든 대화에 의견을 넘긴다(12/1 「다시 제안은 그 제안을 만든 에이전트 대화로」). 쓰는 동안 「다시 제안 중…」과 그 대화로 가는 「대화 보기 ›」가 보이고 승인이 막히며, 새 글이 오면 그 제안의 id로 승인이 간다
  await caseOf('suggestion-comment-draft-survives-closing-the-view', async (page) => {
    const sample = JSON.parse(await fs.readFile(new URL('../../fixtures/knowledge/agent-suggestions.json', import.meta.url), 'utf8'))
    let list = sample.suggestions
    await page.route(/\/api\/agent-edits\?scope=library$/, (route) => route.fulfill({ json: { reviews: [], attempts: [], suggestions: list } }))
    const sent = [], decided = []
    await page.route(/\/api\/agent-edits\/suggestions\/opinion$/, (route) => {
      const body = route.request().postDataJSON()
      sent.push(body)
      list = list.map((s) => (s.id === body.id ? { ...s, chat: 'chat-made-it', revising: true, reviseChat: { id: 'chat-made-it', rid: 'library' } } : s))
      return route.fulfill({ json: { ok: true, suggestion: list.find((s) => s.id === body.id) } })
    })
    await page.route(/\/api\/agent-edits\/suggestions$/, (route) => { decided.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } }) })
    await page.goto(`${base.href}#/library/t/graphcoloring`)
    const tags = page.locator('[data-ui="제안 표시"]').filter({ visible: true }), tag = tags.first()
    const rail = page.locator('[data-ui="오른쪽 레일"]'), review = rail.locator('button[data-mode="review"]')
    // 칸이 닫혀 있으면 본문은 지금 파일의 글뿐이다 (12/27)
    await review.locator('.rail-count').waitFor()
    assert.equal(await tags.count(), 0, 'The note shows suggestions while the edit review panel is closed')
    await review.click()
    await tag.waitFor()
    // 접힌 제안은 본문에 태그만 있다 (12/28). 태그를 누르면 그 제안의 글이 펼쳐지고 줄이 생긴다. 바꾸는 제안의 새 글은 이전 글 바로 뒤에 있다
    assert.equal(await tags.count(), list.length, 'Not every suggestion has a tag in the note')
    const old = page.locator('p:has(> .rv-del[data-ns-id="sample-1"])')
    assert.equal(await old.count(), 0, 'A folded suggestion shows its text in the note')
    await tags.nth(1).click()
    await old.locator('[data-ns-id="sample-1"].on').waitFor()
    assert.equal(await old.locator('xpath=following-sibling::p[1]').locator('[data-ns-id="sample-1"]').count() > 0, true, 'The new text does not follow the text that it replaces')
    await tags.nth(2).click()
    await page.locator('.rv-foreign[data-ns-id="sample-3"].on').first().waitFor()
    await tag.click()
    assert.equal(await review.getAttribute('aria-pressed'), 'true', 'The suggestion tag closed the edit review pane of the right rail')
    assert.equal((await review.locator('.rail-count').innerText()).trim(), String(list.length), 'The rail does not count the waiting suggestions of this document')
    const pane = page.locator('[data-ui="제안 검토 칸"]')
    const card = pane.locator('[data-ui="제안"]').first()
    await card.locator('[data-ui="제안 의견"]').click()
    const draft = '수식은 그대로 두고 문장만 다듬어 주세요'
    await card.locator('[data-ui="제안 의견 칸"] textarea').fill(draft)
    await rail.locator('button[data-mode="info"]').click()
    await pane.waitFor({ state: 'hidden' })
    await review.click()
    await tag.click()
    assert.equal(await card.locator('[data-ui="제안 의견 칸"] textarea').inputValue(), draft, 'The comment draft was lost when another pane was shown')
    await card.locator('[data-ui="제안 의견 칸"] button[aria-label="보내기"]').click()
    await eventually(() => sent.length === 1, 'The comment was not sent to the agent')
    // 만든 대화를 모르고 주 대화를 아직 열지 않았으므로 새 대화가 받는다 (12/28)
    const { to, ...comment } = sent[0]
    assert.deepEqual(comment, { id: 'sample-2', text: draft, n: 1 }, 'The comment did not go to the first suggestion in the note')
    assert.deepEqual(Object.keys(to), ['new'], 'The comment does not go to a new conversation')
    await card.locator('[data-ui="제안 다시 쓰는 중"]').waitFor()
    assert.equal(await card.locator('[data-ui="제안 다시 쓰는 중"] [data-ui="대화 보기"]').getAttribute('href'), '#/agent/chat-made-it', 'The card does not link to the conversation that made the suggestion')
    await card.locator('[data-ui="제안 의견 칸"]').waitFor({ state: 'detached' })
    assert(await card.locator('[data-ui="제안 받기"]').isDisabled(), 'Approve stayed open while the agent rewrites the suggestion')
    assert.equal(decided.length, 0, 'Sending a comment decided the suggestion')
    // 답을 쓰는 동안에도 직접 고친 글은 저장할 수 있다 (12/28). 고치기 전에는 막는다
    await card.locator('[data-ui="고치기 버튼"]').click()
    const body = page.locator('[data-ui="본문에서 수정"]'), save = body.getByRole('button', { name: '저장하고 승인' })
    await body.locator('[data-ui="답 쓰는 중 저장 안내"]').waitFor()
    assert(await save.isDisabled(), 'Unedited text can be saved while the agent answers')
    await body.locator('.cm-content').click()
    await page.keyboard.type('내가 고침 ')
    await eventually(() => save.isEnabled(), 'Edited text cannot be saved while the agent answers')
    await save.click()
    await eventually(() => decided.length === 1, 'The edited text was not saved')
    const mine = decided.pop()
    assert.equal(mine.id, 'sample-2')
    assert(mine.take && mine.text.includes('내가 고침'), 'The saved text is not the edited text')
    // 에이전트가 새 글로 바꿨다: 같은 제안이 새 글로 보이고 승인할 수 있다
    list = list.map(({ revising, reviseChat, ...s }) => (s.id === 'sample-2' ? { ...s, after: 'It is monotone and bounded by six for planar graphs.', at: '2026-12-01T09:30:00.000Z' } : s))
    await page.reload()
    await review.waitFor()
    if (await review.getAttribute('aria-pressed') !== 'true') await review.click()
    await tag.click()
    await card.getByText('bounded by six for planar graphs').waitFor()
    await card.locator('[data-ui="제안 다시 쓰는 중"]').waitFor({ state: 'detached' })
    await card.locator('[data-ui="제안 받기"]').click()
    await eventually(() => decided.length === 1, 'Approve was not sent')
    assert.deepEqual(decided[0], { id: 'sample-2', take: true })
  })

  // 새 대화 입력란: 「명령 · 스킬 고르기」가 적던 글을 지우지 않고, 붙인 것도 글처럼 다른 화면을 보고 와도 남는다 (12/26)
  await caseOf('chat-composer-keeps-text-and-attachments', async (page) => {
    await page.goto(`${base.href}#/agent`)
    const composer = page.locator('[data-ui="에이전트 입력란"]'), box = composer.locator('textarea')
    await box.fill('적던 지시')
    await composer.locator('[data-ui="붙이기 버튼"]').click()
    await page.getByRole('menuitem', { name: '명령 · 스킬 고르기' }).click()
    await page.locator('[data-ui="명령 메뉴"] [role="option"]').first().click()
    const text = await box.inputValue()
    assert(text.endsWith('\n\n적던 지시') && !text.startsWith('/'), `Picking a command dropped the text: ${text}`)
    await composer.locator('[data-ui="붙이기 버튼"]').click()
    await page.getByRole('menuitem', { name: '지금 화면 추가' }).click()
    assert.equal(await composer.locator('.ac-tiles > *').count(), 1)
    await page.goto(`${base.href}#/agent/chats`)
    await composer.waitFor({ state: 'detached' })
    await page.goto(`${base.href}#/agent`)
    await composer.waitFor()
    assert.equal(await box.inputValue(), text, 'The draft was lost')
    assert.equal(await composer.locator('.ac-tiles > *').count(), 1, 'The attachment was lost while its text stayed')
  })

  // 바로 보내는 명령(/compact)은 첨부를 읽지 않는다: 첨부는 보내지 않고 적던 글과 함께 남긴다 (12/26)
  await caseOf('chat-command-keeps-attachments', async (page) => {
    const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '명령과 첨부', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
    const sent = []
    await page.route(`${base.origin}/api/agent-chats/${encodeURIComponent(id)}/messages`, async (route) => {
      sent.push(route.request().postDataJSON())
      await route.fulfill({ json: await (await api.get(`/api/agent-chats/${encodeURIComponent(id)}`)).json() })
    })
    await page.goto(`${base.href}#/agent/${encodeURIComponent(id)}`)
    const composer = page.locator('[data-ui="에이전트 입력란"]'), box = composer.locator('textarea')
    await box.fill('이 화면을 봐 줘')
    await composer.locator('[data-ui="붙이기 버튼"]').click()
    await page.getByRole('menuitem', { name: '지금 화면 추가' }).click()
    await composer.locator('[data-ui="붙이기 버튼"]').click()
    await page.getByRole('menuitem', { name: '명령 · 스킬 고르기' }).click()
    await page.locator('[data-ui="명령 메뉴"] [role="option"]', { hasText: '/compact' }).click()
    await eventually(async () => await box.inputValue() === '이 화면을 봐 줘', 'The text after the command was lost')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].text, '/compact')
    assert.equal(sent[0].attach, undefined, 'The attachment went with the command')
    assert.equal(await composer.locator('.ac-tiles > *').count(), 1, 'The attachment was lost while its text stayed')
  })

  // 작업 제안 카드 (12/26 피드백 19:15): 물음을 누르면 「수정」 창이 그 칸에서 열리고, 취소하면 카드와 적던 답이 남고, 만들지 못하면 까닭이 보인다
  await caseOf('task-card-question-opens-its-field', async (page) => {
    const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '작업 카드', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
    const url = `${base.origin}/api/agent-chats/${encodeURIComponent(id)}`
    const card = {
      kind: 'newtask', at: '2026-12-26T19:15:00', id: 'browser-task', rid, project: '예제',
      draft: { title: '초기 색칠을 바꿔 보기', task: '처음 색칠을 바꾼다.\n\n- 무작위', why: '더 큰 지도에 쓸지 정한다.' }, asks: [{ field: 'end', q: '언제 그만둘까요?' }],
    }
    let shown = /** @type {Record<string, unknown>} */ (card), fail = true
    const sent = []
    const body = async () => { const b = await (await api.get(`/api/agent-chats/${encodeURIComponent(id)}`)).json(); return { ...b, chat: { ...b.chat, items: [...b.chat.items, shown] } } }
    await page.route(url, async (route) => route.fulfill({ json: await body() }))
    await page.route(`${url}/task-card`, async (route) => {
      sent.push(route.request().postDataJSON())
      if (fail) return route.fulfill({ status: 500, json: { error: '폴더에 쓰지 못함' } })
      shown = { ...card, answer: 'created', task: taskId, edited: true }
      await route.fulfill({ json: await body() })
    })
    await page.goto(`${base.href}#/agent/${encodeURIComponent(id)}`)
    const ask = page.locator('[data-ui="작업 물음에 답하기"]'), dialog = page.locator('[data-ui="작업 고쳐서 만들기 창"]')
    await ask.waitFor()
    const names = await page.locator('[data-ui="제안한 작업"] .ac-task-f > .muted').allInnerTexts()
    await ask.click()
    await dialog.waitFor()
    assert.deepEqual(names, ['제목', '내용', '이유', '완료 조건'], 'The card shows other fields')
    assert.deepEqual((await dialog.locator('.field').evaluateAll((els) => els.map((x) => x.getAttribute('data-field')))), ['title', 'task', 'why', 'end', 'refs'])
    const focused = () => page.evaluate(() => document.activeElement?.closest('[data-field]')?.getAttribute('data-field'))
    await eventually(async () => await focused() === 'end', 'The cursor is not in the field of the question')
    await page.keyboard.type('둘 다 안 되면 그만둔다')
    await dialog.getByRole('button', { name: '취소' }).click()
    await dialog.waitFor({ state: 'detached' })
    await page.locator('[data-ui="작업 고치기 버튼"]').click()
    await eventually(async () => await focused() === 'title', 'Edit does not start in the title')
    assert.equal(await dialog.locator('[data-field="end"] textarea').inputValue(), '둘 다 안 되면 그만둔다', 'The typed answer was lost on cancel')
    // 접어 둔 칸을 더하면 커서가 그 칸으로 간다
    await dialog.getByRole('button', { name: '＋ 남길 결과' }).click()
    await eventually(async () => await focused() === 'output', 'The added field did not take the cursor')
    await page.keyboard.type('표 하나')
    // 제목과 내용만 있으면 만들 수 있다
    const create = dialog.locator('[data-ui="고친 작업 만들기"]'), why = dialog.locator('[data-field="why"] textarea'), title = dialog.locator('[data-field="title"] input')
    await title.fill(' ')
    assert(await create.isDisabled(), 'A task without a title can be created')
    await title.fill('색칠 비교')
    await why.fill('')
    await create.click()
    await dialog.getByText('폴더에 쓰지 못함').waitFor()
    assert.equal(await dialog.locator('[data-field="output"] textarea').inputValue(), '표 하나', 'A failed creation lost the text')
    fail = false
    await create.click()
    await dialog.waitFor({ state: 'detached' })
    const draft = { title: '색칠 비교', task: card.draft.task, end: '둘 다 안 되면 그만둔다', output: '표 하나' }
    assert.deepEqual(sent, [1, 2].map(() => ({ card: card.id, answer: 'create', draft })))
    await page.getByText('고쳐서 작업을 만듦').waitFor()
    assert.match(await page.locator('[data-ui="만든 작업 보기"]').getAttribute('href') ?? '', new RegExp(taskId))
  })

  // 사용자가 고친 글을 잃지 않는다 (PR 1754 검토): 닫은 뒤의 「만들기」, 적는 동안과 닫은 뒤에 같은 제목의 새 카드가 대신할 때
  // long: 긴 대화에서는 거둔 카드가 바로 잘려 화면에 오지 않는다 (서버 MAX_ITEMS)
  for (const long of [false, true]) await caseOf(`task-card-keeps-edited-text${long ? '-long' : ''}`, async (page) => {
    const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '작업 카드 잇기', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
    const url = `${base.origin}/api/agent-chats/${encodeURIComponent(id)}`
    const card = (/** @type {string} */ n, /** @type {Record<string, unknown>} */ more, title = '색칠 바꾸기') => ({ kind: 'newtask', at: '2026-12-26T19:15:00', id: n, rid, project: '예제', draft: { title, task: '처음 내용', why: '처음 이유', ...more } })
    const other = card('other', {}, '그림 다시 그리기'), first = card('first', {})
    let items = /** @type {Record<string, unknown>[]} */ ([first, other])
    const sent = []
    const body = async () => { const b = await (await api.get(`/api/agent-chats/${encodeURIComponent(id)}`)).json(); return { ...b, chat: { ...b.chat, items: [...b.chat.items, ...items] } } }
    await page.route(url, async (route) => route.fulfill({ json: await body() }))
    await page.route(`${url}/task-card`, async (route) => {
      sent.push(route.request().postDataJSON())
      items = items.map((x) => x.id === sent.at(-1).card ? { ...x, answer: 'created', task: taskId, edited: true } : x)
      await route.fulfill({ json: await body() })
    })
    // 에이전트가 새 카드를 냄: 서버처럼 옛 카드를 거두고 끝에 더한 뒤, 이름을 바꿔 화면이 대화를 다시 읽게 한다
    const replace = async (/** @type {ReturnType<typeof card>} */ next) => {
      items = [...items.map((x) => x.answer || x.id === 'other' ? x : { ...x, answer: 'withdrawn' }), { ...next, root: 'first' }].filter((x) => !long || !('answer' in x) || x.answer !== 'withdrawn')
      const read = page.waitForResponse(url)
      await api.post(`/api/agent-chats/${encodeURIComponent(id)}/title`, { data: { title: `잇기 ${next.id}` } })
      await read
    }
    await page.goto(`${base.href}#/agent/${encodeURIComponent(id)}`)
    const dialog = page.locator('[data-ui="작업 고쳐서 만들기 창"]'), make = page.locator('[data-ui="작업 만들기 버튼"]'), well = page.locator('[data-ui="제안한 작업"]')
    const text = (/** @type {string} */ f) => dialog.locator(`[data-field="${f}"] :is(textarea, input)`).first()
    const cancel = async () => { await dialog.getByRole('button', { name: '취소' }).click(); await dialog.waitFor({ state: 'detached' }) }
    await page.locator('[data-ui="작업 고치기 버튼"]').click()
    await text('why').fill('내가 고친 이유')
    await cancel()
    await make.click()
    await dialog.waitFor()
    assert.equal(await text('why').inputValue(), '내가 고친 이유', 'Create on the card dropped the edited text')
    assert.deepEqual(sent, [], 'Create on the card made the task without the edited text')
    // 적는 동안: 창과 커서가 그대로이고, 고친 칸은 남고 손대지 않은 칸은 새 글이다. 새로 생긴 칸도 보인다
    await text('why').click()
    await replace(card('second', { task: '둘째 내용', why: '둘째 이유', output: '둘째 결과' }))
    await eventually(async () => await text('task').inputValue() === '둘째 내용', 'The window did not follow the new card')
    assert.equal(await text('why').inputValue(), '내가 고친 이유', 'A new card dropped the text being typed')
    assert.equal(await text('output').inputValue(), '둘째 결과', 'A field of the new card is hidden')
    assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-field]')?.getAttribute('data-field')), 'why', 'The cursor moved')
    await cancel()
    // 닫은 뒤에도 같다
    await replace(card('third', { task: '셋째 내용', why: '셋째 이유' }))
    await well.getByText('셋째 내용').waitFor()
    await make.click()
    await dialog.waitFor()
    assert.equal(await text('why').inputValue(), '내가 고친 이유', 'A new card dropped the text of a closed window')
    await dialog.locator('[data-ui="고친 작업 만들기"]').click()
    await dialog.waitFor({ state: 'detached' })
    assert.deepEqual(sent, [{ card: 'third', answer: 'create', draft: { title: '색칠 바꾸기', task: '셋째 내용', why: '내가 고친 이유' } }])
    // 고치지 않은 카드는 바로 만든다
    await well.getByText('그림 다시 그리기').waitFor()
    await make.click()
    await eventually(async () => sent.length === 2, 'An untouched card did not create the task')
    assert.deepEqual(sent[1], { card: 'other', answer: 'create' })
  })

  // 다른 창 · 기기에서 답한 카드의 고침은 같은 제목의 다음 카드로 이어지지 않는다 (PR 1754 재검토): 이 대화를 보는 동안, 다른 화면을 보는 동안
  for (const away of [false, true]) await caseOf(`task-card-answered-elsewhere-${away ? 'away' : 'here'}`, async (page) => {
    const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '다른 곳에서 답한 카드', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
    const url = `${base.origin}/api/agent-chats/${encodeURIComponent(id)}`
    const card = (/** @type {string} */ n) => ({ kind: 'newtask', at: '2026-12-26T19:15:00', id: n, rid, project: '예제', draft: { title: '색칠 바꾸기', task: `${n} 내용`, why: `${n} 이유` } })
    let items = /** @type {Record<string, unknown>[]} */ ([card('first')])
    const sent = []
    const body = async () => { const b = await (await api.get(`/api/agent-chats/${encodeURIComponent(id)}`)).json(); return { ...b, chat: { ...b.chat, items: [...b.chat.items, ...items] } } }
    await page.route(url, async (route) => route.fulfill({ json: await body() }))
    await page.route(`${url}/task-card`, async (route) => {
      sent.push(route.request().postDataJSON())
      items = items.map((x) => x.answer ? x : { ...x, answer: 'created', task: taskId })
      await route.fulfill({ json: await body() })
    })
    const touch = (/** @type {string} */ title) => api.post(`/api/agent-chats/${encodeURIComponent(id)}/title`, { data: { title } })
    const at = `#/agent/${encodeURIComponent(id)}`, go = (/** @type {string} */ hash) => page.evaluate((h) => { location.hash = h }, hash)
    await page.goto(`${base.href}${at}`)
    const dialog = page.locator('[data-ui="작업 고쳐서 만들기 창"]'), make = page.locator('[data-ui="작업 만들기 버튼"]'), well = page.locator('[data-ui="제안한 작업"]')
    await page.locator('[data-ui="작업 고치기 버튼"]').click()
    await dialog.locator('[data-field="why"] textarea').fill('끝난 카드의 옛 고침')
    await dialog.getByRole('button', { name: '취소' }).click()
    await dialog.waitFor({ state: 'detached' })
    if (away) { await go('#/'); await well.waitFor({ state: 'detached' }) }
    // 다른 기기가 first를 거절하고(보는 동안) 또는 새 카드가 대신한 second를 만든 뒤(보지 않는 동안) 같은 제목의 새 카드가 온다
    items = away ? [{ ...card('first'), answer: 'withdrawn' }, { ...card('second'), root: 'first', answer: 'created', task: taskId }] : [{ ...card('first'), answer: 'dropped' }]
    await touch('다른 기기가 답함')
    if (!away) await well.waitFor({ state: 'detached' })
    items = [...items, card('last')]
    await touch('새 카드')
    if (away) await go(at)
    await well.getByText('last 내용').waitFor()
    await make.click()
    await eventually(async () => sent.length === 1 || await dialog.count() > 0, 'Create did nothing')
    assert.equal(await dialog.count(), 0, 'Create opened the old text of an answered card')
    assert.deepEqual(sent, [{ card: 'last', answer: 'create' }])
  })
} finally { await browser.close(); await api.dispose() }
await fs.writeFile(`${out}/results.json`, JSON.stringify({ base: base.href, checks }, null, 2))
assert(checks.length, 'No selected test case')
console.log(`${checks.filter((c) => c.ok).length}/${checks.length} passed`)
process.exitCode = checks.some((c) => !c.ok) ? 1 : 0
