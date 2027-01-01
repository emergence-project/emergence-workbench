import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 새 프로젝트 창 (명세 171, RegisterDialog.tsx): 기본 정보 → 시작 준비 → 고급 설정(선택). 제목만 꼭 적는다.
//   C2: 새 폴더 · 있는 폴더 · GitHub 저장소 모두, 「에이전트와 만들기」는 주 대화를 열어 묻고 「바로 만들기」는 첫 화면을 열며 에이전트를 돌리지 않는다
//   C9: 넓은 화면과 폰, 밝은 화면과 어두운 화면에서 세 화면이 넘치지 않고, 넓은 화면에서는 크기가 같다. 그림은 shots/new-project/
//   이미 프로젝트가 있는 폴더는 고치지 않고 연다. 저장소를 받지 못하면 적은 것이 남고 다시 누르면 받는다. 창을 닫았다 열어도 적은 것이 남는다
// 폴더 고르기 창(Finder)과 GitHub(목록 · 물어보기 · git clone)는 답을 가로챈다. pnpm test:browser (browser-check.mjs)가 돌린다
assert(process.argv[2], 'Usage: node scripts/shots/new-project.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/new-project')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rw-new-project-'))
const browser = await caseBrowser(chromium)
let failed = false

/** 실패했을 때 그림을 열지 못해도 알 수 있게, 폴더 줄부터 창까지의 크기와 보임을 적는다 */
const rowState = (page) => page.evaluate(() => {
  const lines = [navigator.userAgent]
  for (let e = document.querySelector('[data-ui="폴더 줄"]'); e && e !== document.body; e = e.parentElement) {
    const r = e.getBoundingClientRect(); const s = getComputedStyle(e)
    lines.push(`${e.tagName}.${e.className} ${r.x},${r.y} ${r.width}x${r.height} ${s.display} ${s.visibility} ${e.checkVisibility()} columns=${s.gridTemplateColumns} rows=${s.gridTemplateRows}`)
  }
  return lines.join('\n')
})

async function caseOf(name, run, { phone = false, dark = false } = {}) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 760 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  // 앞선 둘러보기에서 남긴 대화와 무관하게 직접 작성한다. 확인 전 생성 차단과 초안 제외는 first-run에서 검사한다.
  await page.route('**/api/agent-central/project-draft', route => route.fulfill({ json: { text: '' } }))
  await page.addInitScript((theme) => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko', theme })) } catch { /* ignore */ } }, dark ? 'dark' : 'light')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try { await run(page); assert.deepEqual(errors, []); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`); console.error(await rowState(page).catch(() => 'no row state')) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}

const dialogOf = async (page, query = '') => { await page.goto(`${base.href}#/register${query}`); const d = page.locator('[data-ui="연구 등록 창"]'); await d.waitFor(); return d }
const button = (d, ui) => d.locator(`.dialog-foot [data-ui="${ui}"]`)
const chats = async (rid) => (await (await api.get(`/api/agent-chats?rid=${encodeURIComponent(rid)}`)).json()).chats
const projects = async () => (await (await api.get('/api/researches')).json()).researches

const REPOS = ['trade-records', 'silk-prices'].map((name) => ({ owner: 'sample', name, url: `https://github.com/sample/${name}`, private: true, description: '예제 저장소', updatedAt: '2026-10-03T09:00:00Z' }))
/** @param {import("playwright-core").Page} page @param {object | null} [project] */
const github = async (page, project = null) => {
  await page.route('**/api/researches/github-repos', (r) => r.fulfill({ json: { ok: true, source: 'sample', parent: root, repos: REPOS } }))
  await page.route('**/api/researches/github-project', (r) => r.fulfill({ json: { asked: true, project } }))
}
const more = async (page, d, item) => { await d.locator('[data-ui="폴더 더 보기"]').click(); await page.locator(`[data-ui="${item}"]`).click() }
const title = (d) => d.locator('[data-ui="새 프로젝트 제목"]')
const folderRow = (d, text) => d.locator('[data-ui="폴더 줄"]', { hasText: text })
const pickRepo = async (page, d, name) => {
  await more(page, d, 'GitHub 저장소 고르기')
  await page.locator(`[data-ui-item="sample/${name}"]`).click()
  await page.locator('[data-ui="저장소 고르기 버튼"]:not(:disabled)').click()
  await folderRow(d, `sample/${name}`).waitFor()
}

/** 세 가지 폴더: 고르는 길. 제목은 모두 이 검사가 정한 것으로 끝난다 */
const WAYS = {
  new: async (_, d, name) => { await title(d).fill(name) },
  folder: async (page, d, name) => {
    const dir = path.join(root, name); await fs.mkdir(dir); await fs.writeFile(path.join(dir, 'README.md'), '# 자료\n')
    await page.route('**/api/researches/pick-folder', (r) => r.fulfill({ json: { path: dir } }))
    await more(page, d, '이 컴퓨터 폴더 고르기')
    await folderRow(d, name).waitFor()
    assert.equal(await title(d).inputValue(), name, 'The title comes from the folder name')
  },
  github: async (page, d, name) => {
    const dir = path.join(root, name); await fs.mkdir(dir)
    await page.route('**/api/researches/clone', (r) => r.fulfill({ json: { path: dir } }))
    await pickRepo(page, d, 'trade-records')
    await title(d).fill(name)
  },
}
for (const [way, choose] of Object.entries(WAYS)) {
  for (const how of ['agent', 'self']) await caseOf(`${way}-${how}`, async (page) => {
    const name = `${way}-${how}-${process.pid}`
    // 저장소 목록은 창이 열릴 때 읽는다. 새 폴더도 임시 폴더 안에 만든다 (링크가 만들 곳을 채운 창)
    await github(page)
    const d = await dialogOf(page, `?parent=${encodeURIComponent(root)}`)
    assert.equal(await button(d, '다음').isDisabled(), true, 'Nothing to create before a title')
    await choose(page, d, name)
    await button(d, '다음').click()
    await d.locator('[data-ui="새 프로젝트 설명"]').fill('무역 기록을 표로 정리한다')
    await button(d, how === 'agent' ? '에이전트와 만들기' : '바로 만들기').click()
    if (how === 'agent') {
      await page.waitForURL((u) => u.hash.startsWith('#/agent/'))
      await page.getByText('이 프로젝트를 어떻게 시작할지').filter({ visible: true }).first().waitFor()
    } else {
      await page.waitForURL((u) => u.hash.startsWith('#/r/'))
      await page.locator('[data-ui="첫 화면 위젯"]').waitFor()
      assert.equal(await page.locator('.dialog').count(), 0, 'No dialog is left open')
    }
    const made = (await projects()).find((r) => r.title === name)
    assert(made, 'The project is registered')
    const rows = await chats(made.id)
    if (how === 'agent') assert(rows.some((c) => c.main && !c.unopened), 'The main conversation has started')
    else assert(rows.every((c) => c.unopened), 'No agent has run')
    await api.delete(`/api/researches/${encodeURIComponent(made.id)}`)
  })
}

await caseOf('existing', async (page) => {
  // 이미 프로젝트가 있는 저장소: 원래 내용을 읽기만으로 보이고, 다른 폴더로 바꾸면 적던 것이 돌아온다
  await github(page, { title: '비단 가격의 변화', question: '', summary: '비단 값을 견준다', kind: 'research', fields: ['경제사'], color: 'pink' })
  const d = await dialogOf(page)
  await title(d).fill('적던 제목')
  await pickRepo(page, d, 'silk-prices')
  assert.equal(await title(d).inputValue(), '비단 가격의 변화')
  assert.equal(await title(d).isDisabled(), true, 'An existing project is read-only here')
  await button(d, '프로젝트 열기').waitFor()
  await page.screenshot({ path: `${out}/existing.png` })
  await more(page, d, '새 폴더로 만들기')
  await button(d, '다음').waitFor()
  assert.equal(await title(d).inputValue(), '적던 제목', 'What was typed comes back')
})

await caseOf('clone-fails', async (page) => {
  const name = `retry-${process.pid}`, dir = path.join(root, name); await fs.mkdir(dir)
  await github(page)
  const d = await dialogOf(page)
  let tries = 0
  await page.route('**/api/researches/clone', (r) => (tries++ ? r.fulfill({ json: { path: dir } }) : r.fulfill({ status: 502, json: { error: 'no network' } })))
  await pickRepo(page, d, 'trade-records')
  await title(d).fill(name)
  await button(d, '다음').click()
  await d.locator('[data-ui="새 프로젝트 설명"]').fill('남아야 하는 글')
  await button(d, '바로 만들기').click()
  await d.locator('[data-ui="받지 못함 안내"]').waitFor()
  assert.equal(await d.locator('[data-ui="새 프로젝트 설명"]').inputValue(), '남아야 하는 글')
  await page.screenshot({ path: `${out}/clone-fails.png` })
  await button(d, '바로 만들기').click()
  await page.waitForURL((u) => u.hash.startsWith('#/r/'))
  const made = (await projects()).find((r) => r.title === name)
  assert(made && tries === 2, 'Pressing again clones once more')
  await api.delete(`/api/researches/${encodeURIComponent(made.id)}`)
})

// 받는 사이 창을 닫았다 다시 열어 눌러도 한 번만 받고, 받을 자리에 폴더가 있으면 연결이 아니라 그 까닭을 보인다
await caseOf('clone-once', async (page) => {
  const name = `once-${process.pid}`, dir = path.join(root, name); await fs.mkdir(dir)
  await github(page)
  let tries = 0, free = () => {}
  const wait = new Promise((r) => { free = () => r(undefined) })
  await page.route('**/api/researches/clone', async (r) => {
    if (!tries++) return r.fulfill({ status: 409, json: { error: 'exists' } })
    await wait; await r.fulfill({ json: { path: dir } })
  })
  let d = await dialogOf(page)
  await pickRepo(page, d, 'trade-records')
  await title(d).fill(name)
  await button(d, '다음').click()
  await button(d, '바로 만들기').click()
  await d.locator('[data-ui="받지 못함 안내"]', { hasText: '폴더가 이미 있어' }).waitFor()
  await page.screenshot({ path: `${out}/clone-taken.png` })
  await button(d, '바로 만들기').click()
  await d.locator('[data-ui="받는 중 안내"]').waitFor()
  await page.locator('.np-dialog > .td-head button').last().click()
  await d.waitFor({ state: 'detached' })
  d = await dialogOf(page)
  await button(d, '다음').click()
  await button(d, '바로 만들기').click()
  await d.locator('[data-ui="받는 중 안내"]').waitFor()
  free()
  await page.waitForURL((u) => u.hash.startsWith('#/r/'))
  const made = (await projects()).filter((r) => r.title === name)
  assert(made.length === 1 && tries === 2, 'One clone and one project')
  await api.delete(`/api/researches/${encodeURIComponent(made[0].id)}`)
})

await caseOf('reopen', async (page) => {
  let d = await dialogOf(page)
  await title(d).fill('닫아도 남는 제목')
  await button(d, '다음').click()
  await d.locator('[data-ui="새 프로젝트 설명"]').fill('닫아도 남는 설명')
  await page.locator('.np-dialog > .td-head button').last().click()
  await d.waitFor({ state: 'detached' })
  await page.evaluate(() => { location.hash = '#/register' })
  d = page.locator('[data-ui="연구 등록 창"]'); await d.waitFor()
  if (await button(d, '다음').count()) { assert.equal(await title(d).inputValue(), '닫아도 남는 제목'); await button(d, '다음').click() }
  assert.equal(await d.locator('[data-ui="새 프로젝트 설명"]').inputValue(), '닫아도 남는 설명')
})

for (const phone of [false, true]) for (const dark of [false, true]) await caseOf(`look-${phone ? 'phone' : 'wide'}-${dark ? 'dark' : 'light'}`, async (page) => {
  const tag = `${phone ? 'phone' : 'wide'}-${dark ? 'dark' : 'light'}`
  const size = (d) => d.evaluate((el) => {
    const b = el.getBoundingClientRect(), body = el.querySelector('.dialog-body')
    return { w: Math.round(b.width), h: Math.round(b.height), fits: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && body.scrollWidth <= body.clientWidth + 1 }
  })
  const seen = []
  const look = async (el, name) => { const s = await size(el); assert(s.fits, `${name} fits the screen: ${JSON.stringify(s)}`); await page.screenshot({ path: `${out}/${tag}-${name}.png` }); return s }
  await github(page)
  const d = await dialogOf(page)
  seen.push(await look(d, '1-empty'))
  await title(d).fill('아주 긴 제목의 프로젝트로 한 줄에 다 들어가지 않는 이름을 적어 본다 조선 후기 대외 무역')
  await d.locator('[data-ui="새 프로젝트 짧은 설명"]').fill('가나다라마바사아자차'.repeat(8))
  await d.locator('[data-ui="분야 추가"]').click()
  for (let i = 1; i <= 30; i++) { await page.locator('.pjf-menu input').fill(`아주 긴 이름의 분야 ${i}`); await page.keyboard.press('Enter') }
  await page.keyboard.press('Escape')
  seen.push(await look(d, '2-full'))
  await more(page, d, 'GitHub 저장소 고르기')
  await page.locator('[data-ui-item="sample/trade-records"]').click()
  await look(page.locator('[data-ui="저장소 고르기 창"]'), '3-repo')
  await page.locator('[data-ui="저장소 고르기 버튼"]:not(:disabled)').click()
  await button(d, '다음').click()
  await d.locator('[data-ui="새 프로젝트 설명"]').fill('가나다라마바사아자 '.repeat(100))
  await d.locator('input[data-ui="파일 첨부"]').setInputFiles(Array.from({ length: 50 }, (_, i) => ({ name: `아주 긴 이름의 무역 기록 옮겨 적은 글과 표 모음 ${i + 1}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('x') })))
  seen.push(await look(d, '4-start'))
  await button(d, '고급 설정').click()
  await d.getByRole('radio', { name: '직접 고르기' }).click()
  seen.push(await look(d, '5-advanced'))
  if (!phone) assert.equal(new Set(seen.map((s) => `${s.w}x${s.h}`)).size, 1, `The three screens are the same size: ${JSON.stringify(seen)}`)
}, { phone, dark })

await browser.close()
await fs.rm(root, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
