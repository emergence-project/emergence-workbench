// How many rows of a conversation the screen draws again, and how long the page is busy, when
//   1. one item is added (to a full conversation: the first item drops out)   2. only another conversation changes   3. the agent is writing a text (a notice every 0.3 s)
// `texts` counts the pieces of text inside the rows that look for links: they can run again although their row does not.
// The page is built without shortening names, so React's own marks tell which row components ran. The sample server answers; the conversation,
// the list and the feedback are made up here. Run: node scripts/scale/chat-render.mjs   (SCALE_SKIP_BUILD=1: use the last build)
// Real conversations (only reads, prints only counts and times): … chat-render.mjs --chats <folder of conversation files> [--keys <number of feedback entries>]
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { fakeItems } from './fake-chat.mjs'
import { root, sandboxPath } from './fake-concepts.mjs'
import { ended, stop } from './server-process.mjs'
import { midMax, RUNS } from './stats.mjs'

const port = Number(process.env.SCALE_PORT ?? 8152)
const base = `http://127.0.0.1:${port}`
const dist = sandboxPath(path.join(root, '.sandbox/scale-dist'))
const sandbox = sandboxPath(path.join(root, '.sandbox', `scale-render-${process.pid}`))
const { values } = parseArgs({ options: { chats: { type: 'string' }, keys: { type: 'string' } } })
const ROWS = ['ItemView', 'AnswerView', 'ProcLine'], TEXTS = ['AppLinkText', 'AppLinkCode', 'CodeText']
const FULL = 400, KEYS = Number(values.keys ?? 1500)
/** Items added at most in one conversation (one counted step and the timed ones) */
const MORE = RUNS + 1
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))

if (!process.env.SCALE_SKIP_BUILD) {
  const r = spawnSync('pnpm', ['--filter', '@rw/web', 'exec', 'vite', 'build', '--minify', 'false', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) process.exit(1)
}

/** Runs in the page before the app: counts the row components React ran in each commit (the marks React leaves for its developer tools) */
function countRows(/** @type {{ rows: string[]; texts: string[] }} */ { rows, texts }) {
  const w = /** @type {any} */ (window)
  w.__rows = { on: false, rows: 0, texts: 0 }
  const nameOf = (/** @type {any} */ f) => { const t = f.type?.type ?? f.type; return typeof t === 'function' ? t.name.replace(/\$\d+$/, '') : '' }
  const see = (/** @type {any} */ f, /** @type {any} */ was) => {
    if (!was || f.flags & 1) { const name = nameOf(f); if (rows.includes(name)) w.__rows.rows++; else if (texts.includes(name)) w.__rows.texts++ }
    if (was && f.child === was.child) return
    const before = new Set()
    for (let c = was?.child; c; c = c.sibling) before.add(c)
    for (let c = f.child; c; c = c.sibling) if (!before.has(c)) see(c, c.alternate)
  }
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), inject: () => 1, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot: (/** @type {any} */ _id, /** @type {any} */ r) => { if (w.__rows.on) see(r.current, r.current.alternate) },
  }
  const Native = window.WebSocket
  window.WebSocket = class extends Native { constructor(/** @type {any[]} */ ...a) { super(.../** @type {[string]} */ (a)); if (String(a[0]).includes('/api/events') || !w.__events) w.__events = this } }
}

if (await fetch(base).then(() => true, () => false)) throw new Error(`A server is already running on port ${port}. Set SCALE_PORT to another port`)
const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd: path.join(root, 'apps/server'), stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, RW_SANDBOX: '1', RW_SANDBOX_DIR: sandbox, RW_PORT: String(port) } })
/** @type {import('playwright-core').Browser | undefined} */
let browser
try {
  const api = async (/** @type {string} */ url, /** @type {object} */ body) => { const r = await fetch(base + url, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${url}: ${r.status} ${await r.text()}`); return r.json() }
  for (let i = 0; ; i++) { if (await fetch(`${base}/api/researches`).then((r) => r.ok, () => false)) break; if (ended(server) || i > 150) throw new Error('The sample server did not start'); await wait(200) }
  const real = (await api('/api/agent-chats', { rid: '_app', text: '예제', scope: { kind: 'app' }, mode: 'edit' })).chat
  await wait(1500)
  const { chats: [row] } = await api('/api/agent-chats', undefined), one = (await api(`/api/agent-chats/${real.id}`, undefined)).chat
  const other = { ...row, id: '2026-01-02-0badcafe', title: '다른 대화', rid: '_app' }
  const feedback = { enabled: true, user: null, statusError: null, entries: Array.from({ length: KEYS }, (_, i) => {
    const date = `2026-01-${String(1 + (i % 28)).padStart(2, '0')}`, time = `${String(9 + Math.floor(i / 28 / 60)).padStart(2, '0')}:${String(Math.floor(i / 28) % 60).padStart(2, '0')}`
    return { date, time, kind: '수정', target: `화면 ${i % 40} › 목록`, text: `예제 ${i}`, n: 1, key: `${date} ${time} 화면 ${i % 40} › 목록` }
  }) }
  browser = await chromium.launch({
    // The page is answered here and not by the server, so Chrome would refuse its live notices (a web socket to this computer)
    args: ['--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'],
    ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
  })

  const measure = async (/** @type {string} */ name, /** @type {any[]} */ all) => {
    const start = all.length - MORE
    const state = { items: all.slice(0, start), next: start, writing: '', trimmed: 0, tick: 0, otherTick: 0 }
    const time = (/** @type {number} */ n) => new Date(Date.UTC(2026, 0, 3, 0, 0, n)).toISOString()
    const chat = () => ({ ...one, id: real.id, state: state.writing ? 'running' : 'idle', items: state.items, updated: time(state.tick), todos: [], changed: [], ...(state.trimmed && { trimmed: state.trimmed }) })
    const page = await /** @type {import('playwright-core').Browser} */ (browser).newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    const errors = /** @type {string[]} */ ([])
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(countRows, { rows: ROWS, texts: TEXTS })
    await page.route(`${base}/**`, async (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === `/api/agent-chats/${real.id}`) return route.fulfill({ json: { chat: chat() } })
      if (pathname === '/api/agent-chats') { const { items: _i, ...r } = row; return route.fulfill({ json: { chats: [{ ...r, id: real.id, state: 'idle', updated: time(state.tick) }, { ...other, updated: time(state.otherTick) }], limit: 8, app: true } }) }
      if (pathname === '/api/feedback/all') return route.fulfill({ json: feedback })
      if (pathname.startsWith('/api/')) return route.fallback()
      const file = path.join(dist, pathname === '/' ? 'index.html' : pathname)
      return file.startsWith(dist + path.sep) && fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 })
    })
    await page.goto(`${base}/#/agent/${real.id}`)
    await page.locator('[data-ui="대화 줄들"] > li').nth(20).waitFor()
    await wait(2500)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    const busy = async () => { const m = (await cdp.send('Performance.getMetrics')).metrics; return (m.find((x) => x.name === 'TaskDuration')?.value ?? 0) * 1000 }
    const say = (/** @type {object} */ event) => page.evaluate((e) => /** @type {any} */ (window).__events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(e) })), event)
    const rows = await page.locator('[data-ui="대화 줄들"] > li').count()
    /** One change on the screen: the rows drawn, or the time the page was busy (counting slows the page, so not both at once) */
    const step = async (/** @type {boolean} */ count, /** @type {() => object} */ change, /** @type {number} */ ms) => {
      await page.evaluate((on) => { const r = /** @type {any} */ (window).__rows; r.on = on; r.rows = r.texts = 0 }, count)
      const from = await busy()
      await say(change())
      await wait(ms)
      return (await busy()) - from
    }
    const add = () => {
      state.items = [...state.items, all[state.next++]]
      if (state.items.length > FULL) { state.trimmed += state.items.length - FULL; state.items = state.items.slice(-FULL) }
      state.tick++
      return { type: 'agent-chat', research: '_app', id: real.id }
    }
    const elsewhere = () => { state.otherTick++; return { type: 'agent-chat', research: '_app', id: other.id } }
    const write = () => { state.writing += '쓰는 중인 글 한 조각입니다. '; return { type: 'agent-draft', id: real.id, research: '_app', text: state.writing } }
    const out = { conversation: name, items: state.items.length, rows }
    for (const [label, change, ms] of /** @type {const} */ ([['one_item_added', add, 900], ['only_another_conversation', elsewhere, 900], ['writing', write, 250]])) {
      if (change === write) { state.writing = ' '; state.tick++; await say({ type: 'agent-chat', research: '_app', id: real.id }); await wait(1200) }
      await step(true, change, ms)
      const drawn = await page.evaluate(() => { const { rows, texts } = /** @type {any} */ (window).__rows; return { rows, texts } }), times = []
      if (change === add && !drawn.rows) throw new Error('The new item did not reach the screen: the live notices do not work')
      for (let i = 0; i < RUNS; i++) times.push(await step(false, change, ms))
      Object.assign(out, { [label]: { drawn, page_busy_ms: midMax(times) } })
    }
    if (errors.length) throw new Error(errors.join('\n'))
    await page.close()
    return out
  }
  /** @type {[string, any[]][]} */
  let sets = [['math', fakeItems('math', FULL)], ['usual', fakeItems('usual', FULL)], ['usual, full', fakeItems('usual', FULL + MORE)]]
  if (values.chats) {
    const dir = values.chats
    const read = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) } catch { return null } })
    const size = (/** @type {any} */ c) => c.items.reduce((/** @type {number} */ n, /** @type {any} */ i) => n + (i.kind === 'text' || i.kind === 'user' ? i.text.length : 0), 0)
    // The three conversations with the most text on the screen
    sets = read.filter((c) => c && Array.isArray(c.items) && c.items.length > 100).sort((a, b) => size(b) - size(a)).slice(0, 3).map((c, i) => [`real ${i + 1}, ${Math.round(size(c) / 1000)}k letters`, c.items])
  }
  for (const [name, items] of sets) console.log(JSON.stringify(await measure(name, items)))
} finally {
  await browser?.close()
  await stop(server)
  fs.rmSync(sandbox, { recursive: true, force: true })
}
