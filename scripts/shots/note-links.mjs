import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 노트 본문의 상대 경로 링크 (피드백 12/28 02:22 「링크가 이상한 데로 간다」): 누르면 그 노트 · 작업 · 파일이 열리는지.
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
    const a = page.locator('[data-ui="노트 본문"] a', { hasText: '이어 읽기' })
    // 노트 목록을 읽은 뒤의 주소
    await page.waitForFunction(([el, want]) => el.getAttribute('href') === want, [await a.elementHandle(), project + hash]).catch(() => {})
    assert.equal(await a.getAttribute('href'), project + hash)
    await a.click()
    await page.locator(screen).first().waitFor()
    const at = new URL(page.url())
    assert.equal(at.pathname, '/', 'The link left the app')
    assert.equal(at.hash, project + hash)
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await context.close().catch(() => {}) }
}

const e = encodeURIComponent
await caseOf('link-opens-note', '../../topics/kempe/list-coloring/note.md', `/w/${e('workbench/topics/kempe/list-coloring/note.md')}`, '[data-ui="노트 본문"] .nb[data-kind]')
await caseOf('link-opens-task', '../../tasks/2026-10-06-kempe-swap-code.md', '/k/2026-10-06-kempe-swap-code', '[data-ui="보고서"]')
await caseOf('link-opens-file', '../../../code/kempe_swap.py', `/f/${e('code/kempe_swap.py')}`, '[data-ui="파일 보기"]')

await browser.close()
process.exit(failed ? 1 : 0)
