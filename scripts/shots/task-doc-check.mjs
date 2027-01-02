import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { caseBrowser } from './boxed.mjs'
import { openMain, seedTaskDocs } from './task-docs.mjs'

// 작업 문서(명세 107)에서 누르고 적는 차례를 진짜 서버(예제 모드)에 대고 본다: 1절 확인 · 고치기 · 부딪힘, 판정 넷과 이유, 완료 조건 확인, 닫기 · 다시 열기.
// pnpm test:browser (browser-check.mjs)의 맨 끝에서 돈다: 예제의 형식 2 쓰기를 켜므로 앞 검사의 옛 형식 화면이 바뀌지 않게.
// 이미 떠 있는 예제 서버에 대고: node scripts/shots/task-doc-check.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/task-doc-check.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/task-doc-check')
await fs.mkdir(out, { recursive: true })
const registry = await (await fetch(`${base.href}api/researches`)).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const { id: rid, path: repo } = registry.researches[0]
const ids = await seedTaskDocs(base.href, rid, repo)
const R = `${base.href}api/researches/${encodeURIComponent(rid)}`
const read = async (id) => (await (await fetch(`${R}/tasks/${id}`)).json()).task
const chats = async () => (await (await fetch(`${base.href}api/agent-chats`)).json()).chats.length
const claimOf = async (id, c) => (await read(id)).v2.claims.find((x) => x.id === c)
// 못 보낸 의견 (resend): 보관한 대화에 의견을 남긴다. 서버가 의견을 모으는 10초(OPINION_BUNDLE_MS)가 지나야 「보내지 못함」이 되므로 맨 앞에서 만들고 맨 끝에서 본다
const post = async (url, body, agent) => {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(agent && { 'x-rw-agent': agent }) }, body: JSON.stringify(body) })
  const got = await res.json()
  assert(res.ok, `${url} → ${res.status} ${got.error ?? ''}`)
  return got
}
const mail = { chat: (await post(`${base.href}api/agent-chats`, { rid, text: '의견을 받을 대화', write: 'notes' })).chat.id }
const chatState = async () => (await (await fetch(`${base.href}api/agent-chats/${mail.chat}`)).json()).chat.state
const archive = (archived) => post(`${base.href}api/agent-chats/${mail.chat}/archive`, { archived })
await eventually(async () => (await chatState()) === 'idle', '의견을 받을 대화가 첫 차례를 마치지 않았다')
mail.task = (await post(`${R}/task-reports`, { title: '의견을 다시 보낼 작업', slug: 'resend', chat: mail.chat, summary: '결론', claims: { add: [{ statement: '평균 길이는 3.1이다.', question: '쓸 수 있는가', evidence: [{ kind: 'reason', ref: '3절' }] }] } }, 'claude-code')).taskId
await archive(true)
const seen = (await (await fetch(`${R}/tasks/${mail.task}/marks`)).json()).claims[0].seen
await post(`${R}/tasks/${mail.task}/claims/C-01/verdict`, { verdict: 'send-back', reason: '표도 붙여 주세요', seen })
const gathered = Date.now() + 10_500

const browser = await caseBrowser(chromium)
const checks = []
async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}
/** @param {string} name @param {string} id @param {(page: import('playwright-core').Page, ui: (n: string) => import('playwright-core').Locator) => Promise<void>} run */
async function caseOf(name, id, run) {
  if (process.env.RW_TEST_CASE && process.env.RW_TEST_CASE !== name) return
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/k/${id}`)
    await page.locator('[data-ui="작업 문서"]').waitFor()
    await run(page, (n) => page.locator(`[data-ui="${n}"]`))
    assert.deepEqual(errors, [])
    checks.push({ name, ok: true })
  } catch (e) {
    await page.screenshot({ path: `${out}/${name}.png` }).catch(() => {})
    checks.push({ name, ok: false }); console.error(`FAIL ${name}: ${e.message}`)
  } finally { await context.close() }
}
const card = (page, id) => page.locator(`[data-claim="${id}"]`)
/** 「이유 한 줄」 창에 적고 누른다 */
const reason = async (page, text, ok) => { const d = page.getByRole('dialog'); await d.locator('input, textarea').first().fill(text); await d.getByRole('button', { name: ok, exact: true }).click() }

// 맡은 대화가 없고 주 대화를 아직 열지 않은 작업: 옆 칸은 프로젝트의 대화 목록이고, 기본 점검은 저절로 시작되지 않는다. 붙은 작업 문서는 뺄 수 있다 (12/26)
await caseOf('no-chat', ids.end, async (page, ui) => {
  const panel = ui('에이전트 패널')
  if (!await panel.isVisible()) await ui('오른쪽 레일').locator('button[data-mode="agent"]').click()
  await panel.getByText('이 작업을 맡은 대화가 없습니다.').waitFor()
  assert.equal(await panel.locator('[data-ui="대화 목록으로"]').count(), 0)
  await page.screenshot({ path: path.join(out, 'no-chat.png') })
  const chip = panel.locator('[data-ui="새 대화"] [data-ui="첨부 칩"]')
  await chip.getByRole('button').last().click()
  await chip.waitFor({ state: 'detached' })
  // 주 대화를 처음 여는 것은 사용자가 한다
  const main = (await (await fetch(`${base.href}api/agent-chats`)).json()).chats.find((c) => c.main && c.rid === rid)
  assert(main?.unopened, '주 대화가 저절로 시작되었다')
})

await caseOf('plan-edit',ids.plan, async (page, ui) => {
  const before = (await read(ids.plan)).v2
  assert.equal(before.planBy, 'agent')
  const n = await chats()
  const sec = ui('요청')
  await sec.locator('[data-ui="절 수정"]').click()
  const area = sec.locator('.cm-content')
  await area.press('ControlOrMeta+End')
  await page.keyboard.insertText('\n\n사용자가 더한 줄')
  // 「저장」만 하면 승인 전으로 남는다 (명세 156 C12)
  await sec.getByRole('button', { name: '저장', exact: true }).click()
  await area.waitFor({ state: 'detached' })
  assert.equal((await read(ids.plan)).v2.planBy, 'agent')
  assert.equal((await read(ids.plan)).v2.sections.plan, `${before.sections.plan}\n\n사용자가 더한 줄`)
  await ui('1절 미확인').waitFor()
  await sec.locator('[data-ui="절 수정"]').click()
  await sec.getByRole('button', { name: '저장하고 승인', exact: true }).click()
  await area.waitFor({ state: 'detached' })
  const after = (await read(ids.plan)).v2
  assert.equal(after.planBy, 'user')
  assert(after.planConfirmedAt)
  // 고치지 않은 줄은 글자까지 그대로 (목록의 - 포함)
  assert.equal(after.sections.plan, `${before.sections.plan}\n\n사용자가 더한 줄`)
  assert.equal(after.sections.summary, before.sections.summary)
  await ui('1절 미확인').waitFor({ state: 'detached' })
  assert.equal(await chats(), n, '저장이 새 대화를 열었다')
})

await caseOf('plan-conflict', ids.end, async (page, ui) => {
  const sec = ui('요청')
  await sec.locator('[data-ui="절 수정"]').click()
  await sec.locator('.cm-content').fill('내가 적는 글')
  const put = await fetch(`${R}/tasks/${ids.end}/plan`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '다른 창에서 고친 글', baseHash: (await read(ids.end)).v2.reportHash }) })
  assert(put.ok)
  await sec.getByRole('button', { name: '저장', exact: true }).click()
  await ui('지금 글').getByText('다른 창에서 고친 글').waitFor()
  assert.equal(await sec.locator('.cm-content').innerText(), '내가 적는 글')
  assert.equal((await read(ids.end)).v2.sections.plan, '다른 창에서 고친 글')
  await sec.getByRole('button', { name: '내 글로 덮어쓰기' }).click()
  await eventually(async () => (await read(ids.end)).v2.sections.plan === '내가 적는 글', '덮어쓰기가 저장되지 않았다')
})

await caseOf('opinion-section', ids.end, async (page, ui) => {
  const area = ui('사용자 의견').locator('.cm-content')
  await area.fill('작업 전체에 대한 메모')
  await page.locator('h1').first().click()
  await eventually(async () => (await read(ids.end)).v2.sections.opinion === '작업 전체에 대한 메모', '칸을 떠날 때 5절이 저장되지 않았다')
})

// 내가 고친 문단에 온 제안: 절 아래에 보이고, 승인하면 파일에 들어간다. 과정은 그 자리에서 고친다 (명세 156 C13)
await caseOf('section-edit', ids.held, async (page, ui) => {
  const was = (await read(ids.held)).v2.sections
  assert(was.summary.includes('**이하**입니다') && was.summary.includes('14개까지'), '사용자의 문단만 남고 나머지는 보고대로여야 한다')
  await ui('결론').locator('[data-ui="절의 제안"] [data-ui="제안 받기"]').click()
  await eventually(async () => (await read(ids.held)).v2.sections.summary.includes('삼각분할에서 같습니다'), '승인한 제안이 결론에 들어가지 않았다')
  await ui('절의 제안').waitFor({ state: 'detached' })
  await ui('결론').getByText('삼각분할에서 같습니다').waitFor()
  await ui('과정').locator('[data-ui="절 수정"]').click()
  await ui('과정').locator('.cm-content').press('ControlOrMeta+End')
  await page.keyboard.insertText('\n\n$n = 3$은 손으로 셌습니다.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await eventually(async () => (await read(ids.held)).v2.sections.process === `${was.process}\n\n$n = 3$은 손으로 셌습니다.`, '과정이 저장되지 않았다')
  await ui('과정').locator('.katex').waitFor()
})

await caseOf('verdicts', ids.judge, async (page, ui) => {
  const n = await chats()
  await card(page, 'C-01').locator('[data-ui="주장 승인"]').click()
  await eventually(async () => (await claimOf(ids.judge, 'C-01')).verdict === 'approve', '승인이 저장되지 않았다')
  await card(page, 'C-01').locator('[data-ui="주장 상태"]').getByText('승인', { exact: true }).waitFor()
  await card(page, 'C-01').locator('[data-ui="지문"]').waitFor()
  // ⋯ 폐기: 이유를 받는다
  await card(page, 'C-02').locator('.tk-more button').click()
  await page.getByRole('menuitem', { name: '폐기' }).click()
  await reason(page, '더 볼 까닭이 없음', '폐기')
  await eventually(async () => (await claimOf(ids.judge, 'C-02')).reason === '더 볼 까닭이 없음', '폐기의 이유가 저장되지 않았다')
  assert.equal((await claimOf(ids.judge, 'C-02')).verdict, 'discard')
  // 의견 보내기: 빈 글은 보내지 않고, 보낸 글은 그 주장의 이유로 남는다
  await card(page, 'C-01').locator('[data-ui="주장 의견"]').click()
  await ui('주장 의견 칸').locator('textarea').fill('표도 붙여 주세요')
  await ui('주장 의견 칸').locator('textarea').press('ControlOrMeta+Enter')
  await eventually(async () => (await claimOf(ids.judge, 'C-01')).verdict === 'send-back', '의견이 저장되지 않았다')
  assert.equal((await claimOf(ids.judge, 'C-01')).reason, '표도 붙여 주세요')
  assert.equal(await chats(), n, '의견이 새 대화를 열었다')
})

// 시각은 분 단위라, 승인 → 정정 → 다시 승인이 한 분 안에 일어나면 정정이 승인 뒤인지 가를 수 없다(서버는 다시 묻는 쪽을 고른다). 앞의 둘을 지난 날로 옮긴다
{
  const file = path.join(repo, 'workbench/tasks', ids.recheck)
  const md = await fs.readFile(`${file}.md`, 'utf8')
  await fs.writeFile(`${file}.md`, md.replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/g, '2026-01-01 10:00'))
  const lines = (await fs.readFile(`${file}.runs.jsonl`, 'utf8')).trimEnd().split('\n').map((l) => JSON.parse(l))
  // 근거로 든 실행의 줄은 지문에 들어가니 그대로 두고, 정정한 줄의 시각만 옮긴다
  await fs.writeFile(`${file}.runs.jsonl`, `${lines.map((r) => JSON.stringify(r.supersedes ? { ...r, at: '2026-01-01 11:00' } : r)).join('\n')}\n`)
}
await caseOf('recheck-approve', ids.recheck, async (page) => {
  await card(page, 'C-01').locator('[data-ui="재확인 사유"]').getByText('R1').waitFor()
  await card(page, 'C-01').locator('[data-ui="주장 승인"]').click()
  await card(page, 'C-01').locator('[data-ui="재확인 사유"]').waitFor({ state: 'detached' })
  await page.locator('[data-ui="작업 상태"]').getByText('해결').waitFor()
  // 주장을 모두 판정해 해결된 작업은 메뉴에서 진행을 고를 수 없다
  await page.locator('[data-ui="작업 상태"] button').click()
  assert(await page.locator('[data-ui="상태 메뉴"]').getByRole('menuitem', { name: '진행' }).isDisabled())
})

// 승인한 주장을 노트에 넣고, 노트의 출처 링크로 돌아오고, 되돌린다 (명세 109). 앞에서 두 주장이 승인됐다
await caseOf('to-note', ids.recheck, async (page, ui) => {
  const noteOf = async () => (await (await fetch(`${R}/notes`)).json()).notes.find((n) => n.format === 'md' && !n.locked)
  const note = await noteOf(), file = path.join(repo, note.file), before = await fs.readFile(file, 'utf8')
  if ((await claimOf(ids.recheck, 'C-01')).history?.length !== 1) {
    // 이 검사만 따로 돌릴 때: C-01을 다시 승인한다
    const m = await (await fetch(`${R}/tasks/${ids.recheck}/marks`)).json()
    await post(`${R}/tasks/${ids.recheck}/claims/C-01/verdict`, { verdict: 'approve', seen: m.claims.find((c) => c.id === 'C-01').seen })
    await page.reload()
  }
  await card(page, 'C-01').locator('[data-ui="노트에 반영"]:enabled').click()
  const box = ui('노트에 반영 창')
  await box.getByLabel('노트', { exact: true }).selectOption(note.file)
  await box.getByRole('button', { name: '취소' }).click()
  assert.equal(await fs.readFile(file, 'utf8'), before, '취소했는데 노트가 바뀌었다')
  await ui('모두 노트에 반영').click()
  await box.getByLabel('노트', { exact: true }).selectOption(note.file)
  await box.getByRole('button', { name: '넣기' }).click()
  await box.waitFor({ state: 'detached' })
  await card(page, 'C-02').locator('[data-ui="노트에 반영됨"]').getByText('수정 검토 중').waitFor()
  assert.equal(((await fs.readFile(file, 'utf8')).match(/#claim=C-0[12]&mark=[0-9a-f]{64}/g) ?? []).length, 2)
  // 같은 버전은 다시 넣지 않는다
  await ui('모두 노트에 반영').click()
  await box.getByLabel('노트', { exact: true }).selectOption(note.file)
  await box.getByText('C-02 이미 넣음 (같은 버전)').waitFor()
  assert(await box.getByRole('button', { name: '넣기' }).isDisabled())
  await box.getByRole('button', { name: '넣은 자리 열기 ›' }).last().click()
  await page.locator('a.claim-link', { hasText: 'C-02' }).first().click()
  await ui('작업 문서').waitFor()
  assert(page.url().endsWith('#C-02'), page.url())
  // 노트에서 링크를 지우면 표시도 사라진다 (따로 저장한 것이 없다)
  await fs.writeFile(file, before)
  await ui('노트에 반영됨').first().waitFor({ state: 'detached' })
})

await caseOf('run-chip', ids.judge, async (page, ui) => {
  await card(page, 'C-01').locator('[data-ui="실행 칩"]').nth(1).click()
  await page.locator('[data-ui="실행 자세히"][data-ui-item="R2"]').getByText('에이전트가 보고함').waitFor()
  const row = page.locator('[data-ui="실행 줄"][data-ui-item="R2"]')
  await eventually(() => row.evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight }), '부록의 줄이 화면에 오지 않았다')
  assert.equal(await ui('실행 자세히').count(), 1)
})

await caseOf('end-close-reopen', ids.end, async (page, ui) => {
  const status = ui('작업 상태'), pick = async (name) => { await status.locator('button').click(); await ui('상태 메뉴').getByRole('menuitem', { name }).click() }
  await ui('완료 조건 확인').click()
  await status.getByText('해결').waitFor()
  assert((await read(ids.end)).v2.endConfirmedAt)
  await ui('완료 조건 확인 취소').click()
  await status.getByText('완료 조건 확인 대기').waitFor()
  assert.equal((await read(ids.end)).v2.endConfirmedAt, undefined)
  // 확인만 남은 작업의 「해결」은 완료 조건 확인이고, 「진행」은 그 취소다
  await pick('해결')
  await ui('완료 조건 확인 취소').waitFor()
  await pick('진행')
  await ui('완료 조건 확인').waitFor()
  await pick('멈춤')
  await reason(page, '다음 달에', '작업 멈추기')
  await ui('닫은 작업').getByText('다음 달에').waitFor()
  await status.getByText('멈춤').waitFor()
  await pick('폐기')
  await reason(page, '접음', '작업 폐기')
  await status.getByText('폐기').waitFor()
  await ui('다시 열기').click()
  await ui('완료 조건 확인').waitFor()
  assert.equal((await read(ids.end)).v2.closed, undefined)
})

// 결론이 빈 작업은 확인하기 전에 한 번 묻는다 (12/28)
{
  const id = (await post(`${R}/task-reports`, { title: '결론이 빈 작업', slug: 'no-conclusion', process: '### 1. 한 일\n\n과정만 적음' }, 'claude-code')).taskId
  await fetch(`${R}/tasks/${id}/plan`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '목표', approve: true, baseHash: (await read(id)).v2.reportHash }) })
  await caseOf('end-empty', id, async (page, ui) => {
    await ui('완료 조건 확인').click()
    const box = page.getByRole('dialog')
    await box.getByText('결론이 비어 있습니다. 그래도 확인할까요?').waitFor()
    await box.getByRole('button', { name: '취소' }).click()
    assert.equal((await read(id)).v2.endConfirmedAt, undefined)
    await ui('완료 조건 확인').click()
    await box.getByRole('button', { name: '완료 조건 확인' }).click()
    await ui('작업 상태').getByText('해결').waitFor()
  })
}

// 제목 고치기: Enter 저장 · Esc 취소, 그사이 바뀐 제목은 덮어쓰지 않고 고르게 한다 (12/28)
await caseOf('title', ids.end, async (page, ui) => {
  const area = ui('작업 제목 입력란'), was = (await read(ids.end)).title
  await ui('작업 제목 고치기').click()
  await area.fill('버릴 제목')
  await area.press('Escape')
  await ui('작업 제목').getByText(was).waitFor()
  assert.equal((await read(ids.end)).title, was)
  await ui('작업 제목').click()
  await area.fill('새 제목')
  await area.press('Enter')
  await ui('작업 제목').getByText('새 제목').waitFor()
  const got = await read(ids.end)
  assert.deepEqual([got.id, got.title], [ids.end, '새 제목'])
  const elsewhere = (title, from) => fetch(`${R}/tasks/${ids.end}/title`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, was: from }) })
  await ui('작업 제목 고치기').click()
  await area.fill('내 제목')
  assert((await elsewhere('다른 창의 제목', '새 제목')).ok)
  await area.press('Enter')
  await ui('제목 충돌').getByText('적는 사이 제목이 「다른 창의 제목」으로 바뀌어').waitFor()
  assert.equal((await read(ids.end)).title, '다른 창의 제목')
  await page.screenshot({ path: path.join(out, 'title-conflict.png') })
  await ui('제목 충돌').getByRole('button', { name: '내 제목으로 덮어쓰기' }).click()
  await ui('작업 제목').getByText('내 제목').waitFor()
  assert.equal((await read(ids.end)).title, '내 제목')
  // 칸을 떠나도 저장한다
  await ui('작업 제목 고치기').click()
  await area.fill(was)
  await ui('사용자 의견').locator('h2').click()
  await eventually(async () => (await read(ids.end)).title === was, '칸을 떠났는데 제목이 저장되지 않았다')
})

// 보는 사이 에이전트가 계획을 다시 내면 표시하고, 승인하기 전에 한 번 묻는다 (12/28)
{
  const plan = (text) => ({ goal: '목표', endCondition: ['조건'], plan: text })
  const id = (await post(`${R}/task-reports`, { title: '계획을 다시 내는 작업', slug: 'plan-again', plan: plan('첫 계획') }, 'claude-code')).taskId
  await caseOf('plan-again', id, async (page, ui) => {
    await ui('1절 미확인').getByText('에이전트 제안 · 승인 전').waitFor()
    await post(`${R}/task-reports`, { taskId: id, baseHash: (await read(id)).v2.reportHash, plan: plan('둘째 계획') }, 'claude-code')
    await ui('1절 미확인').getByText('계획이 바뀜 · 승인 전').waitFor()
    await ui('계획 승인').click()
    const box = page.getByRole('dialog')
    await box.getByText('보는 사이 계획이 바뀌었습니다').waitFor()
    await box.getByRole('button', { name: '취소' }).click()
    assert.equal((await read(id)).v2.planBy, 'agent')
    await ui('계획 승인').click()
    await page.getByText('계획을 승인했습니다. 시작은').waitFor()
    await page.screenshot({ path: path.join(out, 'plan-approved.png') })
    const { v2 } = await read(id)
    assert.equal(v2.planBy, 'user')
    assert(v2.sections.plan.includes('둘째 계획'))
    await page.getByRole('button', { name: '대화 열기' }).click()
    await ui('에이전트 패널').waitFor()
  })
}

// 「승인하고 시작」: 계획을 승인하고, 맡은 대화가 시작하라는 말을 한 번 받는다. 새 대화는 열지 않는다 (12/28)
await caseOf('plan-start', ids.start, async (page, ui) => {
  const { chat } = (await read(ids.start)).v2, n = await chats()
  await ui('승인하고 시작').click()
  await page.getByText('계획을 승인하고 대화에 시작하라고 보냈습니다').waitFor()
  await page.screenshot({ path: path.join(out, 'plan-started.png') })
  assert.equal((await read(ids.start)).v2.planBy, 'user')
  await ui('승인하고 시작').waitFor({ state: 'detached' })
  const { items } = (await (await fetch(`${base.href}api/agent-chats/${chat}`)).json()).chat
  assert.equal(items.filter((x) => x.kind === 'user' && x.text.includes('시작해 주세요')).length, 1)
  assert.equal(await chats(), n, '시작이 새 대화를 열었다')
})

await caseOf('replaced-link',ids.replaced, async (page, ui) => {
  await ui('바뀐 주장').click()
  await eventually(() => card(page, 'C-03').evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight }), '새 주장이 화면에 오지 않았다')
})

// 화면을 연 채로 대화를 되살리면 단추가 나타나고, 누르면 맡은 대화에 한 번 들어간다
await caseOf('resend', mail.task, async (page, ui) => {
  await ui('전달 못 한 의견').getByText('받을 대화가 없습니다').waitFor()
  assert.equal(await ui('의견 다시 보내기').count(), 0)
  await new Promise((r) => setTimeout(r, Math.max(0, gathered - Date.now())))
  await archive(false)
  await ui('의견 다시 보내기').click()
  await ui('전달 못 한 의견').waitFor({ state: 'detached' })
  assert((await claimOf(mail.task, 'C-01')).sentAt, '보낸 시각이 적히지 않았다')
  const { items } = (await (await fetch(`${base.href}api/agent-chats/${mail.chat}`)).json()).chat
  assert.equal(items.filter((x) => x.kind === 'user' && x.text.includes('표도 붙여 주세요')).length, 1)
})

// 작업 문서 옆에서 프로젝트의 새 대화로 묻는다: 맡은 대화와 주장은 그대로다 (12/26)
await caseOf('ask-project', mail.task, async (page, ui) => {
  const before = await read(mail.task), panel = ui('에이전트 패널'), back = panel.locator('[data-ui="대화 목록으로"]')
  if (!await panel.isVisible()) await ui('오른쪽 레일').locator('button[data-mode="agent"]').click()
  // 맡은 대화가 먼저 열리고, 머리줄의 첫 단추가 뒤로다
  await panel.getByText('의견을 받을 대화').first().waitFor()
  assert.equal(await panel.locator('[data-ui="대화 헤더"] button').first().getAttribute('data-ui'), '대화 목록으로')
  await back.click()
  const box = panel.locator('[data-ui="새 대화"]')
  await box.locator('[data-ui="첨부 칩"]', { hasText: '의견을 다시 보낼 작업' }).waitFor()
  assert.equal(await back.count(), 0, '목록인데 뒤로가 있다')
  await page.screenshot({ path: path.join(out, 'ask-project-list.png') })
  const n = await chats()
  await box.locator('textarea').fill('C-01의 근거를 설명해 줘')
  await box.locator('[data-ui="지시 보내기"]').click()
  await back.waitFor()
  assert.equal(await chats(), n + 1)
  await panel.locator('[data-ui="내 지시"]', { hasText: 'C-01의 근거를 설명해 줘' }).waitFor()
  await page.screenshot({ path: path.join(out, 'ask-project-chat.png') })
  const after = await read(mail.task)
  assert.equal(after.v2.chat, before.v2.chat, '묻기만 했는데 맡은 대화가 바뀌었다')
  assert.deepEqual(after.v2.claims, before.v2.claims)
  assert.equal(after.hash, before.hash)
})

// 맡은 대화를 보관한 작업은 주 대화가 받는다: 옆 칸에 주 대화가 열리고, 주 대화가 하위 대화에 넘기면 있던 대화의 보고는 거절된다 (12/26 피드백)
await caseOf('ask-main', mail.task, async (page, ui) => {
  await archive(true)
  // 앞 사례(resend)가 의견을 이미 보냈으므로, 못 보낸 의견을 다시 남긴다
  const { seen } = (await (await fetch(`${R}/tasks/${mail.task}/marks`)).json()).claims[0]
  await post(`${R}/tasks/${mail.task}/claims/C-01/verdict`, { verdict: 'send-back', reason: '표도 붙여 주세요', seen })
  const main = await openMain(base.href, rid), panel = ui('에이전트 패널'), back = panel.locator('[data-ui="대화 목록으로"]')
  await page.reload()
  await ui('대화 복원').waitFor()
  if (!await panel.isVisible()) await ui('오른쪽 레일').locator('button[data-mode="agent"]').click()
  const mine = panel.locator('[data-ui="내 지시"]', { hasText: '이 프로젝트의 주 대화입니다' })
  await mine.first().waitFor()
  await panel.locator('[data-ui="첨부 칩"]', { hasText: '의견을 다시 보낼 작업' }).waitFor()
  await back.waitFor()
  await page.screenshot({ path: path.join(out, 'ask-main-open.png') })
  // 주 대화가 하위 대화에 넘긴다 (chat_open의 taskId): 맡은 대화가 바뀌고 못 보낸 의견이 전달된다. 보던 주 대화는 그대로다
  const kids = `${base.href}api/agent-chats/${main}/kids`
  const kid = await post(kids, { taskId: mail.task }, 'claude-code')
  const { v2 } = await read(mail.task)
  assert.equal(v2.chat, kid.id)
  assert(v2.claims[0].sentAt, '못 보낸 의견이 전달되지 않았다')
  // 의견은 한 번만 간다: 모으는 10초가 먼저 지났으면 주 대화가, 아니면 넘겨받은 하위 대화가 받는다
  const said = await Promise.all([main, kid.id].map(async (id) => (await (await fetch(`${base.href}api/agent-chats/${id}`)).json()).chat.items.filter((x) => x.kind === 'user' && x.text.includes('표도 붙여 주세요')).length))
  assert.equal(said[0] + said[1], 1)
  await ui('전달 못 한 의견').waitFor({ state: 'detached' })
  assert.equal(await mine.count(), 1, '넘기자 보던 주 대화가 바뀌었다')
  // 다시 열면 맡은 대화가 먼저 열린다
  await page.reload()
  await ui('작업 문서').waitFor()
  if (!await panel.isVisible()) await ui('오른쪽 레일').locator('button[data-mode="agent"]').click()
  await panel.locator('[data-ui="다른 대화가 전함"]').first().waitFor()
  await page.screenshot({ path: path.join(out, 'ask-main-kid.png') })
  await assert.rejects(post(kids, { taskId: mail.task }, 'claude-code'), /409/)
  await assert.rejects(post(`${R}/task-reports`, { taskId: mail.task, chat: mail.chat, baseHash: v2.reportHash, summary: '늦은 보고' }, 'claude-code'), /409/)
})

// 작업 추가 창의 글 칸과 참고 자료 칸: 목록 쓰기, @ · [[로 찾아 넣기. 만들면 고친 글이 작업 파일에 그대로 있다 (12/23)
await caseOf('add-refs', mail.task, async (page, ui) => {
  await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/tasks`)
  await ui('작업 추가').first().click()
  const cardBox = page.getByRole('dialog'), menu = ui('붙이기 메뉴')
  await cardBox.getByLabel('제목').fill('참고 자료가 있는 작업')
  // 목록 쓰기: 「- 」는 •로, Enter는 다음 항목, Tab은 들여쓰기
  const goal = cardBox.getByLabel('목표')
  await goal.pressSequentially('- `n = 12`까지 본다')
  await goal.press('Enter')
  await goal.pressSequentially('표')
  await goal.press('Tab')
  assert.match(await goal.inputValue(), /^• `n = 12`까지 본다\n\s+• 표$/)
  // 글 칸의 @ · [[: 고르면 글 속 링크
  const end = cardBox.getByLabel('완료 조건')
  const note = (await (await fetch(`${R}/notes`)).json()).notes.find((x) => x.format === 'md')
  await end.pressSequentially(`먼저 @${note.title.split(' ')[0]}`)
  await menu.getByRole('option', { name: note.title }).first().waitFor()
  await page.screenshot({ path: path.join(out, 'add-menu.png') })
  await menu.getByRole('option', { name: note.title }).first().click()
  await end.pressSequentially(' 읽기, [[Planar')
  await menu.getByRole('option', { name: '개념노트' }).first().click()
  assert.match(await end.inputValue(), /^먼저 \[.+\]\(workbench\/.+\) 읽기, \[.+\]\(#\/r\/.+\/c\/.+\)$/)
  // 참고 자료: 고르면 칩, 목록에 없는 것은 글로. Esc는 목록만 닫는다
  const refs = cardBox.getByLabel('참고 자료', { exact: true })
  await refs.pressSequentially('[[Planar')
  await menu.getByRole('option', { name: '개념노트' }).first().waitFor()
  await refs.press('Escape')
  await menu.waitFor({ state: 'detached' })
  await refs.fill('')
  await refs.pressSequentially('@structure')
  await menu.getByRole('option', { name: '문헌' }).first().waitFor()
  await refs.press('Enter')
  await cardBox.locator('[data-ui="첨부 칩"]', { hasText: '문헌 · Doe' }).waitFor()
  await refs.pressSequentially('버릴 자료')
  await refs.press('Enter')
  await cardBox.getByRole('button', { name: '버릴 자료 제거' }).click()
  await refs.pressSequentially('어제 회의')
  await page.screenshot({ path: path.join(out, 'add-refs.png') })
  await cardBox.getByRole('button', { name: '만들고 맡기기' }).click()
  await ui('작업 문서').getByText('까지 본다').first().waitFor()
  const after = await read(decodeURIComponent(new URL(page.url()).hash.split('/k/')[1] ?? ''))
  assert.match(after.v2.sections.plan, /- `n = 12`까지 본다\n\s+- 표\n\n### 완료 조건\n\n먼저 \[/)
  assert.equal(after.references.length, 2)
  assert.match(after.references[0], /^\[@doe\w+\]$/)
  assert.equal(after.references[1], '어제 회의')
  // 문서의 저장소 경로 링크: 노트는 노트 화면으로 간다 (노트 본문의 링크 · 「링크」 칸과 같은 규칙, noteLinks.ts taskLinkRoute).
  // 노트가 아닌 파일이 파일 탭으로 가는 것은 noteLinks.test.ts가 본다
  await ui('요청').locator('a[href^="workbench/"]').click()
  await page.waitForURL(/#\/r\/[^/]+\/w\//)
  await page.locator('[data-ui="노트 본문"]').first().waitFor()
})

// 작업 추가 창에서 만들면 작업과 대화가 생기고 그 작업 문서로 간다 (명세 108 C5)
await caseOf('add', mail.task, async (page, ui) => {
  await page.goto(`${base.href}#/r/${encodeURIComponent(rid)}/tasks`)
  await ui('작업 추가').first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('제목').fill('지수 재기')
  await dialog.getByLabel('목표').fill('L=48에서 지수를 잰다')
  await dialog.getByRole('button', { name: '만들고 맡기기' }).click()
  await ui('작업 문서').getByText('L=48에서 지수를 잰다').first().waitFor()
  const id = decodeURIComponent(new URL(page.url()).hash.split('/k/')[1] ?? '')
  const { v2 } = await read(id)
  assert(v2.chat, '맡은 대화가 없다')
  assert.equal(v2.planBy, 'none')
})

// 수식이 든 글을 골라 대화에 붙이면 수식은 $TeX$로 간다 (12/28 피드백, selectedText.ts). 작업 문서 · 대화 · 작업물이 같은 함수를 쓴다
await caseOf('pick-math', mail.task, async (page, ui) => {
  const first = '간선은 $e \\le 3n-6$개를 넘지 않는다.', display = '$$\\sum_{v} \\deg v = 2e$$', last = '그래서 $\\delta \\le 5$이다.'
  const text = `${first}\n\n${display}\n\n${last}`
  const made = await post(`${R}/task-reports`, { title: '수식을 고를 작업', slug: 'pick-math', summary: '결론', process: text }, 'claude-code')
  const { chat } = await post(`${base.href}api/agent-chats`, { rid, text, write: 'notes' })
  await eventually(async () => (await (await fetch(`${base.href}api/agent-chats/${chat.id}`)).json()).chat.state === 'idle', '수식이 든 대화가 첫 차례를 마치지 않았다')
  const output = '2026-11-30-kempe-sec2'
  await page.route(`**/outputs/${output}/file*`, (r) => r.fulfill({ contentType: 'text/plain; charset=utf-8', body: text }))
  const project = `#/r/${encodeURIComponent(rid)}`
  /** 첫 문단의 「간선은」부터 끝 글까지 고르고 첨부 칸이 받은 글을 읽는다 */
  const pick = async (box, end) => {
    await box.locator('.katex-display').first().waitFor()
    await box.evaluate((root, to) => {
      const find = (word) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        for (let n = walker.nextNode(); n; n = walker.nextNode()) { const at = (n.textContent ?? '').indexOf(word); if (at >= 0 && !n.parentElement?.closest('.katex')) return { n, at } }
        throw new Error(`No text ${word}`)
      }
      const a = find('간선은'), b = find(to)
      getSelection()?.setBaseAndExtent(a.n, a.at, b.n, b.at + to.length)
      a.n.parentElement?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    }, end)
    await page.locator('[data-ui="고른 글 메뉴"] [data-ui="대화에 첨부"]').click()
    await page.locator('[data-ui="고른 글 첨부 칸"]').waitFor()
    return (await page.locator('.record-attached span[title^="간선은"]').getAttribute('title') ?? '').replace(/\n+/g, '\n')
  }
  const all = [first, display, last].join('\n')
  for (const [name, hash, box] of [
    ['task', `${project}/k/${made.taskId}`, ui('과정')],
    ['chat', `#/agent/${chat.id}`, ui('내 지시').first()],
    ['output', `${project}/outputs/${output}`, ui('작업물 탭').locator('.ob-scroll')],
  ]) {
    await page.goto('about:blank')
    await page.goto(`${base.href}${hash}`)
    assert.equal(await pick(box, '이다.'), all, `${name}: 고른 수식이 원문과 다르다`)
    await page.screenshot({ path: path.join(out, `pick-math-${name}.png`) })
  }
  // 한 문장 안의 수식은 줄을 나누지 않는다
  await page.goto('about:blank')
  await page.goto(`${base.href}${project}/k/${made.taskId}`)
  assert.equal(await pick(ui('과정'), '않는다.'), first)
})

await browser.close()
for (const c of checks) console.log(`${c.ok ? 'ok' : 'FAIL'} ${c.name}`)
assert(checks.length > 0, `Unknown or missing test case: ${process.env.RW_TEST_CASE ?? '(all)'}`)
process.exit(checks.every((c) => c.ok) ? 0 : 1)
