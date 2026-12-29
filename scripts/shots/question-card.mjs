import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 질문 카드의 긴 글 (피드백 12/16 00:28 · 00:38): 긴 묻는 말이 카드 밖으로 나가지 않고 줄을 바꾸는지,
// 긴 선택지의 번호가 이름과 같은 줄에 남는지, 선택지 사이에 구분선이 있는지. 데스크톱 · 폰 폭, 라이트 · 다크에서 잰다.
// 예제 대화 하나를 만들고, 답할 질문 카드가 있는 것처럼 대화 응답만 바꾼다(shots.mjs의 agent-ask-dock과 같게). 쓰기 요청은 막는다.
// 사례마다 그림을 남긴다. pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/question-card.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/question-card.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/question-card')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const id = (await (await api.post('/api/agent-chats', { data: { rid: registry.researches[0].id, text: '질문 카드 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id

const ask = {
  kind: 'ask', at: new Date().toISOString(), id: 'long-question', tool: 'AskUserQuestion', summary: '',
  questions: [{
    question: '켐페 사슬 확인은 지금 최대 차수 4까지만 되어 있습니다. 차수 5부터는 두 사슬이 꼬이는 경우가 있어 계산이 오래 걸리는데, 노트의 Checks 절을 어느 범위까지 다시 계산해서 채울까요?',
    header: '범위', multi: false,
    options: [
      { label: '차수 5까지 모두 계산 (추천)', description: '① 꼬이는 사슬을 따로 세고 ② 다섯 색이 남는지 경우마다 확인하고 ③ 차수 4까지의 옛 결과와 견주어 다른 것이 있으면 노트의 Checks 절에 까닭과 함께 한 줄씩 적습니다. 가장 오래 걸립니다.' },
      { label: '꼬이는 경우만 계산', description: '옛 결과는 그대로 둡니다.' },
    ],
  }],
}

let failed = false
async function caseOf(name, viewport, colorScheme) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([])) // 셸 격리 안의 브라우저는 컨텍스트를 하나만 연다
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
      return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'waiting', wait: 'ask', items: [...body.chat.items, ask] } } })
    })
    await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
    const card = page.locator('[data-ui="답할 카드"] [data-ui="질문 카드"]')
    await card.waitFor()
    await page.screenshot({ path: `${out}/${name}.png` })
    const seen = await card.evaluate((el) => {
      const lines = (node) => { const r = document.createRange(); r.selectNodeContents(node); return [...r.getClientRects()] }
      const box = el.getBoundingClientRect()
      const options = [...el.querySelectorAll('[data-ui="질문 선택지"], [data-ui="질문 직접 쓰기"]')]
      return {
        titleOut: Math.max(...lines(el.querySelector('.ac-q-title')).map((r) => r.right)) - box.right,
        cardOut: el.scrollWidth - el.clientWidth,
        // 번호의 가운데가 이름 첫 줄 안에 있어야 같은 줄이다
        apart: options.map((o) => {
          const n = o.querySelector('b')?.getBoundingClientRect()
          const name = lines(o.querySelector('.ac-q-opt-text > span') ?? o.lastChild)[0]
          if (!n || !name) return true
          const mid = (n.top + n.bottom) / 2
          return mid < name.top || mid > name.bottom || n.right > name.left + 1
        }),
        lines: options.slice(1).map((o) => { const s = getComputedStyle(o, '::before'); return s.content !== 'none' && parseFloat(s.borderTopWidth) > 0 }),
      }
    })
    const wrong = []
    if (seen.titleOut > 0 || seen.cardOut > 0) wrong.push(`the question runs ${Math.round(Math.max(seen.titleOut, seen.cardOut))}px out of the card`)
    if (seen.apart.some(Boolean)) wrong.push(`choice ${seen.apart.indexOf(true) + 1} has its number on another line than its name`)
    if (!seen.lines.every(Boolean)) wrong.push('no line between choices')
    assert.equal(wrong.join(' · '), '')
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}

for (const scheme of ['light', 'dark']) {
  await caseOf(`question-card-desktop-${scheme}`, { width: 1440, height: 900 }, scheme)
  await caseOf(`question-card-phone-${scheme}`, { width: 390, height: 844 }, scheme)
}

// 질문이 여럿인 카드를 차례로 답한다 (피드백 12/23 17:00): 직접 쓰고 「보내기」면 다음 질문, 「건너뛰기」면 답 없이 다음 질문,
// 남은 질문이 없으면 답한 것만 간다. 머리줄의 ×는 답하지 않고 닫는다. 보낸 답은 여기서 받아 서버에 닿지 않는다
async function steps(name, act) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  let page
  try {
    page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage()
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    const card3 = { ...ask, id: 'three-questions', questions: ['가', '나', '다'].map((q) => ({ question: `${q} 질문`, header: q, options: [{ label: `${q}1` }, { label: `${q}2` }] })) }
    const sent = []
    await page.route(`${base.origin}/api/**`, async (route) => {
      const req = route.request()
      const ours = new URL(req.url()).pathname.includes(`/agent-chats/${encodeURIComponent(id)}`)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
        if (ours && req.postData()?.includes(card3.id)) sent.push(req.postDataJSON())
        return route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } })
      }
      if (!ours || !new URL(req.url()).pathname.endsWith(encodeURIComponent(id))) return route.fallback()
      const res = await route.fetch()
      const body = await res.json()
      return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'waiting', wait: 'ask', items: [...body.chat.items, card3] } } })
    })
    await page.goto(new URL(`#/agent/${encodeURIComponent(id)}`, base).href)
    const card = page.locator('[data-ui="답할 카드"] [data-ui="질문 카드"]')
    await card.waitFor()
    const ui = (n) => card.locator(`[data-ui="${n}"]`)
    const on = (q) => card.locator('.ac-q-title', { hasText: `${q} 질문` }).waitFor()
    const answered = async () => { for (let i = 0; i < 50 && !sent.length; i++) await page.waitForTimeout(100); assert.equal(sent.length, 1); return sent[0] }
    await act({ page, card, ui, on, answered, sent })
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page?.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}
await steps('question-card-own-then-next', async ({ card, ui, on, answered, sent }) => {
  await ui('질문 직접 쓰기').click()
  assert(await ui('질문 답 보내기').isDisabled(), 'Send is on before anything is written')
  await card.locator('textarea').fill('내가 쓴 답')
  await ui('질문 답 보내기').click()
  await on('나')
  await ui('질문 건너뛰기').click()
  await on('다')
  assert.equal(sent.length, 0)
  await ui('질문 선택지').first().click()
  await ui('질문 답 보내기').click()
  const got = await answered()
  assert.equal(got.answer, 'allow')
  assert.deepEqual(got.answers, { '가 질문': '내가 쓴 답', '다 질문': '다1' })
})
// 빨리 두 번 눌러도 보지 못한 다음 질문까지 건너뛰지 않고, 쉬었다 누르면 그 질문을 건너뛴다
await steps('question-card-double-skip', async ({ page, ui, on, answered, sent }) => {
  await ui('질문 건너뛰기').dblclick()
  await on('나')
  await page.waitForTimeout(700)
  await on('나')
  assert.equal(sent.length, 0)
  await ui('질문 선택지').first().click()
  await on('다')
  await ui('질문 건너뛰기').click()
  assert.deepEqual((await answered()).answers, { '나 질문': '나1' })
})
// 번호 키로 고르고, 직접 쓴 뒤 ⌘↵로 보낸다 (12/26)
await steps('question-card-keys', async ({ page, card, on, answered }) => {
  await page.keyboard.press('1')
  await on('나')
  await page.keyboard.press('2')
  await on('다')
  // 입력란에 적는 숫자는 고르기가 아니다: 대화 입력란, 그다음 직접 쓰는 칸
  const box = page.locator('[data-ui="에이전트 입력란"] textarea')
  await box.click()
  await page.keyboard.type('12')
  assert.equal(await box.inputValue(), '12')
  assert.equal(await card.locator('[data-ui="질문 선택지"][aria-pressed="true"]').count(), 0)
  await card.locator('.ac-q-keys').focus()
  await page.keyboard.press('3')
  await card.locator('textarea').waitFor()
  await page.keyboard.type('답 1')
  await page.keyboard.press('ControlOrMeta+Enter')
  assert.deepEqual((await answered()).answers, { '가 질문': '가1', '나 질문': '나2', '다 질문': '답 1' })
})
await steps('question-card-close', async ({ card, ui, answered }) => {
  assert.equal(await card.locator('.kcard-top [data-ui="질문 닫기"]').count(), 1)
  await ui('질문 닫기').click()
  assert.equal((await answered()).answer, 'deny')
})
await api.dispose()
process.exit(failed ? 1 : 0)
