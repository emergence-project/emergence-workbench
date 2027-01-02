import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 공부 주제를 에이전트와 정하고 조율하기 (명세 181 PR 2): 주제 추가 → 물음 → 초안 → 「이대로 만들기」, 목차 조율 → 「적용」, 개념노트의 메뉴, 폰.
// 에이전트의 안은 앱의 진짜 길(study_propose가 부르는 API)로 넣고, 질문 카드만 대화 응답에 넣어 본다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/study-talk.mjs <url> [그림 폴더]. RW_SHOTS=1이면 단계마다 그림을 남긴다
assert(process.argv[2], 'Usage: node scripts/shots/study-talk.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/study-talk')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const agent = await request.newContext({ baseURL: base.href, extraHTTPHeaders: { 'x-rw-agent': 'claude-code' } })
const propose = async (chat, draft, why = '출제기준의 과목과 장을 그대로 옮겼습니다.') => { const r = await agent.post(`/api/agent-chats/${chat}/study`, { data: { draft, why } }); assert(r.ok(), await r.text()) }
const talks = async () => (await (await api.get('/api/library/study-talks')).json()).talks

const part = (group, titles, goals = {}) => titles.map((title) => ({ title, group, ...(goals[title] && { goals: goals[title] }) }))
const EXAM = {
  summary: '2027년부터 쓰는 출제기준의 네 과목을 봄 시험까지 한 번씩 끝낸다', due: { date: '2027-05-16', name: '시험일' },
  about: { goal: ['필기에 합격한다. 과목마다 40점, 평균 60점을 넘긴다.', '용어를 외우는 데서 그치지 않고, 비슷한 개념의 차이를 자기 말로 설명한다.'], scope: ['2027–2029년 출제기준의 네 과목, 장 스무 개', '최근 3년의 기출문제'], out: ['실기 시험'], level: ['처음 배운다'], how: ['가진 책의 차례대로 읽고 장마다 문제를 푼다'] },
  refs: [{ text: '출제기준', url: 'https://example.org/outline', use: '목차의 근거' }],
  chapters: [
    ...part('소프트웨어 개발', ['요구사항 확인', '화면 설계', '애플리케이션 설계', '인터페이스 설계', '소프트웨어개발 방법론 활용', '통합 구현', '제품소프트웨어 패키징', '애플리케이션 테스트 관리', '인터페이스 구현'], { '요구사항 확인': ['기능 요구사항과 비기능 요구사항을 구별한다'] }),
    ...part('데이터베이스 구축', ['논리 데이터베이스 설계', '물리 데이터베이스 설계', 'SQL 응용', 'SQL 활용', '데이터 전환']),
    ...part('프로그래밍 언어 활용', ['서버프로그램 구현', '프로그래밍 언어 활용', '응용 SW 기초 기술 활용']),
    ...part('정보시스템 구축관리', ['소프트웨어 개발 보안 구축', '시스템 보안 구축', 'IT 프로젝트 정보시스템 구축관리'])],
}
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, options, body) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: process.env.RW_SHOTS ? 2 : 1, reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const ui = (n) => page.locator(`[data-ui="${n}"]`)
  const open = (hash) => page.goto(new URL(hash, base).href)
  const shot = async (n) => { if (process.env.RW_SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${n}.png` }) } }
  try { await body({ page, ui, open, shot }); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}
const hashOf = (page) => new URL(page.url()).hash
/** 화면 밖으로 넘친 것이 없다 */
const noSpill = async (page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'the page scrolls sideways')
const books = async () => (await (await api.get('/api/library/study')).json()).books
/** 그 대화가 질문 카드에서 기다리는 것처럼 */
const asking = async (page, chat) => {
  const summary = '언제까지 끝내고 싶나요?'
  const questions = [
    { question: summary, header: '끝낼 날', options: [{ label: '시험 날짜에 맞춰서' }, { label: '석 달 안에' }, { label: '정하지 않음' }] },
    { question: '지금 어디까지 아나요?', header: '수준', options: [{ label: '처음 배운다' }, { label: '일부는 안다' }, { label: '복습만 하면 된다' }] },
    { question: '무엇으로 공부하나요?', header: '자료', options: [{ label: '가진 책이 있다' }, { label: '강의를 듣는다' }, { label: '찾아 주면 좋겠다' }] }]
  await page.route(/\/api\/agent-chats\//, async (route) => {
    if (route.request().method() !== 'GET' || !new URL(route.request().url()).pathname.endsWith(`/${chat}`)) return route.fallback()
    const res = await route.fetch(), body = await res.json()
    return route.fulfill({ response: res, json: { ...body, chat: { ...body.chat, state: 'waiting', wait: 'ask', items: [...body.chat.items.filter((x) => x.kind === 'user'), { kind: 'ask', at: new Date().toISOString(), id: 'study-ask', tool: 'AskUserQuestion', summary, questions }] } } })
  })
}

let exam
await caseOf('study-new-topic', {}, async ({ page, ui, open, shot }) => {
  await open('#/library/study/list')
  await ui('공부 주제 더하기').click()
  const dialog = ui('주제 추가 창')
  await dialog.locator('input').fill('정보처리기사 필기')
  await shot('13-add')
  await ui('에이전트와 정하기').click()
  await ui('새 주제 초안').waitFor()
  await ui('에이전트 사이드바').waitFor()
  assert.match(hashOf(page), /^#\/library\/study\/_new\//)
  const chat = hashOf(page).split('/').at(-1)
  assert.equal((await talks()).length, 1)
  assert.equal(await ui('공부 정하는 주제 줄').count(), 1)
  assert.equal(await ui('이대로 만들기').count(), 0)
  await asking(page, chat)
  await page.reload()
  await page.getByText('언제까지 끝내고 싶나요?').first().waitFor()
  await noSpill(page)
  await shot('14-interview')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  // 초안이 오면 화면이 스스로 채워진다
  await propose(chat, EXAM)
  await ui('이대로 만들기').waitFor()
  assert.equal(await ui('안의 장 줄').count(), 20)
  assert(!(await books()).some((b) => b.title === '정보처리기사 필기'), 'saved before the user made it')
  await page.reload()
  await ui('공부 제안 줄').waitFor()
  await noSpill(page)
  await shot('15-draft')
  await ui('안의 장 줄').first().locator('button').click()
  await page.getByText('기능 요구사항과 비기능 요구사항을 구별한다').waitFor()
  await ui('이대로 만들기').click()
  await ui('공부 목차').waitFor()
  exam = (await books()).find((b) => b.title === '정보처리기사 필기')
  assert.equal(hashOf(page), `#/library/study/${exam.id}`)
  assert.equal(exam.chapters, 20)
  assert.equal(await ui('공부 정하는 주제 줄').count(), 0)
  // 이미 만든 초안의 주소
  await open(`#/library/study/_new/${chat}`)
  await ui('끝난 초안').waitFor()
})

await caseOf('study-adjust', {}, async ({ page, ui, open, shot }) => {
  assert(exam, 'needs study-new-topic')
  for (const [i, title] of ['요구사항 확인', '화면 설계', '애플리케이션 설계'].entries()) assert((await api.post(`/api/library/study/${exam.id}/state`, { data: { chapter: i, title, state: '끝' } })).ok())
  await open(`#/library/study/${exam.id}`)
  await shot('5-topic')
  await ui('목차 조율').click()
  await page.getByText('바꿀 곳이 아직 없습니다').waitFor()
  assert.equal(hashOf(page), `#/library/study/${exam.id}/outline`)
  assert.equal(await ui('위 칸').count(), 0)
  await shot('8-adjust-empty')
  const { chat } = (await talks())[0]
  const all = Array.from({ length: 20 }, (_, i) => ({ was: i + 1 }))
  await propose(chat, { chapters: [...all.slice(0, 3), { title: '디자인 패턴', group: '소프트웨어 개발', goals: ['시험에 자주 나오는 패턴의 쓰임을 구별한다'] }, ...all.slice(3)] }, '「애플리케이션 설계」 뒤에 「디자인 패턴」을 장 하나로 둡니다.')
  await page.getByText('목차에 장 1개를 더하는 제안입니다').waitFor()
  assert.equal(await page.locator('.st-plan-line.mark').count(), 1)
  await noSpill(page)
  await shot('8-adjust')
  // 주제 화면으로 나가도 제안은 남는다
  await open(`#/library/study/${exam.id}`)
  await page.getByText('목차 제안 보기').click()
  await ui('제안 적용').click()
  await ui('위 칸').waitFor()
  const now = await (await api.get(`/api/library/study/${exam.id}`)).json()
  assert.deepEqual(now.chapters.slice(0, 5).map((c) => [c.title, c.state, c.days.length]), [['요구사항 확인', '끝', 1], ['화면 설계', '끝', 1], ['애플리케이션 설계', '끝', 1], ['디자인 패턴', '아직', 0], ['인터페이스 설계', '아직', 0]])
})

await caseOf('study-adjust-many', {}, async ({ page, ui, open, shot }) => {
  assert(exam, 'needs study-new-topic')
  const talk = await (await api.post('/api/library/study-talks', { data: { book: exam.id } })).json()
  const n = (await (await api.get(`/api/library/study/${exam.id}`)).json()).chapters.length
  const keep = Array.from({ length: n - 2 }, (_, i) => ({ was: i + 1 }))
  await propose(talk.chat, { about: { level: ['데이터베이스는 안다'] }, chapters: [{ was: 2 }, { was: 1, title: '요구사항 정리' }, ...keep.slice(2)] })
  await open(`#/library/study/${exam.id}/outline`)
  await page.getByText('목차를 바꾸는 제안입니다').waitFor()
  await ui('제거할 장').waitFor()
  await ui('바뀌는 설명').waitFor()
  await noSpill(page)
  await shot('8-adjust-many')
  assert.equal(await ui('에이전트 사이드바').count(), 1)
  await ui('제안 버리기').click()
  await ui('위 칸').waitFor()
  assert.equal((await (await api.get(`/api/library/study/${exam.id}`)).json()).chapters.length, n)
  assert.deepEqual(await talks(), [])
})

await caseOf('study-from-concept', {}, async ({ page, ui, open, shot }) => {
  const note = (await (await api.get('/api/library')).json()).notes.find((n) => n.kind === 'concept')
  await open(`#/library/t/${encodeURIComponent(note.id)}`)
  await ui('더 보기 메뉴').first().click()
  await shot('concept-menu')
  await ui('공부 주제로 만들기').click()
  assert.equal(await ui('주제 추가 창').locator('input').inputValue(), note.title)
  await shot('concept-add')
  await ui('에이전트와 정하기').click()
  await ui('새 주제 초안').waitFor()
  await ui('주제 정하기 취소').click()
  await ui('공부 주제 목록').waitFor()
  assert.deepEqual(await talks(), [])
})

await caseOf('study-talk-phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, async ({ page, ui, open, shot }) => {
  const talk = await (await api.post('/api/library/study-talks', { data: { title: '선형대수 복습' } })).json()
  await open(`#/library/study/_new/${talk.chat}`)
  await ui('대화 보기').waitFor()
  await noSpill(page)
  await shot('phone-interview')
  await propose(talk.chat, EXAM)
  await ui('이대로 만들기').waitFor()
  await noSpill(page)
  await shot('phone-draft')
  await ui('대화 보기').click()
  await ui('공부 제안 줄').waitFor()
  await noSpill(page)
  await shot('phone-talk')
  await page.goBack()
  await ui('초안 버리기').click()
  await ui('공부 주제 목록').waitFor()
  assert(exam, 'needs study-new-topic')
  await open(`#/library/study/${exam.id}`)
  await ui('목차 조율').scrollIntoViewIfNeeded()
  await noSpill(page)
  await shot('phone-topic')
})

// 지식에 넣고 싶다고 말한 개념의 노트를 에이전트가 마련하면, 노트를 가운데에 두고 옆의 대화와 읽은 뒤 넣는다 (명세 175 PR 4, C6 · C10)
await caseOf('study-note-keep', {}, async ({ page, ui, open, shot }) => {
  const docs = '/api/researches/_library/docs', read = async (doc) => (await api.get(`${docs}/body?doc=${encodeURIComponent(doc)}`)).json()
  // 제 주제에서 한다: 노트를 지식에 넣으면 그 장의 공부한 날이 바뀌어, 예제 주제의 복습을 보는 study-quiz가 흔들린다
  const topic = (await (await api.post('/api/library/study', { data: { title: 'Planar graphs sample', chapters: ['Counting faces'] } })).json()).id
  const chat = (await (await api.post('/api/agent-chats', { data: { rid: '_library', text: '이 장에서 배운 것을 지식에 넣고 싶어' } })).json()).chat.id
  const ready = async (title) => {
    const r = await agent.post(`/api/agent-chats/${chat}/study-note`, { data: { topic, chapter: 1, title, why: '장의 노트에서 이 개념만 골라 썼습니다.' } })
    assert(r.ok(), await r.text())
    return r.json()
  }
  const write = async (doc, body) => { const r = await api.put(`${docs}/body`, { data: { doc, body, baseHash: (await read(doc)).hash } }); assert(r.ok(), await r.text()) }
  const known = async () => (await (await api.get('/api/concepts/list?showEmpty=1')).json()).items.map((x) => x.title)
  const keeps = async () => (await (await api.get('/api/library/study-talks')).json()).keeps.map((x) => x.card.title)
  const card = (title) => page.locator(`[data-ui="장 노트"][data-ui-item="${title}"]`), bar = ui('지식에 넣을 노트'), put = ui('지식에 넣기')
  // 띠는 화면 안에 있고, 본문을 덮지 않고, 단추가 잘리지 않는다
  const fits = async (name) => {
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await noSpill(page)
      const size = page.viewportSize(), box = await bar.boundingBox()
      assert(box && box.x >= 0 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1, `${name}: ${JSON.stringify(box)}`)
      for (const b of await bar.locator('button').all()) { const at = await b.boundingBox(); assert(at && at.x >= box.x && at.x + at.width <= box.x + box.width + 1, `${name}: a button is cut off`) }
      assert.deepEqual(await bar.evaluate((el) => [...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').map((x) => x.className)), [], name)
      await shot(`${name}-${colorScheme}`)
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  }
  const TITLE = 'Euler characteristic of a planar graph', note = await ready(TITLE), other = await ready('Face')
  await write(note.id, `A connected planar graph satisfies $V - E + F = 2$.\n\n${Array.from({ length: 30 }, (_, i) => `- Step ${i + 1} removes one edge and one face.`).join('\n')}\n`)
  await write(other.id, 'A face is a region bounded by edges.\n')
  assert(!(await known()).includes(TITLE))
  // 장의 카드 → 노트와 그 대화
  await open(`#/library/study/${topic}/1`)
  await card(TITLE).getByText('지식에 넣기 전 확인').waitFor()
  await card(TITLE).scrollIntoViewIfNeeded()
  await noSpill(page)
  await shot('keep-chapter')
  await card(TITLE).locator('.doc-chip').first().click()
  await bar.waitFor()
  const line = (title) => page.locator('[data-ui="지식에 넣을 노트 줄"]', { hasText: title })
  await line(TITLE).waitFor()
  // 이름이 길어도 줄이 사이드바 밖으로 나가지 않는다
  assert.equal(await line(TITLE).evaluate((el) => el.scrollWidth <= el.clientWidth), true, 'the line is cut off')
  await fits('keep-note')
  await line('Face').locator('button').click()
  await page.waitForURL((u) => decodeURIComponent(u.hash).includes(other.id.split('/').at(-1)))
  // 넣지 않으면 지식은 그대로이고 노트는 공부에 남는다
  await ui('지식에 넣지 않기').click()
  await bar.waitFor({ state: 'detached' })
  assert.deepEqual(await keeps(), [TITLE])
  assert.match((await read(other.id)).body, /region bounded/)
  assert(!(await known()).includes('Face'))
  // 폰: 띠에서 대화를 열고 돌아온다
  await page.setViewportSize({ width: 390, height: 844 })
  await open(`#/library/study/${topic}/1`)
  await card(TITLE).scrollIntoViewIfNeeded()
  await noSpill(page)
  await shot('keep-chapter-phone')
  await card(TITLE).locator('.doc-chip').first().click()
  await bar.waitFor()
  await fits('keep-note-phone')
  await bar.locator('[data-ui="대화 보기"]').click()
  await ui('지식에 넣을 노트 줄').first().waitFor()
  await noSpill(page)
  await shot('keep-chat-phone')
  await ui('지식에 넣을 노트 줄').locator('button', { hasText: TITLE }).click()
  await bar.waitFor()
  await page.setViewportSize({ width: 1280, height: 800 })
  // 창에는 지식이 골라져 있고, 넣으면 그 노트만 지식에 보이고 줄이 닫힌다
  await put.click()
  await ui('노트 옮기기 확인').getByText('옮기고 확인함').waitFor()
  await shot('keep-move')
  await ui('노트 옮기기 확인').click()
  await page.waitForURL((u) => u.hash.startsWith('#/library/t/'))
  await bar.waitFor({ state: 'detached' })
  assert((await known()).includes(TITLE))
  assert.deepEqual(await keeps(), [])
  await line(TITLE).getByText('지식에 넣음').waitFor()
  await shot('keep-done')
  // 되돌리면 줄이 다시 기다리고, 그 줄에서 노트를 열어 다시 넣을 수 있다
  await ui('되돌리기 버튼').click()
  await line(TITLE).getByText('노트에서 확인하기').waitFor()
  assert.deepEqual(await keeps(), [TITLE])
  assert(!(await known()).includes(TITLE))
  await line(TITLE).locator('button').click()
  await bar.waitFor()
  await shot('keep-undone')
})

// 예제 에이전트는 물음을 띄운 채 기다린다. 두고 가면 동시에 도는 대화의 자리를 차지해 뒤의 검사가 줄을 선다
for (const c of (await (await api.get('/api/agent-chats')).json()).chats) if (c.state === 'waiting' && c.title.startsWith('주제 정하기')) await api.post(`/api/agent-chats/${c.id}/stop`)
await browser.close()
await api.dispose()
await agent.dispose()
process.exit(failed ? 1 : 0)
