import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { appDocsReply, entrustReply, specClaimsReply } from './app-docs.mjs'
import { chromiumLaunch } from './boxed.mjs'

// 앱 문서의 「정할 것」 (피드백 2026-12-27 14:08, AskBoard.tsx): 선택지를 누르면 저장되지 않고, 「에이전트에게 질문」은 맡은 대화로만 가고
// 결정으로 저장되지 않으며, 「저장」은 고른 답을 한 요청에 모아 보낸다. 찾는 동안에도 앞에서 고른 것이 남는다 (명세 177).
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/ask-board.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/ask-board.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/ask-board')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const SPEC = '.agents/specs/14-list-export.md', ASK = `#/docs/ask/${encodeURIComponent(`${SPEC}#Q1`)}`
let failed = false

/** 이 명세를 맡은 앱 고치기 대화. 대화는 예제 서버에 실제로 만들고, 보내는 말은 가로챈다 */
const made = await api.post('/api/agent-chats', { data: { rid: '_app', text: '목록 내보내기를 만들어 줘', mode: 'edit' } })
assert(made.ok(), `The sample conversation was not made (${made.status()})`)
const { chat } = await made.json()

/** 쓰는 요청은 모두 가로채 모은다. held = 맡은 대화가 있나 */
async function caseOf(name, held, run, ask = ASK, first = '펼친 물음') {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  // 격리 안의 브라우저는 창을 하나만 열 수 있어 사례마다 새로 띄운다 (boxed.mjs)
  const browser = await chromium.launch(chromiumLaunch([]))
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = [], sent = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/**`, (route) => {
    const r = route.request(), url = new URL(r.url())
    if (r.method() === 'GET') {
      if (url.pathname === '/api/agent-work/specs') {
        const { json } = specClaimsReply({ chat: chat.id })
        return route.fulfill({ json: { ...json, claims: held ? json.claims.filter((c) => c.holder.kind === 'chat').map((c) => ({ ...c, spec: SPEC })) : [] } })
      }
      return /^\/api\/app-docs(\/|$)/.test(url.pathname) ? route.fulfill(appDocsReply(url, { screen: name })) : url.pathname === '/api/entrust' ? route.fulfill(entrustReply()) : route.fallback()
    }
    if (r.method() === 'HEAD' || r.method() === 'OPTIONS') return route.fallback()
    const message = url.pathname === `/api/agent-chats/${encodeURIComponent(chat.id)}/messages`, write = url.pathname === '/api/app-docs/write'
    if (message || write) sent.push({ to: message ? 'chat' : 'doc', body: r.postDataJSON() })
    if (message) return route.fulfill({ json: { chat } })
    if (url.pathname === '/api/app-docs/check') { sent.push({ to: 'check', body: r.postDataJSON() }); return route.fulfill({ json: { id: 'k9', kind: 'words', path: r.postDataJSON().path, state: 'running', chat: null, at: new Date().toISOString(), words: r.postDataJSON().words, hash: null, files: [], impact: null, error: null } }) }
    if (url.pathname.startsWith('/api/entrust')) { sent.push({ to: 'entrust', body: r.postDataJSON() }); return route.fulfill(entrustReply()) }
    return write ? route.fulfill({ json: { write: null, changed: null } }) : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
  })
  try {
    await page.goto(new URL(ask, base).href)
    await page.locator(`[data-ui="${first}"]`).first().waitFor()
    await run(page, sent)
    assert.deepEqual(errors, [], 'Application threw during the browser regression')
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await browser.close().catch(() => {}) }
}
const option = (page, name) => page.locator(`[data-ui="선택지 고르기"][data-ui-item="${name}"]`)
const question = async (page, text) => {
  await page.locator('[data-ui="에이전트에게 질문"]').click()
  await page.locator('[data-ui="질문 쓰기"]').locator('visible=true').first().fill(text)
  await page.locator('[data-ui="질문 보내기"]').click()
}

/** 고칠 수 있는지 확인되기 전의 선택지에는 고르는 칸이 없어, 그때 누르면 고르지 않은 채 지나간다: 칸이 생긴 뒤에 누른다 */
const pick = async (page, name) => { await option(page, name).locator('input:enabled').waitFor({ state: 'attached' }); await option(page, name).click() }

await caseOf('ask-board-question', true, async (page, sent) => {
  await pick(page, 'CSV')
  await question(page, '엑셀에서 한글이 깨지나요?')
  await page.locator('[data-ui="질문 쓰기"]').waitFor({ state: 'detached' })
  assert.deepEqual(sent.map((x) => x.to), ['chat'], 'The question must go to the holding conversation only')
  for (const s of ['표를 어떤 파일로 받을까요?', '아직 결정한 것이 아닙니다', '엑셀에서 한글이 깨지나요?']) assert(sent[0].body.text.includes(s), `The message lacks: ${s}`)
  assert(await option(page, 'CSV').locator('input').isChecked(), 'Asking must keep the choice')
})
await caseOf('ask-board-new-chat', false, async (page, sent) => {
  await question(page, '엑셀에서 한글이 깨지나요?')
  const box = page.locator('[data-ui="글의 새 대화"]')
  await box.waitFor()
  assert((await box.locator('textarea').first().inputValue()).includes('엑셀에서 한글이 깨지나요?'), 'The question is not in the box of the new conversation')
  assert.deepEqual(sent, [], 'Nothing may be sent before the user sends it')
})
await caseOf('ask-board-save', true, async (page, sent) => {
  await pick(page, 'CSV')
  await page.locator('[data-ui="물음 줄"]').nth(2).click()
  await pick(page, '날짜')
  await pick(page, '제목')
  assert.deepEqual(sent, [], 'Choosing must not save')
  await page.locator('[data-ui="결정 저장"]').click()
  await page.getByText('결정 2개를 저장했습니다').first().waitFor()
  assert.deepEqual(sent, [{ to: 'doc', body: { op: 'answers', path: SPEC, answers: [{ id: 'Q1', words: 'CSV' }, { id: 'Q3', words: '제목 · 날짜' }] } }])
})
await caseOf('ask-board-many', true, async (page, sent) => {
  const rows = page.locator('[data-ui="선택지 고르기"]'), find = page.locator('[data-ui="선택지 찾기"]')
  await pick(page, '막힌 PR')
  assert.equal(await rows.count(), 8, 'Only eight options show at first')
  await find.fill('논문')
  await pick(page, '논문 받기')
  assert.equal(await rows.count(), 1, 'Search leaves only what matches')
  await page.getByText('막힌 PR, 논문 받기').waitFor()
  await find.fill('')
  for (const name of ['막힌 PR', '논문 받기']) assert(await option(page, name).locator('input').isChecked(), `${name} must stay picked and in view`)
  await page.locator('[data-ui="결정 저장"]').click()
  await page.getByText('결정 1개를 저장했습니다').first().waitFor()
  assert.deepEqual(sent.map((x) => x.body.answers), [[{ id: 'Q3', words: '막힌 PR · 논문 받기' }]])
}, `#/docs/ask/${encodeURIComponent('.agents/specs/10-one-counter.md#Q3')}`)
// 하단 띠의 「정할 것 보기」는 답하지 않은 첫 물음으로 간다: 접혀 있으면 펴고 화면 안에 둔다
await caseOf('ask-board-bar', true, async (page, sent) => {
  await page.goto(new URL(`#/docs/doc/${encodeURIComponent('.agents/specs/10-one-counter.md')}`, base).href)
  const head = page.locator('[data-ui="물음 줄"]').first()
  await page.locator('[data-ui="하단 띠"]').getByText('승인 전에 정할 것 2개').waitFor()
  await head.click()
  assert.equal(await head.getAttribute('aria-expanded'), 'false')
  await page.locator('[data-ui="정할 것 보기"]').click()
  await page.locator('[data-ui="물음 줄"][aria-expanded="true"]').first().waitFor()
  assert.equal(await head.getAttribute('aria-expanded'), 'true', 'The first question must open')
  assert(await head.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }), 'The first question must be in view')
  assert.deepEqual(sent, [])
})
// 목표를 열어 명세 셋을 그 자리에서 펴 읽고 승인할 때까지 주소가 바뀌지 않는다 (명세 177 C3)
await caseOf('goal-bundle', true, async (page, sent) => {
  const at = page.url(), rows = page.locator('[data-ui="명세 펼치기"]')
  await rows.nth(2).waitFor()
  assert.equal(await rows.count(), 3)
  for (let i = 0; i < 3; i++) await rows.nth(i).click()
  await page.locator('[data-ui="펼친 명세"] [data-ui="명세의 칸"][data-ui-item="위험"]').nth(2).waitFor()
  await page.locator('[data-ui="하단 띠"] [data-ui="승인하고 시작"]').click()
  await page.getByText('승인하고 시작했습니다').first().waitFor()
  assert.equal(page.url(), at, 'The address must not change')
  assert.equal(sent[0].body.op, 'bundle'); assert.deepEqual(sent.slice(1).map((x) => x.to), ['entrust', 'entrust'])
}, `#/docs/doc/${encodeURIComponent('.agents/goals/2026-12-01-fast-lists.md')}`, '할 명세')
// 글의 자리에 적은 의견은 다른 화면을 보고 와도 그 문단 아래에 남고, 한 요청으로 자리와 함께 간다 (명세 177 C4)
const DECIDED = `#/docs/doc/${encodeURIComponent('.agents/specs/18-row-height.md')}`, SPEC18 = '.agents/specs/18-row-height.md'
const say = async (page, words) => { await page.locator('[data-ui="의견 쓰기"]').fill(words); await page.locator('[data-ui="의견 두기"]').click() }
/** 그 칸의 첫 문단을 끌어 고르고 메뉴의 「의견」을 누른다 */
const sayOn = async (page, part, words) => {
  const p = page.locator(`[data-ui="명세의 칸"][data-ui-item="${part}"] .ob-md :is(p, li)`).first()
  const menu = page.locator('[data-ui="고른 글에 의견"]')
  await p.scrollIntoViewIfNeeded()
  // 메뉴는 글이 움직이면 닫힌다: 늦게 온 스크롤이 닫았으면 사용자처럼 다시 고른다
  for (let i = 0; i < 4 && !await menu.isVisible(); i++) {
    await p.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })) })
    await page.waitForTimeout(400)
  }
  await page.screenshot({ path: `${out}/doc-says-menu.png` })
  await menu.click()
  await page.locator('[data-ui="의견 쓰기"]').waitFor()
  await page.screenshot({ path: `${out}/doc-says-open.png` })
  await say(page, words)
  return p
}
await caseOf('doc-says', true, async (page, sent) => {
  await sayOn(page, '변경', '연도도 보여 주세요')
  await page.locator('[data-ui="글에 의견"]').waitFor({ state: 'detached' })
  await sayOn(page, '위험', '폰에서도 같나요?')
  await page.locator('[data-ui="답한 물음"]').first().waitFor()
  await page.locator('[data-ui="의견 보내기"]').getByText('의견 2개 보내기').waitFor()
  await page.goto(new URL('#/docs', base).href)
  await page.locator('[data-ui="하단 띠"]').waitFor({ state: 'detached' })
  await page.goto(new URL(DECIDED, base).href)
  const mine = page.locator('[data-ui="명세의 칸"][data-ui-item="변경"] [data-ui="내 의견"]')
  await mine.getByText('연도도 보여 주세요').waitFor()
  // 접었다 펴거나 글이 다시 그려져도 자리는 하나다
  assert.equal(await page.locator('[data-ui="내 의견"]').count(), 2)
  await page.screenshot({ path: `${out}/doc-says.png` })
  await page.locator('[data-ui="의견 보내기"]').click()
  await page.getByText('의견 2개를 에이전트에게 보냈습니다').first().waitFor()
  assert.equal(sent.length, 1, 'One request for the doc'); assert.equal(sent[0].to, 'check'); assert.equal(sent[0].body.path, SPEC18)
  for (const x of ['변경 · 「', '연도도 보여 주세요', '위험 · 「', '폰에서도 같나요?']) assert(sent[0].body.words.includes(x), `The message lacks: ${x}`)
  assert.equal(await page.locator('[data-ui="내 의견"]').count(), 0, 'Sent comments go away')
}, DECIDED, '명세의 칸')
// 보내지 않은 의견이 있으면 승인하기 전에 묻는다 (명세 177 C5)
await caseOf('doc-says-approve', true, async (page, sent) => {
  await page.locator('[data-ui="글에 의견"]').click()
  await say(page, '제목을 짧게')
  const approve = page.locator('[data-ui="하단 띠"] [data-ui="승인"]'), ask = page.getByRole('dialog')
  await approve.click()
  await ask.getByText('보내지 않은 의견이 1개 있습니다').waitFor()
  await page.screenshot({ path: `${out}/doc-says-approve.png` })
  assert.equal(sent.length, 0, 'Nothing may be approved yet')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('[data-ui="내 의견"]').count(), 1, 'Closing keeps the comment')
  await approve.click(); await ask.locator('[data-ui="지우고 승인"]').click()
  await page.getByText('승인했습니다').first().waitFor()
  assert.deepEqual(sent.map((x) => x.body.op), ['approve']); assert.equal(await page.locator('[data-ui="내 의견"]').count(), 0)
}, DECIDED, '명세의 칸')
// 물음의 의견은 그 물음 아래에 남고 결정으로 저장되지 않는다
await caseOf('doc-says-item', true, async (page, sent) => {
  await page.locator('[data-ui="항목에 의견"]').first().click()
  await say(page, '둘 다는 안 되나요?')
  await page.locator('[data-ui="정할 것들"] [data-ui="내 의견"]').waitFor()
  await page.screenshot({ path: `${out}/doc-says-item.png` })
  await page.locator('[data-ui="의견 보내기"]').click()
  await page.getByText('의견 1개를 에이전트에게 보냈습니다').first().waitFor()
  assert.deepEqual(sent.map((x) => x.to), ['check']); assert(sent[0].body.words.includes('정할 것 · 「'))
}, `#/docs/doc/${encodeURIComponent('.agents/specs/10-one-counter.md')}`, '물음 카드')
await api.dispose()
process.exit(failed ? 1 : 0)
