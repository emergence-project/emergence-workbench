import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 폰의 대화 화면 (2027-01-02 사용자 승인 시안 phone-v2). 폰 크기 넷에서:
// - 중앙 대화에는 아래 탭이 있고 입력란을 가리지 않으며, 쉬는 입력란은 한 줄이며 누르면 커지고 바깥을 누르면 돌아가는지
// - 「작업 현황」이 화면 안의 시트로 뜨고, 바깥 · × · 뒤로 가기로 닫히며, 닫은 뒤 다시 열리는지
assert(process.argv[2], 'Usage: node scripts/shots/phone-talk.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
const out = path.resolve(process.argv[3] ?? 'shots/phone-talk')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')
const rows = async () => (await (await api.get('/api/agent-chats')).json()).chats
let central = (await rows()).find((c) => c.rid === '_central' && !c.archived)?.id
if (!central) {
  central = (await (await api.post('/api/agent-chats', { data: { rid: '_central', text: '켐페 노트 2절 다듬어 줘' } })).json()).chat.id
  for (let i = 0; i < 200 && (await (await api.get(`/api/agent-chats/${central}`)).json()).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 50))
}

const browser = await caseBrowser(chromium)
let failed = false
for (const { width, height } of [{ width: 360, height: 780 }, { width: 412, height: 915 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
  const name = `${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ko-KR' })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  try {
    await page.goto(new URL(`#/agent/${central}`, base).href)
    const input = page.locator('[data-ui="에이전트 입력란"]').filter({ visible: true }), button = page.locator('[data-ui="작업 현황 버튼"]'), sheet = page.locator('[data-ui="작업 현황 시트"]')
    await button.waitFor()
    const tabs = page.locator('[data-ui="폰 탭 바"]')
    await tabs.waitFor()
    assert.equal(await tabs.locator('[aria-current="page"]').getAttribute('data-ui-item'), 'central')
    const bar = await tabs.boundingBox(), box = await input.boundingBox()
    assert(bar && box && box.y + box.height <= bar.y + 0.5 && bar.y + bar.height <= height + 0.5, `The tabs cover the input: ${JSON.stringify({ bar, box })}`)
    const tall = async () => (await input.boundingBox())?.height ?? 0
    const rest = await tall()
    assert(rest > 0 && rest <= 60, `The resting input is ${rest}px tall`)
    await input.locator('textarea').click()
    await page.waitForFunction((h) => (document.querySelector('.ac-compose > .ac-composer')?.getBoundingClientRect().height ?? 0) > h + 20, rest)
    await page.locator('.ph-bar-name').click()
    await page.waitForFunction((h) => (document.querySelector('.ac-compose > .ac-composer')?.getBoundingClientRect().height ?? 999) <= h + 1, rest)
    for (const how of ['outside', 'close', 'back']) {
      await button.click()
      await sheet.waitFor()
      const b = await sheet.locator('.ph-sheet').boundingBox()
      assert(b && b.x >= 0 && b.x + b.width <= width + 0.5 && b.y >= 0 && b.y + b.height <= height + 0.5, `The sheet leaves the screen: ${JSON.stringify(b)}`)
      if (how === 'outside') await page.mouse.click(width / 2, 8)
      else if (how === 'close') await sheet.getByRole('button', { name: '닫기', exact: true }).click()
      else { await page.waitForFunction(() => !!history.state?.sheet); await page.evaluate(() => history.back()) } // 시트의 이력 자리는 한 박자 뒤에 생긴다
      await sheet.waitFor({ state: 'detached' })
      assert.equal(new URL(page.url()).hash, `#/agent/${central}`, `Closing with ${how} left the conversation`)
      await page.waitForTimeout(100) // 시트가 이력의 제 자리를 거둔 뒤에 다시 연다
    }
    console.log(`PASS ${name}`)
  } catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) } finally { await context.close().catch(() => {}) }
}
await browser.close()
await api.dispose()
process.exit(failed ? 1 : 0)
