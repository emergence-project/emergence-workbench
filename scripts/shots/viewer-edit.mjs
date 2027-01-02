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

/** 앱 고치기 대화(또는 chatRid의 대화)를 열고 말 속의 파일을 크게 본다 */
async function openFile(page, file, chatRid = '_app') {
  const made = await api.post('/api/agent-chats', { data: { rid: chatRid, text: `\`${file}\`를 봐 줘`, mode: 'edit' } })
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
  await page.keyboard.press('ControlOrMeta+Home')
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
  // 예제의 대화에는 git 작업 폴더가 없어 앱 저장소의 파일이 보인다: 고칠 수 없다
  assert.equal(await page.locator('[data-ui="파일 글 수정"]').count(), 0, 'A file of the app repository must not be editable')
})

// 코드 파일을 창 안에서 고쳐 저장한다 (12/28). 앱 고치기 대화의 작업 폴더에 쓰는 것은 서버 시험(appChatFiles.test.ts)이 본다
await caseOf('viewer-file-edit', async (page) => {
  const FILE = 'code/kempe_swap.py', url = `/api/researches/${encodeURIComponent(rid)}/file`
  const read = async () => (await api.get(`${url}?body=1&path=${encodeURIComponent(FILE)}`)).json()
  const write = async (text) => { const r = await api.put(url, { data: { path: FILE, text, baseHash: (await read()).hash } }); assert(r.ok(), 'The outside write failed') }
  const { text: start } = await read()
  const view = page.locator('[data-ui="그림 크게 보기"]'), editor = view.locator('[data-ui="파일 고치는 칸"] .cm-content'), save = view.locator('[data-ui="파일 글 저장"]')
  const type = async (text) => { await editor.click(); await page.keyboard.press('ControlOrMeta+Home'); await page.keyboard.type(text) }
  try {
    await openFile(page, FILE, rid)
    await view.locator('[data-ui="파일 글 수정"]').click()
    await type('# one\n')
    await page.screenshot({ path: `${out}/file-edit.png` })
    await assertFills(view.locator('.gallery-own-file'))
    // 저장하지 않고 Esc: 묻고, 취소하면 남는다
    await page.keyboard.press('Escape')
    const ask = page.getByRole('dialog', { name: '저장하지 않은 수정을 버릴까요?' })
    await ask.getByRole('button', { name: '취소' }).click()
    await ask.waitFor({ state: 'detached' })
    assert.equal((await read()).text, start, 'The file changed before saving')
    await save.click()
    for (let i = 0; i < 50 && (await read()).text === start; i++) await page.waitForTimeout(100)
    assert.equal((await read()).text, `# one\n${start}`, 'Saving did not write the file')
    // 저장한 뒤에도 이어서 고친다. 그새 파일이 바뀌면 덮지 않고, 적은 글은 남는다
    await type('# two\n')
    await write(`# agent\n${start}`)
    await save.click()
    await view.locator('[data-ui="파일 저장 알림"]').waitFor()
    assert.equal((await read()).text, `# agent\n${start}`, 'Saving overwrote a change made elsewhere')
    assert((await editor.innerText()).includes('# two'), 'The conflict lost the edit')
    // 다시 읽기는 묻고 새 글을 연다
    await view.getByRole('button', { name: '다시 읽기' }).click()
    await ask.getByRole('button', { name: '버리기' }).click()
    await page.waitForFunction(() => document.querySelector('[data-ui="파일 고치는 칸"] .cm-content')?.textContent.includes('# agent'))
    await view.locator('[data-ui="파일 글 보기"]').click()
    await view.locator('[data-ui="코드 보기"]').waitFor()
    await view.getByRole('button', { name: '닫기', exact: true }).click()
    await view.waitFor({ state: 'detached' })
  } finally { if ((await read()).text !== start) await write(start) }
})

/** 막대가 어느 줄에 있고, 단추가 머리줄 안에 다 보이는가. 본문은 머리줄 바로 아래에서 시작한다 */
async function barOf(root, head, body) {
  return root.evaluate((el, [head, body]) => {
    const h = el.querySelector(head), box = h.getBoundingClientRect(), groups = [...h.querySelectorAll('.pill-bar > .pill-group')].filter((g) => g.offsetWidth)
    const first = groups[0].getBoundingClientRect(), name = h.querySelector('[data-fit="name"]').getBoundingClientRect(), slot = h.querySelector('.head-bar')
    const shown = [...h.querySelectorAll('button')].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect())
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    return {
      low: first.top >= name.bottom, name: Math.round(name.width), wants: h.querySelector('[data-fit="name"]').scrollWidth, line: getComputedStyle(slot).borderTopWidth, gap: Math.round(el.querySelector(body).getBoundingClientRect().top - box.bottom),
      cut: shown.filter((b) => b.left < box.left - 1 || b.right > box.right + 1 || b.bottom > box.bottom + 1).length,
      over: shown.filter((a, i) => shown.some((b, k) => k > i && hit(a, b)) || hit(a, name)).length,
    }
  }, [head, body])
}

// 막대는 이름 줄 안에 있고, 들어가지 않을 때만 선으로 나뉜 둘째 줄로 간다 (12/28 「툴바때문에 영역이 내려가는건가」)
await caseOf('bar-in-head', async (page) => {
  const tab = page.locator('[data-ui="작업물 탭"]'), HEAD = '[data-ui="작업물 탭 머리줄"]', BODY = '[data-ui="본문"]'
  const at = async (width, name, root = tab, head = HEAD, body = BODY) => {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(400)
    const b = await barOf(root, head, body)
    await page.screenshot({ path: `${out}/bar-${name}.png` })
    assert.deepEqual([b.gap, b.cut, b.over], [0, 0, 0], `${name}: a gap under the head, or a cut or covered button ${JSON.stringify(b)}`)
    assert.equal(b.line, b.low ? '1px' : '0px', `${name}: the line between the two rows`)
    return b
  }
  await page.goto(new URL(`#/r/${rid}/outputs/${OUTPUT}`, base).href)
  await tab.locator('.pill-bar').waitFor()
  assert.equal((await at(1440, 'tab-wide')).low, false, 'The bar is not in the name row of a wide tab')
  // 한 줄인 동안 이름은 120px(짧으면 제 폭)까지만 준다
  for (const width of [1100, 1000, 940, 880]) { const b = await at(width, `tab-${width}`); assert(b.low || b.name >= Math.min(119, b.wants), `${width}: the name shrank to ${b.name}px in one row`) }
  assert.equal((await at(760, 'tab-narrow')).low, true, 'The bar did not go to a second row in a narrow tab')
  // 폰은 이름과 단추가 화면의 머리줄에 있다 (2027-01-02): 탭에는 상태 한 줄만 남고 막대가 없다
  await page.setViewportSize({ width: 390, height: 900 })
  await tab.locator('[data-ui="작업물 상태 줄"]').waitFor()
  assert.equal(await tab.locator('.pill-bar').count(), 0, 'The bar stays in the tab on a phone')
  // 단추가 늘면(슬라이드 글 도구) 그때 다시 정한다
  await page.setViewportSize({ width: 1000, height: 900 })
  await page.goto(new URL(`#/r/${rid}/outputs/2026-12-02-recolor-mockup`, base).href)
  await tab.locator('[data-ui="작업물 편집"]').click()
  // 누른 글이 없으면 글 도구는 보이지 않고 자리만 둔다: 글을 눌러도 막대의 줄 수가 바뀌지 않는다
  await tab.locator('[data-ui="슬라이드 글 색"]').waitFor({ state: 'attached' })
  assert.equal(await tab.locator('[data-ui="슬라이드 글 색"]').isVisible(), false, 'Text tools show before a text is picked')
  assert.equal((await at(1000, 'slides')).low, true, 'The slide tools did not go to a second row')
  // 둘째 줄보다도 길면 글 도구만 옆으로 구르고, 나머지 단추는 머리줄 안에 남는다
  await page.setViewportSize({ width: 390, height: 900 })
  await page.waitForTimeout(400)
  const phone = await tab.locator('.pill-bar').evaluate((h) => {
    const r = h.getBoundingClientRect(), tools = h.querySelector('.pill-tools')
    return { rolls: tools.scrollWidth > tools.clientWidth, out: [...h.querySelectorAll('button')].filter((b) => b.offsetWidth && !tools.contains(b)).filter((b) => b.getBoundingClientRect().right > r.right + 1).length }
  })
  await page.screenshot({ path: `${out}/bar-slides-phone.png` })
  assert.deepEqual(phone, { rolls: true, out: 0 }, 'The slide tools on a phone')
  // 크게 보기 창
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFile(page, 'code/kempe_swap.py', rid)
  const view = page.locator('[data-ui="그림 크게 보기"]')
  await view.locator('[data-ui="파일 글 수정"]').click()
  await view.locator('[data-ui="파일 고치는 칸"]').waitFor()
  assert.equal((await at(1440, 'viewer-wide', view, '.gallery-head', '.gallery-own-file')).low, false, 'The bar is not in the name row of the viewer')
  await at(390, 'viewer-phone', view, '.gallery-head', '.gallery-own-file')
})

process.exit(failed ? 1 : 0)
