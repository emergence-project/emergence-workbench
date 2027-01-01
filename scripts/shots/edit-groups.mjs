import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { clearAgentEdits, LONG_END, seedAgentEdits, seedLongEdit } from './agent-edits.mjs'
import { chromiumLaunch } from './boxed.mjs'

// 수정 검토의 묶음 (피드백 12/16 17:44, 12/23)과 본문에 이어진 사이드바 (12/27), 노트마다 모은 왼쪽 화면 (12/28, 명세 156 PR 4: 노트 전체 글과 「모두 승인」): 오른쪽 칸은 둘 이상인 차례에만 묶음 머리가 있고, 오른쪽 사이드바의 수가 제안의 수이며,
// 본문의 태그와 칸의 제안이 같은 번호로 서로 이어지고, 칸을 닫으면 본문이 처음 글로 돌아오며, 사이드바에서 묶음을 승인하면 수정 검토 화면에서도 사라지고, 되돌리기는 그 묶음만 수정 전 글로 돌리는지, 승인은 펼친 묶음에만 있는지. 자리마다 그림을 남긴다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/edit-groups.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/edit-groups.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/edit-groups')
await fs.mkdir(out, { recursive: true })
const get = async (url) => (await fetch(new URL(url, base))).json()
const registry = await get('api/researches')
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const NOTE = 'workbench/notes/kempe-recoloring/note.md'
const noteText = async () => (await get(`api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(NOTE)}`)).content

const made = await fetch(new URL('api/agent-chats', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rid, text: '바꾸기 단계를 풀어 써 줘', scope: { kind: 'project' }, mode: 'edit' }) })
const chat = (await made.json()).chat.id
for (let i = 0; i < 80 && (await get(`api/agent-chats/${encodeURIComponent(chat)}`)).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 100))

const browser = await chromium.launch(chromiumLaunch([]))
let failed = false
try {
  await clearAgentEdits(base.href)
  const before = await noteText()
  assert.equal(await seedAgentEdits(base.href, rid, 'ko', chat), null)
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const open = async (hash) => { await page.goto('about:blank'); await page.goto(new URL(hash, base).href) }

  // 1. 왼쪽 수정 검토 화면 (12/28, 명세 156 C11): 펼친 노트에 전체 글과 바뀐 곳이 읽는 차례로 있고, 「모두 승인」은 펼친 노트의 머리에 하나다. 접은 노트에는 없다
  const wide = `[data-ui="고침 검토"] [data-note="note:${rid}:${NOTE}"]`, notes = page.locator('[data-ui="고침 검토"] [data-ui="검토할 노트"]'), rows = page.locator(`${wide} [data-ui="제안"]`), wideHead = page.locator(`${wide} .rvp-head`), approveAll = page.locator(`${wide} [data-ui="승인 버튼"]`)
  const openWide = () => open(`#/r/${encodeURIComponent(rid)}/edits`)
  await openWide()
  await rows.nth(3).waitFor()
  await page.screenshot({ path: `${out}/wide.png` })
  assert.equal(await rows.count(), 4, 'four suggestions')
  // 확인된 노트의 제안 하나(agent-edits.mjs)가 둘째 노트다: 접혀 있어 제목과 수만 보인다
  await page.locator('[data-ui="고침 검토"] .ae-sum').getByText('노트 2개 · 제안 5개', { exact: true }).waitFor().catch(async (e) => {
    // 수가 다르면 보인 줄과 서버의 목록을 함께 남긴다: CI의 기록만으로 어느 노트가 빠졌거나 더 있는지 알게 (1/1)
    const shown = await page.locator('[data-ui="고침 검토"] .ae-sum').allInnerTexts(), list = await get(`api/agent-edits?scope=${encodeURIComponent(rid)}`)
    throw new Error(`${e.message}\nshown: ${JSON.stringify(shown)}\nreviews: ${JSON.stringify(list.reviews?.map((r) => [r.key, r.changes]))}\nsuggestions: ${JSON.stringify(list.suggestions?.map((s) => s.key))}`)
  })
  assert.equal(await notes.count(), 2)
  assert.equal(await notes.nth(1).locator('[data-ui="제안"], [data-ui="승인 버튼"]').count(), 0, 'only the first note is open')
  assert.equal(await wideHead.count(), 0, 'no group heads inside the note')
  assert.equal(await approveAll.count(), 1, 'one Approve all, on the head of the open note')
  assert.doesNotMatch(await page.locator(wide).innerText(), /제안 \d(?!개)/, 'no suggestion numbers on this screen')
  // 노트의 모든 문단이 한 번씩, 노트의 차례로 보인다
  const headings = (await noteText()).split('\n').filter((l) => /^#{2,3} /.test(l)).map((l) => l.replace(/^#+ /, '').replace(/\s*\\label\{[^}]*\}/, '').trim()), whole = await page.locator(wide).innerText()
  assert(headings.length > 1)
  headings.reduce((from, h) => { const at = whole.indexOf(h, from); assert(at >= 0, `the heading "${h}" shows in order`); return at + h.length }, 0)
  const plainText = page.locator(`${wide} [data-ui="바뀌지 않은 글"]`)
  assert(await plainText.count() > 1, 'unchanged text shows between the suggestions')
  assert.equal(await plainText.locator('.rv-ins, .rv-del').count(), 0)
  const look = (l) => l.evaluate((el) => { const c = getComputedStyle(el); return [c.color, c.opacity, c.fontSize, c.fontFamily].join('|') })
  assert.equal(await look(plainText.locator('p').first()), await look(rows.first().locator('.ob-md > p').first()), 'unchanged text looks the same as the changed paragraph')
  const noteFold = page.locator(`${wide} .rvn-head [data-ui="펼치기 버튼"]`).first()
  await noteFold.click()
  await rows.first().waitFor({ state: 'detached' })
  assert.equal(await approveAll.count(), 0, 'a folded note has no Approve all')
  await noteFold.click()
  await rows.nth(3).waitFor()
  const changed = rows.filter({ has: page.locator('.rv-ins', { hasText: '평면' }) })
  // 노트의 ⋯ 「원문」: 바뀐 문단이 Markdown 원문으로 보이고, 다시 누르면 그린 글로 돌아온다
  await page.locator(`${wide} > .rvn-head [data-ui="더 보기 메뉴"]`).click()
  await page.locator('[data-ui="원문 보기"]').click()
  await rows.first().getByText('$H_{ab}$').waitFor()
  assert(await rows.first().locator('.rv-ins').count() > 0, 'the source view paints the added text')
  await page.screenshot({ path: `${out}/wide-source.png` })
  // 체크 항목은 눌러도 메뉴가 열려 있다
  await page.locator('[data-ui="원문 보기"]').click()
  await rows.first().getByText('$H_{ab}$').waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await page.locator('[data-ui="원문 보기"]').waitFor({ state: 'detached' })
  // 두 번 누르면 그 문단이 제자리에서 편집기가 되고, Esc는 아무것도 바꾸지 않는다
  await changed.locator('.rv-ins').first().dblclick()
  await rows.locator('[data-ui="본문에서 수정"] .cm-content').waitFor()
  await page.waitForFunction(() => document.activeElement?.closest('.ns-edit'))
  await page.screenshot({ path: `${out}/wide-edit.png` })
  await page.keyboard.press('Escape')
  await rows.locator('[data-ui="본문에서 수정"]').waitFor({ state: 'detached' })
  // 좁으면 이유와 단추가 문단 아래로 간다
  const sides = async () => {
    const a = await rows.first().locator('.rvn-text').boundingBox(), b = await rows.first().locator('.rvn-side').boundingBox()
    return !a || !b ? '' : b.x >= a.x + a.width ? 'beside' : b.y >= a.y + a.height ? 'under' : 'over'
  }
  assert.equal(await sides(), 'beside')
  await page.setViewportSize({ width: 390, height: 800 })
  for (let i = 0; i < 40 && await sides() !== 'under'; i++) await new Promise((r) => setTimeout(r, 50))
  assert.equal(await sides(), 'under')
  assert(await page.locator('[data-ui="고침 검토"] .ae-page').evaluate((el) => el.scrollWidth <= el.clientWidth), 'nothing runs off a phone screen')
  await page.screenshot({ path: `${out}/wide-phone.png` })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('[data-ui="고침 검토"] [data-ui="노트 열기"]').first().click()
  await page.waitForURL(/kempe-recoloring/)

  // 2. 오른쪽 사이드바 (12/27): 한 목록의 「제안 n」. 둘 이상인 묶음에만 머리가 있고, 레일의 수 = 목록의 제안 수 = 본문의 태그 수
  await open(`#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(NOTE)}`)
  const rail = page.locator('[data-ui="오른쪽 레일"] button[data-mode="review"]')
  await rail.waitFor()
  const body = page.locator('.ob-md').filter({ visible: true }).first()
  const tags = page.locator('[data-ui="제안 표시"]').filter({ visible: true })
  const count = (n) => page.waitForFunction((want) => document.querySelector('[data-ui="오른쪽 레일"] button[data-mode="review"] .rail-count')?.textContent?.trim() === want, String(n))
  await body.getByText('네 색으로 줄일 수 있는지는').waitFor()
  if (await rail.getAttribute('aria-pressed') === 'true') await rail.click()
  await tags.first().waitFor({ state: 'detached' })
  const plain = await body.innerText()
  await rail.click()
  const side = '[data-ui="제안 검토 칸"]', items = page.locator(`${side} [data-ui="제안"]`), groupHead = page.locator(`${side} .rvp-head`)
  await tags.nth(3).waitFor()
  await page.screenshot({ path: `${out}/side.png` })
  assert.equal(await items.count(), 4, 'four suggestions in the sidebar')
  await count(4)
  assert.equal(await groupHead.count(), 1, 'only the group of three has a head line')
  assert.deepEqual((await tags.evaluateAll((els) => els.map((x) => x.dataset.label))), ['제안 1', '제안 2', '제안 3', '제안 4'], 'the numbers follow the note')
  assert.equal(await body.locator('.rv-ins').filter({ hasText: '평면' }).count(), 1, 'the added word is painted in the note')
  // 양쪽이 서로 이어진다: 태그를 누르면 칸의 그 제안, 칸의 제안을 누르면 본문의 그 자리. 칸의 번호와 본문의 번호는 같다
  const numberOf = (id) => page.locator(`${side} [data-review-id="${id}"] .rvp-top > b`).innerText()
  const markOf = (id) => body.locator(`[data-ns-id="${id}"]`).first()
  for (const i of [3, 0]) {
    await tags.nth(i).click()
    const on = page.locator(`${side} .rvp-item.is-on`)
    await page.waitForFunction(([s, n]) => document.querySelector(`${s} .rvp-item.is-on .rvp-top > b`)?.textContent === n, [side, `제안 ${i + 1}`])
    const id = await on.getAttribute('data-review-id')
    assert.equal(await numberOf(id), `제안 ${i + 1}`)
    assert(await markOf(id).evaluate((el) => el.classList.contains('on')), 'the viewed suggestion is marked in the note')
  }
  await items.nth(2).locator('.rvp-top > b').click()
  const third = await items.nth(2).getAttribute('data-review-id')
  await body.locator(`[data-ns-id="${third}"].on`).first().waitFor()
  // 글쇠: ↓로 다음 제안, 입력란 안에서는 아무 일도 없다
  await items.nth(0).focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction((s) => document.activeElement?.getAttribute('data-review-id') === document.querySelectorAll(`${s} [data-ui="제안"]`)[1]?.getAttribute('data-review-id'), side)
  // 접은 묶음에는 모두 승인이 없다
  await groupHead.locator('[data-ui="승인 버튼"]').waitFor()
  await groupHead.locator('[data-ui="펼치기 버튼"]').click()
  await groupHead.locator('[data-ui="승인 버튼"]').waitFor({ state: 'detached' })
  await groupHead.locator('[data-ui="펼치기 버튼"]').click()
  // 칸을 닫으면 본문은 처음 글 그대로, 다시 열면 같은 표시
  await rail.click()
  await tags.first().waitFor({ state: 'detached' })
  assert.equal(await body.innerText(), plain, 'closing the panel puts the plain note back')
  assert.equal(await body.locator('.rv-ins, .rv-del, .rv-foreign, [data-ns-id], .ns-host').count(), 0, 'no mark stays behind')
  await rail.click()
  await tags.nth(3).waitFor()

  // 3. 하나를 거절하면 그 고침만 되돌아가고 다음 제안으로 간다. 묶음을 승인하면 파일은 그대로고, 수정 검토 화면에도 하나만 남는다
  const word = items.filter({ hasText: '평면' })
  await word.locator('[data-ui="제안 버리기"]').click()
  await count(3)
  await page.waitForFunction((s) => document.querySelectorAll(`${s} [data-ui="제안"]`).length === 3, side)
  assert(!(await noteText()).includes('평면 삼각분할에서'), 'the rejected word is put back')
  await page.locator(`${side} .rvp-item.is-on`).waitFor()
  const written = await noteText()
  await groupHead.locator('[data-ui="승인 버튼"]').click()
  await page.waitForFunction((s) => document.querySelectorAll(`${s} [data-ui="제안"]`).length === 1, side)
  assert.equal(await noteText(), written, 'approving leaves the file as it is')
  // 레일의 수는 목록을 다시 받은 뒤 바뀐다
  await count(1)
  await openWide()
  await rows.first().waitFor()
  assert.equal(await rows.count(), 1, 'the approved group is gone here too')
  assert.equal(await wideHead.count(), 0, 'one suggestion alone has no head line')

  // 4. 남은 제안을 이 화면에서 거절: 그 문단만 사라지고, 다 정한 노트가 빠지면서 다음 노트가 펼쳐진다
  await rows.first().locator('[data-ui="제안 버리기"]').click()
  await page.locator(wide).waitFor({ state: 'detached' })
  await notes.first().locator('[data-ui="제안"]').waitFor()
  const after = await noteText()
  assert(!after.includes('차수 6의 확인은 아직 없다.'), 'the reverted paragraph is gone')
  assert(after.includes('네 색으로 줄일 수 있는지는'), 'the approved group stays')
  assert.notEqual(after, before)

  // 5. 지운 문단은 있던 자리에 취소선으로 보이고, 거절하면 돌아온다. ⌘↵는 목록에서만 승인하고 입력란 안에서는 승인하지 않는다 (12/27)
  const gone = '네 색으로 줄일 수 있는지는 아직 확인하지 않았다.'
  const at = await get(`api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(NOTE)}`)
  const cut = await fetch(new URL('api/agent-edits/write', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    target: { kind: 'note', rid, file: NOTE }, baseHash: at.hash, agent: 'claude-code', summary: '정리',
    edits: [{ old: `\n\n${gone}`, new: '' }, { old: '삼각분할에서', new: '평면 삼각분할에서' }],
  }) })
  assert.equal(cut.status, 200, await cut.text())
  await open(`#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(NOTE)}`)
  await rail.waitFor()
  if (await rail.getAttribute('aria-pressed') !== 'true') await rail.click()
  await tags.nth(1).waitFor()
  await body.locator('.rv-del').filter({ hasText: '네 색으로 줄일' }).first().waitFor()
  await page.screenshot({ path: `${out}/deleted.png` })
  assert(!(await noteText()).includes(gone), 'the struck paragraph is not in the file')
  await items.nth(0).locator('[data-ui="제안 버리기"]').click()
  await count(1)
  assert((await noteText()).includes(gone), 'rejecting puts the deleted paragraph back')

  // 6. 본문에서 바로 고치기 (12/27): 바뀐 곳을 두 번 누르거나 「수정」을 누르면 그 문단에 커서가 생긴다. 취소는 아무것도 바꾸지 않고, 다른 곳을 눌러도 저장하지 않고, 다른 패널에 다녀와도 글이 남는다
  const editor = body.locator('[data-ui="본문에서 수정"]'), typed = editor.locator('.cm-content'), kept = await noteText()
  const boxOf = (l) => l.evaluate((el) => { const s = getComputedStyle(el), r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { font: s.fontFamily, size: s.fontSize, line: s.lineHeight, left: Math.round(b.left), top: Math.round(b.top - el.closest('.ob-md').getBoundingClientRect().top) } })
  await body.locator('p:not(.rv-foreign)').filter({ hasText: gone }).first().waitFor()
  const word5 = body.locator('.rv-ins').filter({ hasText: '평면' }).first(), read = await boxOf(word5.locator('xpath=ancestor::p[1]'))
  await word5.dblclick()
  await editor.waitFor()
  await page.waitForFunction(() => document.activeElement?.closest('.ns-edit'))
  await page.screenshot({ path: `${out}/body-edit.png` })
  const now = await boxOf(typed.locator('.cm-line').first())
  assert.deepEqual({ ...now, top: 0 }, { ...read, top: 0 }, 'the text keeps its font and left edge while editing')
  assert(Math.abs(now.top - read.top) <= 4, `the text stays where it was (${read.top} → ${now.top})`)
  assert.equal(await items.nth(0).locator('textarea').count(), 0, 'no second text box in the sidebar')
  await items.nth(0).locator('[data-ui="본문에서 수정하는 중"]').waitFor()
  await page.keyboard.type('아주 ')
  await page.waitForFunction(() => document.querySelector('.ns-edit .cm-content')?.textContent?.includes('아주'))
  assert(await page.evaluate(() => { const s = document.querySelector('.ns-edit .cm-content')?.textContent ?? ''; return !s.startsWith('아주') && !s.endsWith('아주 ') }), 'the caret is where the word was double-clicked')
  await body.locator('h1, h2').first().click()
  await rail.click()
  await tags.first().waitFor({ state: 'detached' })
  assert.equal(await editor.count(), 0)
  assert.equal(await body.locator('.ns-off, .ns-host').count(), 0, 'the plain note is back while the panel is closed')
  assert.equal(await noteText(), kept, 'clicking elsewhere saves nothing')
  await rail.click()
  await typed.filter({ hasText: '아주' }).waitFor()
  await typed.click()
  await page.keyboard.press('Escape')
  await editor.waitFor({ state: 'detached' })
  await tags.first().waitFor()
  assert.equal(await noteText(), kept, 'Escape leaves the file')
  assert.equal(await items.count(), 1, 'Escape leaves the suggestion')
  // 고치는 사이 에이전트가 그 문단을 다시 바꾸면: 저장하지 않고 알리고, 적은 글은 남는다
  const rewrite = async (from, to) => {
    const cur = await get(`api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(NOTE)}`)
    const r = await fetch(new URL('api/agent-edits/write', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ target: { kind: 'note', rid, file: NOTE }, baseHash: cur.hash, agent: 'claude-code', summary: '다시', edits: [{ old: from, new: to }] }) })
    assert.equal(r.status, 200, await r.text())
  }
  await items.nth(0).locator('[data-ui="고치기 버튼"]').click()
  await page.waitForFunction(() => document.activeElement?.closest('.ns-edit'))
  await page.keyboard.type(' 끝에 적음.')
  await rewrite('평면 삼각분할에서', '구면 삼각분할에서')
  const theirs = await noteText()
  await page.keyboard.press('ControlOrMeta+Enter')
  await editor.locator('[role="alert"]').first().waitFor()
  assert.equal(await noteText(), theirs, 'a paragraph that changed meanwhile is not overwritten')
  await editor.getByText('적은 글로 바꾸기').waitFor()
  await body.locator('p:not(.ns-off)').filter({ hasText: '구면 삼각분할에서' }).first().waitFor()
  assert.match(await typed.innerText(), /끝에 적음/, 'the typed text is kept')
  await page.screenshot({ path: `${out}/body-edit-moved.png` })
  await editor.locator('.ns-edit-acts button').first().click()
  await editor.waitFor({ state: 'detached' })
  await rewrite('구면 삼각분할에서', '평면 삼각분할에서')
  await body.locator('.rv-ins').filter({ hasText: '평면' }).first().waitFor()

  await items.nth(0).locator('[data-ui="제안 의견"]').click()
  await items.nth(0).locator('[data-ui="제안 의견 칸"] textarea').press('ControlOrMeta+Enter')
  await new Promise((r) => setTimeout(r, 400))
  assert.equal(await items.count(), 1, 'the shortcut in a text box approves nothing')
  // 본문에서 고쳐 ⌘↵로 승인한다: 고친 글이 노트에 들어가고 제안이 끝난다
  await items.nth(0).locator('[data-ui="고치기 버튼"]').click()
  await page.waitForFunction(() => document.activeElement?.closest('.ns-edit'))
  await page.keyboard.type(' 직접 고쳤다.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await items.first().waitFor({ state: 'detached' })
  await editor.waitFor({ state: 'detached' })
  assert.match(await noteText(), /평면 삼각분할에서.* 직접 고쳤다\./, 'the edited paragraph is in the note')
  await body.getByText('직접 고쳤다.').waitFor()
  // 목록의 ⌘↵: 글을 고치지 않고 승인한다
  await rewrite(' 직접 고쳤다.', ' 다시 고쳤다.')
  await items.first().waitFor()
  await items.nth(0).focus()
  await page.keyboard.press('ControlOrMeta+Enter')
  await items.first().waitFor({ state: 'detached' })
  assert((await noteText()).includes('다시 고쳤다.'), 'the approved text stays')

  // 7. 왼쪽 화면에서 문단을 고쳐 ⌘↵로 승인한다 (12/28): 고친 글이 노트에 들어가고 목록이 빈다
  await rewrite(' 다시 고쳤다.', ' 세 번째로 고쳤다.')
  await openWide()
  await rows.first().locator('[data-ui="고치기 버튼"]').click()
  await page.waitForFunction(() => document.activeElement?.closest('.ns-edit'))
  await page.keyboard.type(' 넓은 화면에서 적음.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.locator(wide).waitFor({ state: 'detached' })
  assert.match(await noteText(), /세 번째로 고쳤다\. 넓은 화면에서 적음\./, 'the text edited on the wide screen is in the note')

  // 8. 「모두 승인」은 화면에 보인 제안만 승인한다 (명세 156 C11): 화면을 연 뒤 온 제안은 남고 그 수를 알린다
  await rewrite(' 넓은 화면에서 적음.', ' 화면에 보인 고침.')
  await rewrite('네 색으로 줄일 수 있는지는 아직', '네 색으로 줄일 수 있는지는 지금도')
  await openWide()
  await rows.nth(1).waitFor()
  await approveAll.waitFor()
  const heading = (await noteText()).split('\n').filter((l) => /^## /.test(l)).at(-1)
  await rewrite(heading, `${heading} (나중)`)
  await rows.nth(2).waitFor()
  const asWas = await noteText()
  await approveAll.click()
  await rows.nth(1).waitFor({ state: 'detached' })
  assert.equal(await rows.count(), 1, 'the late suggestion stays')
  assert.match(await rows.first().innerText(), /나중/)
  assert.match(await page.locator(`${wide} [role="alert"]`).innerText(), /제안 1개는 승인하지 않았습니다/)
  assert.equal(await noteText(), asWas, 'approving leaves the file as it is')
  await page.screenshot({ path: `${out}/wide-late.png` })
  await rows.first().locator('[data-ui="제안 버리기"]').click()
  await page.locator(wide).waitFor({ state: 'detached' })

  // 9. 통째로 다시 쓴 긴 문단은 오른쪽 칸에서도 끝까지 보인다 (12/28 피드백): 자르는 상자가 없다
  assert.equal(await seedLongEdit(base.href, rid, 'ko'), null)
  await open(`#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(NOTE)}`)
  await rail.waitFor()
  if (await rail.getAttribute('aria-pressed') !== 'true') await rail.click()
  const long = page.locator(`${side} .rvp-ins`).filter({ hasText: LONG_END.ko })
  await long.waitFor()
  await page.screenshot({ path: `${out}/side-long.png` })
  const size = await long.evaluate((el) => ({ lines: el.clientHeight / parseFloat(getComputedStyle(el).lineHeight), hidden: el.scrollHeight - el.clientHeight }))
  assert(size.lines > 5, `the sample is longer than the old four-line cut (${size.lines})`)
  assert(size.hidden <= 1, `the whole paragraph shows in the panel (${size.hidden}px hidden)`)
  console.log('PASS edit-groups')
} catch (e) { failed = true; console.error(`FAIL edit-groups: ${e.message}`) }
finally { await browser.close().catch(() => {}); await clearAgentEdits(base.href) }
process.exit(failed ? 1 : 0)
