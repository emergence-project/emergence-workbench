import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 새 프로젝트 창 (명세 171, RegisterDialog.tsx): 폴더와 제목만 정하고 만드는 버튼으로 고른다.
//   C2: 새 폴더 · 있는 폴더 · GitHub에서 받은 폴더 모두, 「에이전트와 만들기」는 주 대화를 열어 묻고 「직접 만들기」는 프로젝트 고치기 창을 열며 에이전트를 돌리지 않는다
//   C9: 넓은 화면과 폰, 밝은 화면과 어두운 화면에서 창이 옆으로 넘치지 않는다. 그림은 shots/new-project/
// 폴더 고르기 창(Finder)과 GitHub에서 받기(git clone)는 답을 가로챈다. pnpm test:browser (browser-check.mjs)가 돌린다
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

async function caseOf(name, run, { phone = false, dark = false } = {}) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 760 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  await page.addInitScript((theme) => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko', theme })) } catch { /* ignore */ } }, dark ? 'dark' : 'light')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try { await run(page); assert.deepEqual(errors, []); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-fail.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await context.close().catch(() => {}) }
}

const dialogOf = async (page, query = '') => { await page.goto(`${base.href}#/register${query}`); const d = page.locator('[data-ui="연구 등록 창"]'); await d.waitFor(); return d }
const button = (d, ui) => d.locator(`.dialog-foot [data-ui="${ui}"]`)
const chats = async (rid) => (await (await api.get(`/api/agent-chats?rid=${encodeURIComponent(rid)}`)).json()).chats
const projects = async () => (await (await api.get('/api/researches')).json()).researches

/** 세 가지 폴더: 고르는 길과, 이 창이 만들 제목 */
const WAYS = {
  new: async (page, d, title) => { await d.locator('[data-ui="새 프로젝트 제목"] input').fill(title) },
  folder: async (page, d, title) => {
    const dir = path.join(root, title); await fs.mkdir(dir); await fs.writeFile(path.join(dir, 'README.md'), '# 자료\n')
    await page.route('**/api/researches/pick-folder', (r) => r.fulfill({ json: { path: dir } }))
    await d.getByText('폴더 고르기', { exact: true }).click()
    await d.locator('[data-ui="고른 폴더"]').waitFor()
    assert.equal(await d.locator('[data-ui="새 프로젝트 제목"] input').inputValue(), title, 'The title comes from the folder name')
  },
  github: async (page, d, title) => {
    const dir = path.join(root, title); await fs.mkdir(dir)
    await page.route('**/api/researches/clone', (r) => r.fulfill({ json: { path: dir } }))
    await d.locator('[data-ui="폴더 더 보기"]').click()
    // 목록이 늦게 와도 적던 주소 칸에 커서가 남는다
    let sent = (_) => {}
    const typed = new Promise((ok) => { sent = ok })
    await page.route('**/api/researches/github-repos', async (r) => { await typed; await r.continue() })
    await page.locator('[data-ui="GitHub에서 받기"]').click()
    const address = d.locator('[data-ui="GitHub 주소"] input')
    await address.fill('https://github.com/')
    sent(true)
    await d.locator('[data-ui="GitHub 저장소 목록"]').waitFor()
    await page.keyboard.type('example/notes')
    assert.equal(await address.inputValue(), 'https://github.com/example/notes')
    await d.locator('.dialog-foot .btn.primary:not(:disabled)').click()
    await d.locator('[data-ui="고른 폴더"]').waitFor()
  },
}
for (const [way, choose] of Object.entries(WAYS)) {
  for (const how of ['agent', 'self']) await caseOf(`${way}-${how}`, async (page) => {
    const title = `${way}-${how}-${process.pid}`
    // 새 폴더도 임시 폴더 안에 만든다 (링크가 만들 곳을 채운 창)
    const d = await dialogOf(page, `?parent=${encodeURIComponent(root)}`)
    assert.equal(await button(d, '에이전트와 만들기').isDisabled(), true, 'Nothing to create before a title')
    await choose(page, d, title)
    await button(d, how === 'agent' ? '에이전트와 만들기' : '직접 만들기').click()
    if (how === 'agent') {
      await page.waitForURL((u) => u.hash.startsWith('#/agent/'))
      await page.getByText('이 프로젝트를 어떻게 시작할지').filter({ visible: true }).first().waitFor()
    } else {
      await page.waitForURL((u) => u.hash.startsWith('#/r/'))
      await page.locator('.dialog[data-ui^="프로젝트 수정"], .dialog[data-ui^="프로젝트 고치기"]').first().waitFor()
    }
    const made = (await projects()).find((r) => r.title === title)
    assert(made, 'The project is registered')
    const rows = await chats(made.id)
    if (how === 'agent') assert(rows.some((c) => c.main && !c.unopened), 'The main conversation has started')
    else assert(rows.every((c) => c.unopened), 'No agent has run')
    // 창을 닫아도 돌지 않고, 다시 열지 않는다
    if (how === 'self') {
      if (way === 'new') await page.screenshot({ path: `${out}/self-edit.png` })
      await page.keyboard.press('Escape'); await page.reload()
      await page.locator('[data-ui="첫 화면 위젯"]').waitFor()
      assert.equal(await page.locator('.dialog').count(), 0)
      assert((await chats(made.id)).every((c) => c.unopened))
    }
    await api.delete(`/api/researches/${encodeURIComponent(made.id)}`)
  })
}

for (const phone of [false, true]) for (const dark of [false, true]) await caseOf(`look-${phone ? 'phone' : 'wide'}-${dark ? 'dark' : 'light'}`, async (page) => {
  const fits = async (d) => assert.deepEqual(await d.evaluate((el) => {
    const b = el.getBoundingClientRect(), body = el.querySelector('.dialog-body')
    return { left: b.left >= 0, right: b.right <= innerWidth, body: body.scrollWidth <= body.clientWidth + 1 }
  }), { left: true, right: true, body: true })
  const tag = `${phone ? 'phone' : 'wide'}-${dark ? 'dark' : 'light'}`
  const d = await dialogOf(page)
  await fits(d); await page.screenshot({ path: `${out}/${tag}-1-empty.png` })
  const dir = path.join(root, `아주 긴 이름의 폴더 자료 모음과 옮겨 적은 글 ${tag}`); await fs.mkdir(dir)
  await page.route('**/api/researches/pick-folder', (r) => r.fulfill({ json: { path: dir } }))
  await d.getByText('폴더 고르기', { exact: true }).click()
  if (phone) { await d.locator('[data-ui="폴더 경로 적기"] input').fill(dir); await fits(d); await d.getByRole('button', { name: '확인' }).click() }
  await d.locator('[data-ui="고른 폴더"]').waitFor()
  await fits(d); await page.screenshot({ path: `${out}/${tag}-2-folder.png` })
  await d.locator('[data-ui="폴더 더 보기"]').click(); await page.locator('[data-ui="GitHub에서 받기"]').click()
  await d.locator('[data-ui="GitHub 저장소 목록"]').waitFor()
  await fits(d); await page.screenshot({ path: `${out}/${tag}-3-github.png` })
  // 「뒤로」는 고른 폴더와 제목을 지킨다. 「폴더 비우기」는 점선 칸으로 돌아간다
  await d.getByRole('button', { name: '뒤로' }).click()
  await d.locator('[data-ui="고른 폴더"]').waitFor()
  await d.locator('[data-ui="폴더 더 보기"]').click(); await page.locator('[data-ui="폴더 비우기"]').click()
  await d.getByText('폴더 고르기', { exact: true }).waitFor()
  assert.equal(await d.locator('[data-ui="새 프로젝트 제목"] input').inputValue(), '')
}, { phone, dark })

await browser.close()
await fs.rm(root, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
