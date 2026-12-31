import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 지침 제안 카드의 「수정」과 「의견 쓰기」 (피드백 12/28 02:21): 수정하면 글의 왼쪽 자리와 상자 높이가 그대로이고 지울 줄이 남는지,
// 다른 화면을 보고 와도 고치던 글과 의견이 남는지, 취소하면 제안한 글로 돌아가는지, 고친 글과 의견이 답에 함께 가는지, 새 카드가 대신해도 그 글이 남는지.
// 예제 대화에 카드가 있는 것처럼 대화 응답만 바꾸고, 보낸 답은 여기서 받아 서버에 닿지 않는다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/guide-card.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/guide-card.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/guide-card')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const id = (await (await api.post('/api/agent-chats', { data: { rid: registry.researches[0].id, text: '지침 제안 카드 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id

const OLD = '- 그림은 PNG로 저장한다.', NEW = '- 그림은 PDF로 저장한다.\n- 캡션에 스크립트를 적는다.'
const parts = [{ old: OLD, new: NEW }]
const card = { kind: 'guide', at: new Date().toISOString(), id: 'guide-card-case', guide: { file: 'workbench/rules/writing-style.md', hash: 'case', edits: parts, parts } }
/** 대화 응답에 붙는 카드 */
let cards = [card]

let failed = false
const browser = await chromium.launch(chromiumLaunch([]))
let page
try {
  page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const sent = []
  await page.route(`${base.origin}/api/**`, async (route) => {
    const req = route.request()
    const ours = new URL(req.url()).pathname.includes(`/agent-chats/${encodeURIComponent(id)}`)
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
      if (ours && req.postData()?.includes(card.id)) sent.push(req.postDataJSON())
      return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
    }
    if (!ours || !new URL(req.url()).pathname.endsWith(encodeURIComponent(id))) return route.fallback()
    const res = await route.fetch()
    const body = await res.json()
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } })
  })
  const here = new URL(`#/agent/${encodeURIComponent(id)}`, base).href
  await page.goto(here)
  const box = page.locator('[data-ui="답할 카드"] [data-ui="지침 제안 카드"]')
  await box.waitFor()
  const ui = (n) => box.locator(`[data-ui="${n}"]`)
  const area = ui('제안한 글 고치기')
  const answered = async (n) => { for (let i = 0; i < 50 && sent.length < n; i++) await page.waitForTimeout(100); assert.equal(sent.length, n); return sent[n - 1] }
  /** 새 글이 시작하는 왼쪽 자리와 글 상자의 높이 */
  const seat = () => box.evaluate((el) => {
    const well = el.querySelector('[data-ui="바뀔 지침"]'), edit = el.querySelector('textarea[data-ui="제안한 글 고치기"]')
    const x = edit ? edit.getBoundingClientRect().left + parseFloat(getComputedStyle(edit).paddingLeft) : el.querySelector('.kcard-diff-add .ac-guide-line')?.getBoundingClientRect().left ?? NaN
    return { x, h: well?.getBoundingClientRect().height ?? NaN }
  })

  const was = await seat()
  await ui('제안한 글 수정').click()
  await area.waitFor()
  assert.equal(await area.inputValue(), NEW)
  assert(await area.evaluate((el) => el === document.activeElement), 'Edit does not put the cursor in the text')
  const now = await seat()
  assert(Math.abs(now.x - was.x) <= 1, `the text moves ${now.x - was.x}px sideways when editing starts`)
  assert(Math.abs(now.h - was.h) <= 4, `the box changes its height by ${now.h - was.h}px when editing starts`)
  assert.equal(await box.locator('.kcard-diff-del').innerText().then((x) => x.includes('PNG로')), true, 'the line to remove is gone while editing')

  const typed = '- 그림은 PDF로 저장한다. 사진은 PNG로 둔다.'
  await area.fill(typed)
  await ui('의견 쓰기').click()
  await ui('카드 의견 글').fill('사진은 예외입니다')
  await page.goto(new URL('#/', base).href)
  await box.waitFor({ state: 'detached' })
  await page.goto(here)
  await area.waitFor()
  assert.equal(await area.inputValue(), typed, 'the edited text is lost after another screen')
  assert.equal(await ui('카드 의견 글').inputValue(), '사진은 예외입니다', 'the comment is lost after another screen')
  await page.screenshot({ path: `${out}/guide-card.png` })

  await ui('제안한 글 고치기 취소').click()
  await area.waitFor({ state: 'detached' })
  assert((await box.innerText()).includes('캡션에 스크립트를 적는다'), 'Cancel does not bring back the proposed text')
  await ui('제안한 글 수정').click()
  assert.equal(await area.inputValue(), NEW, 'Edit after Cancel does not start from the proposed text')

  await area.fill(typed)
  await ui('고친 글로 승인').click()
  assert.deepEqual(await answered(1), { card: card.id, answer: 'approve', texts: [typed], note: '사진은 예외입니다' })
  await ui('의견만 보내기').click()
  assert.deepEqual(await answered(2), { card: card.id, answer: 'say', note: '사진은 예외입니다' })

  // 같은 글의 새 카드가 대신하면 (피드백 12/29 17:35): 제안이 그대로인 줄의 고친 글은 입력란에, 달라진 줄의 것은 의견 칸에 남는다
  // 대화를 열어 둔 채 바뀐다: 이름을 바꾸면 서버가 대화가 바뀌었다고 알려 화면이 다시 읽는다
  const replace = async (next) => {
    cards = next
    const res = await api.post(`/api/agent-chats/${encodeURIComponent(id)}/title`, { data: { title: `지침 제안 카드 사례 ${next.length}` } })
    assert(res.ok(), `renaming the conversation failed: ${res.status()}`)
    const gone = page.locator('[data-ui="지침 제안 카드"]', { hasText: '새 카드로 바뀜' })
    for (let i = 0; i < 100 && await gone.count() < next.length - 1; i++) await page.waitForTimeout(100)
    assert.equal(await gone.count(), next.length - 1, 'the old card does not say that a newer card replaced it')
  }
  const gone = { ...card, answer: 'withdrawn' }, made = (key, text) => ({ ...card, id: key, guide: { ...card.guide, hash: key, parts: [{ old: OLD, new: text }] } })
  const second = made('guide-card-second', NEW)
  await replace([gone, second])
  assert.equal(await area.inputValue(), typed, 'the edited text is not on the card that replaced the old one')
  assert.equal(await ui('카드 의견 글').inputValue(), '사진은 예외입니다', 'the comment is not on the card that replaced the old one')
  await replace([gone, { ...second, answer: 'withdrawn' }, made('guide-card-third', '- 그림은 SVG로 저장한다.')])
  assert.equal(await area.count(), 0, 'an edit of a line that changed hides the new proposal')
  const said = await ui('카드 의견 글').inputValue()
  // 의견 칸은 「- 」를 「•」로 보인다 (ListArea)
  assert(said.includes('사진은 예외입니다') && said.includes(typed.slice(2)),`the edit of a line that changed is lost: ${said}`)
  await page.screenshot({ path: `${out}/guide-card-replaced.png` })
  console.log('PASS guide-card')
} catch (e) { failed = true; await page?.screenshot({ path: `${out}/guide-card.png` }).catch(() => {}); console.error(`FAIL guide-card: ${e.message}`) } finally {
  // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
  await page?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
  await browser.close().catch(() => {})
}
await api.dispose()
process.exit(failed ? 1 : 0)
