import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 대화를 연 에이전트 화면의 오른쪽 레일 (피드백 12/26 23:06): 단추마다 그 패널이 열리고, 켜진 단추를 다시 누르면 사이드바만 닫히고 레일은 남는지,
// 상단바의 사이드바 단추와 ⌥⌘\가 같은 사이드바를 여닫는지, 터미널을 가렸다 열어도 셸이 이어지는지, 900px 아래에서는 레일 없이 머리 단추가 시트를 여는지.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/chat-rail.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/chat-rail.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/chat-rail')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')

const name = 'chat-rail-toggle'
if (!process.env.RW_TEST_CASE || process.env.RW_TEST_CASE === name) {
  const rid = (await (await api.get('/api/researches')).json()).researches[0].id
  const chat = (await (await api.post('/api/agent-chats', { data: { rid, text: '안녕', scope: { kind: 'project' } } })).json()).chat.id
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    await page.goto(new URL(`#/agent/${encodeURIComponent(chat)}`, base).href)
    const rail = page.locator('[data-ui="오른쪽 레일"]')
    const head = page.locator('[data-ui="오른쪽 사이드바 머리줄"]').filter({ visible: true })
    const button = (ui) => rail.locator(`[data-ui="${ui}"]`)
    const lit = async (ui) => await button(ui).getAttribute('aria-pressed') === 'true'
    await button('이 대화 칸 버튼').waitFor()

    for (const title of ['이 대화', '작업 현황', '변경사항']) {
      const ui = `${title} 칸 버튼`
      if (!await lit(ui)) await button(ui).click()
      await head.getByText(title, { exact: true }).waitFor()
      assert(await lit(ui), `${ui} is not lit while its panel is open`)
      await button(ui).click()
      await head.waitFor({ state: 'detached' })
      assert(await button(ui).isVisible(), 'The rail goes away with the sidebar')
      assert(!await lit(ui), `${ui} stays lit after the sidebar closed`)
    }

    // 상단바의 단추와 ⌥⌘\
    const top = page.locator('[data-ui="맥락 칸 켜고 끄기"]')
    await top.click()
    await head.waitFor()
    await top.click()
    await head.waitFor({ state: 'detached' })
    await page.keyboard.press('Alt+Meta+Backslash')
    await head.waitFor()

    // 터미널: 가렸다 열어도 같은 창이고, 셸이 그대로 이어진다. 가리기 전에 셸 변수를 정하고, 다시 연 뒤 그 값을 찍어 본다.
    // 셸을 열 수 없는 곳(격리된 대화)에서는 창만 본다. CI에서는 셸까지 보아야 통과한다
    if (process.env.CI) await button('터미널 버튼').waitFor()
    if (await button('터미널 버튼').count()) {
      await button('터미널 버튼').click()
      const pane = page.locator('[data-ui="터미널 칸"]')
      await pane.filter({ visible: true }).waitFor()
      const screen = pane.locator('.term-screen'), ended = pane.locator('[data-ui="터미널 끝남"]')
      const type = async (line) => { await screen.click(); await page.keyboard.type(line); await page.keyboard.press('Enter') }
      const shows = (text) => pane.locator('.xterm-rows').getByText(text).first().waitFor()
      await pane.locator('.term-where', { hasText: '·' }).or(ended).first().waitFor()
      const shell = !await ended.isVisible()
      if (!shell) {
        const why = await ended.innerText()
        assert(!process.env.CI, `The shell did not open: ${why}`)
        console.log(`No shell here, only the window was checked: ${why.split('\n').join(' ')}`)
      } else {
        // 찍힌 값은 친 글에 없는 수라, 셸이 받아 셈한 것만 맞는다
        await type('RW_KEPT=$((40+2)); echo "set-$RW_KEPT-ok"')
        await shows('set-42-ok')
      }
      await pane.evaluate((el) => { el.dataset.kept = '1' })
      await button('터미널 버튼').click()
      await pane.filter({ visible: true }).waitFor({ state: 'detached' })
      await button('터미널 버튼').click()
      await pane.filter({ visible: true }).waitFor()
      assert.equal(await pane.evaluate((el) => el.dataset.kept), '1', 'Hiding the terminal throws its window away')
      if (shell) {
        await shows('set-42-ok')
        await type('echo "kept-$RW_KEPT-ok"')
        await shows('kept-42-ok')
        // 페이지를 새로 읽어 화면이 모두 없어져도 같은 셸을 다시 찾는다 (12/27 피드백): 지난 출력이 보이고 셸 변수가 남아 있다
        await page.reload()
        await button('터미널 버튼').click()
        await shows('kept-42-ok')
        await type('echo "back-$RW_KEPT-ok"')
        await shows('back-42-ok')
        // 머리줄의 목록에서 새로 열고, 먼저 것으로 돌아온다
        const pick = pane.locator('[data-ui="열린 터미널"]'), rows = page.locator('[data-ui="열린 터미널 줄"]')
        await pick.click()
        await rows.first().waitFor()
        const before = await rows.count(), at = await rows.evaluateAll((els) => els.findIndex((el) => el.getAttribute('aria-checked') === 'true'))
        await page.locator('[data-ui="새 터미널"]').click()
        await pane.locator('.xterm-rows').getByText('back-42-ok').first().waitFor({ state: 'detached' })
        await pick.click()
        await rows.nth(before).waitFor()
        await rows.nth(at).click()
        await shows('back-42-ok')
      }
    } else console.log('No terminal button: the terminal part was not checked')

    // 좁은 폭: 레일이 없고 대화 머리의 단추가 작업 현황을 시트로 연다
    await page.setViewportSize({ width: 880, height: 800 })
    await rail.waitFor({ state: 'detached' })
    await page.locator('[data-ui="작업 현황 시트 버튼"]').click()
    await page.locator('[data-ui="작업 현황 시트"]').waitFor()
    console.log(`PASS ${name}`)
  } catch (e) {
    process.exitCode = 1
    await page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {})
    console.error(`FAIL ${name}: ${e.stack ?? e}`)
  } finally { await browser.close() }
}
await api.dispose()
