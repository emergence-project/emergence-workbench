import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 공부의 문제 화면과 옆의 대화 (명세 181 PR 4): 틀리면 정답보다 되물음이 먼저인지, 대화에 붙는 글에 답하기 전의 정답이 없는지, 에이전트가 더한 문제가 이어지고 대화의 카드가 이 화면을 여는지, 폰의 아래 칸.
// 말 보내기와 문제 더하기는 앱의 진짜 길로 하고, 에이전트의 답만 대화 응답에 넣어 본다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/study-solve.mjs <url> [그림 폴더]. RW_SHOTS=1이면 단계마다 그림을 남긴다
assert(process.argv[2], 'Usage: node scripts/shots/study-solve.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/study-solve')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const agent = await request.newContext({ baseURL: base.href, extraHTTPHeaders: { 'x-rw-agent': 'claude-code' } })
const SET = '생명주기와 설계 확인 문제', WHY = '폭포수 모형은 단계를 차례로 밟는다. 위험 분석을 되풀이하는 것은 나선형이다.'
const PROBLEMS = [
  { q: '폭포수 모형의 특징으로 알맞은 것은?', choices: ['앞 단계를 마친 뒤 다음 단계로 간다', '위험 분석을 되풀이한다', '짧은 주기로 고객의 변화를 받아들인다', '시제품을 먼저 만들어 요구를 확인한다'], answer: '1', why: WHY, chapter: 0 },
  { q: '응집도가 가장 강한 것은?', choices: ['논리적 응집도', '시간적 응집도', '순차적 응집도', '기능적 응집도'], answer: '4', why: '모든 요소가 기능 하나를 위해 모인 것이 가장 강하다.', chapter: 1 }]
const MORE = { q: '위험 분석을 단계마다 되풀이하는 모형은?', choices: ['폭포수 모형', '나선형 모형'], answer: '2', chapter: 0 }
const add = async (id, problems, chat) => { const r = await agent.post(`/api/library/study/${id}/problems`, { data: { set: { title: SET }, problems, ...(chat && { chat }) } }); assert(r.ok(), await r.text()); return r.json() }
const topic = async () => {
  const made = await api.post('/api/library/study', { data: { title: '정보처리기사 필기', chapters: [{ title: '소프트웨어 생명주기' }, { title: '화면 설계' }] } })
  assert(made.ok(), await made.text())
  const { id } = await made.json()
  await add(id, PROBLEMS)
  return id
}
const chatOf = async (id) => (await (await api.get(`/api/agent-chats/${id}`)).json()).chat
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, options, body) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: process.env.RW_SHOTS ? 2 : 1, reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const ui = (n) => page.locator(`[data-ui="${n}"]`), say = (label) => page.locator(`[data-ui="바로 보낼 말 단추"][data-ui-item="${label}"]`)
  const open = (hash) => page.goto(new URL(hash, base).href)
  const shot = async (n) => { if (process.env.RW_SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${out}/${n}.png` }) } }
  /** 보낸 말마다 그 뒤에 에이전트의 답을 넣는다. 예제 서버에는 에이전트가 없어 오류로 끝난 줄은 뺀다 */
  const answers = []
  await page.route(/\/api\/agent-chats(\/[^/?]+)?(\/messages)?$/, async (route) => {
    const res = await route.fetch(), body = await res.json().catch(() => null)
    if (!body?.chat) return route.fulfill({ response: res })
    let n = 0
    const items = body.chat.items.filter((x) => ['user', 'screen'].includes(x.kind)).flatMap((x) => { const a = x.kind === 'user' && answers[n++]; return a ? [x, { kind: 'text', at: x.at, text: a }] : [x] })
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, title: '문제 풀기', state: 'done', items, queued: [], todos: [] } } })
  })
  try { await body({ page, ui, say, open, shot, answers }); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}
const noSpill = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the page scrolls sideways')
/** 만든 대화의 id: 처음 만든 응답에서 */
const chatMade = (page) => page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/agent-chats$/.test(r.url())).then(async (r) => (await r.json()).chat.id)

await caseOf('study-solve-ask-back', {}, async ({ page, ui, say, open, shot, answers }) => {
  const id = await topic()
  await open(`#/library/study/${id}/quiz`)
  await ui('문제 풀기 시작').click()
  await ui('문제 대화 안내').waitFor()
  assert.equal(await ui('공부 목차').count(), 0, 'The outline takes room while solving')
  await shot('1-start')
  answers.push('이름의 그림을 떠올려 보세요. 폭포의 물은 어느 쪽으로 흐르나요?', '2번은 나선형 모형의 특징입니다. 두 모형이 갈리는 곳은 어디일까요?', '폭포수는 한 방향으로 한 번 지나가고, 나선형은 위험을 살피며 여러 번 돕니다. 그래서 위험이 큰 일에는 나선형을 씁니다.')
  const made = chatMade(page)
  await say('힌트').click()
  const chat = await made
  await page.getByText('폭포의 물은 어느 쪽으로').first().waitFor()
  await shot('2-hint')
  const sent = JSON.stringify((await chatOf(chat)).items.filter((x) => x.kind === 'user'))
  assert(sent.includes('폭포수 모형의 특징') && !sent.includes(WHY) && !sent.includes('정답: '), 'The answer went to the chat before answering')
  await ui('문제 선택지').nth(1).click()
  await page.getByText('두 모형이 갈리는 곳은').first().waitFor()
  const card = await ui('공부 문제').innerHTML()
  assert(!card.includes(WHY) && !card.includes('정답'), 'The answer shows before the user thought about it')
  const asked = (await chatOf(chat)).items.filter((x) => x.kind === 'user').at(-1)
  assert(asked.text.includes('위험 분석을 되풀이한다') && !JSON.stringify(asked).includes(WHY))
  await noSpill(page)
  await shot('3-ask-back')
  await say('잘 모르겠어요').click()
  await ui('공부 문제').getByText(WHY).waitFor()
  await ui('다음 문제').waitFor()
  await shot('4-told')
  // 에이전트가 더한 문제는 맨 뒤에 이어진다. 대화에는 문제 화면을 여는 카드가 놓인다
  assert.equal((await add(id, [MORE], chat)).door, true)
  await ui('문제 차례').locator('li').nth(2).waitFor()
  await ui('다음 문제').click()
  await ui('문제 선택지').nth(3).click()
  await page.getByText('맞혔습니다. 내일 다시 나옵니다.').waitFor()
  await ui('다음 문제').click()
  await ui('문제 선택지').nth(1).click()
  await ui('다음 문제').click()
  await ui('풀이 결과').getByText('3개 가운데 2개를 맞혔습니다.').waitFor()
  await say('노트에 적기').waitFor()
  await shot('5-end')
  // 카드는 대화에 하나이고, 누르면 이 대화와 함께 문제 화면이 열린다
  await open(`#/agent/${chat}`)
  await ui('문제 풀러 가기').waitFor()
  assert.equal(await ui('문제 풀러 가기 카드').count(), 1)
  await shot('6-door')
  await ui('문제 풀러 가기').click()
  await ui('공부 문제').waitFor()
  assert.match(new URL(page.url()).hash, /\/solve\/s\d+$/)
  await ui('에이전트 패널').getByText('잘 모르겠습니다. 정답과 까닭을').waitFor()
})

// 대화가 보이지 않거나 말을 보내지 못하면 풀이를 바로 보인다
await caseOf('study-solve-without-chat', {}, async ({ page, ui, open }) => {
  const id = await topic()
  await open(`#/library/study/${id}/quiz`)
  await ui('문제 풀기 시작').click()
  await ui('문제 대화 안내').waitFor()
  await page.route(/\/api\/agent-chats$/, (route) => route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: 'browser test' } }) : route.fallback())
  await ui('문제 선택지').nth(1).click()
  await ui('공부 문제').getByText(WHY).waitFor()
  await ui('다음 문제').click()
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
  await ui('문제 대화 안내').waitFor({ state: 'detached' })
  await ui('문제 선택지').first().click()
  await ui('다음 문제').waitFor()
})

await caseOf('study-solve-phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, async ({ page, ui, say, open, shot, answers }) => {
  const id = await topic()
  answers.push('2번은 나선형 모형의 특징입니다. 두 모형이 갈리는 곳은 어디일까요?')
  await open(`#/library/study/${id}/quiz`)
  await ui('문제 풀기 시작').click()
  await ui('문제 대화 칸').waitFor()
  await shot('p1-start')
  await ui('문제 선택지').nth(1).click()
  await ui('문제 대화 칸').getByText('두 모형이 갈리는 곳은').waitFor()
  assert.equal(await page.getByText(WHY).count(), 0)
  await noSpill(page)
  await shot('p2-ask-back')
  await ui('문제 대화 펼치기').click()
  await ui('문제 대화 칸').locator('[data-ui="대화 줄들"]').waitFor()
  await shot('p3-open')
  await ui('문제 대화 펼치기').click()
  await ui('풀이 보기').click()
  await ui('다음 문제').scrollIntoViewIfNeeded()
  await ui('다음 문제').click()
  await say('힌트').waitFor()
})
await api.dispose(); await agent.dispose()
await browser.close()
process.exit(failed ? 1 : 0)
