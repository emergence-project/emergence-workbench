import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { clearAgentEdits, seedAgentEdits } from './agent-edits.mjs'
import { chromiumLaunch } from './boxed.mjs'

// 수정 검토의 묶음 (피드백 12/16 17:44, 12/23): 대화의 한 차례와 대화 밖의 고침이 두 묶음으로 보이고, 오른쪽 사이드바의 수가 묶음의 수이며,
// 사이드바에서 묶음을 승인하면 수정 검토 화면에서도 사라지고, 되돌리기는 그 묶음만 수정 전 글로 돌리는지, 승인은 펼친 묶음에만 있는지. 자리마다 그림을 남긴다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/edit-groups.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/edit-groups.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/edit-groups')
await fs.mkdir(out, { recursive: true })
const get = async (url) => (await fetch(new URL(url, base))).json()
const registry = await get('api/researches')
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const rid = registry.researches[0].id
const NOTE = 'workbench/notes/kempe-recoloring/note.md'
const noteText = async () => (await get(`api/researches/${encodeURIComponent(rid)}/manuscript/part?file=${encodeURIComponent(NOTE)}`)).content

const made = await fetch(new URL('api/agent-chats', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rid, text: '바꾸기 단계를 풀어 써 줘', scope: { kind: 'project' }, mode: 'edit' }) })
const chat = (await made.json()).chat.id
for (let i = 0; i < 80 && (await get(`api/agent-chats/${encodeURIComponent(chat)}`)).chat.state !== 'idle'; i++) await new Promise((r) => setTimeout(r, 100))

const browser = await chromium.launch(chromiumLaunch([]))
let failed = false
try {
  await clearAgentEdits(base.href)
  const before = await noteText()
  assert.equal(await seedAgentEdits(base.href, rid, 'ko', chat), null)
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage()
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const heads = (root) => page.locator(`${root} .eb-head`)
  /** 승인은 펼친 묶음에만 있다 (12/23): 접힌 둘째 묶음에는 없고, 펼치면 나오고, 접으면 사라진다 */
  const approveOnlyWhenOpen = async (root) => {
    const second = heads(root).nth(1)
    const approve = second.locator('[data-ui="승인 버튼"]')
    assert.equal(await heads(root).first().locator('[data-ui="승인 버튼"]').count(), 1, 'the open group has Approve')
    assert.equal(await approve.count(), 0, 'a folded group has no Approve')
    await second.locator('[data-ui="펼치기 버튼"]').click()
    await approve.waitFor()
    await second.locator('[data-ui="펼치기 버튼"]').click()
    await approve.waitFor({ state: 'detached' })
  }
  const open = async (hash) => { await page.goto('about:blank'); await page.goto(new URL(hash, base).href) }

  // 1. 수정 검토 화면: 묶음 둘, 첫 묶음만 펼침
  await open(`#/r/${encodeURIComponent(rid)}/edits`)
  await heads('.ae-review').nth(1).waitFor()
  await page.screenshot({ path: `${out}/wide.png` })
  assert.equal(await heads('.ae-review').count(), 2, 'two groups')
  assert.equal(await page.locator('.ae-review .ae-rows-table').count(), 1, 'only the first group is open')
  assert.match(await heads('.ae-review').nth(1).innerText(), /대화 밖의 수정/)
  await approveOnlyWhenOpen('.ae-review')
  assert.match(await heads('.ae-review').first().innerText(), /차례 · 변경사항 \d/)

  // 2. 오른쪽 사이드바: 같은 묶음, 레일의 수는 묶음의 수
  await open(`#/r/${encodeURIComponent(rid)}/w/${encodeURIComponent(NOTE)}`)
  const rail = page.locator('[data-ui="오른쪽 레일"] button[data-mode="review"]')
  await rail.waitFor()
  if (await rail.getAttribute('aria-pressed') !== 'true') await rail.click()
  const side = '[data-ui="칸 안 수정 검토"]'
  await heads(side).nth(1).waitFor()
  await page.screenshot({ path: `${out}/side.png` })
  assert.equal(await heads(side).count(), 2, 'two groups in the sidebar')
  assert.equal((await rail.locator('.rail-count').innerText()).trim(), '2', 'the rail counts groups')
  await approveOnlyWhenOpen(side)

  // 3. 사이드바에서 첫 묶음 승인: 파일은 그대로, 수정 검토 화면에도 하나만 남는다
  const written = await noteText()
  await heads(side).first().locator('[data-ui="승인 버튼"]').click()
  await page.waitForFunction((s) => document.querySelectorAll(`${s} .eb-head`).length === 1, side)
  assert.equal(await noteText(), written, 'approving leaves the file as it is')
  // 레일의 수는 목록을 다시 받은 뒤 바뀐다
  await page.waitForFunction(() => document.querySelector('[data-ui="오른쪽 레일"] button[data-mode="review"] .rail-count')?.textContent?.trim() === '1')
  await open(`#/r/${encodeURIComponent(rid)}/edits`)
  await heads('.ae-review').first().waitFor()
  assert.equal(await heads('.ae-review').count(), 1, 'the approved group is gone here too')

  // 4. 남은 묶음 되돌리기: 그 묶음의 문단만 사라진다
  await heads('.ae-review').first().locator('[data-ui="더 보기 메뉴"]').click()
  await page.locator('[data-ui="되돌리기 버튼"]').first().click()
  await page.waitForFunction(() => !document.querySelector('.ae-review .eb-head'))
  const after = await noteText()
  assert(!after.includes('차수 6의 확인은 아직 없다.'), 'the reverted paragraph is gone')
  assert(after.includes('네 색으로 줄일 수 있는지는'), 'the approved group stays')
  assert.notEqual(after, before)
  console.log('PASS edit-groups')
} catch (e) { failed = true; console.error(`FAIL edit-groups: ${e.message}`) }
finally { await browser.close().catch(() => {}); await clearAgentEdits(base.href) }
process.exit(failed ? 1 : 0)
