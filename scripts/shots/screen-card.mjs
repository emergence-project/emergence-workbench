import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 부품으로 조립한 카드 (명세 176): 작업물 · 표 · 슬라이드가 든 카드가 답 말풍선 안에 보이고, 단추와 ← → 키로 넘어가고, 다른 화면을 보고 와도 그 장에 있고,
// 크게 보기에서도 넘어가고, 넘치지 않는지. 데스크톱 · 폰 폭, 라이트 · 다크에서 잰다.
// 카드는 도구 screen_show가 부르는 길로 서버에 놓는다. 예제 대화는 카드보다 먼저 끝나므로, 응답에서 카드를 답 앞으로 옮긴다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/screen-card.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/screen-card.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/screen-card')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const list = async () => (await (await api.get(`/api/researches/${rid}/outputs`)).json()).outputs
const blank = (await (await api.post(`/api/researches/${rid}/outputs/slides`, { data: {} })).json()).output
// 두 장짜리로 채운다: 카드가 둘째 장을 연다
const html = await (await api.get(`/api/researches/${rid}/outputs/${encodeURIComponent(blank.id)}/file`)).text()
const one = /<section[\s\S]*?<\/section>/.exec(html)?.[0] ?? ''
const page = (n, name) => one.replace('slide-1', `slide-${n}`).replace('"></div>', `">${name}</div>`)
const filled = await api.put(`/api/researches/${rid}/outputs/${encodeURIComponent(blank.id)}/text`, { data: { baseHash: blank.hash, text: html.replace(one, `${page(1, '첫째 장')}\n${page(2, '둘째 장: 다시 칠한 결과')}`) } })
assert.equal(filled.status(), 200, await filled.text())
const slides = (await filled.json()).output
const before = await list()
const picture = before.find((o) => o.ext === 'svg'), table = before.find((o) => o.preview === 'table')
assert(picture && table && slides, 'The sample needs an svg and a table')
const note = (await (await api.get(`/api/researches/${rid}/notes`)).json()).notes.find((n) => n.file.includes('kempe')).file
const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '이번 주 작업물을 화면으로 보여 줘', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const show = (pages) => api.post(`/api/agent-chats/${id}/screen`, { data: { title: '켐페 사슬로 다시 칠하기', pages }, headers: { 'x-rw-agent': 'claude-code' } })
const made = await show([
  { title: '차수가 커질수록 사슬을 더 자주 바꾼다', show: `${picture.folder}${picture.name}`, text: '차수 4에서는 평균 8번, 차수 5에서는 평균 12번 바꿨다.' },
  { title: '두 사슬은 함께 이어질 수 없다', text: '- $v_1$에서 색 1과 3만 따라간 사슬 $K_{13}$이 $v_3$에 닿으면, 이 사슬과 $v$가 닫힌 곡선을 만든다.\n- $v_2$ 쪽 사슬의 색을 바꾸면 $v$를 색 2로 칠한다.\n\n| 차수 | 바꾼 횟수 |\n|---|---|\n| 4 | 8 |\n| 5 | 12 |', from: [note] },
  { show: `${slides.folder}${slides.name}#2`, text: '회의에서 보일 둘째 장이다.' },
  { title: '센 횟수', show: table.id },
])
assert.equal(made.status(), 200, await made.text())
// 자료를 보여도 작업물과 판은 그대로다
const count = (os) => os.map((o) => `${o.id} ${o.versions.length}`).sort()
assert.deepEqual(count(await list()), count(before))

let failed = false
async function caseOf(name, viewport, colorScheme, act) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  let page
  try {
    page = await (await browser.newContext({ viewport, colorScheme, reducedMotion: 'reduce', deviceScaleFactor: 2 })).newPage()
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    await page.route(`${base.origin}/api/**`, async (route) => {
      const req = route.request()
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
      if (!new URL(req.url()).pathname.endsWith(`/agent-chats/${encodeURIComponent(id)}`)) return route.fallback()
      const res = await route.fetch()
      const body = await res.json()
      const user = body.chat.items.find((x) => x.kind === 'user'), card = body.chat.items.filter((x) => x.kind === 'screen')
      const at = user.at
      return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'idle', wait: undefined, items: [user, ...card, { kind: 'text', at, text: '작업물과 까닭을 네 장에 놓았습니다. 새 파일은 만들지 않았습니다.' }, { kind: 'result', at, ok: true, seconds: 9 }] } } })
    })
    await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
    const card = page.locator('[data-ui="에이전트 답"] [data-ui="조립한 카드"]')
    await card.waitFor()
    const at = (n) => card.locator('.kcard-pager .mono', { hasText: `${n} / 4` }).waitFor()
    /** 카드 · 카드 안의 것이 카드 밖으로 나가지 않는다 */
    const fits = async (n) => {
      const over = await card.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return [...el.querySelectorAll('button, img, iframe, .scr-doc, p, li, table')].filter((x) => { const r = x.getBoundingClientRect(); return !x.closest('.scr-doc *') && (r.right > box.right + 1 || r.left < box.left - 1) }).map((x) => x.className || x.tagName).concat(box.right > innerWidth ? ['card'] : [])
      })
      assert.deepEqual(over, [], `page ${n}: runs out of the card`)
    }
    await act({ page, card, at, fits, shot: (x) => page.screenshot({ path: `${out}/${name}-${x}.png` }) })
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page?.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    await page?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}
const drawn = (card) => card.locator('.scr-img').evaluate((el) => el.complete && el.naturalWidth > 0 || new Promise((ok) => { el.onload = () => ok(true) }))

const desk = { width: 1440, height: 900 }, phone = { width: 390, height: 844 }
await Promise.all(['light', 'dark'].flatMap((scheme) => [['desktop', desk], ['phone', phone]].map(([w, size]) => caseOf(`screen-card-${w}-${scheme}`, size, scheme, async ({ page, card, at, fits, shot }) => {
  await drawn(card)
  for (let n = 1; n <= 4; n++) {
    await at(n)
    if (n === 3) await page.frameLocator('.scr-web iframe').frameLocator('iframe').getByText('둘째 장: 다시 칠한 결과').waitFor()
    if (n === 4) await card.locator('.scr-doc table').waitFor()
    await fits(n); await card.scrollIntoViewIfNeeded(); await shot(n)
    if (n < 4) await card.getByRole('button', { name: '다음 장' }).click()
  }
}))))
await caseOf('screen-card-keys', desk, 'light', async ({ page, card, at, shot }) => {
  await card.focus()
  await page.keyboard.press('ArrowLeft'); await at(1)
  for (const n of [2, 3, 4, 4]) { await page.keyboard.press('ArrowRight'); await at(n) }
  await page.keyboard.press('ArrowLeft'); await at(3)
  await page.keyboard.press('ArrowLeft'); await at(2)
  // 다른 화면을 보고 와도 그 장이다
  await page.evaluate(() => { location.hash = '#/agent/chats' })
  await card.waitFor({ state: 'detached' })
  await page.goBack(); await card.waitFor(); await at(2)
  // 크게 보기: 보던 장에서 열리고, 옆에 대화가 있고, 키로 넘어가고, Esc로 닫힌다
  await card.locator('[data-ui="조립한 카드 크게 보기"]').click()
  const big = page.locator('[data-ui="그림 크게 보기"]')
  await big.locator('.gallery-name + .muted', { hasText: '2/4' }).waitFor()
  await big.locator('[data-ui="그림 대화"]').waitFor()
  await shot('big-text')
  await page.keyboard.press('ArrowLeft'); await big.locator('.scr-page.big .scr-img').waitFor()
  await page.waitForTimeout(300); await shot('big-picture')
  await page.keyboard.press('Escape'); await big.waitFor({ state: 'detached' })
})
await api.dispose()
if (failed) process.exit(1)
