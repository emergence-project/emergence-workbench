import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 중앙 「단체방 · 토론」 칸의 참가와 권한 (피드백 12/26): 권한 · 모델 알약의 높이와 자리가 줄마다 같은지(높이는 작은 고르기 상자), 잘린 모델 이름이 툴팁에 다 보이는지, 「새로 들어올 때 권한」도 같은 알약인지, 고르면 서버의 방에 남는지,
// 방장의 모델이 입력란의 모델과 같은 값인지, 방장의 권한은 눌리지 않는지, 권한을 바꿔도 지난 답의 권한 표시가 그대로인지. 예제 서버의 방을 바꾼다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/room-members.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/room-members.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/room-members')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
assert.equal((await (await api.get('/api/researches')).json()).sandbox, true, 'Requires a sandbox server')

async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}

const name = 'room-member-pills'
if (!process.env.RW_TEST_CASE || process.env.RW_TEST_CASE === name) {
  const chat = (await (await api.post('/api/agent-central/messages', { data: { text: '안녕' } })).json()).chat.id
  const codex = async () => (await (await api.get('/api/agent-room')).json()).members.find((m) => m.agent === 'codex')
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    await page.route(/\/api\/agent-chats\/models\?agent=codex/, (route) => route.fulfill({ json: { models: [{ value: 'default', name: '기본 모델', desc: '', resolved: 'gpt-6.3-astra[high]' }, ...['low', 'high'].map((d) => ({ value: `gpt-6.3-astra[${d}]`, name: `GPT-6.3 Astra (${d})`, desc: '' }))] } }))
    await page.goto(new URL(`#/agent/${encodeURIComponent(chat)}`, base).href)
    const rows = page.locator('[data-ui="방 관리 사람"]')
    await page.locator('[data-ui="에이전트 입력란"]').first().waitFor()
    if (!await rows.first().isVisible()) await page.locator('[data-ui="단체방 칸 버튼"]').first().click()
    await rows.first().waitFor()
    const row = (agent) => page.locator(`[data-ui="방 관리 사람"][data-ui-item="${agent}"]`)
    const perm = (agent) => row(agent).locator('[data-ui="방 사람 권한"]'), model = (agent) => row(agent).locator('[data-ui="방 사람 모델"]')

    // 자리와 크기
    const size = (pill) => pill.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, width: r.width, height: r.height } })
    for (const pill of [perm, model]) assert.deepEqual(await size(pill('Claude')), await size(pill('Codex')), 'The pills of two members do not line up')
    assert.equal((await size(perm('Codex'))).height, (await size(model('Codex'))).height, 'The two pills differ in height')
    assert(await perm('Claude').isDisabled(), 'The permission of the host can be changed')
    // 높이는 작은 고르기 상자의 값(--input-h-sm)이다
    const small = await page.evaluate(() => { const el = document.body.appendChild(document.createElement('div')); el.style.height = 'var(--input-h-sm)'; const h = el.getBoundingClientRect().height; el.remove(); return h })
    assert(small > 0 && Math.abs((await size(model('Codex'))).height - small) < 0.5, 'The pills are not as high as a small select')

    // 잘린 모델 이름은 가리키면 전체가 보인다
    await eventually(() => model('Codex').locator('.ac-pop-text').evaluate((el) => el.scrollWidth > el.clientWidth), 'The long model name is not cut, so this case checks nothing')
    await model('Codex').hover()
    const tip = page.locator('.tip-layer')
    await tip.waitFor()
    const full = await model('Codex').locator('.ac-pop-text').textContent()
    assert(full && (await tip.innerText()).includes(full), 'The tooltip does not show the whole model name')

    // 「새로 들어올 때 권한」도 같은 알약이고, 고르면 방 규칙이 바뀐다
    const fresh = page.locator('[data-ui="방 기본 권한"]')
    const look = (pill) => pill.evaluate((el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return { width: r.width, height: r.height, radius: s.borderRadius, border: s.borderWidth, font: s.fontSize } })
    assert.deepEqual(await look(fresh), await look(perm('Codex')), 'The pill for newcomers differs from the permission pill')
    await fresh.click()
    await page.locator('[data-ui="방 기본 권한 항목"]').getByRole('menuitemradio', { name: '요약' }).click()
    await eventually(async () => (await (await api.get('/api/agent-room')).json()).rules.defaultPerm === 'read' && (await fresh.innerText()).includes('요약'), 'The permission for newcomers did not change')

    // 답 머리줄의 권한은 부를 때의 것이다 (피드백 12/26 13:37): 권한을 바꾸거나 내보내도 지난 답은 그대로
    const heads = page.locator('[data-ui="방 사람 답"] .room-perm')
    const ask = async (text, n) => {
      assert((await api.post(`/api/agent-chats/${encodeURIComponent(chat)}/messages`, { data: { text } })).ok(), 'The message was not sent')
      await eventually(async () => (await (await api.get(`/api/agent-chats/${encodeURIComponent(chat)}`)).json()).chat.items.filter((x) => x.kind === 'member' && x.text).length === n, 'The member did not answer')
    }
    const headsAre = (want, message) => eventually(async () => JSON.stringify(await heads.allInnerTexts()) === JSON.stringify(want), message)
    await ask('@Codex 2단계를 봐 줘', 1)
    await headsAre(['답변 · 제안'], 'The answer does not show the permission it was asked with')

    // 권한
    await perm('Codex').click()
    const perms = page.locator('[data-ui="방 사람 권한 항목"]')
    await perms.waitFor()
    await page.screenshot({ path: path.join(out, 'permission.png') })
    assert(await perms.getByRole('menuitemradio', { name: '수정' }).isDisabled(), 'Edit can be handed over')
    await perms.getByRole('menuitemradio', { name: '요약' }).click()
    await eventually(async () => (await codex()).perm === 'read' && (await perm('Codex').innerText()).includes('요약'), 'The permission did not change')
    await ask('@Codex 3단계도 봐 줘', 2)
    await headsAre(['답변 · 제안', '요약'], 'An earlier answer follows the new permission')
    await page.screenshot({ path: path.join(out, 'answers.png') })

    // 참가자의 모델 · 노력
    await model('Codex').click()
    const menu = page.locator('[data-ui="방 사람 모델 항목"]')
    await menu.waitFor()
    assert.equal(await menu.getByRole('group', { name: '에이전트' }).count(), 0, 'The member menu offers another agent')
    await page.screenshot({ path: path.join(out, 'model.png') })
    await menu.getByRole('group', { name: '노력' }).getByRole('menuitemradio', { name: '낮음' }).click()
    await eventually(async () => (await codex()).model === 'gpt-6.3-astra[low]' && (await model('Codex').innerText()).includes('GPT-6.3 Astra · 낮음'), 'The model of the member did not change')
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })

    // 방장의 모델 = 입력란의 모델
    await model('Claude').click()
    await menu.getByRole('group', { name: '모델', exact: true }).getByRole('menuitemradio', { name: 'Sonnet 5.5' }).click()
    await eventually(async () => (await page.locator('[data-ui="에이전트 입력란"] [data-ui="모델 고르기"]').first().innerText()).includes('Sonnet 5.5'), 'The input does not follow the model of the host')
    assert((await model('Claude').innerText()).includes('Sonnet 5.5'), 'The host row does not show its new model')
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'detached' })

    // 내보낸 참가자의 답에도 권한이 남는다
    await row('Codex').locator('[data-ui="방에서 내보내기"]').click()
    await row('Codex').waitFor({ state: 'detached' })
    await headsAre(['답변 · 제안', '요약'], 'The answers of a removed member lose their permission')
    console.log(`PASS ${name}`)
  } catch (e) {
    process.exitCode = 1
    await page.screenshot({ path: path.join(out, `${name}.png`) }).catch(() => {})
    console.error(`FAIL ${name}: ${e.stack ?? e}`)
  } finally { await browser.close() }
}

// 방장이 긴 물음으로 부른 답 (피드백 12/28): 머리줄의 이름 · 권한 · 모델이 물음에 밀려 찌부러지거나 겹치지 않고, 물음만 줄어드는지. 넓은 창과 좁은 창에서 본다
const longAsk = 'room-member-long-question'
if (!process.env.RW_TEST_CASE || process.env.RW_TEST_CASE === longAsk) {
  const chat = (await (await api.post('/api/agent-central/messages', { data: { text: '안녕' } })).json()).chat.id
  const q = '당신은 이 앱을 처음 보는 연구자입니다. 아래 화면 설명을 읽고 헷갈리는 곳과 고칠 곳을 우선순위대로 적어 주세요. '.repeat(12)
  const answer = { kind: 'member', at: new Date().toISOString(), by: 'codex', from: 'host', q, used: { model: 'gpt-6.3-astra', effort: 'medium' }, verdict: 'yes', text: '첫 화면의 목적이 먼저 보여야 합니다.\n\n- 이름을 하나로 맞춥니다.\n- 다음에 할 일을 위에 둡니다.' }
  const browser = await chromium.launch(chromiumLaunch([]))
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' })).newPage()
  try {
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
    await page.route((url) => url.pathname === `/api/agent-chats/${chat}`, async (route) => {
      const response = await route.fetch(), body = await response.json()
      body.chat.items.push(answer)
      await route.fulfill({ response, json: body })
    })
    await page.goto(new URL(`#/agent/${encodeURIComponent(chat)}`, base).href)
    const head = page.locator('[data-ui="방 사람 답"] .room-member-h').last()
    for (const width of [1920, 1200, 480]) {
      await page.setViewportSize({ width, height: 1080 })
      await head.waitFor()
      await head.scrollIntoViewIfNeeded()
      await page.screenshot({ path: path.join(out, `long-question-${width}.png`) })
      const bad = await head.evaluate((el) => {
        const found = [], box = el.getBoundingClientRect(), kids = [...el.children]
        for (const [what, part] of [['name', el.querySelector('.room-who')], ['model', el.querySelector('[data-ui="답한 모델"]')]]) {
          if (!(part instanceof HTMLElement)) found.push(`${what} is missing`)
          else if (part.scrollWidth > part.clientWidth + 1) found.push(`${what} ${part.scrollWidth} > ${part.clientWidth}`)
        }
        const asked = el.querySelector('[data-ui="방장의 물음"]')
        if (!asked || asked.clientWidth < 60) found.push('question is not readable')
        for (const kid of kids) { const r = kid.getBoundingClientRect(); if (r.right > box.right + 1) found.push(`${kid.className} leaves the header`) }
        return found
      })
      assert.deepEqual(bad, [], `The header of the answer is broken at ${width}px`)
    }
    assert.equal(await head.locator('[data-ui="방장의 물음"]').getAttribute('title'), q.trim(), 'The cut question cannot be read in full')
    console.log(`PASS ${longAsk}`)
  } catch (e) {
    process.exitCode = 1
    console.error(`FAIL ${longAsk}: ${e.stack ?? e}`)
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await browser.close()
  }
}
await api.dispose()
