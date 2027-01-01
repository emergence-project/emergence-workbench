import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'

// 개념노트의 새 글은 성질마다 제안 하나 (12/28 피드백 「개념노트 성질별 제안 카드」): 에이전트가 빈 틀의 새 개념노트를 채워도 파일은 그대로이고,
// 오른쪽 「수정 검토」 칸은 보고 있는 제안 하나만 펼치며(나머지는 제목 한 줄, 본문에는 태그만), 하나를 정하면 다음 것이 펼쳐지고, 「모두 승인」이 없고,
// 뒤의 것을 먼저 승인해도 본문은 에이전트가 쓴 차례인지. 자리마다 그림을 남긴다.
// pnpm test:browser (browser-check.mjs)가 돌린다. 떠 있는 예제 서버에 대고: node scripts/shots/concept-parts.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/concept-parts.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/concept-parts')
await fs.mkdir(out, { recursive: true })
const get = async (url) => (await fetch(new URL(url, base))).json()
const post = async (url, body) => { const r = await fetch(new URL(url, base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); assert.equal(r.status, 200, `${url} ${await r.clone().text()}`); return r.json() }
assert.equal((await get('api/researches')).sandbox, true, 'Requires a sandbox server')

const PARTS = [
  '1. **Lower bound.** Every graph satisfies $\\omega(G) \\le \\chi(G)$.\n\n**Proof.** The vertices of a clique need different colors. ∎',
  '2. **Subgraphs.** If $H$ is a subgraph of $G$, then\n\n$$\n\\omega(H) \\le \\omega(G).\n$$\n\n**Proof.** A clique of $H$ is a clique of $G$. ∎',
  '3. **Complement.** $\\omega(G)$ is the independence number of the complement.\n\n**Proof.** Edges and non-edges change places. ∎',
]
const made = await post('api/agent-edits/new-concept', { title: 'Clique number', agent: 'claude-code' })
const body = async () => (await get(`api/concepts/${encodeURIComponent(made.id)}`)).body
const empty = await body()
const wrote = await post('api/agent-edits/write', { target: { kind: 'concept', id: made.id }, baseHash: made.hash, agent: 'claude-code', chat: 'sample-parts', edits: [{ old: '## Examples', new: `## Properties\n\n${PARTS.join('\n\n')}\n\n## Examples`, reason: '성질 세 개를 채움' }] })
assert.equal(wrote.suggested, 3)
assert.equal(await body(), empty, 'the note does not change before approval')

const browser = await chromium.launch(chromiumLaunch([]))
let failed = false
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage()
try {
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
  await page.goto(new URL(`#/library/t/${encodeURIComponent(made.id)}`, base).href)
  await page.locator('[data-ui="오른쪽 레일"] button[data-mode="review"]').click()
  const side = page.locator('[data-ui="제안 검토 칸"]'), folded = side.locator('[data-ui="접힌 제안"]'), group = side.locator('.rvp-group', { has: page.locator('.rvp-name') })
  const names = () => side.locator('.rvp-name').allInnerTexts(), opened = () => group.locator('[data-ui="제안"] .rvp-name').allInnerTexts()
  const shownIn = (name) => page.locator('.rv-foreign', { hasText: name }).filter({ visible: true }).count()
  const until = async (what, read) => { let v; for (let i = 0; i < 50; i++) { v = await read(); if (JSON.stringify(v) === JSON.stringify(what)) return; await page.waitForTimeout(100) } assert.deepEqual(v, what) }

  // 1. 하나만 펼치고 나머지는 이름만. 본문에도 펼친 것만 보인다. 「모두 승인」이 없다
  await folded.nth(1).waitFor()
  await until(['Lower bound', 'Subgraphs', 'Complement'], names)
  await until(['Lower bound'], opened)
  assert.equal(await group.locator('[data-ui="승인 버튼"]').count(), 0, 'no approve-all while suggestions are folded')
  assert(await shownIn('Every graph satisfies'), 'the open one is in the note')
  assert.equal(await shownIn('is a subgraph of') + await shownIn('independence number'), 0, 'folded ones are not')
  await page.mouse.move(700, 880)
  await page.screenshot({ path: path.join(out, 'one-open.png') })

  // 2. 접힌 줄을 누르면 그것이 펼쳐지고 보던 것이 접힌다. 글쇠로도 읽지 않고 승인하지 못한다
  await folded.last().focus()
  await page.keyboard.press('ControlOrMeta+Enter')
  await until(['Complement'], opened)
  assert.equal(await body(), empty, 'the shortcut on a folded row only opens it')
  assert.equal(await shownIn('Every graph satisfies'), 0)

  // 3. 뒤의 것부터 승인해도 쓴 차례로 놓이고, 다음 제안이 펼쳐진다
  await group.locator('[data-ui="제안 받기"]').click()
  await until(['Subgraphs'], opened)
  await until(['Lower bound', 'Subgraphs'], names)
  await group.locator('[data-ui="제안 받기"]').click()
  await until(true, async () => (await body()).includes('A clique of $H$'))
  await page.screenshot({ path: path.join(out, 'last-one.png') })
  // 하나만 남으면 접을 것이 없다
  await until(0, () => folded.count())
  await side.locator('[data-ui="제안"]', { hasText: 'Every graph satisfies' }).locator('[data-ui="제안 받기"]').click()
  await until(true, async () => (await body()).includes(PARTS.join('\n\n')))
  assert.deepEqual((await body()).match(/^## .*$/gm), ['## Definition', '## Properties', '## Examples', '## Applications'], 'the added section is between Definition and Examples')

  // 4. 같은 절에 똑같은 문단이 둘이면, 지우자고 한 둘째 것에만 취소선이 있고 승인하면 그것이 지워진다 (1/2)
  const twin = await post('api/agent-edits/new-concept', { title: 'Twin paragraphs', agent: 'claude-code' })
  const url = `api/concepts/${encodeURIComponent(twin.id)}`, TWIN = '# Twin paragraphs\n\nFirst definition.\n\nThe same figure.\n\nSecond definition.\n\nThe same figure.\n\nLast remark.\n'
  const send = async (method, to, data) => { const r = await fetch(new URL(to, base), { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }); assert.equal(r.status, 200, `${to} ${await r.clone().text()}`); return r.json() }
  await send('PUT', url, { body: TWIN, baseHash: (await get(url)).hash })
  const doc = (await get(url)).hash
  await send('PATCH', 'api/researches/_library/docs/head', { doc: twin.id, patch: { review: 'ok' }, baseHash: doc })
  const twinBody = async () => (await get(url)).body.trim()
  const asked = await post('api/agent-edits/write', { target: { kind: 'concept', id: twin.id }, baseHash: (await get(url)).hash, agent: 'claude-code', chat: 'sample-twin', edits: [{ old: 'Second definition.\n\nThe same figure.\n\n', new: 'Second definition.\n\n', reason: '겹친 문단을 지움' }] })
  assert.equal(asked.suggested, 1)
  assert.equal(await twinBody(), TWIN.trim(), 'a checked note does not change before approval')
  await page.goto(new URL(`#/library/t/${encodeURIComponent(twin.id)}`, base).href)
  await page.locator('p', { hasText: 'Last remark.' }).first().waitFor()
  if (!await side.isVisible()) await page.locator('[data-ui="오른쪽 레일"] button[data-mode="review"]').click()
  const same = page.locator('.ob-md p', { hasText: 'The same figure.' }).filter({ visible: true })
  await until([false, true], () => same.evaluateAll((l) => l.filter((p) => !p.closest('[data-ui="제안 검토 칸"]')).map((p) => p.matches('.rv-del, .rv-del-block') || !!p.querySelector('.rv-del'))))
  await page.screenshot({ path: path.join(out, 'twin.png') })
  await side.locator('[data-ui="제안"]', { hasText: '겹친 문단을 지움' }).locator('[data-ui="제안 받기"]').click()
  await until(TWIN.replace('Second definition.\n\nThe same figure.\n', 'Second definition.\n').trim(), twinBody)
  console.log('concept-parts: 통과')
} catch (e) {
  failed = true
  console.error(e)
  await page.screenshot({ path: path.join(out, 'failed.png') }).catch(() => {})
} finally { await browser.close() }
if (failed) process.exit(1)
