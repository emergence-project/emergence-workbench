import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 노트 본문의 상대 경로 링크 (피드백 12/28 02:22 「링크가 이상한 데로 간다」): 누르면 그 노트 · 작업 · 파일이 열리는지, 없으면 없다고 알리는지, 저장소 밖 경로는 열지 않는지.
// 노트의 글만 끼우고 예제의 파일은 바꾸지 않는다.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/note-links.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/note-links.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/note-links')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
await api.dispose()
const project = `#/r/${encodeURIComponent(registry.researches[0].id)}`
const NOTE = 'workbench/notes/kempe-recoloring/note.md'
const browser = await caseBrowser(chromium)
let failed = false

async function caseOf(name, link, hash, screen) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  await page.route((url) => url.pathname.endsWith('/manuscript/part') && url.searchParams.get('file') === NOTE, async (route) => {
    if (route.request().method() !== 'GET') return route.fulfill({ status: 405, json: { error: 'read-only browser test' } })
    const response = await route.fetch()
    const json = await response.json()
    return route.fulfill({ response, json: { ...json, content: `${json.content}\n\n[이어 읽기](${link})\n` } })
  })
  try {
    await page.goto(new URL(`${project}/w/${encodeURIComponent(NOTE)}`, base).href)
    if (hash === null) {
      const text = page.locator('[data-ui="노트 본문"] span[title^="저장소 밖"]', { hasText: '이어 읽기' })
      const before = page.url()
      await text.click()
      assert.equal(await page.locator('[data-ui="노트 본문"] a', { hasText: '이어 읽기' }).count(), 0)
      assert.equal(page.url(), before)
      console.log(`PASS ${name}`)
      return
    }
    // 주소로 찾는다: 노트 목록을 읽은 뒤에야 노트의 주소가 된다
    await page.locator(`[data-ui="노트 본문"] a[href="${project + hash}"]`, { hasText: '이어 읽기' }).click()
    await page.locator(screen).first().waitFor()
    const at = new URL(page.url())
    assert.equal(at.pathname, '/', 'The link left the app')
    assert.equal(at.hash, project + hash)
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

/** 정보 칸의 세 보기(정보 · 링크 · 인용한 논문)가 같은 왼쪽 여백에서 시작하는지 (12/28: 링크 · 인용 보기의 글이 사이드바 끝에 붙었다). 여백이 두 번 겹쳐도 어긋난다 */
async function infoViewsCase(name, hash) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const side = page.locator('[data-ui="오른쪽 사이드바"]')
  try {
    await page.goto(new URL(project + hash, base).href)
    // 레일의 정보 단추는 여닫는다: 이미 정보가 열렸으면(aria-pressed) 누르지 않는다
    const rail = page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]')
    await rail.waitFor()
    if (await rail.getAttribute('aria-pressed') !== 'true') await rail.click()
    /** @param {string} view @param {string} first 그 보기의 첫 덩어리 */
    const leftOf = async (view, first) => {
      await side.locator(`[data-ui="${view} 보기"]`).click()
      const at = side.locator(first).first()
      await at.waitFor()
      if (process.env.RW_TEST_PICTURES) await side.screenshot({ path: `${out}/${name}-${view}.png` })
      return at.evaluate((el) => Math.round(el.getBoundingClientRect().x - (el.closest('[data-ui="오른쪽 사이드바"]')?.getBoundingClientRect().x ?? 0)))
    }
    const info = await leftOf('정보', '[data-ui="기본정보"]')
    assert(info > 0)
    assert.equal(await leftOf('링크', '[data-ui="링크"] > *'), info, 'The links view starts at another left edge')
    assert.equal(await leftOf('인용한 논문', '[data-ui="인용한 논문"] > *'), info, 'The cited papers view starts at another left edge')
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

/** 정보 칸의 세 보기(정보 · 링크 · 인용한 논문)가 같은 왼쪽 여백에서 시작하는지 (12/28: 링크 · 인용 보기의 글이 사이드바 끝에 붙었다). 여백이 두 번 겹쳐도 어긋난다 */
async function infoViewsCase(name, hash) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const side = page.locator('[data-ui="오른쪽 사이드바"]')
  try {
    await page.goto(new URL(project + hash, base).href)
    // 레일의 정보 단추는 여닫는다: 이미 정보가 열렸으면(aria-pressed) 누르지 않는다
    const rail = page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]')
    await rail.waitFor()
    if (await rail.getAttribute('aria-pressed') !== 'true') await rail.click()
    /** @param {string} view @param {string} first 그 보기의 첫 덩어리 */
    const leftOf = async (view, first) => {
      await side.locator(`[data-ui="${view} 보기"]`).click()
      const at = side.locator(first).first()
      await at.waitFor()
      if (process.env.RW_TEST_PICTURES) await side.screenshot({ path: `${out}/${name}-${view}.png` })
      return at.evaluate((el) => Math.round(el.getBoundingClientRect().x - (el.closest('[data-ui="오른쪽 사이드바"]')?.getBoundingClientRect().x ?? 0)))
    }
    const info = await leftOf('정보', '[data-ui="기본정보"]')
    assert(info > 0)
    assert.equal(await leftOf('링크', '[data-ui="링크"] > *'), info, 'The links view starts at another left edge')
    assert.equal(await leftOf('인용한 논문', '[data-ui="인용한 논문"] > *'), info, 'The cited papers view starts at another left edge')
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

const e = encodeURIComponent
await infoViewsCase('info-views-note', `/w/${e(NOTE)}`)
await infoViewsCase('info-views-concept', '/c/graph-coloring')
await caseOf('link-opens-note', '../../topics/kempe/list-coloring/note.md', `/w/${e('workbench/topics/kempe/list-coloring/note.md')}`, '[data-ui="노트 본문"] .nb[data-kind]')
await caseOf('link-opens-task', '../../tasks/2026-10-06-kempe-swap-code.md', '/k/2026-10-06-kempe-swap-code', '[data-ui="보고서"]')
await caseOf('link-opens-file', '../../../code/kempe_swap.py', `/f/${e('code/kempe_swap.py')}`, '[data-ui="파일 보기"]')
await caseOf('link-missing-note', '../no-such-note/note.md', `/f/${e('workbench/notes/no-such-note/note.md')}`, 'text=저장소에 없는 파일입니다')
await caseOf('link-missing-task', '../../tasks/2026-01-01-none.md', '/k/2026-01-01-none', 'text=작업을 찾지 못했습니다')
await caseOf('link-outside-stays-text', '../../../../outside.md', null, '')

await browser.close()
process.exit(failed ? 1 : 0)
