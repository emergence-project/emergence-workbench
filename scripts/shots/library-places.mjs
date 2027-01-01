import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 설정 › 라이브러리의 「저장 위치」 (명세 172): 연결된 클라우드만 목록에 나오고, 고르면 새 PDF의 폴더가 바뀌고,
// 새로 연결한 클라우드는 앱을 다시 켜지 않아도 나오고, 연결이 끊기면 알리고, 넓은 화면과 폰에서 넘치지 않는지.
// 떠 있는 예제 서버에 대고: node scripts/shots/library-places.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/library-places.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/library-places')
const cases = ['library-places-late', 'library-places-pick', 'library-places-new-cloud', 'library-places-gone', 'library-places-folders', 'library-places-fit']
if (process.env.RW_TEST_CASE && !cases.includes(process.env.RW_TEST_CASE)) process.exit(0)
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const places = async () => (await api.get('/api/library/places')).json()
const start = await places()
const drive = start.files.clouds.find((c) => c.account === 'lab@example.com')
assert(drive, 'Requires the sample clouds')
const storage = path.dirname(drive.id)
const reset = async () => { assert((await api.put('/api/papers/folders', { data: { folders: [start.files.folder] } })).ok()) }

const browser = await caseBrowser(chromium)
let failed = false
async function caseOf(name, run, options = {}) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try { await reset(); await page.goto(`${base.href}#/settings/library`); await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {}); console.error(`FAIL ${name}: ${e.stack ?? e}`) }
  finally { await reset().catch(() => {}); await context.close().catch(() => {}) }
}
const ui = (page, name) => page.locator(`[data-ui="${name}"]`)
// 항목이 그려진 뒤에 돌려준다: allInnerTexts()는 기다리지 않아 느린 CI에서 빈 목록을 읽었다 (12/31)
const menu = async (page) => {
  await ui(page, '논문 PDF 저장 위치 고르기').click()
  const list = ui(page, '논문 PDF 저장 위치 목록')
  await list.getByRole('menuitemradio').first().waitFor()
  return list
}

// 나머지(그림 수 등)를 늦게 읽어도 먼저 연 메뉴가 닫히지 않는다: 다 읽은 순간 화면을 옮겨 메뉴가 닫혔고, 느린 CI에서 아래 사례들이 때때로 실패했다 (1/1)
await caseOf('library-places-late', async (page) => {
  let release = () => {}
  const held = new Promise((done) => { release = () => done(undefined) })
  await page.route('**/api/figures/brief*', async (route) => { await held; await route.continue() })
  await page.reload()
  const list = await menu(page)
  assert.equal(await ui(page, '그림 수').count(), 0, '메뉴를 연 때는 아직 다 읽지 않았다')
  release()
  await ui(page, '그림 수').waitFor()
  // 화면을 옮겼다면 scroll 이벤트가 온 뒤다
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)))
  assert.equal(await list.count(), 1, '다 읽은 뒤에도 메뉴가 열려 있다')
})

await caseOf('library-places-pick',async (page) => {
  const list = await menu(page)
  assert.deepEqual(await list.getByRole('menuitemradio').allInnerTexts().then((x) => x.map((s) => s.replace(/\s+/g, ' ').trim())), ['iCloud Drive', 'Google Drive lab@example.com', 'Google Drive me@example.com', '이 컴퓨터'])
  await list.getByRole('menuitemradio', { name: /lab@example\.com/ }).click()
  await ui(page, '논문 PDF 저장 위치 고르기').filter({ hasText: 'lab@example.com' }).waitFor()
  const now = await places()
  assert.equal(now.files.at, drive.id)
  assert((await fs.stat(now.files.folder)).isDirectory())
  // 글은 GitHub가 없는 예제라 「GitHub 연결…」이 계정으로 간다
  await ui(page, '노트와 기록 저장 위치 고르기').click()
  await ui(page, 'GitHub 연결').click()
  await page.waitForURL(/#\/account/)
})

await caseOf('library-places-new-cloud', async (page) => {
  await (await menu(page)).locator('[data-ui="클라우드 추가"]').click()
  const row = (name) => ui(page, '클라우드 추가 창').locator(`[data-ui-item="${name}"]`)
  assert.match(await row('iCloud Drive').innerText(), /연결됨/)
  assert.match(await row('Google Drive').innerText(), /계정 추가/)
  assert.match(await row('Dropbox').innerText(), /앱 받기/)
  const box = path.join(storage, 'Dropbox')
  await fs.mkdir(box)
  try {
    // 클라우드 앱에서 로그인하고 이 창으로 돌아온 것
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await row('Dropbox').getByText('연결됨').waitFor()
    await ui(page, '클라우드 추가 창').getByRole('button', { name: '닫기' }).click()
    await (await menu(page)).getByRole('menuitemradio', { name: 'Dropbox' }).waitFor()
  } finally { await fs.rmdir(box) }
})

await caseOf('library-places-gone', async (page) => {
  const box = path.join(storage, 'NewCloud-x')
  await fs.mkdir(box)
  try {
    assert((await api.put('/api/library/places', { data: { files: box } })).ok())
    await fs.rm(box, { recursive: true })
    await page.reload()
    await ui(page, '논문 PDF 저장 위치 고르기').filter({ hasText: '연결 끊김' }).waitFor()
    await ui(page, '논문 PDF 저장 위치').getByText('지금 열 수 없습니다').waitFor()
  } finally { await fs.rm(box, { recursive: true, force: true }) }
})

await caseOf('library-places-folders', async (page) => {
  await (await menu(page)).locator('[data-ui="논문 PDF 폴더"]').click()
  const box = ui(page, '논문 PDF 폴더 창')
  await ui(page, '새 PDF를 저장하는 폴더').waitFor()
  assert.equal(await box.locator('input').count(), 0, '경로 칸은 누르기 전에는 보이지 않는다')
  await ui(page, '폴더 추가').click()
  await box.locator('input').fill(path.join(drive.id, 'My Drive'))
  await box.getByRole('button', { name: '추가', exact: true }).click()
  const also = box.locator('[data-ui="PDF를 더 찾는 폴더"]')
  await also.getByText('Google Drive/My Drive').waitFor()
  await also.getByRole('button', { name: '제거' }).click()
  await also.waitFor({ state: 'detached' })
})

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
for (const size of ['wide', 'phone']) for (const colorScheme of ['light', 'dark']) await caseOf('library-places-fit', async (page) => {
  assert((await api.put('/api/library/places', { data: { files: drive.id } })).ok())
  await page.reload()
  await ui(page, '논문 PDF 저장 위치 고르기').filter({ hasText: 'lab@example.com' }).waitFor()
  await ui(page, '그림 수').waitFor()
  const shot = (name) => page.screenshot({ path: path.join(out, `${size}-${colorScheme}-${name}.png`) })
  /** 줄 · 창 · 메뉴가 화면 밖으로 나가거나, 단추의 글이 잘리지 않는다 */
  const fits = async (where, root) => {
    const bad = await root.evaluate((el) => [el, ...el.querySelectorAll('.set-row, button, a.btn, input')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > document.documentElement.clientWidth + 1) }).map((x) => x.textContent.slice(0, 40)))
    assert.deepEqual(bad, [], `${size} ${where}: 화면 밖으로 나감`)
  }
  await fits('page', ui(page, '라이브러리 관리 묶음')); await shot('page')
  const list = await menu(page); await fits('menu', list); await shot('menu')
  await list.locator('[data-ui="클라우드 추가"]').click(); await fits('add', ui(page, '클라우드 추가 창')); await shot('add')
  await page.keyboard.press('Escape')
  await (await menu(page)).locator('[data-ui="논문 PDF 폴더"]').click(); await ui(page, '새 PDF를 저장하는 폴더').waitFor(); await fits('set', ui(page, '논문 PDF 폴더 창')); await shot('set')
}, { ...(size === 'phone' ? PHONE : {}), colorScheme, deviceScaleFactor: 2 })

await browser.close(); await api.dispose()
process.exit(failed ? 1 : 0)
