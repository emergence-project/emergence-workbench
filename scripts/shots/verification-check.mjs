import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { chromiumLaunch } from './boxed.mjs'
import { seedVerification } from './verification.mjs'

// 기계 검증 (명세 123의 C4)을 진짜 서버(예제 모드)에 대고 본다: 세부정보에서 한 판정이 작업 · 표 · 노트의 블록 띠에 보이고, 작업에서 한 판정이 세부정보에 보이는지, 블록을 맡기면 작업에 주장이 하나 생기는지. 확장을 끄면 띠가 비는지.
// pnpm test:browser (browser-check.mjs)의 맨 끝에서 돈다: 확장과 형식 2 쓰기를 켠다.
// 이미 떠 있는 예제 서버에 대고: node scripts/shots/verification-check.mjs <url> [그림 폴더]
assert(process.argv[2], 'Usage: node scripts/shots/verification-check.mjs <loopback-sandbox-url> [output-directory]')
const base = new URL(process.argv[2])
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
const out = path.resolve(process.argv[3] ?? 'shots/verification-check')
await fs.mkdir(out, { recursive: true })
const registry = await (await fetch(`${base.href}api/researches`)).json()
assert.equal(registry.sandbox, true, 'Requires a sandbox server')
const { id: rid, path: repo } = registry.researches[0]
await seedVerification(base.href, repo)
// 다른 노트에 끼워 넣은 블록에도 원래 블록의 상태가 보이는지
await fs.mkdir(path.join(repo, 'workbench/notes/inset'), { recursive: true })
await fs.writeFile(path.join(repo, 'workbench/notes/inset/note.md'), '# Inset\n\n![[Small planar colorings#^a1b2c]]\n')
await fs.writeFile(path.join(repo, 'workbench/notes/inset/note.yaml'), 'name: Inset\n')

const TASK = '2026-10-08-coloring-lemmas', R = `${base.href}#/r/${encodeURIComponent(rid)}`
const note = (name) => `${R}/w/${encodeURIComponent(`workbench/notes/${name}/note.md`)}`
const claim = async (id) => (await (await fetch(`${base.href}api/researches/${encodeURIComponent(rid)}/tasks/${TASK}`)).json()).task.v2.claims.find((c) => c.id === id)
async function eventually(fn, message) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)) }
  throw new Error(message)
}

const browser = await chromium.launch(chromiumLaunch([]))
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(10_000)
await page.addInitScript(() => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })) } catch { /* ignore */ } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const ui = (n) => page.locator(`[data-ui="${n}"]`)
const pane = ui('블록 세부정보 내용')
const band = (n) => page.locator(`.nb[data-n="${n}"] [data-ui="블록 띠 상태"]`)
const shows = (loc, text, what) => eventually(async () => (await loc.count()) === 1 && (await loc.innerText()).includes(text), `${what}: 「${text}」이(가) 보이지 않는다`)
try {
  // 노트의 띠: 맡긴 블록만 상태를 보이고, 누르면 세부정보
  await page.goto(note('small-planar-colorings'))
  await shows(band(0), '판정 대기', '띠')
  await shows(band(2), '반례 있음', '띠')
  assert.equal(await band(4).count(), 0, '검증 전인 블록의 띠에는 상태가 없다')
  await page.screenshot({ path: path.join(out, 'note.png') })
  await band(0).click()
  await pane.locator('[data-ui="주장 카드"][data-ui-item="C-01"]').waitFor()
  // 칸의 폭 안에 단추가 다 들어온다 (좁은 칸에서 승인이 잘린 적이 있다)
  for (const n of ['주장 의견', '주장 승인']) assert(await pane.locator(`[data-ui="${n}"]`).evaluate((e) => e.getBoundingClientRect().right <= (e.closest('[data-ui="블록 세부정보 내용"]') ?? e).getBoundingClientRect().right), `${n} 단추가 칸 밖으로 나갔다`)
  // 계산의 결과에는 근거의 세기(표본인지, 쓴 조건)가 붙는다
  for (const text of ['반례 없음 · 표본', '식 확인됨', '쓴 조건: v >= 3']) await shows(pane.locator('[data-ui="주장 카드"]'), text, '주장의 근거')
  await page.screenshot({ path: path.join(out, 'judge.png') })

  // 세부정보에서 승인 → 작업 파일 · 칸 · 띠
  await pane.locator('[data-ui="주장 승인"]').click()
  await eventually(async () => (await claim('C-01')).verdict === 'approve', '세부정보의 승인이 작업에 적히지 않았다')
  await shows(pane.locator('.vf-title [data-ui="블록 상태"]'), '승인', '세부정보')
  await shows(band(0), '승인', '띠')

  // 세부정보에서 의견 → 작업
  await band(2).click()
  await pane.locator('[data-ui="주장 카드"][data-ui-item="C-03"]').waitFor()
  await shows(pane.locator('[data-ui="주장 카드"]'), '반례: the Errera graph', '반례의 근거')
  await pane.locator('[data-ui="주장 의견"]').click()
  await pane.locator('[data-ui="주장 의견 칸"] textarea').fill('반례를 그림으로도 보여 주세요')
  await page.keyboard.press('Meta+Enter')
  await eventually(async () => (await claim('C-03')).reason === '반례를 그림으로도 보여 주세요', '세부정보의 의견이 작업에 적히지 않았다')
  await shows(band(2), '고칠 것', '띠')
  await page.screenshot({ path: path.join(out, 'judged.png') })

  // 작업에서 한 판정 → 세부정보와 띠
  await pane.locator('[data-ui="작업에서 보기"]').click()
  const card = page.locator('[data-ui="작업 문서"] [data-ui="주장 카드"][data-ui-item="C-02"]')
  await card.waitFor()
  assert.equal(await page.locator('[data-ui="작업 문서"] [data-ui="주장 카드"][data-ui-item="C-01"] [data-ui="주장 상태"]').innerText(), '승인', '작업 문서에 세부정보의 승인이 보인다')
  await page.locator('[data-ui="작업 문서"] [data-ui="주장 카드"][data-ui-item="C-01"] [data-ui="실행 칩"]').last().click()
  await shows(ui('실행 자세히'), '쓴 조건: v >= 3', '실행 자세히')
  await page.screenshot({ path: path.join(out, 'runs.png') })
  await card.locator('[data-ui="주장 승인"]').click()
  await page.goto(note('small-planar-colorings'))
  await shows(band(1), '승인', '작업에서 다시 승인한 블록의 띠')

  // 검증 전인 블록을 맡긴다 → 주장 하나가 든 작업과 새 대화, 노트의 이름표, 띠의 「검증 중」
  await page.locator('.nb[data-n="4"] .nb-more').click()
  await page.getByRole('menuitem', { name: '세부정보' }).click()
  await pane.locator('[data-ui="블록 맡기기"]').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('덧붙일 말').fill('유한 그래프만 봐 주세요')
  await page.screenshot({ path: path.join(out, 'hand-over.png') })
  await dialog.locator('[data-ui="블록 맡기기 보내기"]').click()
  await dialog.waitFor({ state: 'detached' })
  await shows(band(4), '검증 중', '맡긴 블록의 띠')
  await pane.locator('[data-ui="주장 카드"][data-ui-item="C-01"]').waitFor()
  assert.equal(await pane.locator('[data-ui="블록 맡기기"]').count(), 0, '맡긴 블록은 다시 맡기지 않는다')
  await page.screenshot({ path: path.join(out, 'handed.png') })
  const handed = (await (await fetch(`${base.href}api/researches/${encodeURIComponent(rid)}/verification`)).json()).blocks.find((b) => b.n === 4 && b.doc.includes('small-planar'))
  const made = (await (await fetch(`${base.href}api/researches/${encodeURIComponent(rid)}/tasks/${handed.claim.task}`)).json()).task
  assert(made.v2.chat, '맡은 대화가 없다')
  assert.deepEqual(made.v2.claims.map((c) => [c.id, c.block]), [['C-01', handed.label]])
  assert(made.v2.sections.plan.includes('유한 그래프만 봐 주세요'))
  assert((await fs.readFile(path.join(repo, 'workbench/notes/small-planar-colorings/note.md'), 'utf8')).includes(`<!-- rw-claim: ${handed.label} -->`))

  // 승인한 뒤 글과 참조한 블록을 고치면 「다시 확인」이고, 승인한 글(git 이력)과 지금 글을 겹쳐 보인다. 다시 승인하면 사라진다
  const noteFile = path.join(repo, 'workbench/notes/small-planar-colorings/note.md')
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args])
  git('init', '-q') // 예제 연구에는 git이 없을 수 있다. 있으면 그대로 둔다
  git('add', noteFile); git('commit', '-qm', 'Approved note', '--', noteFile)
  const text = await fs.readFile(noteFile, 'utf8')
  await fs.writeFile(noteFile, text.replace('Every finite planar graph $G$ satisfies $\\chi(G) \\le 5$', 'Every planar graph $G$, finite or not, satisfies $\\chi(G) \\le 6$').replace('of degree at most $5$', 'of degree at most $5$ and no loops'))
  await shows(band(0), '다시 확인', '고친 블록의 띠')
  await band(0).click()
  const compared = pane.locator('[data-ui="견준 글"]')
  await eventually(async () => (await compared.count()) === 2, '블록과 참조한 블록을 견주어 보이지 않는다')
  assert.match(await compared.first().locator('.nh-del').first().innerText(), /finite/)
  assert.match(await compared.first().locator('.nh-ins').first().innerText(), /finite or not/)
  assert.equal(await compared.first().locator('.nh-ins.katex, .nh-ins .katex').count(), 1, '바뀐 수식을 칠하지 않았다')
  assert.match(await compared.nth(1).locator('.nh-ins').innerText(), /and no loops/)
  await page.screenshot({ path: path.join(out, 'compare.png') })
  await pane.getByRole('radio', { name: '승인한 글' }).click()
  assert.match(await pane.locator('[data-ui="블록 글"]').first().innerText(), /^Every finite planar graph/)
  await pane.locator('[data-ui="주장 승인"]').click()
  await shows(band(0), '승인', '다시 승인한 블록의 띠')
  await eventually(async () => (await compared.count()) === 0, '다시 승인했는데 견준 글이 남았다')

  // 검사 명령 (C5 · C7): 폴더를 만들고 허락하고, 도구를 고치면 다시 묻는다. 결과는 앱이 적은 그대로일 때만 보인다
  await page.goto(`${R}/verification`)
  await ui('검사 설정 열기').first().click()
  await ui('검증 코드 폴더 만들기').click()
  await ui('검사 명령 허락하기').waitFor()
  assert.match(await ui('검사 명령의 파일').innerText(), /verification\/tools\/check\.sh/)
  await page.screenshot({ path: path.join(out, 'check-settings.png') })
  await ui('검사 명령 허락하기').click()
  await ui('검사 명령 허락 거두기').waitFor()
  await fs.appendFile(path.join(repo, 'verification/tools/check.sh'), '\n# changed\n')
  await page.reload()
  await ui('검사 설정 열기').first().click()
  await ui('검사 명령 허락하기').waitFor()
  assert.match(await ui('검사 명령의 파일').innerText(), /check\.sh 바뀜/)
  await page.screenshot({ path: path.join(out, 'check-changed.png') })
  await ui('검사 명령 허락하기').click()
  await ui('검사 명령 허락 거두기').waitFor()
  await ui('검사 설정 닫기').click()
  // 꾸러미가 있는 프로젝트: 받기 전에 크기를 보이고, 받기 전에는 검사하지 못한다 (진짜 받기는 하지 않는다)
  const manifest = path.join(repo, 'verification/lean/lake-manifest.json'), plain = await fs.readFile(manifest, 'utf8')
  await fs.writeFile(manifest, JSON.stringify({ version: '1.1.0', packages: [{ name: 'Cli', type: 'git', url: 'https://github.com/leanprover/lean4-cli', rev: 'a'.repeat(40), inputRev: 'main' }, { name: 'mathlib', type: 'git', url: 'https://github.com/leanprover-community/mathlib4', rev: 'b'.repeat(40), inputRev: 'v4.36.0' }] }))
  await page.reload()
  await ui('검사 설정 열기').first().click()
  await shows(ui('Lean 라이브러리'), '약 8GB', '받을 라이브러리의 크기')
  await ui('검사 명령 허락하기').click()
  await ui('검사 명령 허락 거두기').waitFor()
  assert(await ui('검사하기').isDisabled(), '라이브러리를 받기 전에 검사를 시작할 수 있다')
  await page.screenshot({ path: path.join(out, 'check-library.png') })
  await fs.writeFile(manifest, plain)
  await ui('검사 설정 닫기').click()
  // 이 검사는 격리 안에서 돌아 명령의 격리를 또 띄우지 못한다: 앱이 적은 결과와 그 봉인을 예제의 설정 폴더에 넣는다 (돌리기는 check.test.ts가 본다)
  const ledger = path.join(path.dirname(repo), 'config/verification/checks.json')
  const item = (label, stage, statement, more = {}) => ({ label, name: `Coloring.${label}`, file: 'verification/lean/Verification.lean', line: 1, statement, stage, assumes: [], axioms: [], ...more })
  const result = `${JSON.stringify({ format: 1, at: '2026-10-09T03:00:00.000Z', print: 'x', code: 'x', report: { version: 1, problems: [], items: [
    item('b2c3d', 'proved', 'theorem exists_degree_le_five (G : PlanarGraph) :\n  ∃ v : G.V, G.degree v ≤ 5'), item('a1b2c', 'conditional', 'theorem five_colors (h : KempeSwap) (G : PlanarGraph) :\n  G.Colorable 5', { assumes: ['KempeSwap'] })] } })}\n`
  await fs.mkdir(path.join(repo, 'workbench/verification'), { recursive: true })
  await fs.writeFile(path.join(repo, 'workbench/verification/lean.json'), result)
  const kept = JSON.parse(await fs.readFile(ledger, 'utf8'))
  await fs.writeFile(ledger, JSON.stringify({ ...kept, [rid]: { ...kept[rid], seal: createHash('sha256').update(result).digest('hex') } }))
  await page.goto(note('small-planar-colorings'))
  await page.reload()
  await band(0).click()
  await shows(ui('Lean 단계'), '조건부', '가정이 남은 Lean 증명')
  await ui('Lean 문장').scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(out, 'lean.png') })
  await fs.writeFile(path.join(repo, 'workbench/verification/lean.json'), result.replace('"conditional"', '"proved"'))
  await page.reload()
  await band(0).click()
  await ui('블록 Lean 증명').waitFor()
  await eventually(async () => /앱이 적은 것과 다릅니다/.test(await ui('블록 Lean 증명').innerText()), '고친 결과 파일을 알리지 않는다')
  assert.equal(await ui('Lean 단계').count(), 0, '손으로 고친 결과를 보였다')

  // 뜻 점검 (차례 4): 새 대화에 맡기고, 그 대화가 보고하면 검증한 식과 갈리는 점이 보인다. 예제의 대화는 가짜라 보고는 여기서 보낸다
  await fs.writeFile(path.join(repo, 'workbench/verification/lean.json'), result)
  await page.reload()
  await band(0).click()
  await shows(ui('블록 뜻 점검'), '안 함', '점검하기 전')
  await ui('뜻 점검 맡기기').click()
  await page.screenshot({ path: path.join(out, 'meaning-start.png') })
  const opened = page.waitForResponse((r) => r.url().endsWith('/verification/meaning/start'))
  await ui('뜻 점검 보내기').click()
  const { chat } = await (await opened).json()
  const told = await fetch(`${base.href}api/researches/${encodeURIComponent(rid)}/verification/meaning`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-agent': 'claude-code' }, body: JSON.stringify({ chat, label: 'a1b2c', result: 'different', statement: 'If Kempe swaps are valid, every **loopless** finite planar graph $G$ satisfies $\\chi(G) \\le 5$.', differences: ['The Lean statement excludes loops. Should the theorem say so?'] }) })
  assert(told.ok, await told.text())
  await shows(ui('뜻 점검 결과'), '다름', '뜻 점검의 결과')
  await shows(ui('갈리는 점'), 'excludes loops', '갈리는 점')
  assert.equal(await ui('검증한 식').locator('.katex').count() > 0, true, '검증한 식을 수식으로 그리지 않았다')
  await ui('검증한 식').scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(out, 'meaning.png') })

  // 끼워 넣은 블록
  await page.goto(note('inset'))
  // 판정의 때는 분까지만 적혀, 분이 바뀐 뒤에 온 「다름」이면 「다시 확인」이다
  await eventually(async () => /승인|다시 확인/.test(await page.locator('.nb[data-embed="0"] [data-ui="블록 띠 상태"]').innerText()), '끼워 넣은 블록의 띠에 원래 블록의 상태가 없다')
  await page.screenshot({ path: path.join(out, 'inset.png') })

  // 범위 「모두」 (차례 7): 프로젝트 열이 생긴다
  await page.goto(`${R}/verification`)
  await page.locator('[data-ui="범위 고르기"]').selectOption('all')
  await page.locator('[data-ui="상태 고르기"]').selectOption('all')
  await ui('블록 줄').first().waitFor()
  await shows(page.locator('[data-ui="블록 표 머리"]').first(), '프로젝트', '범위 「모두」의 표 머리')
  await page.screenshot({ path: path.join(out, 'all-projects.png') })
  await page.locator('[data-ui="범위 고르기"]').selectOption('project')

  // 묶어 보기와 보관 (차례 7): 태그로 묶으면 태그마다 나오고, 보관한 블록은 「보관함」에서 되돌린다
  await page.goto(`${R}/verification`)
  await page.locator('[data-ui="상태 고르기"]').selectOption('all')
  const total = await ui('블록 수').innerText()
  await page.locator('[data-ui="묶기 고르기"]').selectOption('tag')
  await ui('블록 묶음').first().waitFor()
  assert.equal(await ui('블록 수').innerText(), total, '묶으면 전체 수가 달라진다')
  await page.screenshot({ path: path.join(out, 'grouped.png') })
  await page.locator('[data-ui="묶기 고르기"]').selectOption('none')
  await page.locator('[data-ui="블록 줄"][data-ui-item="A vertex of small degree"]').click()
  const paneArchive = pane.locator('[data-ui="블록 보관"]')
  await eventually(async () => (await pane.locator('.vf-title').innerText()).includes('A vertex of small degree'), '고른 블록이 열리지 않는다')
  await paneArchive.click()
  await shows(paneArchive, '복원', '보관한 블록의 단추')
  await page.screenshot({ path: path.join(out, 'archived.png') })
  await paneArchive.click()
  await shows(paneArchive, '보관함에 넣기', '되돌린 블록의 단추')

  // 확장을 끄면 띠가 빈다
  const off = await fetch(`${base.href}api/plugins/verification`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ installed: false }) })
  assert(off.ok)
  await eventually(async () => (await ui('블록 띠 상태').count()) === 0, '확장을 껐는데 띠에 상태가 남았다')
  assert.deepEqual(errors, [])
  console.log('verification: ok')
} catch (e) {
  await page.screenshot({ path: path.join(out, 'fail.png') }).catch(() => {})
  console.error(e)
  process.exitCode = 1
} finally { await browser.close() }
