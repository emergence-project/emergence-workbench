import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 조립한 카드의 문제 (명세 176 C4): 답하기 전에는 정답 · 해설 · 근거 · 생각의 글이 화면(DOM) 어디에도 없고, 답하면 보이고, 다른 화면을 보고 와도 다시 읽어도 남고,
// 답하지 않고 힌트를 물은 다음 차례의 생각도 감추는지, 쓰던 답이 「크게 보기」와 대화에서 하나인지, 「대화에 첨부」가 입력란에 붙이기만 하는지. 데스크톱 라이트 · 폰 다크에서 잰다. 화면마다 자기 대화를 쓴다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/screen-quiz.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/screen-quiz.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/screen-quiz')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const note = (await (await api.get(`/api/researches/${rid}/notes`)).json()).notes.find((n) => n.file.includes('kempe')).file
const WHY = '두 사슬은 서로 엇갈릴 수 있다', MODEL = '사슬 하나를 바꿔 색 하나를 비운다', THOUGHT = '정답은 2번으로 하자', HINT = '2번이라고 말하지 않고 돕는다'
const pages = [
  { quiz: { q: '차수 5인 꼭짓점을 네 색으로 칠할 때, 다섯 색 정리의 논증은 왜 그대로 통하지 않는가?', choices: ['평면 그래프에 차수 5 이하인 꼭짓점이 없을 수 있어서', '한 사슬을 바꾸면 다른 사슬 $K_{24}$가 달라질 수 있어서', '사슬 하나를 바꾸면 이웃한 두 꼭짓점의 색이 같아져서'], answer: '2', why: `${WHY}. 하나를 바꾸면 다른 사슬의 모양이 달라진다.` }, from: [note] },
  { quiz: { q: '다섯 색 정리에서 켐페 사슬은 무엇을 하는가?', answer: MODEL }, from: [note] },
]

let failed = false
async function caseOf(name, viewport, colorScheme) {
  const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '3장에서 배운 것을 문제로 내 줘', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
  const made = await api.post(`/api/agent-chats/${id}/screen`, { data: { title: '문제 · 켐페 사슬', pages }, headers: { 'x-rw-agent': 'claude-code' } })
  assert.equal(made.status(), 200, await made.text())
  const browser = await chromium.launch(chromiumLaunch([]))
  let page
  try {
    page = await (await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce', deviceScaleFactor: 2 })).newPage()
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    // 예제 대화는 카드보다 먼저 끝나므로 카드를 답 앞으로 옮기고, 정답이 든 생각을 넣는다
    const arrange = (chat) => {
      const user = chat.items.find((x) => x.kind === 'user'), at = user.at
      return { ...chat, state: 'idle', wait: undefined, items: [user, { kind: 'think', at, text: THOUGHT }, { kind: 'step', at, tool: 'screen_show', summary: '문제 · 켐페 사슬', done: true }, ...chat.items.filter((x) => x.kind === 'screen'), { kind: 'text', at, text: '두 문제를 냈습니다.' }, { kind: 'result', at, ok: true, seconds: 9 },
        // 답하지 않고 힌트를 물은 다음 차례의 생각에도 정답이 있다
        { kind: 'user', at, text: '힌트를 줘' }, { kind: 'think', at, text: HINT }, { kind: 'text', at, text: '두 사슬을 차례로 바꿔 보세요.' }, { kind: 'result', at, ok: true, seconds: 3 }] }
    }
    const sent = []
    await page.route(`${base.origin}/api/**`, async (route) => {
      const req = route.request(), where = new URL(req.url()).pathname, mine = where.endsWith(`/agent-chats/${encodeURIComponent(id)}`), answer = where.endsWith(`/${encodeURIComponent(id)}/screen-card`)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) { sent.push(where); if (!answer) return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }) }
      if (!mine && !answer) return route.fallback()
      const res = await route.fetch(), body = await res.json()
      return route.fulfill({ response: res, json: body.chat ? { ...body, chat: arrange(body.chat) } : body })
    })
    const shot = (x) => page.screenshot({ path: `${out}/${name}-${x}.png` })
    const open = async () => { await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href); await card.waitFor() }
    const card = page.locator('[data-ui="에이전트 답"] [data-ui="조립한 카드"]')
    /** 글이 숨은 곳까지 화면 어디에도 없다 */
    const nowhere = async (...texts) => { const html = await page.evaluate(() => document.documentElement.outerHTML); for (const x of texts) assert(!html.includes(x), `shown before the answer: ${x}`) }
    await open()
    // 과정을 펼쳐도 생각과 도구에 정답이 없다
    const procs = page.locator('[data-ui="과정 표시"]')
    assert.equal(await procs.count(), 2)
    for (const p of await procs.all()) await p.click()
    await page.getByText('문제에 답하면 보입니다').nth(1).waitFor()
    for (const b of await page.locator('[data-ui="에이전트 생각"], [data-ui="도구 줄 펼치기"]').all()) await b.click()
    await nowhere(WHY, MODEL, THOUGHT, HINT, '정답', '근거</span>')
    await card.scrollIntoViewIfNeeded(); await shot('ask')
    await card.locator('[data-ui="문제 선택지"]').first().click()
    await card.getByText(WHY).waitFor()
    assert.match(await card.locator('[data-ui="문제 선택지"]').nth(0).innerText(), /내 답/)
    assert.match(await card.locator('[data-ui="문제 선택지"]').nth(1).innerText(), /정답/)
    await card.getByText('근거', { exact: true }).waitFor()
    await nowhere(MODEL, THOUGHT, HINT) // 둘째 문제에는 아직 답하지 않았다
    const over = await card.evaluate((el) => { const box = el.getBoundingClientRect(); return [...el.querySelectorAll('button, .ac-choice, .tag, p')].filter((x) => { const r = x.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1 }).map((x) => x.className || x.tagName).concat(box.right > innerWidth ? ['card'] : []) })
    assert.deepEqual(over, [], 'runs out of the card')
    await shot('told')
    await card.getByRole('button', { name: '다음 장' }).click()
    const box = card.locator('[data-ui="문제의 답"] textarea')
    await box.fill('색을 하나 비운다')
    // 쓰던 답은 장을 넘겼다 와도 있다
    await card.getByRole('button', { name: '앞 장' }).click(); await card.getByRole('button', { name: '다음 장' }).click()
    assert.equal(await box.inputValue(), '색을 하나 비운다')
    // 「크게 보기」와 대화 안의 카드는 쓰던 답이 하나다
    await card.locator('[data-ui="조립한 카드 크게 보기"]').click()
    const big = page.locator('[data-ui="그림 크게 보기"]'), bigBox = big.locator('.scr-page.big [data-ui="문제의 답"] textarea')
    assert.equal(await bigBox.inputValue(), '색을 하나 비운다')
    await bigBox.fill('사슬을 바꿔 색을 하나 비운다')
    await big.getByRole('button', { name: '닫기', exact: true }).first().click(); await big.waitFor({ state: 'detached' })
    assert.equal(await box.inputValue(), '사슬을 바꿔 색을 하나 비운다')
    await box.press('ControlOrMeta+Enter')
    await card.getByText(MODEL).waitFor()
    // 모두 답하면 감췄던 생각이 보인다
    for (const x of [THOUGHT, HINT]) await page.getByText(x).first().waitFor()
    await card.locator('[data-ui="문제 맞음"]').click()
    await card.locator('[data-ui="문제 맞음"][aria-pressed="true"]').waitFor()
    await shot('short')
    // 보낸 답은 초안으로 남지 않는다: 남으면 앱이 스스로 새로 고치기를 미룬다
    await page.waitForFunction(() => !Object.entries(localStorage).some(([k, v]) => k.startsWith('rw-unsent-') && v.includes('색을 하나 비운다')), undefined, { timeout: 4000 }).catch(() => { throw new Error('the sent answer is still kept as a draft') })
    // 다른 화면을 보고 와도, 앱을 다시 읽어도 답이 있다
    await page.evaluate(() => { location.hash = '#/agent/chats' }); await card.waitFor({ state: 'detached' })
    await page.goBack(); await card.getByText(MODEL).waitFor()
    await page.reload(); await card.getByText(WHY).waitFor()
    // 첨부는 입력란에 붙이기만 한다
    sent.length = 0
    await card.locator('[data-ui="문제를 대화에 첨부"]').click()
    await page.locator('[data-ui="첨부 칩"]', { hasText: '문제 · 켐페 사슬 · 1번' }).waitFor()
    await shot('attach')
    assert.deepEqual(sent, [])
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page?.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    await page?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}
await Promise.all([caseOf('screen-quiz-desktop', { width: 1440, height: 900 }, 'light'), caseOf('screen-quiz-phone', { width: 390, height: 844 }, 'dark')])
await api.dispose()
if (failed) process.exit(1)
