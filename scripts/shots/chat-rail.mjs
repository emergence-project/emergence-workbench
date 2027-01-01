import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'
import { seedChatRecords } from './chat-records.mjs'

// 대화를 연 에이전트 화면의 오른쪽 레일 (피드백 12/26 23:06): 단추마다 그 패널이 열리고, 켜진 단추를 다시 누르면 사이드바만 닫히고 레일은 남는지,
// 상단바의 사이드바 단추와 ⌥⌘\가 같은 사이드바를 여닫는지, 터미널을 가렸다 열어도 셸이 이어지는지, 900px 아래에서는 레일 없이 머리의 도구 단추가 시트를 여는지.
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

    // 좁은 폭: 레일이 없고 대화 머리의 도구 단추가 칸을 시트로 연다. 시트 하나가 고르기와 칸을 오가고, 뒤로 가기 한 번에 닫힌다
    await page.setViewportSize({ width: 880, height: 800 })
    await rail.waitFor({ state: 'detached' })
    await page.locator('[data-ui="대화 도구 단추"]').click()
    const sheet = page.locator('[data-ui="대화 도구 시트"]')
    await sheet.locator('[data-mode="work"]').click()
    await sheet.getByText('작업 현황', { exact: true }).waitFor()
    await sheet.locator('[data-ui="대화 도구 단추"]').click()
    await sheet.locator('[data-mode="info"]').click()
    await sheet.locator('[data-ui="이 대화 기본정보"]').waitFor()
    await page.goBack()
    await sheet.waitFor({ state: 'detached' })
    assert(page.url().includes(encodeURIComponent(chat)), 'Back left the conversation instead of closing the sheet')
    console.log(`PASS ${name}`)
  } catch (e) {
    process.exitCode = 1
    await page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {})
    console.error(`FAIL ${name}: ${e.stack ?? e}`)
  } finally { await browser.close() }
}

// 오른쪽 사이드바에 연 대화의 도구 (2027-01-01): 고르면 그 자리가 칸으로 바뀌고, 칸에서 다른 칸으로 바로 가고, ‹로 돌아오면 적던 글이 남아 있다
const tools = 'chat-tools'
if (!process.env.RW_TEST_CASE || process.env.RW_TEST_CASE === tools) {
  const rid = (await (await api.get('/api/researches')).json()).researches[0].id
  const chat = (await (await api.post('/api/agent-chats', { data: { rid, text: '안녕', scope: { kind: 'project' } } })).json()).chat.id
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(([key, id]) => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })); localStorage.setItem(key, JSON.stringify(id)) } catch { /* ignore */ } }, [`rw-agent-panel-${rid}`, chat])
    await page.goto(new URL(`#/r/${encodeURIComponent(rid)}`, base).href)
    await page.locator('[data-ui="오른쪽 레일"] button[data-mode="agent"]').click()
    const panel = page.locator('[data-ui="에이전트 패널"]')
    const box = panel.locator('[data-ui="에이전트 입력란"] textarea').first()
    await box.fill('적던 글')
    const button = panel.locator('[data-ui="대화 도구 단추"]').filter({ visible: true })
    const grid = panel.locator('[data-ui="대화 도구"]'), pane = panel.locator('[data-ui="대화 도구 칸"]')
    await button.click()
    await grid.locator('[data-mode="work"]').click()
    await pane.locator('[data-ui="대화 도구 머리줄"]').getByText('작업 현황', { exact: true }).waitFor()
    assert(!await grid.count(), 'The tools stay open after choosing one')
    assert(!await box.isVisible(), 'The conversation shows through the pane')
    await button.click()
    await grid.locator('[data-mode="links"]').click()
    await pane.locator('[data-ui="대화 도구 머리줄"]').getByText(/^링크/).first().waitFor()
    await pane.locator('[data-ui="대화로 돌아가기"]').click()
    await pane.waitFor({ state: 'detached' })
    assert.equal(await box.inputValue(), '적던 글')
    // 대화를 열면 머리줄은 하나다: 그 줄의 ‹가 목록으로, ⋯가 넓게 보기를 연다
    assert.equal(await panel.locator('[data-ui="오른쪽 사이드바 머리줄"]').count(), 0, 'Two header lines over the conversation')
    await panel.locator('[data-ui="대화 더 보기"]').click()
    await page.locator('[data-ui="대화 더 보기 항목"] [data-ui="넓게 보기"]').waitFor()
    await page.keyboard.press('Escape')
    // 터미널은 프로젝트의 것이라 도구가 아니라 레일에 있다 (이 컴퓨터에서 셸을 열 수 있을 때). 대화로 돌아와도 레일에 남는다
    if ((await (await api.get('/api/terminal')).json()).available) {
      const rail = page.locator('[data-ui="오른쪽 레일"]')
      assert.equal(await rail.locator('button[data-mode]:not([data-mode^="ext:"])').last().getAttribute('data-mode'), 'terminal')
      await rail.locator('button[data-mode="terminal"]').click()
      await page.locator('[data-ui="오른쪽 사이드바"] [data-ui="터미널"]').waitFor()
      await rail.locator('button[data-mode="agent"]').click()
      await rail.locator('button[data-mode="terminal"]').waitFor()
    }
    await panel.locator('[data-ui="대화 목록으로"]').click()
    await panel.locator('[data-ui="새 대화"]').waitFor()
    console.log(`PASS ${tools}`)
  } catch (e) {
    process.exitCode = 1
    await page.screenshot({ path: path.join(out, `${tools}.png`) }).catch(() => {})
    console.error(`FAIL ${tools}: ${e.stack ?? e}`)
  } finally { await browser.close() }
}

// 모든 화면의 레일이 같은지 (12/27): 처음에는 닫혀 있고, 맨 위 두 단추는 에이전트 · 정보이고, 켜진 단추를 다시 누르면 닫힌다.
// 열림과 칸은 화면 종류마다 따로, 새로 읽어도 기억한다. 노트에 검토할 것이 없어도 「수정 검토」는 흐려지지 않는다
const everywhere = 'rail-same-everywhere'
if (!process.env.RW_TEST_CASE || process.env.RW_TEST_CASE === everywhere) {
  const rid = (await (await api.get('/api/researches')).json()).researches[0].id
  const chat = (await (await api.post('/api/agent-chats', { data: { rid, text: '안녕', scope: { kind: 'project' } } })).json()).chat.id
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    const buttons = page.locator('[data-ui="오른쪽 레일"] .rail-btn[data-mode]')
    const mode = (m) => page.locator(`[data-ui="오른쪽 레일"] [data-mode="${m}"]`)
    const pressed = () => buttons.evaluateAll((els) => els.filter((el) => el.getAttribute('aria-pressed') === 'true').map((el) => el.dataset.mode))
    const go = async (hash) => { await page.goto(new URL(hash, base).href); await mode('agent').waitFor() }
    const lit = async (want, why) => {
      await page.waitForFunction((w) => [...document.querySelectorAll('[data-ui="오른쪽 레일"] [data-mode][aria-pressed="true"]')].map((el) => el.getAttribute('data-mode')).join() === w, want.join())
        .catch(async () => assert.deepEqual(await pressed(), want, why))
    }
    const screens = ['#/settings', '#/library', '#/about', `#/r/${encodeURIComponent(rid)}`, `#/agent/${encodeURIComponent(chat)}`]
    for (const hash of screens) {
      await go(hash)
      await lit([], `${hash} starts with the sidebar open`)
      assert.deepEqual((await buttons.evaluateAll((els) => els.map((el) => el.dataset.mode))).slice(0, 2), ['agent', 'info'], `${hash} has other buttons on top`)
      for (const m of ['agent', 'info']) {
        await mode(m).click()
        await lit([m], `${m} does not open on ${hash}`)
        await mode(m).click()
        await lit([], `Pressing ${m} again does not close the sidebar on ${hash}`)
      }
    }
    // 설정에서 정보를 열어도 대화는 닫힌 그대로, 새로 읽어도 설정은 정보가 열려 있다
    await go('#/settings')
    await mode('info').click()
    await page.locator('[data-ui="화면 정보"]').waitFor()
    await go(`#/agent/${encodeURIComponent(chat)}`)
    await lit([], 'Opening the sidebar in Settings opened it in a conversation')
    await go('#/settings')
    await page.reload()
    await lit(['info'], 'The open sidebar was forgotten after a reload')
    console.log(`PASS ${everywhere}`)
  } catch (e) {
    process.exitCode = 1
    await page.screenshot({ path: path.join(out, `${everywhere}.png`) }).catch(() => {})
    console.error(`FAIL ${everywhere}: ${e.stack ?? e}`)
  } finally { await browser.close() }
}
// 대화의 기록 칸 (12/28): 카드의 노트 이름을 누르면 노트가 가운데에 열리고 그 대화가 옆에 남는지, 여기서 쓴 댓글이 이 대화로 와 「기록에서」로 보이는지
const records = 'chat-rail-records'
if (!process.env.RW_TEST_CASE || process.env.RW_TEST_CASE === records) {
  const rid = (await (await api.get('/api/researches')).json()).researches[0].id
  const seeded = await seedChatRecords(base.href, rid, false)
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 860 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    await seeded.show(page)
    await page.goto(new URL(`#/agent/${encodeURIComponent(seeded.chat)}`, base).href)
    await page.locator('[data-ui="기록 칸 버튼"]').click()
    const handled = page.locator('[data-ui="맡은 기록"]')
    await handled.locator('[data-ui="기록 펼치기"]').click()
    await handled.locator('[data-ui="이어 쓰기"] textarea, textarea[data-ui="이어 쓰기"]').first().fill('기록 칸에서 쓴 댓글')
    await page.keyboard.press('ControlOrMeta+Enter')
    await page.locator('[data-ui="기록에서 온 말"]', { hasText: '기록 칸에서 쓴 댓글' }).waitFor()
    await page.locator('[data-ui="남긴 기록"] [data-ui="기록이 달린 곳 열기"]').first().click()
    await page.locator('[data-ui="노트 본문"]').first().waitFor()
    await page.locator('[data-ui="에이전트 패널"] [data-ui="기록에서 온 말"]').first().waitFor()
    // 기본정보의 「연 곳」에서 그 질문을 눌러도 같다
    await page.goto(new URL(`#/agent/${encodeURIComponent(seeded.chat)}`, base).href)
    await page.locator('[data-ui="이 대화 칸 버튼"]').click()
    const basics = page.locator('[data-ui="이 대화 기본정보"]')
    await basics.locator('[data-ui="연 곳 열기"][data-tip^="기록의 질문 ·"]').click()
    await page.locator('[data-ui="노트 본문"]').first().waitFor()
    assert(page.url().includes('kempe-recoloring'), `The opened-from row opened ${page.url()}`)
    await page.locator('[data-ui="에이전트 패널"] [data-ui="기록에서 온 말"]').first().waitFor()
    console.log(`PASS ${records}`)
  } catch (e) {
    process.exitCode = 1
    await page.screenshot({ path: path.join(out, `${records}.png`) }).catch(() => {})
    console.error(`FAIL ${records}: ${e.stack ?? e}`)
  } finally { await seeded.drop(page).catch(() => {}); await browser.close() }
}
await api.dispose()
