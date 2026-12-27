import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 크게 보기 창 안의 수정과 맞춤 (12/27 피드백 「크게보기 창에서도 바로 편집」 「창이 딱 안맞아」):
// 작업물을 창 안에서 고쳐 새 판으로 저장하고, 저장하지 않았으면 닫기 전에 묻고, 코드 파일의 바탕은 창 가장자리에 닿는다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/viewer-edit.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/viewer-edit.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/viewer-edit')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const OUTPUT = '2026-11-30-kempe-sec2'
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const browser = await chromium.launch(chromiumLaunch([]))
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try { await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}-failed.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally { await browser.close().catch(() => {}) }
}

const versions = async () => (await (await api.get(`/api/researches/${encodeURIComponent(rid)}/outputs`)).json()).outputs.find((o) => o.id === OUTPUT).versions.length

/** 앱 고치기 대화를 열고 말 속의 파일을 크게 본다 */
async function openFile(page, file) {
  const made = await api.post('/api/agent-chats', { data: { rid: '_app', text: `\`${file}\`를 봐 줘`, mode: 'edit' } })
  assert(made.ok(), 'The sandbox conversation was not made')
  const { id } = (await made.json()).chat
  for (let i = 0; i < 100 && (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) await page.waitForTimeout(150)
  await page.goto(new URL(`#/agent/${id}`, base).href)
  await page.locator(`button.memo-path[data-pic="${file}"]`).filter({ visible: true }).first().click()
}

/** 바탕색이 있는 본문이 창의 왼쪽 · 오른쪽 · 아래 끝에 닿는가 */
async function assertFills(body) {
  const gap = await body.evaluate((el) => {
    const view = el.closest('.gallery-view').getBoundingClientRect(), box = el.closest('.gallery-box').getBoundingClientRect(), b = el.getBoundingClientRect()
    return [b.left - box.left, view.right - b.right, box.bottom - b.bottom].map((n) => Math.round(n)).filter((n) => n > 1)
  })
  assert.deepEqual(gap, [], 'The text does not fill the viewer to its edges')
}

await caseOf('viewer-output-edit', async (page) => {
  const before = await versions()
  await page.goto(new URL(`#/r/${rid}/outputs/${OUTPUT}`, base).href)
  const big = page.getByRole('button', { name: '크게 보기', exact: true })
  await page.locator('[data-ui="작업물 탭"]').waitFor()
  if (!await big.isVisible().catch(() => false)) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]').click()
  await big.click()
  const view = page.locator('[data-ui="그림 크게 보기"]')
  await view.locator('[data-ui="작업물 편집"]').click()
  const editor = view.locator('.cm-content')
  await editor.click()
  await page.keyboard.press('Meta+ArrowUp')
  await page.keyboard.type('크게 보기에서 고침 ')
  await page.screenshot({ path: `${out}/output.png` })
  await assertFills(view.locator('.text-edit'))
  // 저장하지 않고 Esc: 묻고, 취소하면 고친 글이 그대로 있다
  await page.keyboard.press('Escape')
  const ask = page.getByRole('dialog', { name: '저장하지 않은 수정을 버릴까요?' })
  await ask.waitFor()
  await ask.getByRole('button', { name: '취소' }).click()
  await ask.waitFor({ state: 'detached' })
  assert((await editor.innerText()).includes('크게 보기에서 고침'), 'Cancelling the question lost the edit')
  assert.equal(await versions(), before, 'A version was made before saving')
  await view.locator('[data-ui="작업물 저장"]').click()
  for (let i = 0; i < 50 && await versions() === before; i++) await page.waitForTimeout(100)
  assert.equal(await versions(), before + 1, 'Saving did not make exactly one version')
  // 저장한 뒤에는 묻지 않고 닫힌다
  await view.locator('[data-ui="작업물 보기"]').click()
  await view.getByRole('button', { name: '닫기', exact: true }).click()
  await view.waitFor({ state: 'detached' })
})

await caseOf('viewer-file-fits', async (page) => {
  await openFile(page, 'apps/web/src/viewZoom.ts')
  const code = page.locator('[data-ui="그림 크게 보기"] .code-view')
  await code.waitFor()
  await page.screenshot({ path: `${out}/file.png` })
  await assertFills(page.locator('.gallery-own-file'))
})

process.exit(failed ? 1 : 0)
