import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 그림 원본과 작업물을 앱에서 고치기 (명세 92 C2 · C3 · C4):
// 다른 곳에서 바뀐 파일 위에 저장하면 덮지 않고 「다시 읽기」를 보이고, 고친 그림이 그 그림을 넣은 노트에 바로 보이고,
// 「새 tikz 그림」이 이름 붙인 값이 든 파일을 만들고 수정 창을 여는지.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/figure-source.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/figure-source.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/figure-source')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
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
  finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await browser.close().catch(() => {})
  }
}

const ok = async (response, what) => { assert(response.ok(), `${what}: ${response.status()} ${await response.text()}`); return response }
const svg = (width) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40"><rect width="${width}" height="40" fill="#91a7b9"/></svg>`
const add = async (file, text) => ok(await api.put(`/api/figures/upload?scope=library&name=${encodeURIComponent(file)}`, { headers: { 'content-type': 'application/octet-stream' }, data: Buffer.from(text) }), `Adding ${file}`)
const source = async (id) => (await ok(await api.get(`/api/figures/source?id=${encodeURIComponent(id)}`), `Reading ${id}`)).json()
const overwrite = async (id, text) => ok(await api.put('/api/figures/source', { data: { id, baseHash: (await source(id)).hash, text } }), `Changing ${id} elsewhere`)

const dialog = (page) => page.locator('[data-ui="그림 원본 고치기 창"]')
const editor = (page) => page.locator('[data-ui="그림 원본 고치기 글"] .cm-content')
const saveButton = (page) => dialog(page).getByRole('button', { name: '저장', exact: true })
async function openSource(page, id) {
  await page.evaluate((hash) => { location.hash = hash }, `#/figures/open/${encodeURIComponent(id)}`)
  const edit = page.locator('button[data-ui="그림 원본 고치기"]')
  await page.locator('[data-ui="그림 보기"]').waitFor()
  if (!await edit.waitFor({ timeout: 2000 }).then(() => true, () => false)) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="info"]').click()
  await edit.click()
  await editor(page).waitFor()
}
async function replaceAll(page, text) {
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText(text)
}

await caseOf('figure-conflict-reads-again', async (page) => {
  const id = 'library/check-conflict.svg'
  await add('check-conflict.svg', svg(100))
  await page.goto(new URL('#/figures/list', base).href)
  await openSource(page, id)
  await replaceAll(page, svg(120))
  await overwrite(id, svg(140))
  await saveButton(page).click()
  const again = page.locator('[data-ui="그림 원본 고치기 다시 읽기"]')
  await again.waitFor()
  assert.equal((await again.innerText()).trim(), '다시 읽기')
  await page.screenshot({ path: `${out}/figure-conflict.png` })
  assert.equal((await source(id)).text, svg(140), 'Saving overwrote a change made elsewhere')
  assert((await editor(page).innerText()).includes('width="120"'), 'The conflict lost the edit')
  await again.click()
  await page.waitForFunction(() => document.querySelector('[data-ui="그림 원본 고치기 글"] .cm-content')?.textContent.includes('width="140"'))
  // 다시 읽은 뒤에는 이어서 고쳐 저장한다
  await replaceAll(page, svg(160))
  await saveButton(page).click()
  await dialog(page).waitFor({ state: 'detached' })
  assert.equal((await source(id)).text, svg(160))
})

await caseOf('output-conflict-reads-again', async (page) => {
  const OUTPUT = '2026-11-30-kempe-sec2', at = `/api/researches/${encodeURIComponent(rid)}/outputs`
  const row = async () => (await (await api.get(at)).json()).outputs.find((o) => o.id === OUTPUT)
  await page.goto(new URL(`#/r/${rid}/outputs/${OUTPUT}`, base).href)
  const tab = page.locator('[data-ui="작업물 탭"]'), text = tab.locator('.cm-content')
  await tab.locator('[data-ui="작업물 편집"]').click()
  await text.click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.type('내가 고침 ')
  await ok(await api.put(`${at}/${OUTPUT}/text`, { data: { baseHash: (await row()).hash, text: '다른 곳에서 고침\n' } }), 'Changing the output elsewhere')
  const count = (await row()).versions.length
  await tab.locator('[data-ui="작업물 저장"]').click()
  const again = tab.locator('[data-ui="작업물 고치기 다시 읽기"]')
  await again.waitFor()
  assert.equal((await again.innerText()).trim(), '다시 읽기')
  await page.screenshot({ path: `${out}/output-conflict.png` })
  assert.equal((await row()).versions.length, count, 'Saving over a newer version made another version')
  assert((await text.innerText()).includes('내가 고침'), 'The conflict lost the edit')
  // 다시 읽기는 묻고 새 판을 연다
  await again.click()
  await page.getByRole('dialog', { name: '저장하지 않은 수정을 버릴까요?' }).getByRole('button', { name: '버리기' }).click()
  await page.waitForFunction(() => document.querySelector('[data-ui="작업물 탭"] .cm-content')?.textContent.trim() === '다른 곳에서 고침')
  await again.waitFor({ state: 'detached' })
})

// 노트에는 넣은 줄만 끼우고(예제의 글은 그대로), 그림 파일과 저장은 진짜다.
// tikz는 이 컴퓨터에 TeX가 없어도 되게 그린 그림만 원본의 값으로 끼운다. TeX로 그리는 길은 figureSource.test.ts가 본다
for (const kind of ['svg', 'tikz']) await caseOf(`note-shows-edited-${kind}`, async (page) => {
  const file = `check-note.${kind}`, id = `library/${file}`, text = (n) => (kind === 'svg' ? svg(n) : `\\def\\width{${n}}\n`)
  await add(file, text(100))
  if (kind === 'tikz') await page.route((url) => url.pathname === '/api/figures/file' && url.searchParams.get('id') === id, async (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: svg(/\\width\{(\d+)\}/.exec((await source(id)).text)?.[1]) }))
  await page.route(/\/api\/concepts\/planar-graph$/, async (route) => {
    const response = await route.fetch(), json = await response.json()
    return route.fulfill({ response, json: { ...json, body: `![[${file}]]\n\n${json.body}` } })
  })
  const width = (n) => page.waitForFunction(([id, n]) => [...document.querySelectorAll('.ob-md img')].some((x) => x instanceof HTMLImageElement && x.src.includes(encodeURIComponent(id)) && x.naturalWidth === n), [id, n])
  const note = '#/library/t/planar-graph'
  await page.goto(new URL(note, base).href)
  await width(100)
  // 앱을 새로 읽지 않고 고친 뒤 같은 노트로 돌아온다
  await openSource(page, id)
  await replaceAll(page, text(180))
  await saveButton(page).click()
  await dialog(page).waitFor({ state: 'detached' })
  await page.evaluate((hash) => { location.hash = hash }, note)
  await width(180)
  await page.screenshot({ path: `${out}/note-${kind}.png` })
})

await caseOf('new-figure-opens-editor', async (page) => {
  await page.goto(new URL('#/figures/library', base).href)
  await page.locator('[data-ui="새 그림"]').first().click()
  await page.locator('[data-ui="새 그림 이름"]').fill('검사 흐름도')
  await page.locator('[data-ui="새 그림 만들기"]').click()
  await editor(page).waitFor()
  const made = await source('library/검사 흐름도.tikz')
  for (const named of ['\\tikzset{', '\\colorlet{main}', '\\def\\gap{3.5}']) {
    assert(made.text.includes(named), `The new file has no named value ${named}`)
    assert((await editor(page).innerText()).includes(named), `The editor does not show ${named}`)
  }
  await page.screenshot({ path: `${out}/new-figure.png` })
  // 연 수정 창이 그 파일에 저장한다
  await replaceAll(page, made.text.replace('{3.5}', '{5}'))
  await saveButton(page).click()
  await dialog(page).waitFor({ state: 'detached' })
  assert((await source('library/검사 흐름도.tikz')).text.includes('\\def\\gap{5}'), 'The editor did not save the new file')
})

process.exit(failed ? 1 : 0)
