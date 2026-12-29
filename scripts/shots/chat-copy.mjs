import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 대화의 고르기 · 복사와 입력란 쓰기 (12/29 사용자 「복사시 대화란 내에서만 선택됨」 · 「아이테마이즈 기능 유지」 · 「텍스트 작성 기능의 안정적 구현」):
// 답을 복사하면 원문의 마크다운이 남는지, 끌기와 ⌘A가 대화 줄 밖으로 나가지 않는지, 입력란의 목록과 글 꾸미기가 ⌘Z로 되돌아가는지.
// 떠 있는 예제 서버에 대고 돌린다: node scripts/shots/chat-copy.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/chat-copy.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/chat-copy')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const id = (await (await api.post('/api/agent-chats', { data: { rid, text: '복사 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
const browser = await caseBrowser(chromium)
let failed = false

const ANSWER = [
  '첫 문단은 **강조**와 `code`와 "따옴표"가 있다.', '- 하나 **굵게**\n- 둘 `x*y`\n  - 둘의 하위\n- 셋 $a^2$', '1. 첫째\n2. 둘째',
  '> 인용 글', '파일 `workbench/notes/kempe-recoloring/note.md`를 봤다.', '```py\nprint(1)\n  x = 2\n```', '| a | b |\n| --- | --- |\n| 1 | 2 |', '끝 문단.',
].join('\n\n')
const ASKED = '- 내 말 하나\n- 내 말 둘'
const at = new Date().toISOString()
const items = [{ kind: 'user', at, text: ASKED }, { kind: 'text', at, text: ANSWER }, { kind: 'result', at, ok: true, seconds: 3 }]

/** @param {string} name @param {(page: import('playwright-core').Page) => Promise<void>} run */
async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  /** @type {string[]} */
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/agent-chats/${id}`, async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.chat.items = items
    return route.fulfill({ response, json: body })
  })
  try {
    await page.goto(new URL(`#/agent/${id}`, base).href)
    await answer(page).waitFor()
    await answer(page).locator('button.memo-path').waitFor() // 이름만 보이는 파일 칩도 경로 그대로 복사된다
    await run(page)
    assert.deepEqual(errors, [], 'Application threw during the browser regression')
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e instanceof Error ? e.message : e}`) }
  finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

/** @typedef {import('playwright-core').Page} Page */
const answer = (/** @type {Page} */ page) => page.locator('[data-ui="에이전트 답"]').first()
const input = (/** @type {Page} */ page) => page.locator('[data-ui="에이전트 입력란"] textarea').last()

/** 답에서 a의 처음부터 b의 끝까지 고른다 */
const pick = (/** @type {Page} */ page, /** @type {string} */ a, /** @type {string} */ b) => page.evaluate(([a, b]) => {
  const find = (/** @type {string} */ s) => {
    const walk = document.createTreeWalker(/** @type {Element} */ (document.querySelector('[data-ui="에이전트 답"] .memo-text')), NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { const i = (n.nodeValue ?? '').indexOf(s); if (i >= 0) return { n, i } }
    throw new Error(`no text: ${s}`)
  }
  const from = find(/** @type {string} */ (a)), to = find(/** @type {string} */ (b))
  getSelection()?.setBaseAndExtent(from.n, from.i, to.n, to.i + /** @type {string} */ (b).length)
}, [a, b])

const bare = (/** @type {string} */ s) => s.replace(/[*`\s]/g, '')

async function copied(/** @type {Page} */ page, key = 'c') {
  await page.evaluate(() => navigator.clipboard.writeText('(빈 것)'))
  await page.keyboard.press(`ControlOrMeta+${key}`)
  return page.evaluate(() => navigator.clipboard.readText())
}

await caseOf('copy-keeps-markdown', async (page) => {
  await pick(page, '첫 문단은', '끝 문단.')
  assert.equal(await copied(page), ANSWER)
  const html = await page.evaluate(async () => (await (await navigator.clipboard.read())[0]?.getType('text/html'))?.text() ?? '')
  assert.match(html, /<ul>.*<strong>.*<table/s)
  assert.doesNotMatch(html, /<button|katex/)
  // 목록의 일부, 항목 하나 안, 코드 블록 안
  await pick(page, '하나', '둘의 하위')
  assert.equal(await copied(page), '- 하나 **굵게**\n- 둘 `x*y`\n  - 둘의 하위')
  await pick(page, '하나', '굵게')
  assert.equal(await copied(page), '하나 **굵게**')
  await pick(page, 'x*y', 'x*y')
  assert.equal(await copied(page), 'x*y')
  await pick(page, 'print', 'x = 2')
  assert.equal(await copied(page), 'print(1)\n  x = 2')
  // 붙이면 입력란에서는 •로 보이고, 다시 복사하면 -로 나온다
  await pick(page, '하나', '둘의 하위')
  await copied(page)
  await input(page).click()
  await page.keyboard.press('ControlOrMeta+v')
  assert.equal(await input(page).inputValue(), '• 하나 **굵게**\n• 둘 `x*y`\n  • 둘의 하위')
  await page.keyboard.press('ControlOrMeta+a')
  assert.equal(await copied(page), '- 하나 **굵게**\n- 둘 `x*y`\n  - 둘의 하위')
  assert.equal(await copied(page, 'x'), '- 하나 **굵게**\n- 둘 `x*y`\n  - 둘의 하위')
  assert.equal(await input(page).inputValue(), '')
})

await caseOf('selection-stays-in-chat', async (page) => {
  const inside = () => page.evaluate(() => { const s = getSelection(), list = document.querySelector('.ac-items'); return !!s && !!list && list.contains(s.anchorNode) && list.contains(s.focusNode) })
  await answer(page).locator('p').first().click()
  await page.keyboard.press('ControlOrMeta+a')
  assert(await inside())
  assert.equal(await copied(page), `${ASKED}\n\n${ANSWER}`)
  const list = await page.locator('.ac-items').boundingBox(), start = await answer(page).locator('p').first().boundingBox()
  assert(list && start)
  // 오른쪽 · 왼쪽 옆 칸, 아래 입력란, 위 머리줄로 끌어서 놓는다
  for (const [where, x, y] of /** @type {const} */ ([['right', 1430, start.y + 80], ['left', 60, start.y + 80], ['down', list.x + 200, 850], ['up', list.x + 200, 5]])) {
    await page.evaluate(() => getSelection()?.removeAllRanges())
    await page.mouse.move(start.x + 60, start.y + 8)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 10 })
    await page.screenshot({ path: `${out}/drag-${where}.png` })
    await page.mouse.up()
    assert(await inside(), where)
    const text = await copied(page)
    // 시작한 글자는 글꼴에 따라 다르다: 굵은 글 가운데면 그 조각만 감싸므로(**강**) 기호를 빼고 견준다
    assert(text !== '(빈 것)' && bare(`${ASKED}\n\n${ANSWER}`).includes(bare(text)), `${where}: ${text}`)
    assert.doesNotMatch(text, /보내기|대화 목록|이어서 쓰기|복사/, where)
    assert.equal(await page.evaluate(() => document.body.classList.contains('picking-in-room')), false)
  }
  // 입력란의 ⌘A는 입력란의 글만
  await input(page).click()
  await page.keyboard.type('입력 글')
  await page.keyboard.press('ControlOrMeta+a')
  assert.equal(await copied(page), '입력 글')
})

/** 같은 쓰기가 대화 입력란과 그 밖의 입력란(빠른 메모, ListArea)에서 되는지 */
async function writing(/** @type {Page} */ page, /** @type {import('playwright-core').Locator} */ box) {
  const value = () => box.inputValue()
  const select = (/** @type {number} */ a, /** @type {number} */ b) => box.evaluate((el, [a, b]) => { if (el instanceof HTMLTextAreaElement) el.setSelectionRange(a ?? 0, b ?? 0) }, [a, b])
  await box.click()
  await page.keyboard.type('- 하나')
  await page.keyboard.press('Enter')
  await page.keyboard.type('둘')
  assert.equal(await value(), '• 하나\n• 둘')
  for (const want of ['• 하나\n• ', '• 하나']) { await page.keyboard.press('ControlOrMeta+z'); assert.equal(await value(), want) }
  await box.fill('강조할 말')
  await select(0, 2)
  await page.keyboard.press('ControlOrMeta+b')
  assert.equal(await value(), '**강조**할 말')
  await page.keyboard.press('ControlOrMeta+b')
  assert.equal(await value(), '강조할 말')
  await page.keyboard.press('ControlOrMeta+e')
  assert.equal(await value(), '`강조`할 말')
  await page.keyboard.press('ControlOrMeta+z')
  assert.equal(await value(), '강조할 말')
  await select(0, 2)
  await page.keyboard.type('"')
  assert.equal(await value(), '"강조"할 말')
  await select(1, 3)
  await page.keyboard.type('**')
  assert.equal(await value(), '"**강조**"할 말')
  await box.fill('')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type('굵게')
  await page.keyboard.press('ControlOrMeta+b')
  await page.keyboard.type(' 끝')
  assert.equal(await value(), '**굵게** 끝')
}

await caseOf('writing-in-composer', async (page) => { await writing(page, input(page)) })

await caseOf('writing-in-memo', async (page) => {
  await page.goto(new URL(`#/r/${encodeURIComponent(rid)}/records`, base).href)
  await page.locator('[data-ui="작업물 블록"]').waitFor()
  await page.keyboard.press('m')
  await writing(page, page.locator('[data-ui="빠른 메모"] textarea'))
})

await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
