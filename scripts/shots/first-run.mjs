import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 에이전트 로그인 → 대화로 화면 전환 → 첫 프로젝트 생성 → 원하는 경우에만 질문 연습.
// 단계마다 그림을 shots/first-run/에 남긴다(CI 산출물 shots에 들어간다). 실패한 사례는 그 순간의 그림을 <사례>-fail.png로.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/first-run.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/first-run.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
assert.equal(base.pathname, '/')
const out = path.resolve(process.argv[3] ?? 'shots/first-run')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const browser = await caseBrowser(chromium)
let failed = false
const temps = []

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // 시작하기를 처음 상태로 (지난 사례 · 지난 실행의 진행을 지운다)
  assert.equal((await api.put('/api/tutorial', { data: { state: 'open' } })).status(), 200)
  try { await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

/** 이 맥의 Claude 로그인 상태를 흉내 낸다. 돌려준 함수로 로그인됨으로 바꾼다 */
async function fakeLogin(page, login) {
  let now = login
  await page.route(`${base.origin}/api/agent-chats/agents*`, async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    const agents = body.agents.map((a) => a.id === 'claude-code' ? { ...a, installed: true, login: now, ...(now ? { email: 'name@example.com', plan: 'Max' } : {}) } : { ...a, login: false })
    await route.fulfill({ response: res, json: { ...body, agents } })
  })
  return () => { now = true }
}
const row = (page, ui) => page.locator(`[data-ui="${ui}"]`)
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })

await caseOf('codex-only', async page => {
  let login = false, installed = false, passwordSet = false
  await page.route(`${base.origin}/api/tutorial`, async route => {
    const res = await route.fetch()
    const view = await res.json()
    await route.fulfill({ response: res, json: { ...view, auto: view.state === 'open' } })
  })
  await page.route(`${base.origin}/api/settings/ai-key`, route => route.fulfill({ json: { saved: {}, key: provider ? { provider } : null } }))
  await page.route(`${base.origin}/api/agent-chats/agents`, route => route.fulfill({ json: { agents: [
    { id: 'claude-code', name: 'Claude', installed: true, login: true },
  ] } }))
  await page.route(`${base.origin}/api/agent-chats/agents?here=1`, route => route.fulfill({ json: { agents: [
    { id: 'claude-code', name: 'Claude', installed: true, login: false },
    { id: 'codex', name: 'Codex', installed, login },
  ] } }))
  await page.route(`${base.origin}/api/settings/codex`, route => route.fulfill({ json: { installed, login } }))
  await page.route(`${base.origin}/api/settings/codex/install`, route => {
    installed = true
    return route.fulfill({ json: { installed, login } })
  })
  await page.route(`${base.origin}/api/app-password`, route => {
    if (route.request().method() === 'POST') passwordSet = true
    return route.fulfill({ json: { state: passwordSet ? 'set' : 'none', here: true } })
  })
  await page.route(`${base.origin}/api/settings/codex/login`, route => {
    login = installed && passwordSet
    return route.fulfill({ json: { installed, login } })
  })
  let agent, provider
  await page.route(`${base.origin}/api/settings/agents`, async route => {
    if (route.request().method() === 'PUT') agent = route.request().postDataJSON().agent
    await route.fulfill({ json: { ...(await (await api.get('/api/settings/agents')).json()), agent } })
  })
  await page.route(`${base.origin}/api/settings/ai-key/use`, async route => {
    provider = route.request().postDataJSON().provider
    await route.fulfill({ json: { saved: {}, key: { provider } } })
  })
  await page.goto(`${base.href}#/start`)
  const choices = row(page, 'AI 연결 단계').locator('.tut-agents')
  for (const name of ['Claude', 'ChatGPT · Codex', 'Gemini CLI', 'Antigravity', 'OpenCode', ...(process.platform === 'win32' ? [] : ['Grok'])]) await choices.getByText(name, { exact: true }).waitFor()
  await shot(page, 'agent-choices')
  await choices.getByText('ChatGPT · Codex').click()
  await row(page, 'ChatGPT로 연결').waitFor()
  await shot(page, 'codex-connect')
  await row(page, 'ChatGPT로 연결').getByRole('button').click()
  const fields = page.locator('input[type=password]:visible')
  await fields.nth(0).fill('test-only')
  await fields.nth(1).fill('test-only')
  await page.getByRole('button', { name: '비밀번호 정하기', exact: true }).click()
  await page.getByRole('button', { name: '로그인', exact: true }).waitFor()
  await fields.first().fill('test-only')
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await row(page, 'AI 연결 단계').locator('.g.solved').waitFor()
  assert.equal(agent, 'codex')
  assert.equal(provider, 'chatgpt')
  await row(page, '둘러보기 단계').locator('.g.blocked').waitFor()
  await shot(page, 'codex-ready')
  await finishTutorial(page, 'Codex')
})

await caseOf('walk-to-end', async (page) => {
  const signIn = await fakeLogin(page, false)
  await page.goto(`${base.href}#/start`)
  await row(page, '시작하기 단계').waitFor()
  // 두 단계가 늘 보이고, 지금 단계(①)만 주황 점 · 주 버튼
  assert.equal(await page.locator('[data-ui="시작하기 단계"] .setup-row').count(), 2)
  await row(page, 'AI 연결 단계').locator('.g.blocked').waitFor()
  await row(page, 'AI 연결 단계').locator('.tut-agents').getByText('Claude', { exact: true }).click()
  assert.equal(await page.locator('[data-ui="시작하기 단계 버튼"]').count(), 1)
  await page.locator('[data-ui="시작하기 단계 버튼"]:not(:disabled)').waitFor()
  await shot(page, '1-start')

  // ① 설정의 로그인 자리로 가서 안내 카드. 로그인되면 저절로 돌아온다
  await page.locator('[data-ui="시작하기 단계 버튼"]').click()
  await page.waitForURL((u) => u.hash.startsWith('#/settings/agents'))
  await page.locator('[data-ui="안내 카드"]', { hasText: 'Claude 로그인' }).waitFor()
  await page.locator('.guide-mark').waitFor()
  await shot(page, '2-login-guide')
  signIn()
  await page.waitForURL((u) => u.hash === '#/start', { timeout: 15000 })
  await row(page, 'AI 연결 단계').getByRole('button', { name: /Claude/ }).or(row(page, 'AI 연결 단계').locator('.g.solved')).first().waitFor()
  const pick = row(page, 'AI 연결 단계').getByRole('button', { name: /Claude/ })
  if (await pick.count()) await pick.click()
  await row(page, 'AI 연결 단계').getByText('name@example.com').waitFor()
  await row(page, '둘러보기 단계').locator('.g.blocked').waitFor()

  await finishTutorial(page, 'Claude')
})

async function finishTutorial(page, name) {
  await page.getByText('둘러보기 시작').click()
  const tour = row(page, '에이전트 둘러보기')
  const ask = async text => {
    await tour.locator('textarea:visible').last().fill(text)
    await tour.locator('[data-ui="지시 보내기"]').click()
  }
  const next = row(page, '다음 행동')
  await next.waitFor()
  assert.equal(await next.getAttribute('aria-expanded'), 'true')
  await tour.getByRole('button', { name: '연구 프로젝트가 뭐예요?', exact: true }).click()
  await page.getByText('예시 프로젝트 · 읽기 전용').waitFor()
  await row(page, '에이전트 사이드바').locator('.agent-tour').waitFor()
  await tour.getByText('접기').click()
  await tour.waitFor({state:'hidden'})
  await row(page, '맥락 칸 켜고 끄기').click()
  await row(page, '예시 노트 열기').click()
  await tour.locator('.tour-task').getByText(/✓/).waitFor()
  assert.ok((await row(page, '예시 기록').locator('p').first().boundingBox()).width > 150)
  await ask('공부는 어디서 하나요?')
  await page.waitForURL(u => u.hash === '#/library/study')
  await tour.getByText(/화면입니다/).last().waitFor()
  await shot(page, '2-tour')
  assert.equal((await (await api.get('/api/tutorial')).json()).folder, undefined)
  await page.route('**/api/researches', async route => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const data = await response.json()
    await route.fulfill({response, json: {...data, researches: data.researches.filter(r => r.path.includes('rw-first-run-'))}})
  })
  await page.evaluate(() => localStorage.removeItem('rw-record-agent'))
  await page.reload()
  await tour.getByText(/화면입니다/).last().waitFor()
  await tour.getByText('공부는 어디서 하나요?').last().waitFor()
  const before = (await (await api.get('/api/agent-central')).json()).id
  await tour.getByText('끝내기', {exact:true}).click()
  await tour.waitFor({state:'hidden'})
  await next.waitFor()
  assert.equal(await next.getAttribute('aria-expanded'), 'false')
  await next.click()
  await page.keyboard.press('Escape')
  assert.equal(await next.getAttribute('aria-expanded'), 'false')
  await row(page, '중앙 프로젝트 만들기').click()
  assert.ok(before)
  assert.equal((await (await api.get('/api/agent-central')).json()).id, before)
  // ② 새 프로젝트 창에서 노트가 없는 폴더를 고르면 예제 노트가 생긴다
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-first-run-'))
  temps.push(dir)
  await fs.writeFile(path.join(dir, 'README.md'), '# 내 폴더\n')
  await page.route('**/api/researches/pick-folder', (route) => route.fulfill({ json: { path: dir } }))
  const dialog = page.locator('[data-ui="연구 등록 창"]')
  await dialog.waitFor()
  await page.locator('[data-ui="안내 카드"]').waitFor({state:'hidden'})
  await dialog.locator('[data-ui="폴더 더 보기"]').click()
  await page.locator('[data-ui="이 컴퓨터 폴더 고르기"]').click()
  await dialog.locator('[data-ui="폴더 줄"]', { hasText: path.basename(dir) }).waitFor()
  const draftText = '독해 과제의 조건 비교'
  await page.route('**/api/agent-central/project-draft', route => route.fulfill({ json: { text: draftText } }))
  await dialog.locator('[data-ui="다음"]').click()
  const confirm = row(page, '중앙 맥락 확인')
  await confirm.waitFor()
  const description = row(page, '새 프로젝트 설명')
  assert.equal(await description.inputValue(), draftText)
  assert.ok(await row(page, '에이전트와 만들기').isDisabled())
  assert.ok(await row(page, '바로 만들기').isDisabled())
  await description.fill('검토 중인 문장')
  await row(page, '중앙 맥락 제외').click()
  assert.equal(await description.inputValue(), '')
  await dialog.locator('[data-ui="바로 만들기"]').click()
  await page.getByText('연습하기', {exact:true}).click()
  await page.waitForURL(u => u.hash.includes('/w/'))
  const notes = await fs.readdir(path.join(dir, 'workbench/notes'))
  assert.equal(notes.length, 1, 'Exactly one sample note is made')
  assert.deepEqual((await fs.readdir(dir)).sort(), ['README.md', 'workbench'], 'Nothing outside workbench/ is touched')

  // ③ 노트에서 글을 골라 질문 → 보내기 → 에이전트(예제)의 답이 펼쳐져 보인다
  await page.waitForURL((u) => u.hash.includes('/w/'))
  await page.locator('[data-ui="안내 카드"]', { hasText: '질문 남기기' }).waitFor()
  // 사람처럼 문장 일부를 끌어 고른다
  const para = page.locator('.note-ask p', { hasText: '삼각형의 세 내각' }).filter({ visible: true }).first()
  const box = await para.boundingBox()
  assert(box, 'The sample sentence is on screen')
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + Math.min(240, box.width - 4), box.y + box.height / 2, { steps: 8 })
  await page.mouse.up()
  await page.locator('[data-ui="기록 남기기"]').waitFor()
  await shot(page, '4-ask-select')
  await page.locator('[data-ui="기록 남기기"]').click()
  const composer = page.locator('[data-ui="고른 글 기록 칸"]')
  await composer.locator('.record-attached').waitFor()
  const input = composer.locator('textarea').first()
  await composer.locator('[data-ui="기록 종류 고르기"]').click()
  await page.locator('[data-ui="기록 종류 고르기 항목"] button', { hasText: '질문' }).click()
  await composer.locator('.record-agent-pill', { hasText: name }).waitFor()
  await input.press('End')
  await input.pressSequentially('구면에서도 그럴까?')
  await page.locator('.guide-tip', { hasText: '눌러 보내기' }).waitFor()
  await shot(page, '5-ask-send')
  await composer.locator('.record-composer-actions .ac-send').click()
  // 에이전트가 받았다 → 답 (예제 에이전트는 몇 초 안에 답한다. 받은 카드가 너무 빨리 지나가면 건너뛴다)
  await page.locator('[data-ui="안내 카드"]', { hasText: /에이전트가 받았습니다|답이 왔습니다/ }).waitFor()
  if (await page.locator('[data-ui="안내 카드"]', { hasText: '에이전트가 받았습니다' }).count()) await shot(page, '6-ask-wait')
  const finish = page.locator('[data-ui="시작하기 마치기"]')
  await finish.waitFor({ timeout: 60000 })
  await page.locator('.record-unit [data-ui="에이전트 글"]').filter({ visible: true }).first().waitFor()
  await shot(page, '7-ask-answer')
  await finish.click()

  await row(page, '안내 카드').waitFor({ state: 'hidden' })
  await shot(page, '8-end')
  assert.equal((await (await api.get('/api/tutorial')).json()).state, 'done')
  // 「중앙과 이어서 정하기」 (명세 171): 누르면 중앙 대화가 열리고 고른 프로젝트의 이름이 든 말이 보인다
  await page.goto(`${base.href}#/start`)
  await page.locator('[data-ui="중앙과 이어서 정하기"]').click()
  await page.waitForURL((u) => u.hash.startsWith('#/agent/'))
  await page.locator('main').getByText(`고른 프로젝트는 「${path.basename(dir)}」입니다`).filter({ visible: true }).first().waitFor()
  await shot(page, '9-central')

  if (name === 'Claude') {
  // 설정 › 앱 기본정보의 다시 보기: 진행을 지우고 처음부터 (로그인은 이 맥의 상태라 그대로 됨)
  await page.goto(`${base.href}#/settings/update`)
  await page.locator('[data-ui="시작하기 다시 보기"]').click()
  await page.waitForURL((u) => u.hash === '#/start')
  await row(page, '둘러보기 단계').locator('.g.blocked').waitFor()
  await page.locator('main[data-ui="시작하기"] h1.h-title', { hasText: '시작하기' }).waitFor()
  }
  // 등록한 임시 폴더는 목록에서 뺀다 (예제 설정에만 남는 기록)
  const real = await fs.realpath(dir)
  const list = (await (await api.get('/api/researches')).json()).researches
  for (const r of list.filter((x) => x.path === dir || x.path === real)) await api.delete(`/api/researches/${encodeURIComponent(r.id)}`)
}

await caseOf('skip-and-replay', async (page) => {
  await fakeLogin(page, true)
  await page.route(`${base.origin}/api/settings/agents`, async route => route.fulfill({ json: { ...(await (await api.get('/api/settings/agents')).json()), agent: 'claude-code' } }))
  await page.goto(`${base.href}#/start`)
  await row(page, '둘러보기 단계').locator('.g.blocked').waitFor()
  await page.locator('[data-ui="시작하기 건너뛰기"]').click()
  await page.waitForURL((u) => u.hash === '#/' || u.hash === '')
  assert.equal((await (await api.get('/api/tutorial')).json()).state, 'skipped')
  await page.goto(`${base.href}#/start`)
  await page.locator('[data-ui="시작하기 다시 보기"]', { hasText: '처음부터 다시 보기' }).click()
  await page.locator('[data-ui="시작하기 건너뛰기"]').waitFor()
  assert.equal((await (await api.get('/api/tutorial')).json()).state, 'open')
})

await browser.close()
for (const d of temps) await fs.rm(d, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
