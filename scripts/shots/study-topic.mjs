import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 공부의 주제 목록과 주제 화면 (명세 181): 왼쪽 탭의 최근 주제, 목차와 내용의 스크롤, 접은 위 칸, 에이전트가 받는 설명, 주제와 장이 많을 때 넘치지 않는지.
// 새 주제 하나를 만들어 그것으로 본다. 예제의 주제는 바꾸지 않는다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/study-topic.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/study-topic.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/study-topic')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const LONG = 'A very long name that has to be cut somewhere because no column is wide enough to hold all of it'
const chapters = Array.from({ length: 40 }, (_, i) => ({ title: i === 7 ? LONG : `Sample part ${i + 1}`, group: i < 20 ? 'First half' : `Second half, ${LONG}` }))
const made = await api.post('/api/library/study', { data: { title: `Long sample. ${LONG}`, summary: LONG, chapters } })
assert(made.ok(), await made.text())
const { id } = await made.json()
const book = await (await api.get(`/api/library/study/${id}`)).json()
const saved = await api.put(`/api/library/study/${id}`, { data: { baseHash: book.hash, about: { goal: ['Recall the marker phrase'], level: ['Knows nothing yet'] }, do: [{ text: LONG }] } })
assert(saved.ok(), await saved.text())
const projects = (await (await api.get('/api/researches')).json()).researches
let rid = '', output
for (const p of projects) { const r = await api.get(`/api/researches/${p.id}/outputs`); const o = r.ok() && (await r.json()).outputs?.[0]; if (o) { rid = p.id; output = o; break } }
assert(output, 'The sample has no output')
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, options, body) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const ui = (n) => page.locator(`[data-ui="${n}"]`)
  const open = (hash) => page.goto(new URL(`#/library/study${hash}`, base).href)
  try { await body({ page, ui, open }); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}

/** 옆으로 넘친 칸의 이름. 글을 말줄임으로 자르는 칸은 넘친 것이 아니다 */
const spilled = (page) => page.evaluate(() => {
  const main = document.querySelector('[data-ui="공부"]:is(main)')
  if (!main) return ['no study screen']
  const right = main.getBoundingClientRect().right
  return [document.documentElement, ...main.querySelectorAll('*')].filter((el) => {
    if (el === document.documentElement) return el.scrollWidth > window.innerWidth
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.right > right + 1 && !el.closest('.st-name, .st-title, small, b')
  }).map((el) => el.className || el.tagName).slice(0, 5)
})

await caseOf('study-recent', {}, async ({ page, ui, open }) => {
  await open('')
  const row = ui('공부 목록 줄'), recent = ui('공부 최근 주제 줄')
  await row.click()
  await recent.first().waitFor()
  assert.equal(new URL(page.url()).hash, '#/library/study/list')
  assert(await recent.count() <= 5)
  await row.click()
  await recent.first().waitFor({ state: 'detached' })
})

await caseOf('study-panes', { viewport: { width: 1200, height: 1000 } }, async ({ page, ui, open }) => {
  await open(`/${id}`)
  await ui('장 줄').nth(9).click()
  await ui('장 내용').getByRole('heading', { name: '10. Sample part 10' }).waitFor()
  assert.equal(new URL(page.url()).hash, `#/library/study/${id}/10`)
  // 목차를 끝까지 내려도 내용과 머리는 그대로다
  const top = () => ui('장 내용').evaluate((el) => el.getBoundingClientRect().top)
  const before = await top(), list = page.locator('.st-chapters-list')
  const moved = await list.evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop })
  assert(moved > 0, 'The outline does not scroll')
  assert.equal(await top(), before)
  // 다른 과목은 접혀 있고, 누르면 펼쳐진다
  assert.equal(await ui('장 줄').count(), 20)
  await ui('과목 줄').nth(1).click()
  assert.equal(await ui('장 줄').count(), 40)
})

// 목차는 왼쪽 사이드바의 「목차」 보기에 있다. 주제를 열면 늘 목차부터이고, 그동안 고른 보기는 다른 화면에 남지 않는다 (2027-01-01 사용자 결정)
await caseOf('study-side-outline', { viewport: { width: 1440, height: 900 } }, async ({ page, ui, open }) => {
  const side = ui('공부 목록'), views = side.getByRole('tab')
  await open('')
  await ui('공부 줄').waitFor()
  await open(`/${id}`)
  await side.locator('[data-ui="공부 목차"]').waitFor()
  assert.equal(await ui('공부 목차').count(), 1, 'The outline shows twice')
  await ui('공부 주제 줄').nth(1).click()
  await page.waitForFunction((to) => location.hash === to, `#/library/study/${id}/refs`)
  // 「목록」으로 바꾸면 장을 옮겨도 목록이고, 다른 주제를 열면 다시 목차다
  await views.first().click()
  await ui('공부 줄').waitFor()
  assert.equal(await ui('공부 목차').count(), 0)
  await open(`/${id}/3`)
  await ui('장 내용').waitFor()
  assert.equal(await ui('공부 목차').count(), 0)
  await open('/graph-theory')
  await ui('공부 목차').waitFor()
  await open('')
  await ui('공부 줄').waitFor()
  // 사이드바를 닫으면 목차도 닫히고, 열면 돌아온다
  await open(`/${id}`)
  await ui('공부 목차').waitFor()
  await ui('사이드바 켜고 끄기').click()
  await ui('공부 목차').waitFor({ state: 'detached' })
  await ui('장 내용').waitFor()
  await ui('사이드바 켜고 끄기').click()
  await ui('공부 목차').waitFor()
})

await caseOf('study-fold', {}, async ({ page, ui, open }) => {
  await open(`/${id}`)
  await ui('위 칸 접기').click()
  await ui('접은 위 칸').waitFor()
  await open('/graph-theory')
  await ui('접은 위 칸').waitFor()
  await page.reload()
  await ui('접은 위 칸').waitFor()
  await ui('위 칸 접기').click()
  await ui('위 칸').waitFor()
})

// 카드의 ⋯: 눌러도 주제가 열리지 않고, 보관하면 현황에서 빠져 목록의 「보관」에 있고, 지운 주제는 되돌리거나 되살린다 (12/31)
await caseOf('study-shelf', {}, async ({ page, ui, open }) => {
  const title = 'Shelf sample', made = await api.post('/api/library/study', { data: { title, chapters: ['One'] } })
  assert(made.ok(), await made.text())
  const block = page.locator(`[data-ui="공부 주제 블럭"][data-ui-item="${title}"]`), menu = block.locator('[data-ui="공부 주제 메뉴"]')
  const books = async () => (await (await api.get('/api/library/study')).json()).books.filter((b) => b.title === title)
  await open('/list')
  await menu.click()
  assert.equal(new URL(page.url()).hash, '#/library/study/list')
  await ui('공부 주제 고치기').click()
  await ui('공부 주제 고치기 창').getByRole('button', { name: '취소' }).click()
  await ui('공부 주제 고치기 창').waitFor({ state: 'detached' })
  assert.equal(new URL(page.url()).hash, '#/library/study/list')
  await menu.click()
  await ui('공부 주제 보관').click()
  await block.waitFor({ state: 'detached' })
  assert.equal((await books())[0].archived, true)
  await open('')
  await ui('공부 현황').getByText('모든 주제', { exact: true }).waitFor()
  assert.equal(await ui('공부 현황').getByText(title).count(), 0)
  await open('/list')
  await ui('공부 보관 칸').click()
  await page.screenshot({ path: `${out}/shelf.png` })
  await menu.click()
  await ui('공부 주제 꺼내기').click()
  await ui('공부 보관 칸').waitFor({ state: 'detached' })
  await block.waitFor()
  // 알림의 되돌리기
  await menu.click()
  await ui('공부 주제 지우기').click()
  await block.waitFor({ state: 'detached' })
  assert.equal((await books()).length, 0)
  await page.getByRole('button', { name: '되돌리기' }).last().click()
  await block.waitFor()
  // 주제 화면에서 지우면 목록으로 가고, 「지운 주제」에서 되살린다
  await block.click()
  await ui('공부 주제 머리').locator('[data-ui="공부 주제 메뉴"]').click()
  await ui('공부 주제 지우기').click()
  await ui('지운 주제').getByRole('button').first().click()
  await page.screenshot({ path: `${out}/trash.png` })
  await ui('공부 주제 되살리기').first().click()
  await block.waitFor()
  assert.equal((await books()).length, 1)
})

// 이 주제에서 새로 여는 대화는 주제 설명을 함께 보낸다. 보내기 요청은 서버에 가지 않게 막는다
await caseOf('study-brief', {}, async ({ page, ui, open }) => {
  await open(`/${id}/refs`)
  await ui('자료 부탁').click()
  let sent = ''
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.continue()
    sent += req.postData() ?? ''
    return route.fulfill({ status: 500, json: { error: 'browser test' } })
  })
  const send = page.getByRole('button', { name: '보내기', exact: true }).filter({ visible: true }).last()
  await send.click()
  await page.waitForFunction(() => true)
  for (let i = 0; i < 40 && !sent.includes('Recall the marker phrase'); i++) await page.waitForTimeout(100)
  assert(sent.includes('Recall the marker phrase'), 'The new conversation did not carry the description')
})

// 올리거나 끌어 놓은 파일은 주제가 가지고, 장의 카드를 누르면 공부 안에서 열린다 (2027-01-01)
await caseOf('study-files', {}, async ({ page, ui, open }) => {
  await open(`/${id}/6`)
  const sec = ui('공부 노트와 작업물')
  await sec.getByRole('button', { name: '공부 노트나 작업물 추가' }).click()
  const chooser = page.waitForEvent('filechooser')
  await ui('파일 올리기').click()
  await (await chooser).setFiles([{ name: 'first.md', mimeType: 'text/markdown', buffer: Buffer.from('# First upload') }])
  await sec.getByText('first.md').first().waitFor()
  await sec.getByText('이 공부 주제').first().waitFor()
  const drag = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['dropped'], 'second.txt', { type: 'text/plain' })); return d })
  await sec.dispatchEvent('dragenter', { dataTransfer: drag })
  await sec.locator('[data-ui="파일 놓을 곳"]').waitFor()
  await page.screenshot({ path: `${out}/file-drop.png` })
  await sec.dispatchEvent('drop', { dataTransfer: drag })
  await sec.getByText('second.txt').first().waitFor()
  await sec.locator('[data-ui="파일 놓을 곳"]').waitFor({ state: 'detached' })
  await sec.locator('[data-ui="작업물 카드"][data-ui-item="first.md"]').click()
  await ui('공부 파일').getByText('First upload').waitFor()
  assert(decodeURIComponent(new URL(page.url()).hash).startsWith(`#/library/study/${id}/file/`))
  assert.deepEqual(await spilled(page), [])
  await ui('주제로 돌아가기').click()
  await ui('공부 주제').waitFor()
})

// 장에 이은 작업물은 그 장에 카드로 보이고 앱 안에서 열린다. 읽을 것에는 섞이지 않고, 지운 작업물은 이름이 남는다 (C7)
await caseOf('study-outputs', {}, async ({ page, ui, open }) => {
  await open(`/${id}/5`)
  const sec = ui('공부 노트와 작업물'), dialog = ui('장 작업물 추가 창')
  await sec.getByText('이 장에서 정리한 노트와 만든 작업물이 여기에 쌓입니다.').waitFor()
  await sec.getByRole('button', { name: '공부 노트나 작업물 추가' }).click()
  await ui('작업물 고르기').click()
  await dialog.locator(`[data-ui="작업물이 있는 곳"][data-ui-item="${projects.find((p) => p.id === rid).title}"]`).click()
  await dialog.getByRole('searchbox').fill(output.name)
  await ui('추가할 작업물').locator('[data-ui="작업물 카드"]').first().click()
  await page.screenshot({ path: `${out}/output-dialog.png` })
  await dialog.getByRole('button', { name: '추가', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await sec.getByText(output.name).first().waitFor()
  const now = await (await api.get(`/api/library/study/${id}`)).json()
  assert.deepEqual(now.chapters[4].read.map((r) => [r.text, r.url, r.done]), [[output.name, `#/r/${rid}/outputs/${output.id}`, true]])
  const kept = await api.put(`/api/library/study/${id}`, { data: { baseHash: now.hash, chapters: now.chapters.map((c, was) => ({ was, title: c.title, ...(c.group && { group: c.group }), state: c.state, goals: c.goals, concepts: [], do: [], read: was === 4 ? [...c.read.map(({ text, url, done }) => ({ text, url, done })), { text: 'gone.png', url: `#/r/${rid}/outputs/2026-01-01-gone`, done: true }] : [] })) } })
  assert(kept.ok(), await kept.text())
  await page.reload()
  const gone = sec.locator('[data-ui="없는 작업물"]')
  await gone.getByText('작업물을 찾지 못했습니다').waitFor()
  await sec.getByText(output.name).first().waitFor()
  assert.equal(await ui('공부 읽을 것 줄').count(), 0)
  await page.screenshot({ path: `${out}/outputs.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await gone.scrollIntoViewIfNeeded()
  assert.deepEqual(await spilled(page), [])
  await page.screenshot({ path: `${out}/outputs-phone.png` })
  await page.setViewportSize({ width: 1200, height: 800 })
  await gone.getByRole('button').click()
  await page.getByRole('menuitem', { name: '이 장에서 제거' }).click()
  await gone.waitFor({ state: 'detached' })
  await sec.getByText(output.name).first().click()
  await page.waitForURL((u) => u.hash === `#/r/${rid}/outputs/${output.id}`)
  await ui('작업물 탭').waitFor()
})

// 읽을 것에 더한 노트는 칩으로 보이고 앱 안에서 열린다 (명세 175 C8)
await caseOf('study-read-note', {}, async ({ page, ui, open }) => {
  const notes = await (await api.get(`/api/researches/${rid}/notes`)).json(), note = (notes.notes ?? notes)[0]
  await open(`/${id}/plan`)
  await ui('주제 읽을 것').getByRole('button', { name: '읽을 것 추가' }).click()
  const dialog = ui('읽을 것 추가 창')
  await dialog.locator('select').selectOption({ index: 3 })
  await dialog.getByRole('searchbox').fill(note.title)
  await dialog.locator(`[data-ui="추가할 노트 줄"][data-ui-item="${note.title}"]`).first().click()
  await page.screenshot({ path: `${out}/read-dialog.png` })
  await dialog.getByRole('button', { name: '추가', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  const chip = ui('주제 읽을 것').locator('.doc-chip')
  await chip.first().waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.deepEqual(await spilled(page), [])
  await page.setViewportSize({ width: 1200, height: 800 })
  await chip.first().click()
  await page.waitForURL((u) => u.hash.startsWith(`#/r/${rid}/w/`))
})

// 작업물의 ⋯에서 새 「모음」을 만들고, 장을 끝내면 공부 현황에 공부한 것으로 나온다 (명세 175 C9)
await caseOf('study-collection', {}, async ({ page, ui, open }) => {
  await page.goto(new URL(`#/r/${rid}/outputs/${output.id}`, base).href)
  await ui('작업물 탭').locator('[data-ui="막대 메뉴"]').click()
  await ui('공부에 추가').click()
  const dialog = ui('공부에 추가 창')
  await dialog.getByRole('button', { name: '새 모음' }).click()
  await dialog.getByLabel('모음 이름').fill('Collection sample')
  await dialog.getByLabel('첫 장 이름').fill('The plot')
  await page.screenshot({ path: `${out}/collection-dialog.png` })
  await dialog.getByRole('button', { name: '추가', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  const made = (await (await api.get('/api/library/study')).json()).books.find((b) => b.title === 'Collection sample')
  assert.equal(made.kind, '모음')
  await open(`/${made.id}/1`)
  await ui('공부 노트와 작업물').getByText(output.name).first().waitFor()
  await ui('장 상태').getByRole('button', { name: '끝' }).click()
  await open('')
  await page.locator('[data-ui="공부 주제 카드"][data-ui-item="Collection sample"]').getByText('The plot').waitFor()
  // 마친 장뿐인 주제가 첫 카드로 남으면 아래 카드 검사가 남은 장을 찾지 못한다
  assert((await api.delete(`/api/library/study/${made.id}`)).ok())
})

// 개념노트를 사본에서 고치고 반영한다. 그사이 개념노트가 바뀌었으면 바뀐 글을 보고 나서야 반영된다 (명세 175 PR 2, C5 · C6)
await caseOf('study-note-copy', { viewport: { width: 1200, height: 900 } }, async ({ page, ui, open }) => {
  const docs = '/api/researches/_library/docs', NOTE = 'planar-graph', url = (doc) => `${docs}/body?doc=${encodeURIComponent(doc)}`
  const read = async (doc) => (await api.get(url(doc))).json()
  const save = async (doc, body) => { const r = await api.put(`${docs}/body`, { data: { doc, body, baseHash: (await read(doc)).hash } }); assert(r.ok(), await r.text()) }
  // 다른 노트(Discharging method)가 끼워 넣은 블록이 이 노트에 있다
  const BLOCK = '\n> [!lemma] Faces\n> Every face has a boundary.\n\n<!-- rw-claim: fc3a7 -->\n', OTHER = 'discharging-method'
  const was = (await read(NOTE)).body, other = (await read(OTHER)).body, first = was + BLOCK
  await save(NOTE, first)
  await save(OTHER, `${other}\n![[Planar graph#^fc3a7]]\n`)
  const card = page.locator('[data-ui="장 노트"][data-ui-item="Planar graph"]'), dialog = ui('노트 옮기기 창')
  const menu = async (name) => { await card.locator('[data-ui="장 노트 메뉴"]').click(); await page.getByRole('menuitem', { name }).click() }
  const openMove = async () => { await page.locator('[data-ui="개념노트"] [data-ui="더 보기 메뉴"]').click(); await ui('노트 옮기기').last().click(); await ui('바뀌는 글').waitFor() }
  const fits = async (name) => {
    for (const [size, viewport] of Object.entries({ wide: { width: 1200, height: 900 }, phone: { width: 390, height: 844 } })) for (const colorScheme of ['light', 'dark']) {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      const wide = await dialog.evaluate((el) => [el, ...el.querySelectorAll('.mv-two, .mv-right, .mv-left, .mv-text')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.className))
      assert.deepEqual(wide, [], `${name} ${size}`)
      await page.screenshot({ path: `${out}/${name}-${size}-${colorScheme}.png` })
    }
    await page.setViewportSize({ width: 1200, height: 900 })
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  }
  await open('/graph-theory/1')
  await menu('공부 노트에서 수정')
  await ui('공부 노트 표시').getByText('「Planar graph」의 사본').waitFor()
  const copy = decodeURIComponent(new URL(page.url()).hash.split('/note/')[1] ?? '')
  await save(copy, first.replace('without crossing edges', 'so that edges meet only at their ends') + '- Every subgraph of a planar graph is planar.\n')
  assert.equal((await read(NOTE)).body, first)
  await open('/graph-theory/1')
  await card.getByText('지식에는 아직 반영 안 함').waitFor()
  await card.getByText('edges meet only').waitFor()
  await card.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${out}/copy-card.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await card.scrollIntoViewIfNeeded()
  assert.deepEqual(await spilled(page), [])
  await page.screenshot({ path: `${out}/copy-card-phone.png` })
  await page.setViewportSize({ width: 1200, height: 900 })
  await card.locator('.doc-chip').first().click()
  await openMove()
  await dialog.locator('.nh-del', { hasText: 'without crossing' }).waitFor()
  await dialog.locator('.nh-ins', { hasText: 'Every subgraph' }).waitFor()
  await dialog.locator('.mv-same').first().waitFor()
  assert.equal(await dialog.locator('[data-ui="옮길 곳"]').first().getAttribute('aria-pressed'), 'true')
  await fits('copy-move')
  await dialog.getByRole('button', { name: '취소' }).click()
  // 그사이 개념노트가 바뀌었다
  await save(NOTE, `${first}\nWritten elsewhere.\n`)
  await openMove()
  await dialog.getByText('바뀌어 반영하지 않습니다').waitFor()
  assert(await ui('노트 옮기기 확인').isDisabled())
  await fits('copy-changed')
  await ui('바뀐 글 확인').click()
  await dialog.locator('.nh-del', { hasText: 'Written elsewhere' }).waitFor()
  await ui('노트 옮기기 확인').getByText('반영하고 확인함').click()
  await page.waitForURL((u) => u.hash.startsWith(`#/library/t/${NOTE}`))
  const done = await read(NOTE)
  assert(done.body.includes('Every subgraph') && done.review === 'ok', JSON.stringify(done.review))
  // 되돌리면 사본이 돌아온다
  await page.getByRole('button', { name: '되돌리기' }).click()
  await ui('공부 노트 표시').waitFor()
  assert((await read(NOTE)).body.includes('Written elsewhere'))
  // 사본에서 그 블록을 지우면 반영하기 전에 끊기는 링크를 보인다
  await save(copy, (await read(copy)).body.replace(BLOCK, '\n'))
  await page.reload()
  await openMove()
  await dialog.getByText('끊기는 링크').waitFor()
  await dialog.locator('.mv-line', { hasText: 'Discharging method' }).getByText('블록이 보이지 않음').waitFor()
  await fits('copy-breaks')
  await dialog.getByRole('button', { name: '취소' }).click()
  await save(NOTE, was)
  await save(OTHER, other)
  assert((await api.delete(`${docs}?doc=${encodeURIComponent(copy)}`)).ok())
})

// 여러 줄로 적은 학습 목표가 그려지고, 설명 수정과 목차 수정을 거쳐도 줄이 그대로인지 (2027-01-01 피드백)
await caseOf('study-markdown', {}, async ({ page, ui, open }) => {
  const read = async () => (await api.get(`/api/library/study/${id}`)).json()
  const code = 'Write **code**\n```python\na = 1\nb = 2\n```'
  await open(`/${id}/9`)
  const sec = ui('주제 학습 목표')
  await sec.getByRole('button', { name: '학습 목표 추가' }).click()
  const box = sec.getByRole('textbox')
  await box.pressSequentially('Write **code**')
  await page.keyboard.press('Shift+Enter')
  await box.pressSequentially('```python')
  for (const line of ['a = 1', 'b = 2', '```']) { await page.keyboard.press('Enter'); await box.pressSequentially(line) }
  await page.screenshot({ path: `${out}/goal-add.png` })
  await page.keyboard.press('Enter')
  await sec.locator('.memo-pre').waitFor()
  await sec.locator('strong', { hasText: 'code' }).waitFor()
  assert.deepEqual((await read()).chapters[8].goals, [code])
  // 설명: 코드 블록은 윗줄의 항목에 이어진다
  await open(`/${id}/about`)
  await ui('설명 고치기').click()
  const goal = ui('설명 고치는 칸').getByRole('textbox').first()
  await goal.fill(`Recall the marker phrase\n${code}\nLast`)
  await page.screenshot({ path: `${out}/about-edit.png` })
  await ui('설명 고치는 칸').getByRole('button', { name: '저장' }).click()
  await ui('설명 고치기').waitFor()
  assert.deepEqual((await read()).about.goal, ['Recall the marker phrase', code, 'Last'])
  // 목차 수정: 다른 목표를 더해도 있던 여러 줄은 그대로다
  await ui('목차 고치기').click()
  const row = ui('장 고치기 줄').nth(8)
  await row.getByRole('button', { name: '펼치기' }).click()
  await row.getByRole('button', { name: '＋ 학습 목표' }).click()
  await row.getByRole('textbox', { name: '학습 목표' }).last().fill('Second')
  await page.screenshot({ path: `${out}/outline-edit.png` })
  await page.getByRole('dialog').getByRole('button', { name: '저장' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.deepEqual((await read()).chapters[8].goals, [code, 'Second'])
})

// 양쪽 패널을 연 1440 화면에서도 큰 카드 셋이 한 줄이고, 카드가 200px보다 좁아질 폭에서는 둘, 폰에서는 하나다 (12/31 사용자 결정)
await caseOf('study-cards-row', { viewport: { width: 1440, height: 900 } }, async ({ page, ui, open }) => {
  await open('')
  await ui('공부 주제 카드').nth(2).waitFor()
  // 마친 장의 칸은 남은 장의 칸보다 짙다 (1/1: 문제 차례와 CSS 이름이 겹쳐 마친 장이 남은 장처럼 보였다)
  const fills = await page.locator('.st-cards .st-steps').first().evaluate((el) => ['.done', 'i[class=""]'].map((x) => { const e = el.querySelector(x); return e && getComputedStyle(e).backgroundColor }))
  assert(fills[0] && fills[1] && fills[0] !== fills[1], `done and left chapters look the same: ${fills}`)
  await ui('오른쪽 레일').locator('button[data-mode="info"]').click()
  await page.waitForFunction(() => (document.querySelector('.st-cards')?.clientWidth ?? 752) < 752)
  // 처음은 패널을 연 그대로 보고, 다음은 카드 자리의 폭을 정해 놓고 본다. 632는 셋이 놓이는 가장 좁은 폭이다
  for (const [width, row] of [[0, 3], [680, 3], [632, 3], [620, 2], [500, 2], [340, 1]]) {
    if (width) await ui('공부 현황').evaluate((el, w) => { el.style.width = `${w}px` }, width)
    const tops = await ui('공부 주제 카드').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
    assert.equal(tops.filter((y) => y === tops[0]).length, row, `cards in a row at ${width || 'open panels'}`)
  }
})

const SIZES = { wide: { width: 1440, height: 900 }, small: { width: 1200, height: 735 }, narrow: { width: 900, height: 735 }, phone: { width: 390, height: 844 } }
for (const [size, viewport] of Object.entries(SIZES)) for (const colorScheme of size === 'wide' || size === 'phone' ? ['light', 'dark'] : ['light']) {
  await caseOf(`study-fits-${size}-${colorScheme}`, { viewport, colorScheme }, async ({ page, ui, open }) => {
    let many = 60
    await page.route((url) => url.pathname === '/api/library/study', async (route) => {
      const response = await route.fetch(), json = await response.json()
      const one = json.books.find((b) => b.id === id)
      return route.fulfill({ response, json: { ...json, books: Array.from({ length: many }, (_, i) => ({ ...one, id: `${id}-${i}` })) } })
    })
    await open('/list')
    await ui('공부 주제 블럭').nth(59).waitFor()
    assert.deepEqual(await spilled(page), [])
    await page.screenshot({ path: `${out}/list-${size}-${colorScheme}.png` })
    await open('')
    await ui('공부 현황').waitFor()
    assert.deepEqual(await spilled(page), [])
    many = 0
    await page.goto('about:blank')
    await open('/list')
    await page.getByText('아직 주제가 없습니다.').waitFor()
    for (const at of ['', '/8', '/about', '/refs', '/plan']) {
      await open(`/${id}${at}`)
      await ui(at || size !== 'phone' ? '주제 내용' : '공부 목차').waitFor()
      assert.deepEqual(await spilled(page), [], `at ${at || 'topic'}`)
      if (!at || at === '/8') await page.screenshot({ path: `${out}/topic${at.replace('/', '-')}-${size}-${colorScheme}.png` })
    }
  })
}
await api.dispose()
await browser.close()
process.exit(failed ? 1 : 0)
