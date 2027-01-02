import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// Leaving a screen with text that could not be saved (12/22): the app asks first, keeps the text as a draft in the browser,
// and offers it again when the document opens. The same cases run on every kind of editor that uses autosave.ts.
// The original lost the text without a word: edit, save fails, click Home, come back.
// pnpm test:browser runs this. Against a sandbox that is already running: node scripts/shots/autosave-leave.mjs http://127.0.0.1:PORT
// Set RW_TEST_CASE to run a single named case.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
assert(process.argv[2], 'Usage: node scripts/shots/autosave-leave.mjs <loopback-sandbox-url>')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'The test requires a loopback sandbox URL')
const out = path.join(root, 'shots/autosave-leave')
await fs.mkdir(out, { recursive: true })

const api = await request.newContext({ baseURL: base.href, extraHTTPHeaders: { Origin: base.origin } })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Refusing to change a non-sandbox server')
const rid = registry.researches.find((r) => r.path?.endsWith('/sample-research'))?.id
assert(rid, 'The sample-research sandbox fixture is missing')
const project = `/api/researches/${encodeURIComponent(rid)}`

/** One document: where it opens, how the server reads and writes it, and which element holds the editor */
const part = (name, file, pencil) => ({
  name, pencil, url: `#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(file)}`, pane: '[data-ui="원고 장"]',
  get: `${project}/manuscript/part?file=${encodeURIComponent(file)}`, put: `${project}/manuscript/part`, field: 'content', extra: { file },
})
const note = part('note', 'workbench/notes/kempe-recoloring/note.md', true)
const chapter = part('chapter', 'docs/note/chapters/02-five-color.tex', false)
const statement = { name: 'statement', pencil: false, url: `#/r/${encodeURIComponent(rid)}/s/five-color`, pane: '[data-ui="진술"]', get: `${project}/statements/five-color`, put: `${project}/statements/five-color`, field: 'content', extra: {} }
const targets = [
  note, chapter, statement,
  { name: 'concept', pencil: true, url: '#/library/t/planar-graph', pane: '[data-ui="개념노트"]', get: '/api/concepts/planar-graph', put: '/api/concepts/planar-graph', field: 'body', extra: {} },
  { name: 'latex-concept', pencil: false, url: '#/library/t/euler-formula', pane: '[data-ui="지식 보기"]', get: '/api/library/notes/concept/euler-formula', put: '/api/library/notes/concept/euler-formula', field: 'content', extra: {} },
]
// The sample library has no Markdown literature note. To run the cases on one, add papers/<id>.md to the sandbox library and set RW_TEST_PAPER=<id>
const paper = process.env.RW_TEST_PAPER
if (paper) targets.push({ name: 'paper', pencil: true, url: `#/r/${encodeURIComponent(rid)}/p/${paper}`, pane: '[data-ui="문헌노트"]', get: `/api/library/notes/paper/${paper}`, put: `/api/library/notes/paper/${paper}`, field: 'content', extra: {} })
const STATE = { saved: '저장됨', error: '저장 실패', conflict: '저장 멈춤' }
const read = async (T) => {
  const res = await api.get(T.get)
  assert(res.ok(), `Read returned ${res.status()}`)
  const d = await res.json()
  return { text: d[T.field], hash: d.hash }
}
const write = async (T, text) => {
  const res = await api.put(T.put, { data: { ...T.extra, [T.field]: text, baseHash: (await read(T)).hash } })
  assert(res.ok(), `Sandbox write returned ${res.status()}: ${await res.text()}`)
}

const browser = await caseBrowser(chromium)
const failed = []
let ran = 0

/** Opens the document and returns the controls the cases use */
async function open(T, page) {
  await page.goto(`${base.href}${T.url}`)
  const pane = page.locator(T.pane).filter({ visible: true }).first()
  const editor = pane.locator('.cm-content[contenteditable="true"]')
  const offer = page.locator('[data-ui="저장하지 못한 글"]').filter({ visible: true })
  return {
    page, pane, editor, offer,
    edit: async () => {
      if (T.pencil) await pane.locator('[data-ui="고치기"]').click()
      await editor.waitFor({ state: 'visible' })
    },
    /** Types a line at the end of the text */
    type: async (line) => {
      await editor.click()
      await editor.press('ControlOrMeta+End')
      await page.keyboard.insertText(`\n${line}`)
    },
    state: (s) => pane.getByText(new RegExp(`^${STATE[s]}`)).first().waitFor({ state: 'visible' }),
    shows: (line) => editor.getByText(line).first().waitFor({ state: 'attached' }),
    home: () => page.locator('[data-ui="제목줄"] [data-ui="홈"]').click(),
    left: () => page.getByText('저장하지 못한 글을 이 브라우저에 초안으로 남겼습니다').first().waitFor({ state: 'visible' }),
    ask: page.getByRole('dialog', { name: '저장하지 못한 글이 있습니다. 이 화면을 떠날까요?' }),
  }
}
/** Saves of this document fail while on() is true */
async function failSaves(T, page, on) {
  let count = 0
  await page.route(`${base.origin}${T.put}`, async (route) => {
    if (route.request().method() !== 'PUT' || !on()) return route.continue()
    count++
    return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'injected save failure' }) })
  })
  return () => count
}
const atHome = (page) => page.waitForFunction(() => location.hash === '#/' || location.hash === '')
const until = async (fn, message) => {
  for (const end = Date.now() + 10_000; Date.now() < end;) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}

async function caseOf(name, T, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  ran++
  const before = await read(T)
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })
  await context.addInitScript(() => {
    if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' }))
    localStorage.setItem('rw-note-edit-view', JSON.stringify('source'))
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  try {
    await run(page, `RW_LEAVE_${Date.now()}`, before.text)
    console.log(`PASS ${name}`)
  } catch (e) {
    failed.push(name)
    await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {})
    console.error(`FAIL ${name}: ${e.message}`)
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close()
    if ((await read(T)).text !== before.text) await write(T, before.text)
  }
}

try {
  for (const T of targets) {
    await caseOf(`${T.name}-failed-save-leave-restore`, T, async (page, mark, text0) => {
      let failing = true
      const tries = await failSaves(T, page, () => failing)
      let ui = await open(T, page)
      await ui.edit()
      await ui.type(mark)
      await ui.state('error')
      const before = tries()
      await ui.home()
      await ui.ask.waitFor({ state: 'visible' })
      assert(tries() > before, 'Leaving did not try to save again')
      await page.screenshot({ path: `${out}/${T.name}-ask.png` })
      await ui.ask.getByRole('button', { name: '취소' }).click()
      assert(page.url().endsWith(T.url), 'Cancel left the screen')
      await ui.shows(mark)
      await ui.home()
      await ui.ask.getByRole('button', { name: '떠나기' }).click()
      await atHome(page)
      await ui.left() // the save tried while leaving has failed too
      assert.equal((await read(T)).text, text0, 'A rejected save changed the file')
      // Come back in a new page load: the draft must not live in memory only
      failing = false
      await page.goto('about:blank')
      ui = await open(T, page)
      await ui.offer.waitFor({ state: 'visible' })
      await page.screenshot({ path: `${out}/${T.name}-offer.png` })
      await ui.offer.locator('[data-ui="남은 글 복원"]').click()
      await ui.shows(mark)
      await until(async () => (await read(T)).text.includes(mark), 'The restored text was not saved')
      await ui.state('saved')
      assert.equal(await ui.offer.count(), 0, 'The offer stayed after the text was saved')
      assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('rw-draft-')).length), 0, 'The draft stayed after the text was saved')
    })

    await caseOf(`${T.name}-conflict-leave-restore`, T, async (page, mark, text0) => {
      const outside = `${text0.trimEnd()}\n${mark}_OUTSIDE\n`
      let ui = await open(T, page)
      await ui.edit()
      await page.route(`${base.origin}${T.put}`, async (route) => {
        if (route.request().method() === 'PUT' && !(await read(T)).text.includes(`${mark}_OUTSIDE`)) await write(T, outside)
        return route.continue()
      })
      await ui.type(`${mark}_MINE`)
      await ui.state('conflict')
      await ui.home()
      await ui.ask.getByRole('button', { name: '떠나기' }).click()
      await atHome(page)
      ui = await open(T, page)
      await ui.offer.getByText('그 뒤에 파일이 바뀌어').waitFor({ state: 'visible' })
      await ui.offer.locator('[data-ui="남은 글 복원"]').click()
      await ui.shows(`${mark}_MINE`)
      await ui.state('conflict')
      await page.waitForTimeout(1200)
      assert.equal((await read(T)).text, outside, 'Restoring overwrote the newer file')
      await ui.pane.getByRole('button', { name: '파일 다시 읽기', exact: true }).first().click()
      await ui.pane.getByText(/^저장 멈춤/).first().waitFor({ state: 'hidden' })
      assert.equal(await ui.offer.count(), 0, 'The discarded draft was offered again')
      assert.equal((await read(T)).text, outside, 'Reload rewrote the file')
    })

    await caseOf(`${T.name}-save-fails-after-leaving`, T, async (page, mark) => {
      let failing = true
      await failSaves(T, page, () => failing)
      let ui = await open(T, page)
      await ui.edit()
      await ui.type(mark)
      await ui.home() // before the 800 ms autosave: nothing has failed yet, so nothing is asked
      await atHome(page)
      await ui.left()
      failing = false
      ui = await open(T, page)
      await ui.offer.locator('[data-ui="남은 글 버리기"]').click()
      await page.getByRole('dialog').getByRole('button', { name: '버리기' }).click()
      await ui.offer.waitFor({ state: 'detached' })
      assert(!(await read(T)).text.includes(mark), 'The discarded text was saved')
    })

    await caseOf(`${T.name}-retry-on-leave`, T, async (page, mark) => {
      let failing = true
      await failSaves(T, page, () => failing)
      const ui = await open(T, page)
      await ui.edit()
      await ui.type(mark)
      await ui.state('error')
      failing = false
      await ui.home()
      await atHome(page)
      assert.equal(await ui.ask.count(), 0, 'Asked although the text was saved')
      assert((await read(T)).text.includes(mark), 'The retry did not save the text')
    })
  }

  await caseOf('native-back-asks', note, async (page, mark) => {
    await failSaves(note, page, () => true)
    await page.goto(base.href)
    await atHome(page)
    const ui = await open(note, page)
    await ui.edit()
    await ui.type(mark)
    await ui.state('error')
    await page.evaluate(() => history.back())
    await ui.ask.getByRole('button', { name: '취소' }).click()
    assert(page.url().endsWith(note.url), 'Back left the screen')
    await ui.shows(mark)
    await page.evaluate(() => history.back())
    await ui.ask.getByRole('button', { name: '떠나기' }).click()
    await atHome(page)
  })

  // The app reads the file again after an outside change; text typed while that read is on its way must stay
  for (const T of [chapter, statement]) await caseOf(`${T.name}-typed-during-reread`, T, async (page, mark, text0) => {
    const ui = await open(T, page)
    await ui.edit()
    let release = () => {}
    const gate = new Promise((r) => { release = () => r(undefined) })
    let reads = 0
    await page.route((u) => u.pathname + u.search === T.get, async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const response = await route.fetch()
      reads++
      await gate
      return route.fulfill({ response })
    })
    const outside = `${text0.trimEnd()}\n${mark}_OUTSIDE\n`
    await write(T, outside)
    // Project chapters outside workbench/ send no file event, so the menu starts that read
    await page.waitForTimeout(1500)
    if (!reads) {
      await ui.pane.getByRole('button', { name: '더 보기' }).first().click()
      await page.getByRole('menuitem', { name: '파일 다시 읽기' }).click()
    }
    await until(() => reads > 0, 'The file was not read again')
    await ui.type(`${mark}_TYPED`)
    release()
    await ui.state('conflict')
    await ui.shows(`${mark}_TYPED`)
    assert.equal((await read(T)).text, outside, 'The typed text overwrote the outside change')
  })
  // The server went away and came back (1/2): the app sends the failed text again, with no further key.
  // The original kept "저장 실패" until the next key, so an agent read the old file.
  await caseOf('note-failed-save-resent-on-reconnect', note, async (page, mark) => {
    const sockets = []
    await page.routeWebSocket((u) => u.pathname === '/api/events', (ws) => { ws.connectToServer(); sockets.push(ws) })
    let failing = true
    const tries = await failSaves(note, page, () => failing)
    const ui = await open(note, page)
    await ui.edit()
    await until(() => sockets.length > 0, 'The page did not open the live connection')
    await ui.type(mark)
    await ui.state('error')
    const before = tries()
    await page.waitForTimeout(2000)
    assert.equal(tries(), before, 'The app sent the failed text again while the connection was up')
    failing = false
    // The live connection drops; the app connects again by itself
    for (const ws of sockets.splice(0)) await ws.close()
    await ui.state('saved')
    assert((await read(note)).text.includes(mark), 'The text typed while the server was away is not in the file')
  })
} finally {
  await browser.close()
  await api.dispose()
}
assert(ran, `No case is named ${process.env.RW_TEST_CASE}`)
console.log(`${ran - failed.length}/${ran} passed`)
process.exit(failed.length ? 1 : 0)
