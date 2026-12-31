import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium, request } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'

// 앱 안 새 알림 배너 (11/30 화면 결정 3 D, NoticeBanners.tsx): 새 답할 것이 생기면 알림 종 아래에 배너가 뜨고, 약 5초 뒤 사라지고(가리키면 멈춤),
// 사라져도 종 목록에 남고, 누르면 그곳으로 간다. 다른 앱일 때 뜨지 않는 것은 단위 시험(bannerQueue.test.ts)이 본다.
// 새 답할 것은 화면이 받는 「답을 기다리는 에이전트 기록」(/api/record-turns)에 끼워 넣고 서버 알림(tasks)을 흉내 내어 만든다. 쓰기 요청은 모두 막는다.
// 종의 긴 수(99+)가 옆 단추에 덮이지 않는 것도 본다 (12/7). 라이브러리가 갈라졌다는 줄도 본다 (12/26).
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/notice-banners.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/notice-banners.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
assert.equal(base.pathname, '/')
const out = path.resolve(process.argv[3] ?? 'shots/notice-banners')
await fs.mkdir(out, { recursive: true })
const api = await request.newContext({ baseURL: base.href })
const registry = await (await api.get('/api/researches')).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const browser = await caseBrowser(chromium)
const delay = (ms) => new Promise((r) => setTimeout(r, ms))
/** 앱을 연 뒤 이만큼은 늦게 온 자료로 보고 띄우지 않는다 (bannerQueue.ts BANNER_WARMUP + 여유) */
const WARMUP_MS = 11_000
let failed = false

async function caseOf(name, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  // 움직임을 줄인 모양: 나타나고 사라질 때 기다릴 움직임이 없다
  const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(`${base.origin}/api/**`, (route) => ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
    ? route.fallback() : route.fulfill({ status: 405, json: { error: 'Unexpected mutation blocked by read-only browser test' } }))
  try { await run(page); assert.deepEqual(errors, [], 'Application threw during the browser regression'); console.log(`PASS ${name}`) }
  catch (e) { failed = true; await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {}); console.error(`FAIL ${name}: ${e.message}`) }
  finally {
    // 서버 답을 기다리는 가로채기(route.fetch)가 남은 채 닫으면, 처리기의 오류가 검사 전체를 멈춘다
    await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
    await context.close().catch(() => {})
  }
}

/** 화면이 받는 답할 기록에 끼워 넣을 것과, 서버 알림을 흉내 내는 함수 */
async function turnsPage(page) {
  const extra = []
  await page.route(`${base.origin}/api/record-turns`, async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    await route.fulfill({ response: res, json: { ...body, turns: [...body.turns, ...extra] } })
  })
  await page.addInitScript(() => {
    const Native = window.WebSocket
    window.WebSocket = class extends Native {
      constructor(...args) { super(.../** @type {[string]} */ (args)); /** @type {any} */ (window).__events = this }
    }
  })
  await page.goto(`${base.href}#/`)
  await page.locator('[data-ui="알림 종"]').waitFor()
  // 데우는 시간은 첫 자료를 다 받은 때부터다: 그때 본 것을 처음 남긴다. 종이 보인 때부터 세면 컴퓨터가 바쁠 때 모자란다
  await page.waitForFunction(() => localStorage.getItem('rw-notice-banner-known') !== null)
  await delay(WARMUP_MS)
  return {
    /** 에이전트가 새로 물었다: 맡긴 일 알림이 오면 화면이 답할 기록을 다시 받는다 */
    ask: async (id, body) => {
      extra.push({ rid, target: 'project', title: 'P', id, kind: '질문', by: 'claude', body })
      await page.evaluate((research) => /** @type {any} */ (window).__events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'tasks', research }) })), rid)
    },
  }
}

await caseOf('banner-shows-hides-stays', async (page) => {
  const { ask } = await turnsPage(page)
  assert.equal(await page.locator('[data-ui="알림 배너"]').count(), 0, 'A banner appeared for notices that were there when the app opened')
  await ask('c-20261130-0900-banner1', '배너 시험 질문 하나')
  const banner = page.locator('[data-ui="알림 배너"]', { hasText: '배너 시험 질문 하나' })
  await banner.waitFor()
  // 저절로 사라진다 (약 5초)
  await banner.waitFor({ state: 'detached', timeout: 9000 })
  // 종 목록에는 남는다
  await page.locator('[data-ui="알림 종"]').click()
  await page.locator('[data-ui="알림 목록"]').getByText('배너 시험 질문 하나').waitFor()
  await page.keyboard.press('Escape')
})

await caseOf('banner-stack-hover-close-open', async (page) => {
  const { ask } = await turnsPage(page)
  await ask('c-20261130-0901-banner2', '첫째 배너')
  await page.locator('[data-ui="알림 배너"]', { hasText: '첫째 배너' }).waitFor()
  await ask('c-20261130-0902-banner3', '둘째 배너')
  await page.locator('[data-ui="알림 배너"]', { hasText: '둘째 배너' }).waitFor()
  // 새것이 맨 위
  assert.deepEqual(await page.locator('[data-ui="알림 배너"] .tb-bell-text').allInnerTexts(), ['둘째 배너', '첫째 배너'])
  // 가리키는 동안은 사라지지 않는다
  await page.locator('[data-ui="알림 배너"]', { hasText: '첫째 배너' }).hover()
  await delay(7000)
  assert.equal(await page.locator('[data-ui="알림 배너"]').count(), 2, 'Banners disappeared while hovered')
  // ×로 닫는다
  await page.locator('[data-ui="알림 배너"]', { hasText: '첫째 배너' }).getByRole('button', { name: '알림 닫기' }).click()
  await page.locator('[data-ui="알림 배너"]', { hasText: '첫째 배너' }).waitFor({ state: 'detached' })
  // 누르면 종 목록의 줄을 누른 것과 같은 곳(그 프로젝트의 기록)으로
  await page.locator('[data-ui="알림 배너"]', { hasText: '둘째 배너' }).getByText('둘째 배너').click()
  await page.waitForURL((u) => u.hash.startsWith(`#/r/${encodeURIComponent(rid)}/records`))
  assert.equal(await page.locator('[data-ui="알림 배너"]').count(), 0, 'The opened banner stayed')
})

// 앱이 새 버전으로 다시 켜지면 화면을 새로 읽는다. 이미 본 답할 것은 자료가 늦게 와도, 처음에 실패했다가 와도 다시 띄우지 않는다 (12/31 피드백)
await caseOf('banner-quiet-after-restart', async (page) => {
  let slow = 0
  await page.route(`${base.origin}/api/library/repo`, async (route) => {
    await delay(slow)
    await route.fulfill({ json: { repo: { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead: 2, behind: 0, fetchedAt: Date.now() }, unpushed: true } })
  })
  const { ask } = await turnsPage(page)
  await ask('c-20261231-1128-banner4', '다시 켜기 전에 본 질문')
  await page.locator('[data-ui="알림 배너"]', { hasText: '다시 켜기 전에 본 질문' }).waitFor()
  // 다시 켜진 서버가 아직 바쁘다: 기록은 처음에 실패하고, 라이브러리 상태는 데우는 시간보다 늦게 온다
  slow = WARMUP_MS + 3000
  const busy = (route) => route.fulfill({ status: 503, json: { error: '켜지는 중' } })
  await page.route(`${base.origin}/api/record-turns`, busy)
  await page.reload()
  await page.locator('[data-ui="알림 종"]').waitFor()
  const shown = new Set()
  const look = async (ms) => { for (const end = Date.now() + ms; Date.now() < end; await delay(200)) for (const x of await page.locator('[data-ui="알림 배너"] .tb-bell-text').allInnerTexts()) shown.add(x) }
  await look(WARMUP_MS)
  await page.unroute(`${base.origin}/api/record-turns`, busy)
  await ask('c-20261231-1129-banner5', '다시 켠 뒤 새로 온 질문')
  await look(6000)
  await page.locator('[data-ui="알림 종"]').click()
  await page.locator('[data-ui="알림 목록"]').getByText('라이브러리에 GitHub에 올리지 않은 커밋이 있음').waitFor()
  assert.deepEqual([...shown], ['다시 켠 뒤 새로 온 질문'], 'Notices seen before the restart showed again as banners')
})

// 종의 수가 「99+」처럼 길어도 옆 피드백 단추(z-index가 있어 위에 그려진다)에 덮이지 않는다 (12/7 피드백 「알림이 아이콘에 가려지는 버그」)
await caseOf('bell-count-clear-of-neighbor', async (page) => {
  await page.route(`${base.origin}/api/record-turns`, async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    const many = Array.from({ length: 120 }, (_, i) => ({ rid, target: 'project', title: 'P', id: `c-20261207-0900-many${i}`, kind: '질문', by: 'claude', body: `질문 ${i}` }))
    await route.fulfill({ response: res, json: { ...body, turns: [...body.turns, ...many] } })
  })
  await page.goto(`${base.href}#/`)
  const count = page.locator('.tb-bell-n')
  await count.filter({ hasText: '99+' }).waitFor()
  const [bell, n, next] = await Promise.all([page.locator('[data-ui="알림 종"]'), count, page.locator('.tb-right .fb-toggle')].map((l) => l.boundingBox()))
  assert(bell && n && next)
  assert(n.x > bell.x + bell.width / 2 && n.x < bell.x + bell.width, `The count left edge ${n.x} is not on the bell's right half (${bell.x}–${bell.x + bell.width})`)
  assert(n.y < bell.y + bell.height / 2, 'The count is not on the bell top')
  assert(n.x + n.width <= next.x, `The count (right ${n.x + n.width}) runs under the feedback button (left ${next.x})`)
})

// 작업 화면은 뒤에 있는 탭도 그려 둔다. 뒤에 있는 대화 탭은 떠 있는 것도 본 것도 아니다: 알림 배너와 소리를 빼지 않고, 앞으로 꺼낼 때 본 것이 된다 (12/27, agentSeen.ts useMarkSeen)
await caseOf('hidden-chat-tab-not-seen', async (page) => {
  const { id } = (await (await api.post('/api/agent-chats', { data: { rid, text: '뒤에 있는 탭 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat
  for (let i = 0; i < 80 && (await (await api.get(`/api/agent-chats/${id}`)).json()).chat.state !== 'idle'; i++) await delay(100)
  await page.addInitScript(([key, chat]) => {
    if (localStorage.getItem(key)) return
    const tab = { k: 'chat', chat }
    localStorage.setItem(key, JSON.stringify({ panes: [{ tabs: [{ k: 'changes' }, tab], active: 'changes' }, { tabs: [], active: null }], focus: 0, split: false, homeOff: true, ctx: false, frac: 0.5, ctxWidth: 300, v: 2 }))
  }, [`rw-ws-${rid}`, id])
  const seen = () => page.evaluate((chat) => chat in (JSON.parse(localStorage.getItem('rw-agent-seen') ?? '{}').ids ?? {}), id)
  await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/changes`)
  // 뒤 탭의 대화도 다 읽혀 그려졌다
  await page.locator('.ac-tab .ac-chat').waitFor({ state: 'attached' })
  await delay(1000)
  assert.equal(await page.locator('.ac-tab').isVisible(), false, 'The chat tab should be behind another tab')
  assert.equal(await seen(), false, 'A chat in a hidden tab was marked as seen')
  await page.locator('[data-ui="탭 하나"]').nth(1).click()
  await page.locator('.ac-tab').waitFor()
  await delay(500)
  assert.equal(await seen(), true, 'The chat was not marked as seen when its tab came to the front')
})

// 에이전트 제안의 「합칠 곳」 링크는 처음 연 제안으로 돌아갈 때도 그 제안을 펼친다 (12/27, Proposals.tsx). 서로를 가리키는 합침 둘을 끼워 오간다
await caseOf('proposal-link-back', async (page) => {
  const body = await (await api.get('/api/proposals/reports')).json()
  const first = body.reports.find((r) => r.screen)
  assert(first, 'The sample needs a screened report')
  const ids = ['r-20261227-000001-aaaaaa', 'r-20261227-000002-bbbbbb']
  const reports = ids.map((id, i) => ({ ...first, id, answers: [], rejected: undefined, state: '합침', screen: { ...first.screen, verdict: '합침', into: ids[1 - i] } }))
  await page.route(`${base.origin}/api/proposals/reports`, (route) => route.fulfill({ json: { ...body, reports } }))
  await page.goto(`${base.href}#/feedback/proposals/${ids[0]}`)
  const link = (into) => page.locator('[data-ui="검수 판정"] [data-ui="합칠 곳"]', { hasText: into })
  await link(ids[1]).waitFor()
  // 다른 제안은 줄을 눌러 펼친다: 주소만 바뀌고 화면이 아는 주소는 처음 것 그대로다
  await page.locator(`[data-ui="제안 줄"][data-ui-item="${ids[1]}"]`).click()
  await link(ids[0]).click()
  // 처음 연 제안이 다시 펼쳐져 그 판정 줄이 보인다
  await link(ids[1]).waitFor()
})

// 라이브러리가 GitHub와 갈라지면 종에 한 줄이 있고, 누르면 설정 › 라이브러리 관리로 가고, 「합치기」가 끝나면 그 줄이 없어진다 (12/26).
// 합쳤지만 올리지 못했으면 종의 줄 · 안내 · 단추가 갈라짐이 아니라 「올리기」를 말한다.
// 예제 라이브러리는 GitHub에 이어져 있지 않아 저장소 답을 가로챈다. 진짜 합치기는 서버 시험(libraryGitStart.test.ts)이 본다
await caseOf('library-diverged-line', async (page) => {
  const line = '라이브러리가 GitHub와 갈라져 자동 받기가 멈춤', pushLine = '라이브러리의 합친 커밋을 GitHub에 올리지 못해 자동 받기가 멈춤'
  let ahead = 12, behind = 7
  const answer = () => ({ repo: { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead, behind, fetchedAt: Date.now() }, ...(ahead && (behind ? { diverged: true } : { notPushed: true })) })
  await page.route(`${base.origin}/api/library/repo`, (route) => route.fulfill({ json: answer() }))
  // 처음에는 합치기만 되고 올리지 못한다. 다시 누르면 올린다
  await page.route(`${base.origin}/api/library/repo/merge`, (route) => {
    if (behind) { behind = 0; return route.fulfill({ status: 409, json: { error: 'GitHub에 올리지 못했습니다' } }) }
    ahead = 0
    return route.fulfill({ json: answer() })
  })
  await page.goto(`${base.href}#/`)
  const bell = page.locator('[data-ui="알림 종"]'), list = page.locator('[data-ui="알림 목록"]')
  await bell.click()
  await list.getByText(line).waitFor()
  await page.screenshot({ path: `${out}/library-diverged-line.png` })
  await list.getByText(line).click()
  await page.waitForURL((u) => u.hash === '#/settings/library')
  await page.locator('[data-ui="라이브러리 갈라짐"]').waitFor()
  // 서버와 끊겨 합치기도 다시 읽기도 실패하면 까닭을 보이고, 안내와 「합치기」는 그대로 둔다
  const cut = (route) => route.abort()
  await page.route(`${base.origin}/api/library/repo`, cut)
  await page.route(`${base.origin}/api/library/repo/merge`, cut)
  const reread = page.waitForEvent('requestfailed', (r) => r.method() === 'GET' && r.url() === `${base.origin}/api/library/repo`)
  await page.locator('[data-ui="합치기"]').click()
  await reread
  await delay(300)
  assert.equal(await page.locator('[data-ui="라이브러리 갈라짐"] .banner').count(), 2, 'The notice or the reason went away when the status could not be read again')
  assert(await page.locator('[data-ui="합치기"]').isEnabled(), 'Merge went away when the status could not be read again')
  await page.unroute(`${base.origin}/api/library/repo`, cut)
  await page.unroute(`${base.origin}/api/library/repo/merge`, cut)
  await page.locator('[data-ui="합치기"]').click()
  await page.locator('[data-ui="라이브러리 갈라짐"]').getByText('GitHub에 올리지 못했습니다').waitFor()
  await page.locator('[data-ui="라이브러리 Git 상태"]').getByText('받을 커밋 0개').waitFor()
  await page.locator('[data-ui="라이브러리 갈라짐"]').getByText('합친 커밋을 아직 GitHub에 올리지 못해').waitFor()
  assert.equal(await page.locator('[data-ui="합치기"]').count(), 0, 'Merge stayed although the commits are already merged')
  await page.screenshot({ path: `${out}/library-merge-not-pushed.png` })
  // 새로 고치지 않아도 종이 Git 줄과 같은 상태를 말한다
  await bell.click()
  await list.getByText(pushLine).waitFor()
  assert.equal(await list.getByText(line).count(), 0, 'The bell still says that the library diverged before a reload')
  // 화면을 다시 열어도 안내와 「올리기」가 남고, 종도 올리지 못했다고 말한다
  await page.reload()
  await page.locator('[data-ui="올리기"]').waitFor()
  await bell.click()
  await list.getByText(pushLine).waitFor()
  assert.equal(await list.getByText(line).count(), 0, 'The bell still says that the library diverged')
  await page.screenshot({ path: `${out}/library-not-pushed-line.png` })
  await list.getByText(pushLine).click()
  await page.locator('[data-ui="올리기"]').click()
  await page.locator('[data-ui="라이브러리 갈라짐"]').waitFor({ state: 'detached' })
  await bell.click()
  await list.waitFor()
  await list.getByText(pushLine).waitFor({ state: 'detached' })
  assert.equal(await list.getByText(line).count(), 0, 'The bell line came back after the push')
})

// 합치기가 실패했는데 다시 읽은 상태는 갈라짐도 올리지 못함도 아니면(그사이 받을 것이 없어져 올리기만 하다 실패함), 단추는 없어져도 까닭은 남는다 (12/26)
await caseOf('library-merge-reason', async (page) => {
  let behind = 7
  await page.route(`${base.origin}/api/library/repo`, (route) => route.fulfill({ json: { repo: { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead: 12, behind, fetchedAt: Date.now() }, ...(behind && { diverged: true }) } }))
  await page.route(`${base.origin}/api/library/repo/merge`, (route) => { behind = 0; return route.fulfill({ status: 409, json: { error: 'GitHub에 올리지 못했습니다' } }) })
  await page.goto(`${base.href}#/settings/library`)
  await page.locator('[data-ui="합치기"]').click()
  const row = page.locator('[data-ui="라이브러리 Git 상태"]')
  await row.getByText('받을 커밋 0개').waitFor()
  await page.locator('[data-ui="합치기"]').waitFor({ state: 'detached' })
  assert.equal(await row.locator('.banner').count(), 1, 'The reason the merge failed is gone, so it looks like it worked')
  await row.getByText('GitHub에 올리지 못했습니다').waitFor()
  await page.screenshot({ path: `${out}/library-merge-reason.png` })
})

// 올리지 않은 커밋만 있어도 종이 알리고 Git 줄의 「올리기」로 올린다. 갈라진 것을 합치지 못하면 그 까닭을 에이전트에게 보낸다 (12/28)
await caseOf('library-unpushed', async (page) => {
  let ahead = 2, behind = 0
  const line = '라이브러리에 GitHub에 올리지 않은 커밋이 있음', reason = '이 컴퓨터와 GitHub가 같은 파일을 고쳐 합치지 않았습니다: a.md'
  const answer = () => ({ repo: { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead, behind, fetchedAt: Date.now() }, ...(ahead && (behind ? { diverged: true } : { unpushed: true })) })
  await page.route(`${base.origin}/api/library/repo`, (route) => route.fulfill({ json: answer() }))
  await page.route(`${base.origin}/api/library/repo/merge`, (route) => { if (behind) return route.fulfill({ status: 409, json: { error: reason } }); ahead = 0; return route.fulfill({ json: answer() }) })
  await page.goto(`${base.href}#/`)
  const bell = page.locator('[data-ui="알림 종"]'), list = page.locator('[data-ui="알림 목록"]'), row = page.locator('[data-ui="라이브러리 갈라짐"]')
  await bell.click()
  await list.getByText(line).click()
  await row.getByText('이 컴퓨터에만 있는 커밋').waitFor()
  await page.locator('[data-ui="올리기"]').click()
  await row.waitFor({ state: 'detached' })
  await bell.click()
  await list.getByText(line).waitFor({ state: 'detached' })

  ahead = 2; behind = 1
  let sent = { rid: '', text: '' }
  await page.route(`${base.origin}/api/agent-chats`, (route) => { if (route.request().method() !== 'POST') return route.fallback(); sent = route.request().postDataJSON(); return route.fulfill({ status: 409, json: { error: '대화를 열지 못함' } }) })
  await page.reload()
  // GitHub에 닿지 못한 것(502)은 에이전트가 풀 일이 아니라 까닭만 보인다
  const offline = (route) => route.fulfill({ status: 502, json: { error: 'GitHub를 확인하지 못했습니다' } })
  await page.route(`${base.origin}/api/library/repo/merge`, offline)
  await page.locator('[data-ui="합치기"]').click()
  await row.getByText('GitHub를 확인하지 못했습니다').waitFor()
  assert.equal(await page.locator('[data-ui="에이전트에게 맡기기"]').count(), 0, 'Hand to agent is offered although GitHub could not be reached')
  await page.unroute(`${base.origin}/api/library/repo/merge`, offline)
  await page.locator('[data-ui="합치기"]').click()
  await page.locator('[data-ui="에이전트에게 맡기기"]').click()
  await page.getByText('대화를 열지 못함').waitFor()
  assert.equal(sent.rid, '_library')
  assert(sent.text.includes(reason), 'The agent did not get the reason')
  await row.getByText(reason).waitFor()
  await page.screenshot({ path: `${out}/library-hand-over.png` })
})

// 라이브러리 대화의 입력란 위 띠: 「올리기」를 누르면 요청을 보내고 띠가 사라지고, 합치지 못한 까닭의 「에이전트에게 맡기기」는 그 대화에 까닭을 보내고 까닭 줄을 닫는다 (12/28).
// 까닭은 ×로 닫히고, GitHub에 닿지 못한 것이면 맡기기가 없다
await caseOf('library-chat-bar', async (page) => {
  const id = (await (await api.post('/api/agent-chats', { data: { rid: '_library', text: '라이브러리 띠 사례', scope: { kind: 'project' }, mode: 'edit' } })).json()).chat.id
  const reason = '이 컴퓨터와 GitHub가 같은 파일을 고쳐 합치지 않았습니다: a.md', offline = 'GitHub를 확인하지 못했습니다'
  let ahead = 2, behind = 0, pushes = 0, fail = { status: 502, json: { error: offline } }
  /** @type {string[]} */ const sent = []
  const answer = () => ({ repo: { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead, behind, fetchedAt: Date.now() }, ...(ahead && (behind ? { diverged: true } : { unpushed: true })) })
  await page.route(`${base.origin}/api/library/repo`, (route) => route.fulfill({ json: answer() }))
  await page.route(`${base.origin}/api/library/repo/merge`, (route) => { if (behind) return route.fulfill(fail); pushes++; ahead = 0; return route.fulfill({ json: answer() }) })
  await page.route(`${base.origin}/api/agent-chats/${encodeURIComponent(id)}/messages`, async (route) => {
    sent.push(route.request().postDataJSON().text)
    return route.fulfill({ json: await (await api.get(`/api/agent-chats/${encodeURIComponent(id)}`)).json() })
  })
  await page.goto(`${base.href}#/agent/${encodeURIComponent(id)}`)
  const bar = page.locator('[data-ui="라이브러리 올리기 띠"]')
  await bar.getByText('라이브러리 커밋 2개가 아직 GitHub에 없습니다').waitFor()
  await bar.locator('[data-ui="올리기"]').click()
  await bar.waitFor({ state: 'detached' })
  assert.equal(pushes, 1, 'Push did not send exactly one request')

  ahead = 2; behind = 1
  await page.reload()
  await bar.locator('[data-ui="합치기"]').click()
  await bar.getByText(offline).waitFor()
  assert.equal(await bar.locator('[data-ui="에이전트에게 맡기기"]').count(), 0, 'Hand to agent is offered although GitHub could not be reached')
  await bar.locator('[data-ui="까닭 닫기"]').click()
  await bar.getByText(offline).waitFor({ state: 'detached' })
  fail = { status: 409, json: { error: reason } }
  await bar.locator('[data-ui="합치기"]').click()
  await bar.getByText(reason).waitFor()
  await bar.locator('[data-ui="에이전트에게 맡기기"]').click()
  await bar.getByText(reason).waitFor({ state: 'detached' })
  assert.equal(sent.length, 1, 'The reason was not sent exactly once')
  assert(sent[0]?.includes(reason),'The agent did not get the reason')
  await bar.locator('[data-ui="합치기"]').waitFor()
})

await browser.close()
process.exit(failed ? 1 : 0)
