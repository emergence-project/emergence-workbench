import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'
import { bookOf, chapters, draftOutline, makeTopic, put, saveDialog, theirs } from './merge-sample.mjs'

// 병합 편집기 (MergeView.tsx): 공부의 「목차 수정」, 작업물 · 노트 · 원고 · 글 파일의 「수정」에서 저장이 충돌했을 때. 실제로 여는 길로 들어가,
// 세 칸이 글 전체를 보이고 줄이 맞는지, 여러 파일을 오가도 고른 것이 섞이지 않는지, 새로 고쳐도 초안과 고른 것이 남는지,
// 비교하는 사이나 저장 직전에 바뀌면 덮지 않는지, 폰에서 넘치지 않는지 본다.
// 떠 있는 예제 서버에 대고: node scripts/shots/merge-editor.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/merge-editor.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/merge-editor')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, options, body) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...options })
  const page = await context.newPage(), errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  // 저장하지 않은 작업물이 있을 때 앱이 새로 고침을 묻는 창
  page.on('dialog', (d) => void d.accept().catch(() => {}))
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const ui = (n) => page.locator(`[data-ui="${n}"]`)
  try { await body({ page, ui }); assert.deepEqual(errors, [], 'The app threw'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}
const until = async (check, what) => { for (let i = 0; i < 60; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)) } assert.fail(what) }

const openTopic = (page, id) => page.goto(new URL(`#/library/study/${id}`, base).href)
async function clash(page, id, other = theirs) {
  await openTopic(page, id)
  await draftOutline(page)
  await other(api, id)
  await saveDialog(page)
  await page.locator('[data-ui="병합 비교"]').waitFor()
}
const fileName = async (page) => (await page.locator('.gallery-head').first().locator('.link-chip, .pop-chip-t').first().innerText()).replace(/[\u2060\n]/g, '')
// 결과 칸은 보이는 줄만 그린다. 끝까지 내리며 모은다
const result = (page) => page.evaluate(async () => {
  const el = document.querySelector('[data-ui="병합 결과"] .cm-scroller'), lines = []
  if (!el) return lines
  for (let y = 0; ; y += el.clientHeight / 2) {
    el.scrollTop = y
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    for (const x of el.querySelectorAll('.cm-line')) if (!lines.includes(x.textContent)) lines.push(x.textContent)
    if (y + el.clientHeight >= el.scrollHeight) return lines
  }
})
const side = (page, s) => page.locator(`[data-ui="병합 비교"] .mg-row:not(.mg-head) > .side-${s} .mg-text`).allTextContents()
const change = (page, text) => page.locator('[data-ui="병합 변경"]').filter({ hasText: text }).first()
const choose = (section, name) => section.getByRole('checkbox', { name }).click()
/** 남은 충돌을 모두 한쪽으로 */
async function settle(page, name) {
  await page.locator('[data-ui="병합 비교"]').waitFor()
  for (let i = 0; i < 9 && await page.locator('[data-ui="다음 충돌로"]').count(); i++) {
    await page.locator('[data-ui="다음 충돌로"]').click()
    await choose(page.locator('[data-ui="병합 변경"].at'), name)
  }
  await page.locator('[data-ui="병합 저장"]').waitFor()
}

await caseOf('merge-one-file', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  const untouched = (await bookOf(api, id)).hash
  assert.equal(await page.locator('[role="dialog"]').count(), 1, 'The merge editor must not open a second window over the dialog')
  assert.equal(await ui('다음 파일').count() + await ui('크게 보기 고르기').count(), 0, 'One file needs no file pager')
  assert.equal(await fileName(page), 'Calculus midterm')
  const now = await side(page, 'now'), mine = await side(page, 'mine')
  for (const c of chapters) if (c.title !== 'Curve sketching' && c.title !== 'Integration by parts') assert(now.some((x) => x.startsWith(`## ${c.title}`)), `The saved side leaves out ${c.title}`)
  assert.equal(mine.filter((x) => x.startsWith('## ')).length, 12)
  // 짝인 줄은 같은 높이다
  const off = await page.evaluate(() => [...document.querySelectorAll('.mg-row')].filter((r) => r.children.length !== 2 || Math.abs((r.children[0]?.getBoundingClientRect().top ?? 0) - (r.children[1]?.getBoundingClientRect().top ?? 0)) > 0.5).length)
  assert.equal(off, 0)
  assert.match(await ui('하단 띠').innerText(), /고르지 않은 충돌 3곳/)
  // 위아래 스크롤: 끝으로 내리면 결과도 끝이다
  await ui('병합 비교').hover()
  await ui('병합 비교').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await until(() => page.evaluate(() => { const el = document.querySelector('[data-ui="병합 결과"] .cm-scroller'); return !!el && el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop < 30 }), 'The result does not follow the compare pane')
  await choose(change(page, 'Curve sketching'), '내 초안 반영')
  await until(async () => (await result(page)).includes('## Curve sketching by hand'), 'The choice does not reach the result')
  await ui('병합 결과').locator('.cm-content').press('ControlOrMeta+z')
  await until(async () => !(await result(page)).includes('## Curve sketching by hand'), 'Undo does not take the choice back')
  assert.match(await ui('하단 띠').innerText(), /고르지 않은 충돌 3곳/)
  // 직접 고친다. 옆 변경에 갔다 오면 그 자리가 보인다
  await ui('다음 변경').click(); await ui('이전 변경').click()
  const line = ui('병합 결과').locator('.cm-line', { hasText: '## Curve sketching' })
  await line.click(); await page.keyboard.press('End'); await page.keyboard.type(', revised')
  await until(async () => /충돌 2곳/.test(await ui('하단 띠').innerText()), 'Typing in a conflict must settle it')
  // 저절로 반영한 것을 뺀다
  await choose(change(page, 'Chain rule and inverses'), '자동 반영')
  await settle(page, '저장본 반영')
  assert.equal((await bookOf(api, id)).hash, untouched, 'Choosing must not save')
  await ui('병합 저장').click()
  await ui('병합 편집기').waitFor({ state: 'detached' })
  const saved = await bookOf(api, id)
  assert.deepEqual(saved.chapters.map((c) => c.title), chapters.map((c) => c.title === 'Curve sketching' ? 'Curve sketching, revised' : c.title).filter((x) => x !== 'Integration by parts'))
  assert.deepEqual([saved.chapters[0].state, saved.chapters.at(-1).state, saved.chapters[2].goals.length], ['끝', '끝', 3])
  await page.locator('button[data-ui="목차 고치기"]').first().click()
  assert.equal(await page.locator('.st-edit-title').nth(3).inputValue(), 'Chain rule', 'The old draft must be gone after saving')
})

await caseOf('merge-many-files', {}, async ({ page, ui }) => {
  const a = await makeTopic(api, 'First topic'), b = await makeTopic(api, 'Second topic')
  await openTopic(page, b); await draftOutline(page); await page.keyboard.press('Escape'); await theirs(api, b)
  await clash(page, a)
  const before = [(await bookOf(api, a)).hash, (await bookOf(api, b)).hash]
  assert.equal(await page.locator('.gallery-pick .muted').first().innerText(), '1/2')
  // 제목을 누르면 이름과 남은 충돌 수가 펼쳐진다. 아직 열지 않은 파일도 센다
  const list = async () => { await ui('크게 보기 고르기').click(); return (await ui('시안 목록').locator('.gp-row').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()) }
  await until(async () => { const got = await list(); await page.keyboard.press('Escape'); return got.join() === 'First topic 미해결 3,Second topic 미해결 3' }, 'The file list does not show names with what is left')
  assert.equal(await ui('병합 편집기').count(), 1, 'Escape must close only the list')
  assert.equal(await page.locator('.gallery-nav').count(), 0)
  await choose(change(page, 'Curve sketching'), '저장본 반영')
  await page.getByRole('button', { name: '다음 파일' }).click()
  await until(async () => (await fileName(page)) === 'Second topic', 'The second file does not open')
  await ui('병합 비교').waitFor()
  assert.match(await ui('하단 띠').innerText(), /충돌 3곳/, 'A choice in one file leaked into another')
  await choose(change(page, 'Curve sketching'), '내 초안 반영')
  await page.getByRole('button', { name: '앞 파일' }).click()
  await until(async () => (await result(page)).includes('## Curve sketching and asymptotes'), 'The first file lost its choice')
  await page.getByRole('button', { name: '다음 파일' }).click()
  await until(async () => (await result(page)).includes('## Curve sketching by hand'), 'The second file lost its choice')
  assert.deepEqual(await list(), ['First topic 미해결 2', 'Second topic 미해결 2'])
  await ui('시안 목록').getByRole('button', { name: /First topic/ }).click()
  await until(async () => (await fileName(page)) === 'First topic' && (await result(page)).includes('## Curve sketching and asymptotes'), 'The file list does not open the file with its choices')
  await page.getByRole('button', { name: '다음 파일' }).click()
  assert.deepEqual([(await bookOf(api, a)).hash, (await bookOf(api, b)).hash], before, 'Moving between files must not save')
  await settle(page, '내 초안 반영'); await ui('병합 저장').click()
  await until(async () => (await fileName(page)) === 'First topic', 'Saving does not move on to the file that is left')
  assert.equal(await ui('다음 파일').count(), 0)
  await settle(page, '저장본 반영'); await ui('병합 저장').click()
  await ui('병합 편집기').waitFor({ state: 'detached' })
  assert.deepEqual([(await bookOf(api, a)).chapters[5].title, (await bookOf(api, b)).chapters[5].title], ['Curve sketching and asymptotes', 'Curve sketching by hand'])
})

await caseOf('merge-restore', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  await choose(change(page, 'Curve sketching'), '내 초안 반영')
  // 적은 것이 브라우저에 남을 때까지 (unsent.ts)
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('rw-unsent-merge:')))
  await page.reload()
  await page.locator('button[data-ui="목차 고치기"]').first().click()
  assert.equal(await page.locator('.st-edit-title').nth(3).inputValue(), 'Chain rule and inverses', 'The draft is lost after the saved version changed')
  await saveDialog(page)
  await until(async () => (await result(page)).includes('## Curve sketching by hand'), 'The choice is lost after a reload')
  assert.match(await ui('하단 띠').innerText(), /충돌 2곳/)
  // 닫으면 적던 창으로 돌아온다
  await page.keyboard.press('Escape')
  await ui('목차 고치기 창').waitFor()
  assert.equal(await page.locator('.st-edit-title').nth(3).inputValue(), 'Chain rule and inverses')
})

await caseOf('merge-race', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  await settle(page, '내 초안 반영')
  // 저장 직전에 다른 곳에서 고른 곳과 다른 곳을 함께 고친다
  const now = await bookOf(api, id)
  const plan = (c, was) => ({ was, title: c.title, group: c.group, state: c.state, goals: c.goals, read: c.read.map(({ text, at, done }) => ({ text, at, done })), concepts: [], do: c.do })
  await put(api, id, { summary: 'Changed again', chapters: now.chapters.map((c, i) => ({ ...plan(c, i), ...(i === 5 && { title: 'Curve sketching, third version' }) })) })
  const hash = (await bookOf(api, id)).hash
  await ui('병합 저장').click()
  await ui('병합 다시 비교함').waitFor()
  assert.equal((await bookOf(api, id)).hash, hash, 'A save over a newer version must not go through')
  assert.match(await ui('하단 띠').innerText(), /충돌 1곳/, 'Only the place that changed again asks again')
  await settle(page, '저장본 반영'); await ui('병합 저장').click()
  await ui('병합 편집기').waitFor({ state: 'detached' })
  const saved = await bookOf(api, id)
  assert.deepEqual([saved.summary, saved.chapters[5].title, saved.chapters[0].state, saved.chapters[3].title], ['Changed again', 'Curve sketching, third version', '읽는 중', 'Chain rule and inverses'])
})

await caseOf('merge-changed-while-open', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  await choose(change(page, 'Curve sketching'), '내 초안 반영')
  await put(api, id, { summary: 'Changed while comparing' })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await ui('병합 저장본 바뀜').getByRole('button').click()
  await until(async () => { const r = (await side(page, 'now')); return r.includes('한 줄 설명: Changed while comparing') }, 'Comparing again does not read the newest version')
  assert.match(await ui('하단 띠').innerText(), /충돌 2곳/)
})

await caseOf('merge-bad-line', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  await settle(page, '저장본 반영')
  await ui('병합 결과').locator('.cm-line', { hasText: '상태: ' }).last().click()
  await page.keyboard.press('End'); await page.keyboard.type('!')
  await ui('저장할 수 없는 줄로').waitFor()
  assert.match(await ui('하단 띠').innerText(), /번째 줄: 상태는/)
  assert.equal(await ui('병합 저장').count(), 0)
})

await caseOf('merge-topic-fields', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await openTopic(page, id)
  await page.locator('button[data-ui="공부 주제 고치기"]').first().click()
  const field = page.locator('[data-ui="공부 주제 고치기 창"] input').nth(1)
  await field.fill('My description')
  // 겹치지 않은 고침은 묻지 않고 합친다
  await put(api, id, { title: 'Renamed elsewhere' })
  await page.locator('[data-ui="공부 주제 고치기 창"]').getByRole('button', { name: '저장', exact: true }).click()
  await until(async () => { const b = await bookOf(api, id); return b.summary === 'My description' && b.title === 'Renamed elsewhere' }, 'Changes that do not clash must merge by themselves')
  await page.locator('button[data-ui="공부 주제 고치기"]').first().click()
  await field.fill('Mine again'); await put(api, id, { summary: 'Theirs again' })
  await page.locator('[data-ui="공부 주제 고치기 창"]').getByRole('button', { name: '저장', exact: true }).click()
  await settle(page, '내 초안 반영'); await ui('병합 저장').click()
  await until(async () => (await bookOf(api, id)).summary === 'Mine again', 'The merged description is not saved')
})

await caseOf('merge-output', {}, async ({ page, ui }) => {
  const rid = registry.researches[0].id, at = `/api/researches/${encodeURIComponent(rid)}/outputs`, MD = '2026-11-30-kempe-sec2'
  const row = async () => (await (await api.get(at)).json()).outputs.find((o) => o.id === MD), text = async () => (await api.get(`${at}/${MD}/file`)).text()
  const first = await text(), versions = (await row()).versions.length
  await page.goto(new URL(`#/r/${rid}/outputs/${MD}`, base).href)
  await ui('작업물 편집').first().click()
  const code = ui('작업물 원본 글').locator('.cm-content')
  await code.click(); await page.keyboard.press('ControlOrMeta+Home'); await page.keyboard.type('MINE ')
  assert((await api.put(`${at}/${MD}/text`, { data: { baseHash: (await row()).hash, text: `THEIRS ${first}\nAdded at the end` } })).ok())
  await ui('작업물 저장').first().click()
  await ui('작업물 병합').click()
  await ui('병합 비교').waitFor()
  assert.equal(await page.locator('[role="dialog"]').count(), 1)
  const c = page.locator('[data-ui="병합 변경"].at')
  await choose(c, '저장본 반영'); await choose(c, '내 초안 반영')
  // 저장한 글을 천천히 읽어도 「저장하지 않았습니다」가 남지 않는다
  await page.route(`**/outputs/${MD}/file*`, async (r) => { await new Promise((done) => setTimeout(done, 1500)); await r.continue() })
  await ui('병합 저장').click()
  await ui('병합 편집기').waitFor({ state: 'detached' })
  assert.equal(await ui('작업물 새 판 알림').count(), 0, 'The notice says the saved merge was not saved')
  const head = first.split('\n')[0]
  assert.equal(await text(), `THEIRS ${head}\nMINE ${first}\nAdded at the end`)
  assert.equal((await row()).versions.length, versions + 2)
  assert.equal(await ui('작업물 새 판 알림').count(), 0)
  await until(async () => /^THEIRS/.test(await code.innerText()), 'The editor still shows the old text')
  assert.equal(await ui('작업물 새 판 알림').count(), 0, 'The notice came back')
})

// 글 하나가 파일 하나인 문서는 모두 같은 길이다 (textMerge.ts): 노트 · 원고 장 · 진술 · 개념노트 · LaTeX 개념노트 · 저장소 파일 · 지침
const sample = registry.researches.find((r) => r.path?.endsWith('/sample-research')).id, project = `/api/researches/${encodeURIComponent(sample)}`, at = `#/r/${encodeURIComponent(sample)}`
const partDoc = (name, file, pencil) => ({ name, pencil, url: `${at}/w/${encodeURIComponent(file)}`, get: `${project}/manuscript/part?file=${encodeURIComponent(file)}`, put: `${project}/manuscript/part`, field: 'content', extra: { file } })
const same = (name, pencil, url, address, field) => ({ name, pencil, url, get: address, put: address, field, extra: {} })
const noteDoc = partDoc('note', 'workbench/notes/kempe-recoloring/note.md', '고치기')
const docs = [
  noteDoc, partDoc('chapter', 'docs/note/chapters/02-five-color.tex'),
  same('statement', undefined, `${at}/s/five-color`, `${project}/statements/five-color`, 'content'),
  same('concept', '고치기', '#/library/t/planar-graph', '/api/concepts/planar-graph', 'body'),
  same('latex-concept', undefined, '#/library/t/euler-formula', '/api/library/notes/concept/euler-formula', 'content'),
  { name: 'file', pencil: '파일 고치기', save: true, url: `${at}/f/${encodeURIComponent('code/kempe_swap.py')}`, get: `${project}/file?path=code/kempe_swap.py&body=1`, put: `${project}/file`, field: 'text', extra: { path: 'code/kempe_swap.py' } },
  { name: 'guide', pencil: '지침 고치기', save: true, url: `${at}/f/${encodeURIComponent('workbench/rules/writing-style.md')}`, get: `${project}/guides/doc?file=workbench/rules/writing-style.md`, put: `${project}/guides/doc`, field: 'body', extra: { file: 'workbench/rules/writing-style.md' } },
]
const readDoc = async (T) => { const r = await api.get(T.get); assert(r.ok(), `Read returned ${r.status()}`); const d = await r.json(); return { text: d[T.field], hash: d.hash } }
const writeDoc = async (T, text) => { const r = await api.put(T.put, { data: { ...T.extra, [T.field]: text, baseHash: (await readDoc(T)).hash } }); assert(r.ok(), `Write returned ${r.status()}: ${await r.text()}`) }
/** 다른 곳의 고침: 가운데에 한 줄(겹치지 않음)과 맨 끝에 한 줄(내 고침과 겹침) */
const elsewhere = (text, end = 'THEIRS') => { const lines = text.split('\n'), mid = lines.indexOf('', Math.floor(lines.length * 0.4)); lines.splice(mid, 0, 'Added elsewhere.'); return `${lines.join('\n')}\n${end}` }
const textOf = (page) => page.locator('.cm-content[contenteditable="true"], textarea[data-ui="지침 원문"]').filter({ visible: true }).first()
async function editDoc(page, T, line) {
  await page.goto(new URL(T.url, base).href)
  if (T.pencil) await page.locator(`[data-ui="${T.pencil}"]`).filter({ visible: true }).first().click()
  const box = textOf(page)
  await box.click(); await box.press('ControlOrMeta+End'); await page.keyboard.insertText(`\n${line}`)
}
const mergeButton = (page) => page.locator('[data-ui="비교해서 병합"]').filter({ visible: true }).first()
async function both(page) {
  await page.locator('[data-ui="병합 비교"]').waitFor()
  const c = page.locator('[data-ui="병합 변경"]').filter({ hasText: 'THEIRS' }).first()
  await choose(c, '저장본 반영'); await choose(c, '내 초안 반영')
}
const sourceView = (page) => page.addInitScript(() => localStorage.setItem('rw-note-edit-view', JSON.stringify('source')))

for (const T of docs) await caseOf(`merge-doc-${T.name}`, {}, async ({ page, ui }) => {
  const before = (await readDoc(T)).text
  await sourceView(page)
  try {
    // 내 첫 저장이 닿기 바로 전에 다른 곳에서 저장한다
    let first = true
    await page.route((u) => u.pathname === T.put, async (route) => { if (first && route.request().method() === 'PUT') { first = false; await writeDoc(T, elsewhere(before)) } await route.continue() })
    await editDoc(page, T, 'MINE')
    if (T.save) await page.getByRole('button', { name: '저장', exact: true }).filter({ visible: true }).first().click()
    await mergeButton(page).click()
    await both(page)
    assert.equal(await page.locator('[role="dialog"]').count(), 1)
    await page.locator('.mg-title [data-ui="병합 글 정보"]').first().waitFor()
    assert.equal((await readDoc(T)).text.trimEnd(), elsewhere(before), 'Choosing must not save')
    await ui('병합 저장').click()
    await ui('병합 편집기').waitFor({ state: 'detached' })
    assert.equal((await readDoc(T)).text.trimEnd(), `${elsewhere(before)}\nMINE`)
    await mergeButton(page).waitFor({ state: 'detached' })
    if (T.save) return
    // 편집기도 병합한 글이고, 이어서 고치면 그 위에 저장된다
    await textOf(page).click(); await textOf(page).press('ControlOrMeta+End'); await page.keyboard.insertText('\nAFTER')
    await until(async () => (await readDoc(T)).text.trimEnd() === `${elsewhere(before)}\nMINE\nAFTER`, 'Typing after the merge does not save on top of it')
  } finally { if ((await readDoc(T)).text !== before) await writeDoc(T, before) }
})

await caseOf('merge-doc-phone', { viewport: { width: 390, height: 844 } }, async ({ page, ui }) => {
  const T = docs.find((d) => d.name === 'file'), before = (await readDoc(T)).text
  try {
    await editDoc(page, T, 'MINE')
    await writeDoc(T, elsewhere(before))
    await page.getByRole('button', { name: '저장', exact: true }).filter({ visible: true }).first().click()
    await mergeButton(page).waitFor()
    // 단추가 글을 한 글자 폭으로 밀지 않는다
    const text = await page.locator('.banner.conflict > span').filter({ visible: true }).first().boundingBox()
    assert(text.width > 300 && text.height < 90, `The notice is squeezed: ${JSON.stringify(text)}`)
    await mergeButton(page).click(); await both(page); await ui('병합 저장').click()
    await until(async () => (await readDoc(T)).text.trimEnd() === `${elsewhere(before)}\nMINE`, 'The merge is not saved')
  } finally { if ((await readDoc(T)).text !== before) await writeDoc(T, before) }
})

await caseOf('merge-doc-tabs', {}, async ({ page, ui }) => {
  // 탭 둘이 충돌하면 누른 글이 먼저 열리고, 나머지는 같은 창에서 넘겨 본다
  const two = docs.slice(0, 2), before = await Promise.all(two.map(async (T) => (await readDoc(T)).text))
  await sourceView(page)
  try {
    const hit = new Set()
    await page.route((u) => u.pathname === noteDoc.put, async (route) => {
      const r = route.request(), T = r.method() === 'PUT' && two.find((d) => d.extra.file === r.postDataJSON().file)
      if (T && !hit.has(T)) { hit.add(T); await writeDoc(T, elsewhere((await readDoc(T)).text)) }
      await route.continue()
    })
    for (const T of two) { await editDoc(page, T, 'MINE'); await mergeButton(page).waitFor() }
    await mergeButton(page).click()
    await page.locator('[data-ui="병합 비교"]').waitFor()
    const name = await fileName(page)
    assert.match(name, /다섯 색으로 칠하기/, 'The text the user pressed must come first')
    assert.match(await page.locator('.gallery-head').first().innerText(), /1\/2/)
    await page.keyboard.press('Escape'); await ui('병합 편집기').waitFor({ state: 'detached' })
  } finally { for (const [i, T] of two.entries()) if ((await readDoc(T)).text !== before[i]) await writeDoc(T, before[i]) }
})

await caseOf('merge-doc-draft', {}, async ({ page, ui }) => {
  const before = (await readDoc(noteDoc)).text
  await sourceView(page)
  try {
    // 저장하지 못한 채 앱이 꺼지고 그사이 파일이 바뀌어도, 복원한 초안은 처음 글을 기억해 병합한다
    await page.route((u) => u.pathname === noteDoc.put, (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"injected"}' }) : route.continue())
    await editDoc(page, noteDoc, 'MINE')
    await page.getByRole('button', { name: '다시 저장' }).waitFor()
    // 노트에서 바로 새로 고친다: 먼저 다른 화면으로 가면 떠나기 확인(leaveGuard.ts)이 주소를 노트로 되돌리며 새로 고침을 취소한다
    await page.reload(); await page.goto(new URL('#/', base).href); await page.unrouteAll()
    await writeDoc(noteDoc, elsewhere(before))
    await page.goto(new URL(noteDoc.url, base).href)
    await ui('남은 글 복원').click()
    await mergeButton(page).click()
    await page.locator('[data-ui="병합 비교"]').waitFor()
    assert.match(await ui('하단 띠').innerText(), /충돌 1곳/, 'The other change must go in by itself')
    // 그냥 닫으면 초안도 파일도 그대로다
    await page.keyboard.press('Escape'); await ui('병합 편집기').waitFor({ state: 'detached' })
    assert.equal((await readDoc(noteDoc)).text.trimEnd(), elsewhere(before))
    await mergeButton(page).click(); await both(page)
    // 저장 직전에 또 바뀌면 덮지 않고 다시 견준다
    await writeDoc(noteDoc, elsewhere(before, 'THEIRS AGAIN'))
    await ui('병합 저장').click(); await ui('병합 다시 비교함').waitFor()
    assert.equal((await readDoc(noteDoc)).text.trimEnd(), elsewhere(before, 'THEIRS AGAIN'))
    await settle(page, '내 초안 반영'); await ui('병합 저장').click()
    await ui('병합 편집기').waitFor({ state: 'detached' })
    assert.match((await readDoc(noteDoc)).text, /Added elsewhere\.[\s\S]*MINE/)
  } finally { if ((await readDoc(noteDoc)).text !== before) await writeDoc(noteDoc, before) }
})

await caseOf('merge-talk', {}, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  const hash = (await bookOf(api, id)).hash, side = page.locator('.gallery-foot'), box = side.locator('textarea'), wide = () => side.evaluate((el) => el.clientWidth)
  // 머리줄의 때를 누르면 두 글의 정보가 열리고, Esc는 그 창만 닫는다
  const about = page.locator('.mg-title [data-ui="병합 글 정보"]')
  await about.nth(1).filter({ hasText: /\d+:\d\d까지 적음 · 저장 안 함/ }).waitFor()
  await about.first().click()
  await ui('병합 글 정보 창').getByText(`study/${id}.yaml`).waitFor()
  await page.keyboard.press('Escape'); await ui('병합 글 정보 창').waitFor({ state: 'detached' })
  await ui('병합 편집기').waitFor()
  // 결정 단추는 입력란 아래, 접으면 결과 아래
  await side.locator('[data-ui="다음 충돌로"]').waitFor()
  // 물으면 지금 보는 변경의 두 글이 함께 간다. 옮기면 붙는 것도 바뀐다
  await ui('다음 변경').click()
  await side.getByText(/변경 2\/6/).waitFor()
  await ui('이전 변경').click(); await side.getByText(/변경 1\/6 · Limits/).waitFor()
  const sent = page.waitForRequest((r) => r.method() === 'POST' && /\/api\/agent-chats$/.test(r.url()))
  await box.fill('어느 쪽이 맞아?'); await side.locator('[data-ui="지시 보내기"]').click()
  const [note] = JSON.parse((await sent).postData() ?? '{}').attach
  assert.equal(note.ref, `study/${id}.yaml`)
  assert.match(note.text, /파일은 고치지 말고[\s\S]*저장본:\n상태: 끝[\s\S]*내 초안:\n상태: 읽는 중/)
  await side.locator('.ac-me').waitFor()
  await choose(change(page, 'Curve sketching'), '저장본 반영')
  // 경계를 끌면 넓어지고 기억한다
  const was = await wide(), at = /** @type {NonNullable<Awaited<ReturnType<import('playwright-core').Locator['boundingBox']>>>} */ (await ui('크게 보기 대화 폭 조절').boundingBox())
  await page.mouse.move(at.x + 3, at.y + 200); await page.mouse.down(); await page.mouse.move(at.x - 97, at.y + 200, { steps: 4 }); await page.mouse.up()
  assert.deepEqual([was, await wide()], [399, 499])
  await ui('크게 보기 대화 접기').click()
  assert.equal(await page.locator('.merge [data-ui="다음 충돌로"]').count(), 1)
  await ui('접은 대화').click(); await side.locator('.ac-me').waitFor()
  assert.equal(await wide(), 499)
  await ui('크게 보기 대화 폭 조절').dblclick(); assert.equal(await wide(), 399)
  assert((await result(page)).includes('## Curve sketching and asymptotes'), 'Talking lost a choice')
  assert.equal((await bookOf(api, id)).hash, hash, 'Talking must not save')
  // 닫으면 그 대화가 오른쪽 사이드바에 이어진다
  await page.keyboard.press('Escape'); await ui('병합 편집기').waitFor({ state: 'detached' })
})

for (const [width, height] of [[390, 844], [320, 640]]) await caseOf(`merge-phone-${width}`, { viewport: { width, height }, isMobile: true, hasTouch: true }, async ({ page, ui }) => {
  const id = await makeTopic(api)
  await clash(page, id)
  const shape = await page.evaluate(() => {
    const box = /** @type {HTMLElement} */ (document.querySelector('.gallery-box')).getBoundingClientRect(), small = [...document.querySelectorAll('.gallery-box button')].filter((b) => b.getBoundingClientRect().width && !b.closest('.cm-editor')).filter((b) => b.getBoundingClientRect().height < 36).map((b) => b.textContent || b.getAttribute('aria-label'))
    const over = [...document.querySelectorAll('.gallery-box, .gallery-box *')].filter((x) => x.getBoundingClientRect().width && x.getBoundingClientRect().right > innerWidth + 1).map((x) => x.className).slice(0, 4)
    return { box: [box.left, box.top, box.width, box.height], small, over, wide: document.documentElement.scrollWidth }
  })
  assert.deepEqual(shape, { box: [0, 0, width, height], small: [], over: [], wide: width })
  // 대화는 접은 채로 열리고, 펼치면 병합을 덮었다가 접으면 보던 자리다
  const kept = await ui('병합 비교').evaluate((el) => el.scrollTop)
  await ui('접은 대화').tap(); await page.locator('.gallery-foot textarea').waitFor()
  await ui('크게 보기 대화 접기').tap()
  assert.equal(await ui('병합 비교').evaluate((el) => el.scrollTop), kept)
  await ui('다음 변경').tap()
  await page.locator('.show-now').waitFor()
  await settle(page, '저장본 반영'); await ui('병합 저장').tap()
  await until(async () => (await bookOf(api, id)).chapters[3].title === 'Chain rule and inverses', 'Saving from a phone does not work')
})

await api.dispose()
await browser.close()
process.exit(failed ? 1 : 0)
