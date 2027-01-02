import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰에서 노트 본문 고치기 (2027-01-02 사용자 승인 시안 phone-note-edit, apps/web/src/NoteToolbar.tsx · phone/NoteKeys.tsx):
// 머리줄의 「수정」, 저절로 저장, 자판 위의 글쇠 줄, 뒤로 가기, 다른 곳에서 바뀐 노트. 끝나면 예제 노트를 처음 글로 돌려놓는다
assert(process.argv[2], 'Usage: node scripts/shots/phone-note.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-note')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const listed = await (await api.get('/api/researches')).json()
assert.equal(listed.sandbox, true, 'Requires a sandbox server')
const rid = listed.researches[0].id
const note = 'workbench/notes/kempe-recoloring/note.md'
const partAt = `/api/researches/${encodeURIComponent(rid)}/manuscript/part`
const read = async () => (await api.get(`${partAt}?file=${encodeURIComponent(note)}`)).json()
const write = async (content, baseHash) => { const res = await api.put(partAt, { data: { file: note, content, baseHash } }); assert(res.ok(), `The write from elsewhere failed: ${await res.text()}`) }
const first = (await read()).content

const browser = await caseBrowser(chromium)
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR', colorScheme: 'dark' })
const page = await context.newPage()
page.setDefaultTimeout(15_000)
await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
let failed = false
const test = async (what, run) => {
  try { await run(); console.log(`PASS ${what}`) } catch (e) { failed = true; await page.screenshot({ path: `${out}/${what}.png` }).catch(() => {}); console.error(`FAIL ${what}: ${e.message}`) }
}
const open = async (hash) => { await page.goto('about:blank'); await page.goto(new URL(hash, base).href) }
const ui = (name) => page.locator(`[data-ui="${name}"]:visible`)
const edit = ui('고치기'), done = ui('다 고침'), state = ui('저장 상태'), text = page.locator('.cm-content:visible')
const key = (name) => ui('노트 글쇠 줄').getByRole('button', { name, exact: true })
/** 저장 요청: 서버가 받은 글과 답의 상태 */
const saves = []
page.on('response', async (res) => {
  if (res.request().method() !== 'PUT') return
  let body = {}
  try { body = res.request().postDataJSON() ?? {} } catch { /* 글이 아니다 */ }
  if (typeof (body.content ?? body.body) === 'string') saves.push({ url: res.url(), body, status: res.status() })
})
const savedWith = async (want) => {
  for (let i = 0; i < 50; i++) {
    const last = saves.at(-1)
    if (last?.status === 200 && want(last.body.content ?? last.body.body)) return last
    await page.waitForTimeout(100)
  }
  throw new Error(`No save with the expected text: ${JSON.stringify(saves.at(-1))?.slice(-300)}`)
}
const start = async (hash) => { await open(hash); await edit.tap(); await text.waitFor(); await ui('노트 글쇠 줄').waitFor() }
const noteAt = `#/r/${rid}/w/${encodeURIComponent(note)}`
const rowFits = async () => {
  const row = await ui('노트 글쇠 줄').evaluate((e) => { const r = e.getBoundingClientRect(); return { h: r.height, right: r.right, bottom: r.bottom, tabs: document.querySelector('.ph-tabs')?.getBoundingClientRect().top ?? innerHeight, wide: [...e.children].every((b) => b.getBoundingClientRect().width >= 36) } })
  assert(row.h === 48 && row.right <= 360 && row.bottom <= row.tabs && row.wide, `The key row does not fit: ${JSON.stringify(row)}`)
}
/** 본문의 맨 끝에 새 문단 */
const atEnd = async () => { await text.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.press('End') }

await test('read-first', async () => {
  await open(noteAt)
  await edit.waitFor()
  assert(await edit.evaluate((e) => e.getBoundingClientRect().height >= 44), 'Edit is smaller than 44px')
  await page.locator('.page-body p:visible').first().tap()
  assert.equal(await text.count(), 0, 'A tap on the text started editing')
  await page.screenshot({ path: `${out}/read.png` })
})
await test('edit-and-save', async () => {
  await start(noteAt)
  assert.equal(await ui('편집 보기').count(), 0, 'The view picker shows on the phone')
  assert.equal(await state.count(), 1, 'The save state shows twice')
  await atEnd()
  await page.keyboard.type('\n\n폰에서 적은 글')
  await savedWith((t) => t.includes('폰에서 적은 글'))
  await page.locator('[data-ui="저장 상태"].saved:visible').waitFor()
  await rowFits()
  await page.screenshot({ path: `${out}/edit.png` })
})
await test('keys', async () => {
  const focused = () => text.evaluate((e) => e.contains(document.activeElement))
  await page.keyboard.type('\n\n')
  await key('목록').tap()
  await page.keyboard.type('식 ')
  await key('수식').tap()
  await page.keyboard.type('x')
  await key('아래 첨자').tap()
  await key('중괄호').tap()
  await page.keyboard.type('1')
  await key('중괄호').tap()
  await key('수식').tap()
  await savedWith((t) => t.trimEnd().endsWith('- 식 $x_{1}$'))
  assert(await focused(), 'A key took the cursor away from the text')
  await key('되돌리기').tap()
  await savedWith((t) => !t.trimEnd().endsWith('- 식 $x_{1}$'))
  for (let i = 0; i < 6 && !(saves.at(-1).body.content ?? '').trimEnd().endsWith('- 식 $x_{1}$'); i++) { await key('다시 하기').tap(); await page.waitForTimeout(1200) }
  await savedWith((t) => t.trimEnd().endsWith('- 식 $x_{1}$'))
  assert(await focused(), 'Undo took the cursor away from the text')
})
await test('image-in-more', async () => {
  assert.equal(await ui('노트 그림 삽입').count(), 0, 'Insert image shows above the text')
  await ui('폰 더 보기').tap()
  const picked = page.waitForEvent('filechooser')
  await ui('노트 그림 삽입').tap()
  await picked
  await page.waitForFunction(() => history.state?.sheet === true)
})
await test('back-reads', async () => {
  await atEnd()
  await page.keyboard.type(' 그리고 뒤로')
  await page.goBack()
  await edit.waitFor()
  await savedWith((t) => t.includes('그리고 뒤로'))
  assert(page.url().endsWith(noteAt), 'Back left the note')
  await page.locator('.page-body:visible').getByText('그리고 뒤로').first().waitFor()
  await page.waitForFunction(() => history.state?.sheet !== true)
})
await test('done-reads', async () => {
  await edit.tap()
  await text.waitFor()
  await done.tap()
  await edit.waitFor()
  await page.waitForFunction(() => history.state?.sheet !== true)
})
// 저장하지 못하면 「완료」 자리에 「다시 저장」이 선다
await test('save-fails', async () => {
  await page.route(`${base.origin}${partAt}`, (route) => route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { error: 'phone-note' } }) : route.fallback())
  await edit.tap()
  await atEnd()
  await page.keyboard.type(' 실패 뒤에도')
  await page.locator('[data-ui="저장 상태"].error:visible').waitFor()
  await page.screenshot({ path: `${out}/error.png` })
  await page.unroute(`${base.origin}${partAt}`)
  await page.getByRole('button', { name: '다시 저장' }).first().tap()
  await savedWith((t) => t.includes('실패 뒤에도'))
  await done.tap()
  await edit.waitFor()
  await page.waitForFunction(() => history.state?.sheet !== true)
})
// 다른 곳에서 바뀐 노트는 덮어쓰지 않는다
await test('changed-elsewhere', async () => {
  await start(noteAt)
  await atEnd()
  await page.keyboard.type(' 하나')
  const mine = await savedWith((t) => t.includes(' 하나'))
  const other = `${mine.body.content}\n\n맥에서 적은 글\n`
  await write(other, (await read()).hash)
  await page.keyboard.type(' 둘')
  await page.locator('[data-ui="저장 상태"].conflict:visible').waitFor()
  await page.getByRole('button', { name: '비교해서 병합' }).first().waitFor()
  await page.getByRole('button', { name: '고친 글 복사' }).first().waitFor()
  assert(await text.isVisible(), 'The change from elsewhere closed the editor')
  assert.equal((await read()).content, other, 'The phone overwrote the change from elsewhere')
  await page.screenshot({ path: `${out}/conflict.png` })
  // 저장이 멈춘 때에 뒤로 가면 화면을 떠난다
  await page.waitForFunction(() => history.state?.sheet !== true)
})
await test('concept-note', async () => {
  await start('#/library/t/planargraph')
  await rowFits()
  await atEnd()
  await page.keyboard.type('\n\n폰에서 적은 개념')
  const saved = await savedWith((t) => t.includes('폰에서 적은 개념'))
  await page.screenshot({ path: `${out}/concept.png` })
  for (let i = 0; i < 8 && (saves.at(-1).body.body ?? '').includes('폰에서'); i++) { await key('되돌리기').tap(); await page.waitForTimeout(1000) }
  assert(saved)
  await done.tap()
  await edit.waitFor()
  await page.waitForFunction(() => history.state?.sheet !== true)
})
await page.unrouteAll({ behavior: 'ignoreErrors' })
await context.close().catch(() => {})
await write(first, (await read()).hash)
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
