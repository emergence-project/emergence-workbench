// pnpm shots — 개발용 예제 모드(매번 임시 폴더에 새로 만드는 예제, sample-dir.mjs)로 앱을 띄워 주요 화면을 찍고, 화면마다 오류 없이 그려지는지 확인한다.
//   찍은 그림: shots/<화면>.png (저장소에 넣지 않는다). 하나라도 오류가 나면 실패로 끝난다.
//   실제 연구 저장소·~/.config는 쓰지 않는다 (RW_SANDBOX=1).
//   브라우저: CHROMIUM_PATH, 없으면 playwright-core가 아는 chromium (CI는 실행기에 깔린 Chrome).
//   셸 격리 안에서는 헤드리스 셸로 찍는다 (boxed.mjs).
//   SHOTS_BROWSER=webkit이면 WebKit(Safari 엔진)으로 찍는다: 데스크톱 앱 엔진 확인용 (npx playwright install webkit 먼저).
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright-core'
import { ACCOUNT_SYNC, fakeAccountSync, fakePersonalRepo, showAccountSync } from './account-sync.mjs'
import { asMacWindow, expectedRefusal, macWindow, seedAppLink, serverPhones } from './app-link.mjs'
import { dropWriteCopies, seedWriteCopies } from './write-copies.mjs'
import { boxedServerEnv, chromiumLaunch, isBoxed, serverArgs } from './boxed.mjs'
import { freePort } from './free-port.mjs'
import { PHONE_ASKS, phoneAsks } from './phone-asks.mjs'
import { phoneFit } from './phone-fit.mjs'
import { parseShotOptions, screenScheme, SHOTS_HELP } from './options.mjs'
import { PHONE_SCREENS, selectScreens } from './screens.mjs'
import { sampleDir } from './sample-dir.mjs'
import { clearAgentEdits, seedAgentEdits, seedConceptTalk, seedEditTalk, seedLongEdit } from './agent-edits.mjs'
import { seedChanges, seedBlockHistory, seedNoteHistory } from './changes.mjs'
import { endTaskDocs, openCanonCard, openMain, seedTaskDocs } from './task-docs.mjs'
import { seedOutputTask, seedTaskList } from './task-list.mjs'
import { seedVerification } from './verification.mjs'
import { appDocsReply, entrustReply, historyReply, specClaimsReply } from './app-docs.mjs'
import { texPackagesShot, texShot } from './tex.mjs'
import { showOlder } from './chat-older.mjs'
import { seedChatRecords } from './chat-records.mjs'
import { showStopped } from './chat-stopped.mjs'
import { bareIcons } from './icon-lines.mjs'
import { seedPartRecord } from './record-part.mjs'
import { showCommentCrop } from './comment-crop.mjs'
import { showCloud } from './cloud-chat.mjs'
import { dropTerminalResult, showTerminalResult } from './terminal-result.mjs'
import { moveStudyDays } from './study-days.mjs'
import { pickStudyText, showStudyAsk, showStudyChats } from './study-asks.mjs'
import { showMerge } from './merge-sample.mjs'
import { emptyTurnLists, failTurnLists, unreadProblem, unreadRefusal } from './turns-empty.mjs'
import { askingChats } from './turns-reply.mjs'

/** 개념노트 제안 화면들 (screens.mjs). 예제 제안은 fixtures/knowledge/agent-suggestions.json (영어는 fixtures/en의 같은 경로) */
const CONCEPT_SUGGESTION_SHOTS = ['knowledge-suggestion-pane', 'knowledge-suggestion-parts', 'knowledge-suggestion-answering', 'knowledge-suggestion-review', 'knowledge-suggestion-check']
const conceptSuggestions = (lang) => JSON.parse(fs.readFileSync(new URL(`../../fixtures/${lang === 'en' ? 'en/' : ''}knowledge/agent-suggestions.json`, import.meta.url), 'utf8'))

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.resolve(process.env.SHOTS_DIR ?? path.join(root, 'shots'))

const options = parseShotOptions(process.argv.slice(2))
if (options.help) { console.log(SHOTS_HELP); process.exit(0) }
// SHOTS_ONLY=이름,이름: 그 화면만 찍는다 (고친 화면만 빨리 다시 볼 때. 앞 화면이 남긴 상태에 기대는 화면은 전체를 찍어야 같다)
const only = new Set((process.env.SHOTS_ONLY ?? '').split(',').map((x) => x.trim()).filter(Boolean))
const SCREENS = selectScreens(options.sample).filter(([name]) => !only.size || only.has(name))
/** 모든 화면 뒤에 따로 찍는 것 (아래 「보관함의 중앙 묶음」) */
const LAST = 'agent-archive-central'
const taken = []
const PHONES = PHONE_SCREENS.filter(([name]) => !only.size || only.has(name))
console.log(`화면 검사: ${options.viewport.width}×${options.viewport.height}${options.scale === 1 ? ' · 1x' : ''} · ${options.theme} · ${options.sample} · ${SCREENS.length}개`)

/** 중앙의 컨텍스트 항목별 몫 (12/2, 시안 J 안 a의 수): 쓴 양 86k / 압축 창 183k(중앙 15% · 모델 창 100만 → 압축 선 150k + 버퍼 33k) */
const sampleBreakdown = (at) => ({
  at, total: 86_000, window: 183_000, threshold: 150_000,
  parts: [
    { key: 'system-prompt', kind: 'used', tokens: 9_200 }, { key: 'system-tools', kind: 'used', tokens: 9_600 }, { key: 'mcp-tools', kind: 'used', tokens: 6_200 },
    { key: 'mcp-instructions', kind: 'used', tokens: 1_900 }, { key: 'skills', kind: 'used', tokens: 2_400 }, { key: 'agents', kind: 'used', tokens: 300 },
    { key: 'memory', kind: 'used', tokens: 0 }, { key: 'messages', kind: 'used', tokens: 56_400 },
    { key: 'mcp-tools', kind: 'deferred', tokens: 41_000 }, { key: 'system-tools', kind: 'deferred', tokens: 7_800 },
    { key: 'buffer', kind: 'buffer', tokens: 33_000 }, { key: 'free', kind: 'free', tokens: 64_000 },
  ],
  mcp: [{ name: 'emergence-workbench', tokens: 5_400, count: 61 }, { name: 'calendar', tokens: 800, count: 3 }],
  skills: [{ name: 'pdf', tokens: 900 }, { name: 'docx', tokens: 700 }, { name: 'xlsx', tokens: 500 }, { name: 'pptx', tokens: 300 }],
  agents: [{ name: 'Explore', tokens: 300 }],
})

/** 환경의 폴더 예제 (명세 138): 프로젝트 환경에 읽는 폴더 · 수정하는 폴더 · 쓰이지 않는 폴더 하나씩, 적은 사이트 셋과 되풀이해 막힌 일 둘. walls = 격리가 걸리는지 */
const ALL_SITES = { all: true, packages: true, sites: [] }
const envFoldersShot = (en, walls) => ({ home: '/Users/me', envs: [
  { env: 'central', walls, folders: [], net: ALL_SITES, blocked: [] },
  { env: 'project', walls, folders: [
    { path: '/Users/me/data/graph-measurements', access: 'read' },
    { path: '/Users/me/Documents/drafts/list-coloring-figures', access: 'write' },
    { path: '/Volumes/lab/archive-2025', access: 'read', problem: en ? 'This folder does not exist' : '폴더가 없습니다' },
  ], net: { all: false, packages: true, sites: ['arxiv.org', '*.wikipedia.org', 'oeis.org'] }, blocked: [
    { program: 'python3', place: '/Users/me/data/raw-tables', count: 6, at: '2026-12-25T00:00:00.000Z' },
    { program: 'curl', place: 'api.crossref.org', count: 3, at: '2026-12-25T00:00:00.000Z' },
  ] },
  { env: 'app', walls, folders: [], net: ALL_SITES, blocked: [] },
] })
/** 환경의 도구 (명세 138): MCP 서버가 많을 때 */
/** 앱 밖 에이전트가 중앙에 전한 말과 허락 카드 (명세 195 PR 3): 대화 하나의 응답만 만들어 준다
 * @param {import('playwright-core').Page} p @param {boolean} en */
const outsideCardShot = async (p, en) => {
  const id = 'shot-outside-central', by = 'Claude Code', at = (/** @type {number} */ m) => new Date(Date.now() - m * 60_000).toISOString()
  const items = [
    { kind: 'user', at: at(6), relayed: true, outside: by, text: en ? 'Which work is running now?' : '지금 도는 일과 기다리는 일을 알려 줘.' },
    { kind: 'text', at: at(5), text: en ? 'Nothing is running. One pull request waits for your review.' : '도는 일은 없습니다. 검토를 기다리는 PR이 하나 있습니다.' },
    { kind: 'user', at: at(3), relayed: true, outside: by, text: en ? 'Fix the typo in the notification text.' : '알림 글의 오타를 고쳐 줘.' },
    { kind: 'text', at: at(2), text: en ? 'The card below waits for your permission.' : '이 일을 맡길 대화를 열지 아래 카드에서 정해 주세요.' },
    { kind: 'outside', at: at(2), id: 'shot-outside', by, text: en ? 'Find and fix the typo in the notification text, then open a pull request.' : '알림 글의 오타를 찾아 고치고 PR을 엽니다.', open: { role: 'app', title: en ? 'Fix the notification typo' : '알림 글 오타 고치기' } },
  ]
  const row = { id, rid: '_central', title: en ? 'Central' : '중앙', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', claims: [], changed: [], added: 0, removed: 0, created: at(9), updated: at(2) }
  await p.route(/\/api\/agent-chats\/shot-outside-central\/prs$/, (route) => route.fulfill({ json: { prs: [] } }))
  await p.route(/\/api\/agent-chats\/shot-outside-central$/, (route) => route.fulfill({ json: { chat: { ...row, items, always: [], todos: [] } } }))
}
/** 이 앱을 부르는 에이전트 (명세 195): 줄마다 다른 상태. 나머지 칸은 예제 서버의 답 그대로
 * @param {import('playwright-core').Page} p */
const outsideShot = async (p) => {
  const at = new Date(Date.now() - 3 * 60_000).toISOString(), ago = (/** @type {number} */ m) => new Date(Date.now() - m * 60_000).toISOString()
  await p.route(/\/api\/setup$/, async (route) => {
    const v = await (await route.fetch()).json()
    /** @type {Record<string, object>} */
    const states = { 'claude-desktop': { registered: true, at: null }, 'claude-code': { registered: true, at }, codex: { registered: true, at }, antigravity: { registered: true, at }, grok: { installed: false, registered: false, at: null } }
    const perms = { at, allowed: true, projects: true, library: true, chats: false, write: false, say: false, scope: null }
    await route.fulfill({ json: { ...v, agents: v.agents.map((/** @type {{ key: string }} */ a) => ({ ...a, ...states[a.key] })), outside: { on: true, companies: [{ ...perms, key: 'anthropic', chats: true, write: true, say: true }, { ...perms, key: 'openai', allowed: false }, { ...perms, key: 'google', projects: false }, { ...perms, key: 'xai', at: null }, { ...perms, key: 'other', at: null, allowed: false }] } } })
  })
  const row = { company: 'anthropic', agent: 'claude-code' }
  await p.route(/\/api\/setup\/outside\/log/, (route) => route.fulfill({ json: { more: true, rows: [
    { ...row, id: '1', at: ago(3), tool: 'note_edit', area: 'projects', write: true, project: 'sample-research', what: 'coloring.md' },
    { ...row, id: '2', at: ago(4), tool: 'chat_read', area: 'chats', what: 'five color' },
    { id: '5', at: ago(6), company: 'anthropic', set: { perm: 'chats', to: true } },
    { ...row, id: '3', at: ago(7), tool: 'chat_list', area: 'chats', result: 'refused' },
    { id: '4', at: ago(9), company: 'anthropic', set: { perm: 'chats', to: false } },
  ] } }))
}
const envToolsShot = () => ({ canEdit: true, servers: ['airtable', 'arxiv', 'asana', 'calendar', 'crossref', 'figma', 'github', 'jupyter', 'notion', 'oeis', 'sagemath', 'zotero'].map((name, i) => {
  const url = i % 3 === 1, envs = ['arxiv', 'crossref', 'zotero'].includes(name) ? ['project', 'app'] : name === 'github' ? ['app'] : []
  return { name, type: url ? 'http' : 'stdio', where: url ? `mcp.${name}.org` : i % 2 ? 'uvx' : 'npx', keys: [], use: envs.length === 2 ? 'all' : envs[0] ?? 'off', envs }
}) })
/** 길어진 목록 (명세 138, 12/25 승인 시안): 폴더 24개와 사이트 24개 */
const envLongShot = (en) => {
  const view = envFoldersShot(en, true)
  const names = ['adjacency-tables', 'bibliography', 'chromatic-runs', 'coloring-cache', 'degree-sequences', 'discharging-rules', 'edge-lists', 'figures-2024', 'figures-2025', 'graph-catalogue', 'kempe-chains', 'lecture-notes', 'measurements', 'minor-search', 'planar-samples', 'random-graphs', 'reading-group', 'scanned-papers', 'solver-output', 'triangulations', 'unavoidable-sets']
  const sites = ['api.crossref.org', 'archive.org', 'combinatorics.org', 'dblp.org', 'doi.org', 'export.arxiv.org', 'github.com', 'gitlab.com', 'houseofgraphs.org', 'huggingface.co', 'jstor.org', 'leanprover.github.io', 'mathoverflow.net', 'networkx.org', 'numdam.org', 'openalex.org', 'pypi.org', 'sagemath.org', 'semanticscholar.org', 'zbmath.org', 'zenodo.org']
  view.envs[1]?.folders.push(...names.map((n, i) => ({ path: `/Users/me/data/${n}`, access: i % 5 === 0 ? 'write' : 'read' })))
  view.envs[1]?.net.sites.push(...sites)
  return view
}

/** 작업 현황의 「작업 목록」 예제 (명세 127 PR 2. 중앙의 것에는 급함 하나 · 나중 하나, 2027-01-01): 진행 중 하나(지금까지 한 말을 모두 이음)와 시작 전 여럿 (첫 하나만 보이고 나머지는 「나머지 n개 ›」에 접힌다, 12/25). central = 중앙이 맡긴 대화의 id: 하나를 맡은 작업(「대화 열기 ›」)과 둘을 맡은 작업(접힌 상자, 12/27) */
const sampleWork = (en, central) => ({ items: central ? [
  { title: en ? 'Fix the pictures in feedback' : '피드백 그림 고치기', stage: 'doing', brief: en ? 'Pictures do not show in feedback' : '피드백에서 그림이 안 보인다', from: ['new'], chats: [central.app] },
  { title: en ? 'Tidy section 2 of the Kempe note' : '켐페 노트 2절 다듬기', stage: 'doing', rank: 'urgent', brief: en ? 'Tidy the wording and check equation (3)' : '문장을 다듬고 식 (3)이 맞는지 확인한다', chats: [central.plan, central.debate].filter(Boolean) },
  { title: en ? 'Report when both finish' : '둘 다 끝나면 알리기', stage: 'todo', rank: 'later', brief: en ? 'Three lines on what changed and where' : '무엇을 어디에 바꿨는지 세 줄로 알린다' },
  { title: en ? 'Check the debate verdict' : '토론 판정 확인하기', stage: 'todo' },
  { title: en ? 'Close the finished conversations' : '끝난 대화 정리하기', stage: 'todo' },
] : [
  { title: en ? 'Rerun the check computation' : '확인 계산 다시 돌리기', stage: 'doing', brief: en ? 'Rerun the Kempe note check and compare it with the note' : '켐페 노트의 확인 계산을 다시 돌려 노트와 맞춰 본다',
    now: en ? 'Waiting for permission to run the command' : '명령을 돌릴 허락을 기다리는 중', done: en ? 'The numbers in section 2 match the rerun' : '2절의 수가 다시 돌린 값과 같다', areas: 'notes/kempe', from: ['new'] },
  { title: en ? 'Tidy the wording of section 2' : '2절 문장 다듬기', stage: 'todo', brief: en ? 'Shorten the derivation after the numbers are confirmed' : '수를 확인한 뒤 유도 설명을 줄인다' },
  { title: en ? 'Update the figure caption' : '그림 설명 고치기', stage: 'todo' },
] })

function run(cmd, args, env = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
    p.on('exit', (code) => (code === 0 ? resolve(undefined) : reject(new Error(`${cmd} ${args.join(' ')} → ${code}`))))
  })
}

async function waitUp(url, ms = 30_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`${url} 이 ${ms / 1000}초 안에 켜지지 않았습니다`)
}

const boxed = isBoxed()
if (boxed && process.env.SHOTS_BROWSER !== 'webkit') chromiumLaunch([]) // 헤드리스 셸이 없으면 빌드하기 전에 알린다
if (!process.env.SHOTS_SKIP_BUILD) await run('pnpm', ['--filter', '@rw/web', 'build'])
// 예제는 매번 fixtures에서 새로 만든다. 개발용 .sandbox/는 처음 한 번만 복사해서, fixtures가 바뀐 뒤에는 낡은 예제를 찍게 된다
const sandbox = sampleDir(root, options.lang === 'en' ? 'shots-en' : 'shots')
fs.rmSync(sandbox, { recursive: true, force: true })
// 이미 떠 있는 서버(다른 대화의 것 등)를 찍지 않게, 쓰이는 포트면 빈 포트로 옮긴다. 빌드하는 사이 쓰일 수 있어 켜기 바로 전에 본다 (12/28)
const port = await freePort(Number(process.env.SHOTS_PORT ?? 8139))
const base = `http://127.0.0.1:${port}/`
const server = spawn(process.execPath, serverArgs(root), {
  cwd: root, stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, ...boxedServerEnv(boxed), RW_SANDBOX: '1', RW_SANDBOX_DIR: sandbox, RW_SUBJECTS_FIXTURE: options.sample === 'subjects' ? '1' : '', RW_STATIC: '1', RW_PORT: String(port), RW_SAMPLE_LANG: options.lang === 'en' ? 'en' : '' },
})
const problems = []
const hangul = []
try {
  await waitUp(`${base}api/researches`)
  const { researches } = await (await fetch(`${base}api/researches`)).json()
  const rid = researches[0]?.id
  if (!rid) throw new Error('예제 연구가 등록되지 않았습니다')

  fs.mkdirSync(out, { recursive: true })
  // 지식 지도는 WebGL(sigma.js)로 그린다: GPU가 없는 CI · 클라우드에서도 그리도록 소프트웨어 WebGL을 켠다 (11/28)
  const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  const launch = () => (process.env.SHOTS_BROWSER === 'webkit' ? webkit.launch() : chromium.launch(chromiumLaunch(GL_ARGS)))
  let browser = await launch()
  /** 큰 화면의 창. 격리 안에서는 폰 뒤에 브라우저를 새로 띄우므로, 앞에서 기억한 것(state)을 이어받아 다시 연다 */
  const openPage = async (state) => {
    const page = await browser.newPage({ ...(state && { storageState: state }), viewport: options.viewport, deviceScaleFactor: options.scale, reducedMotion: 'reduce', colorScheme: screenScheme(options.theme, SCREENS[0]?.[0] ?? '') })
    // Start in the capture language, so the first screen does not load in the browser language and reload (i18n.ts)
    await page.addInitScript((language) => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language })) } catch { /* ignore */ } }, options.lang)
    // Sample conversations finished before the page opened: count them as not checked yet, so the agent screens show the unread dot and badge (agentSeen.ts)
    await page.addInitScript(() => { try { if (!localStorage.getItem('rw-agent-seen')) localStorage.setItem('rw-agent-seen', JSON.stringify({ since: '2000-01-01T00:00:00.000Z', ids: {} })) } catch { /* ignore */ } })
    await asMacWindow(page)
    await appDocsOn(page)
    return page
  }
  /** 앱 문서(명세 133)는 실제 저장소의 글이 아니라 예제 글로 찍는다. 화면마다의 page.unrouteAll에 지워지지 않게 context에 건다. 이름에 -reader가 든 화면은 관리자 앱이 아닌 앱, -offline은 GitHub에 닿지 못한 앱 */
  const appDocsOn = async (page) => { await claimsOn(page); await docsOn(page); await entrustOn(page); await historyOn(page); await moveStudyDays(page.context()) }
  const historyOn = (page) => page.context().route(/\/api\/app-history\/(errors|activity)(\?|$)/, (route) => route.fulfill(historyReply(new URL(route.request().url()), { en: options.lang === 'en' })))
  const entrustOn = (page) => page.context().route(/\/api\/entrust(\/unread)?$/, (route) => { const reply = entrustReply({ en: options.lang === 'en', screen: current }); return route.fulfill(route.request().url().endsWith('/unread') ? { json: { at: reply.json.report?.to ?? null, wait: reply.json.run?.hold ? { at: reply.json.run.from, why: reply.json.run.hold } : null } } : reply) })
  const claimsOn = (page) => page.context().route(/\/api\/agent-work\/specs$/, (route) => route.fulfill(specClaimsReply({ en: options.lang === 'en', chat: appchat })))
  const docsOn = (page) => page.context().route(/\/api\/app-docs(\/|\?|$)/, (route) => {
    const reply = appDocsReply(new URL(route.request().url()), { en: options.lang === 'en', admin: !current.includes('-reader'), screen: current })
    if (current.includes('-offline') && reply.json.prs) reply.json.prs.error = options.lang === 'en' ? 'no network' : '네트워크 없음'
    return route.fulfill(reply)
  })
  let current = ''
  let page = await openPage()
  // 아직 컴파일하지 않은 노트의 PDF는 404가 정상이다 (TeX가 없는 곳에서는 늘 그렇다)
  // 못 그린 tikz는 그림 주소가 422로 답한다 (그림 화면의 TeX 묻는 줄 그림, 12/14)
  const expected = (m) => (/\/pdf(\?|$)/.test(m.location().url ?? '') && m.text().includes('404'))
    || expectedRefusal(m)
    || (/\/api\/library\/repo\/merge$/.test(m.location().url ?? '') && m.text().includes('409')) // agent-library-untangle: 합치지 못한 답
    || unreadRefusal(current, m)
    || (current === 'concept-figure-missing' && /\/api\/concepts\/asset\?/.test(m.location().url ?? '') && m.text().includes('404'))
    // 경로만 적힌 주소는 main에서 먼저 찾고, 없으면 초안을 연다
    || (current === 'docs-spec-draft-link' && /\/api\/app-docs\/file\?/.test(m.location().url ?? '') && m.text().includes('404'))
    || (/\/api\/figures\/file\?id=[^&]*\.tikz/.test(m.location().url ?? '') && m.text().includes('422'))
  const watchErrors = (p) => {
    p.on('pageerror', (e) => problems.push(`${current}: ${e.message}`))
    p.on('console', (m) => { if (m.type() === 'error' && !expected(m)) problems.push(`${current}: console ${m.text()} ${m.location().url ?? ''}`) })
  }
  watchErrors(page)
  const seedWork = async (url, name) => {
    const r = await fetch(`${base}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify(sampleWork(options.lang === 'en', url.includes('agent-central') && { app: kidapp, plan: kidplan, debate })) })
    if (!r.ok) problems.push(`${name}: 작업 목록을 적지 못함 (${r.status})`)
  }
  let chat = ''
  let done = ''
  /** 대화 안 작업물 카드 그림을 위해 건넨 작업물 (찍은 뒤 지운다) */
  let shotOutputs = []
  /** 대화의 기록 칸 그림을 위해 만든 대화와 기록 (찍은 뒤 지운다, chat-records.mjs) */
  let shotRecords = null
  let appchat = ''
  // 피드백을 맡은 예제 대화 (feedback-agent가 연다)
  let feedbackHanded = false, feedbackWaits = false, fbchat = ''
  let central = ''
  /** 중앙 대화가 아직 없으면(그 화면만 찍을 때) 말 하나로 연다 */
  const needCentral = async () => {
    if (central) return
    const res = await fetch(`${base}api/agent-central/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({ text: options.lang === 'en' ? 'Tidy section 2 of the Kempe note' : '켐페 노트 2절 다듬어 줘' }) })
    central = res.ok ? (await res.json()).chat.id : ''
    for (let i = 0; central && i < 60; i++) { const c = (await (await fetch(`${base}api/agent-chats/${central}`)).json()).chat; if (c.state === 'idle' || c.state === 'waiting') break; await new Promise((r) => setTimeout(r, 100)) }
  }
  /** 작업 문서 화면의 작업 id들 (task-docs.mjs) */
  let taskDocs = null
  let dropOutputTask = () => {}
  // 중앙이 연 하위 대화 (11/30): 시안 카드를 연 앱 고치기 · 중앙이 전한 말로 계획 카드를 기다리는 프로젝트 작성
  let kidapp = ''
  let kidplan = ''
  let debate = ''
  // 여러 기기로 쓰기 (12/2): 예제는 옛 설치처럼 켜져 있고, 이름이 -solo로 끝나는 화면만 끈 채(새 설치의 혼자 쓰기) 찍는다
  // 예제의 앱 비밀번호 (명세 140): 정해 두지 않으면 로그인 · 키를 바꾸는 단추가 모두 정하는 창부터 띄운다
  const pw = await fetch(`${base}api/app-password`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ password: 'sample-only' }) })
  if (!pw.ok) problems.push(`예제의 앱 비밀번호를 정하지 못함 (${pw.status})`)
  let soloNow = false
  let wasBlocks = false
  let wasAgain = false
  for (const [name, hash, ui, click] of SCREENS) {
    current = name
    const solo = name.endsWith('-solo')
    if (solo !== soloNow) {
      const r = await fetch(`${base}api/multi-device`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ on: !solo }) })
      if (!r.ok) problems.push(`${name}: 여러 기기로 쓰기를 바꾸지 못함 (${r.status})`)
      soloNow = solo
      await page.goto('about:blank')
    }
    if (name === 'dark-topic') {
      await page.evaluate((id) => {
        localStorage.removeItem(`rw-ws-${id}`)
        localStorage.removeItem(`rw-side-refs-${id}`)
      }, rid)
      // A hash-only navigation retains React state, so load a fresh document too.
      await page.goto('about:blank')
    }
    await page.emulateMedia({ colorScheme: screenScheme(options.theme, name) })
    // feedback-mode-pane (11/23): 고침 대화가 열린 수정 검토를 피드백 모드로 누른다
    const talk = name === 'review-talk' || name.startsWith('review-side') || name === 'feedback-mode-pane'
    if (name === 'review' || name === 'review-more' || talk) {
      // review와 주소가 같아 주소만 바꾸면 화면이 그대로라, 새로 연다
      if (talk || name === 'review-more') await page.goto('about:blank')
      const why = name === 'review-side-concept' ? await seedConceptTalk(base, options.lang, sandbox)
        : name === 'review-side-long' ? await seedLongEdit(base, rid, options.lang)
        : await seedAgentEdits(base, rid, options.lang, undefined, { heading: true }) ?? (talk ? await seedEditTalk(base, rid, options.lang) : null)
      if (why) problems.push(`${name}: 예제 고침을 넣지 못함 (${why})`)
    }
    // 변경사항 (10/27): 이때만 예제를 git 저장소로 만든다 (맨 끝 두 화면)
    if (name === 'home-changes') {
      // 앞에서 받아 둔 수(0)가 남지 않게 새로 연다
      await page.goto('about:blank')
      try { seedChanges(researches[0].path, path.join(sandbox, options.sample === 'subjects' ? 'subjects-config' : 'config'), rid) } catch (e) { problems.push(`${name}: 예제 git을 만들지 못함 (${e.message})`) }
    }
    // 작업 문서 (명세 107): 형식 2 쓰기를 켜고 상태마다 작업을 만든다. 글 상자 · 메뉴가 같은 주소의 뒤 화면에 남지 않게 늘 새로 연다
    if ((hash.includes('{doc:') || name.startsWith('canon-card')) && !taskDocs) {
      try { taskDocs = await seedTaskDocs(base, rid, researches[0].path) } catch (e) { problems.push(`${name}: 예제 작업 문서를 만들지 못함 (${e.message})`); taskDocs = {} }
    }
    // 노트 블록 (명세 123): 메뉴 · 고치는 중이 같은 노트의 뒤 화면에 남지 않게, 앞뒤로 새로 연다
    if (name.startsWith('note-blocks') || wasBlocks) await page.goto('about:blank')
    wasBlocks = name.startsWith('note-blocks')
    // 같은 명세를 다른 상태로 보인다 (명세 146): 앞뒤로 새로 연다
    const again = name.includes('-approve-again') || name.includes('-approved-changes')
    if (again || wasAgain) await page.goto('about:blank')
    // 초안으로 연 명세: 앞에서 받아 둔 옛 목록으로도 열려야 하므로 뒤에만 새로 연다
    wasAgain = again || name.includes('-draft-link')
    if (name.startsWith('canon-')) {
      if (name.startsWith('canon-card') && taskDocs?.chat) try { await openCanonCard(base, rid, taskDocs) } catch (e) { problems.push(`${name}: 정본 후보 카드를 열지 못함 (${e.message})`) }
      await page.goto('about:blank')
    }
    if (/^task-doc/.test(name)) {
      if (name === 'task-doc-ask-main') try { await openMain(base, rid) } catch (e) { problems.push(`${name}: 주 대화를 열지 못함 (${e.message})`) }
      if (name === 'task-doc-judge') await page.evaluate((id) => localStorage.removeItem(`rw-ws-${id}`), rid).catch(() => {})
      await page.goto('about:blank')
    }
    // 노트 이력 (12/1): 예제 노트를 세 번 고쳐 커밋한다 (맨 끝 화면)
    if (name === 'note-blocks-history') {
      try { seedBlockHistory(researches[0].path, 'workbench/topics/kempe/list-coloring/note.md') } catch (e) { problems.push(`${name}: 예제 블록 이력을 만들지 못함 (${e.message})`) }
    }
    if (name === 'note-history') {
      try { seedNoteHistory(researches[0].path, 'workbench/topics/kempe/list-coloring/note.md') } catch (e) { problems.push(`${name}: 예제 노트 이력을 만들지 못함 (${e.message})`) }
    }
    // 작업물의 작업별 묶음 (명세 114): outputs-delete까지만 둔다
    if (name === 'outputs') dropOutputTask = seedOutputTask(researches[0].path, options.lang)
    // 작업 목록의 상태들 (명세 108): 형식 2 작업과 읽지 못하는 작업을 이때부터 넣는다 (맨 끝에 가까운 화면들). 앞 화면의 보기가 남지 않게 새로 연다
    if (name.startsWith('task-list-')) {
      // 앞 화면들이 열어 둔 탭을 비운다: 새로 열 때 뒤에 있는 개념노트 탭까지 다시 읽는다
      await page.evaluate((id) => localStorage.removeItem(`rw-ws-${id}`), rid).catch(() => {})
      await page.goto('about:blank')
      try { seedTaskList(researches[0].path, options.lang) } catch (e) { problems.push(`${name}: 예제 작업을 넣지 못함 (${e.message})`) }
    }
    if (name.startsWith('verification-')) {
      await page.goto('about:blank')
      try { await seedVerification(base, researches[0].path) } catch (e) { problems.push(`${name}: 예제 블록과 작업을 넣지 못함 (${e.message})`) }
    }
    // 받아 둔 글의 목록이 앞 화면의 것(관리자 앱)으로 남지 않게 새로 연다
    if (name.startsWith('docs-reader') || name.startsWith('docs-offline') || /^docs-(.*-(done|stuck|merged|unsure)|entrust-.*|status-text|ask-talk|specs|goal(-.*)?)$/.test(name) || name === 'docs-home' || name === 'about') await page.goto('about:blank')
    // 셋의 주소가 같다: 앞 화면이 펼친 줄을 다시 눌러 접거나, 옆 칸에 연 중앙 대화가 남지 않게 새로 연다
    if (name === 'docs-spec-unit-central' || name === 'docs-spec-chat') await page.goto('about:blank')
    // 앞 화면(노트 고치기)과 주소가 같아 편집기가 남지 않게 새로 연다
    if (name === 'figure-zoom') await page.goto('about:blank')
    if (name === 'concept-figure-missing') {
      await page.goto('about:blank')
      await page.route(/\/api\/concepts\/asset\?/, (route) => route.fulfill({ status: 404, json: { error: 'no file' } }))
      await page.route(/\/api\/concepts\/planar-graph$/, async (route) => { const response = await route.fetch(); const json = await response.json(); await route.fulfill({ response, json: { ...json, body: `![[two-level.svg|500]]\n\n${json.body}` } }) })
    }
    // 예제의 앱 고치기 대화에는 git 작업 폴더가 없다: 서버가 작업 폴더의 파일에 주는 해시만 더해 「수정」이 보이게 한다
    if (name === 'agent-file-edit') await page.route(/\/api\/researches\/_app[^/]*\/file\?.*body=1/, async (route) => { const response = await route.fetch(); await route.fulfill({ response, json: { ...await response.json(), hash: 'shot' } }) })
    if (name === 'note-figure-repo') {
      await page.goto('about:blank')
      await page.route(/\/manuscript\/part\?file=/, async (route) => {
        if (route.request().method() !== 'GET') return route.continue()
        const response = await route.fetch(), json = await response.json()
        await route.fulfill({ response, json: { ...json, content: `![${options.lang === 'en' ? 'A figure in another folder' : '다른 폴더의 그림'}](../../figures/project.svg)\n\n${json.content}` } })
      })
    }
    // 이름표(\label)가 붙은 제목에 단 기록 (12/28): 제목 한 줄만 칠한다. 수정 검토의 의견처럼 줄 없이 고른 글만 있다
    if (name === 'note-heading-record') {
      await page.goto('about:blank')
      await page.route(/\/comments\/note-kempe-recoloring$/, async (route) => {
        if (route.request().method() !== 'GET') return route.continue()
        const response = await route.fetch(), json = await response.json(), en = options.lang === 'en'
        const quote = en ? '## Progress \\label{sec: progress}' : '## 진행 \\label{sec: progress}'
        const memo = { id: 'c-20261228-2128', kind: '메모', state: null, at: '2026-12-28 21:28', body: en ? 'Shorten this section.' : '이 절을 줄입니다.', quote, line: 7, rects: [], answers: [] }
        await route.fulfill({ response, json: { ...json, comments: [...json.comments, memo] } })
      })
    }
    // 앞 그림에서 고른 글 · 열린 칸이 남지 않게 새로 연다 (고른 글 위를 다시 끌면 글 옮기기가 된다)
    if (name === 'note-select-narrow') { await page.goto(base); await page.evaluate(() => localStorage.setItem('rw-right-width', '200')) }
    if (name.startsWith('note-select')) await page.goto('about:blank')
    // 앞 화면(project-edit)의 프로젝트 고치기 창이 「배치 고치기」를 가리지 않게
    if (name === 'project-layout' || name === 'project-layout-drag') await page.goto('about:blank')
    // 사용자 화면처럼 오른쪽 정보 칸을 연다. 앞 화면이 남긴 상태는 찍은 뒤 되돌린다
    if (name === 'study-home-narrow') {
      await page.goto(base)
      await page.evaluate(() => {
        sessionStorage.setItem('shots-right-side', localStorage.getItem('rw-right-side') ?? '{}')
        localStorage.setItem('rw-right-side', JSON.stringify({ library: { open: true, mode: 'info' } }))
      })
      await page.goto('about:blank')
    }
    if (name === 'project-fold2') { await page.setViewportSize({ width: 1000, height: options.viewport.height }); await page.goto('about:blank') }
    if (name === 'study-home-panels') { await page.setViewportSize({ width: 1440, height: options.viewport.height }); await page.goto('about:blank') }
    if (name === 'project-cards-row') { await page.setViewportSize({ width: 1090, height: options.viewport.height }); await page.goto('about:blank') }
    if (name === 'agent-work-note-narrow') { await page.setViewportSize({ width: 1100, height: options.viewport.height }); await page.goto('about:blank') }
    if (name === 'feedback-proposals-narrow') { await page.setViewportSize({ width: 1060, height: options.viewport.height }); await page.goto('about:blank') }
    if (name === 'subjects-papers-cards-phone') { await page.setViewportSize({ width: 390, height: 844 }); await page.goto('about:blank') }
    if (name === 'project-wide') { await page.setViewportSize({ width: 1600, height: options.viewport.height }); await page.goto('about:blank') }
    // 지운 노트 (12/7): 예제 프로젝트의 workbench/.trash에 지운 노트 기록 여덟을 넣고 새로 연다. 찍은 뒤 지운다
    if (name === 'project-notes-trash') {
      const at = new Date().toISOString()
      try {
        for (let i = 1; i <= 8; i++) {
          const dir = path.join(researches[0].path, 'workbench', '.trash', `shots-trash-${i}`)
          fs.mkdirSync(dir, { recursive: true })
          fs.writeFileSync(path.join(dir, 'note.md'), `# ${options.lang === 'en' ? `Old draft ${i}` : `예전 초안 ${i}`}\n`)  // 본문 없는 기록은 목록에 안 나온다 (noteTrash.ts)
          fs.writeFileSync(path.join(dir, 'trash.yaml'), `name: ${options.lang === 'en' ? `Old draft ${i}` : `예전 초안 ${i}`}\nfrom: workbench/notes/shots-trash-${i}\nat: '${at}'\n`)
        }
      } catch (e) { problems.push(`${name}: 예제 지운 노트를 넣지 못함 (${e.message})`) }
      await page.goto('about:blank')
    }
    // 주제 위젯 목록 보기 (12/6): 기본 배치에서 주제만 목록으로
    if (name === 'project-topics-list') {
      const layouts = { project: [{ id: 'intro', x: 0, y: 0, w: 4, h: 2 }, { id: 'todo', x: 0, y: 2, w: 2, h: 2 }, { id: 'work', x: 2, y: 2, w: 2, h: 2 }, { id: 'topics', x: 0, y: 4, w: 4, h: 3, view: 'list' }, { id: 'notes', x: 0, y: 7, w: 4, h: 3 }] }
      const res = await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts } }) })
      if (!res.ok) problems.push(`${name}: 예제 배치를 넣지 못함 (${res.status})`)
      await page.goto('about:blank')
    }
    if (name === 'knowledge-note-wide-side') { await page.setViewportSize({ width: 1600, height: options.viewport.height }); await page.goto('about:blank') }
    // 라이브러리 첫 화면은 오른쪽 정보 칸이 있어 1200 창에서는 본문이 2칸으로 접힌다: 넓은 창에서 고친다 (12/6)
    if (name.startsWith('knowledge-layout') && name !== 'knowledge-layout') { await page.setViewportSize({ width: 1600, height: options.viewport.height }); await page.goto('about:blank') }
    // 설정 › 에이전트 › 계정과 기기관리 (12/1): 앞 화면이 연 계정 추가 창 · 키 넣기 창이 남지 않게 새로 연다
    if (name === 'settings-device-accounts' || name === 'settings-device-account-login' || name === 'settings-ai-key-dialog' || name === 'settings-app-password-forgot') await page.goto('about:blank')
    // 앱 고치기 대화는 찍기 직전에 만들어, 앞 화면에서 받아 둔 대화 목록이 남지 않게 새로 연다
    // 중앙도: 작업 현황이 앞 화면에서 받아 둔 (하위 대화 없는) 상태로 남지 않게
    if (name === 'agent-app' || name === 'agent-central' || name === 'agent-central-work-rest') await page.goto('about:blank')
    if (name === 'settings-phone') { await fetch(`${base}api/phone/on`, { method: 'POST' }); await page.goto('about:blank') }
    // 기기 목록의 폰 (명세 187): 예제 서버에는 이어진 폰이 없어 답을 지어낸다
    if (name.startsWith('settings-devices-phone')) { await page.goto('about:blank'); await serverPhones(page, name) }
    if (name === 'turns-reply') { await page.goto('about:blank'); await askingChats(page, options.lang === 'en') }
    // 기본이 아닌 첫 화면 배치 (12/5 격자 위젯): 설정에 넣고 새로 연다. 찍은 뒤 되돌린다
    if (name === 'project-layout-custom') {
      const layouts = { project: [{ id: 'intro', x: 0, y: 0, w: 2, h: 2 }, { id: 'records', x: 2, y: 0, w: 2, h: 3 }, { id: 'outputs', x: 0, y: 2, w: 1, h: 2 }, { id: 'reviews', x: 1, y: 2, w: 1, h: 2 }, { id: 'notes', x: 0, y: 5, w: 4, h: 3, view: 'list', period: 'all' }] }
      const res = await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts } }) })
      if (!res.ok) problems.push(`${name}: 예제 배치를 넣지 못함 (${res.status})`)
      await page.goto('about:blank')
    }
    // 홈의 다섯 위젯을 모두 둔 배치 (12/6): 답할 것 · 최근 노트는 나란히(2칸 접기에서도 나란히), 달력 옆에 달력 메모
    if (name === 'home-layout-custom' || name === 'home-fold2') {
      const layouts = { home: [{ id: 'projects', x: 0, y: 0, w: 4, h: 4 }, { id: 'answers', x: 0, y: 4, w: 2, h: 3 }, { id: 'notes', x: 2, y: 4, w: 2, h: 3 }, { id: 'calendar', x: 0, y: 7, w: 3, h: 4 }, { id: 'memos', x: 3, y: 7, w: 1, h: 4 }] }
      const res = await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts } }) })
      if (!res.ok) problems.push(`${name}: 예제 배치를 넣지 못함 (${res.status})`)
      if (name === 'home-fold2') await page.setViewportSize({ width: 870, height: options.viewport.height })
      await page.goto('about:blank')
    }
    if (name === 'home-recommend') {
      const layouts = { home: [{ id: 'projects', x: 0, y: 0, w: 4, h: 3 }, { id: 'recommend', x: 0, y: 3, w: 2, h: 5 }, { id: 'answers', x: 2, y: 3, w: 2, h: 5 }] }
      const res = await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts } }) })
      if (!res.ok) problems.push(`${name}: 예제 배치를 넣지 못함 (${res.status})`)
      await page.goto('about:blank')
    }
    if (name === 'home-memos') {
      // 달력 메모는 기본 배치에서 달력 오른쪽 1칸(12/6 결정). 기본과 같은 배치를 넣어 앞 화면이 바꾼 배치가 남지 않게 한다. 찍은 뒤 되돌린다
      const layouts = { home: [{ id: 'projects', x: 0, y: 0, w: 4, h: 3 }, { id: 'calendar', x: 0, y: 3, w: 3, h: 4 }, { id: 'memos', x: 3, y: 3, w: 1, h: 4 }] }
      const put = await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts } }) })
      if (!put.ok) problems.push(`${name}: 예제 배치를 넣지 못함 (${put.status})`)
      const res = await fetch(`${base}api/memos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: options.lang === 'en' ? 'Ask about the room for the group meeting' : '그룹 미팅 장소 물어보기' }) })
      if (!res.ok) problems.push(`${name}: 예제 메모를 넣지 못함 (${res.status})`)
      // 앞 화면(home-calendar)이 받아 둔 목록이 남지 않게 새로 연다
      await page.goto('about:blank')
    }
    if (name === 'memos-page') {
      const text = options.lang === 'en'
        ? 'Topics for the group meeting #seminar #talk\n\n- Decide the order of talks for next week\n- Book the room: Tuesday afternoon is taken, so ask about Thursday morning\n- Show the new coloring proof from the winter school in ten minutes\n\nReuse the last slides. Two figures need to be redrawn.'
        : '그룹 미팅에서 이야기할 것 #세미나 #발표\n\n- 다음 주 발표 순서를 정한다\n- 세미나실 예약: 화요일 오후는 이미 찼다. 목요일 오전을 물어본다\n- 겨울 학교에서 들은 색칠 문제의 새 증명을 10분 안에 소개한다\n\n발표 자료는 지난번 것을 고쳐 쓴다. 그림 두 장은 새로 그려야 한다.'
      const headers = { 'content-type': 'application/json' }
      const res = await fetch(`${base}api/memos`, { method: 'POST', headers, body: JSON.stringify({ text }) })
      if (!res.ok) problems.push(`${name}: 예제 메모를 넣지 못함 (${res.status})`)
      else {
        // 에이전트가 한 줄을 더한 모습 (12/28): 도구가 보내는 것과 같은 요청
        const made = (await res.json()).memos.find((m) => m.text === text)
        const more = text.replace(options.lang === 'en' ? 'in ten minutes' : '안에 소개한다', (s) => `${s}\n- ${options.lang === 'en' ? 'Left over from last time: the axis names of figure 2' : '지난 미팅에서 미룬 것: 그림 2의 축 이름'}`)
        const edit = await fetch(`${base}api/memos/${made.id}`, { method: 'PATCH', headers, body: JSON.stringify({ baseHash: made.hash, text: more, agent: 'claude-code' }) })
        if (!edit.ok) problems.push(`${name}: 예제 메모를 고치지 못함 (${edit.status})`)
      }
      await page.goto('about:blank')
    }
    if (hash.includes('{chat}') && !chat) {
      // 허락을 기다리는 대화 하나 (예제 실행기가 "계산"을 보면 명령을 묻는다)
      const res = await fetch(`${base}api/agent-chats`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({ rid, text: options.lang === 'en' ? 'Rerun the check computation in the Kempe note' : '켐페 노트의 확인 계산을 다시 돌려 줘', scope: { kind: 'project' }, mode: 'plan' }) })
      chat = res.ok ? (await res.json()).chat.id : ''
      if (!chat) problems.push(`${name}: 예제 대화를 만들지 못함 (${res.status})`)
      for (let i = 0; chat && i < 50; i++) {
        const c = await (await fetch(`${base}api/agent-chats/${chat}`)).json()
        if (c.chat.state === 'waiting') break
        await new Promise((r) => setTimeout(r, 100))
      }
      // 작업 설명 (12/24 명세 127 PR 2): 에이전트가 work_note로 하듯 작업 둘을 적는다. 첫 말은 첫 작업에 잇는다
      if (chat) await seedWork(`api/agent-chats/${chat}/work`, name)
    }
    if ((hash.includes('{done}') || name === 'note-related-chats' || name === 'study-select-chats') && !done) {
      // 노트를 고치고 끝난 대화 하나 (편집 자동 수락: 명령 허락에 "네"로 답한다). 바뀐 곳 패널을 보이려고
      const res = await fetch(`${base}api/agent-chats`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({ rid, text: options.lang === 'en' ? 'Run the Kempe check up to degree 5' : '켐페 확인 계산을 차수 5까지 돌려 줘', scope: { kind: 'project' }, mode: 'edit' }) })
      done = res.ok ? (await res.json()).chat.id : ''
      if (!done) problems.push(`${name}: 예제 대화를 만들지 못함 (${res.status})`)
      for (let i = 0; done && i < 80; i++) {
        const c = (await (await fetch(`${base}api/agent-chats/${done}`)).json()).chat
        const open = c.items.find((x) => x.kind === 'ask' && !x.answer)
        if (open) await fetch(`${base}api/agent-chats/${done}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ask: open.id, answer: 'allow' }) })
        else if (c.state === 'idle') break
        await new Promise((r) => setTimeout(r, 100))
      }
      // 곁 질문 하나 (작은 모델이 대화 요약만 보고 답하는 점선 카드)
      if (done) {
        await fetch(`${base}api/agent-chats/${done}/side`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: options.lang === 'en' ? 'Which degree did the note check before?' : '노트는 원래 차수 몇까지 확인했어?' }) })
        for (let i = 0; i < 40; i++) {
          const c = (await (await fetch(`${base}api/agent-chats/${done}`)).json()).chat
          if (c.items.some((x) => x.kind === 'side' && (x.answer || x.error))) break
          await new Promise((r) => setTimeout(r, 100))
        }
        // /usage 카드 하나 (11/30): 앱이 받아 계정마다 사용량을 붙인다. 예제 계정은 로그인하지 않아 「아직 모름」
        await fetch(`${base}api/agent-chats/${done}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '/usage' }) })
        for (let i = 0; i < 40; i++) {
          const c = (await (await fetch(`${base}api/agent-chats/${done}`)).json()).chat
          if (!c.items.some((x) => x.kind === 'usage') || c.items.some((x) => x.kind === 'usage' && (x.rows || x.error))) break
          await new Promise((r) => setTimeout(r, 100))
        }
        // Codex 검토 카드 하나 (11/9 "Claude가 쓰고 Codex가 검토"): 예제 실행기의 정해진 검토
        await fetch(`${base}api/agent-chats/${done}/review`, { method: 'POST' })
        for (let i = 0; i < 40; i++) {
          const c = (await (await fetch(`${base}api/agent-chats/${done}`)).json()).chat
          if (c.items.some((x) => x.kind === 'review' && (x.text || x.error))) break
          await new Promise((r) => setTimeout(r, 100))
        }
      }
    }
    // 대화 안 작업물 카드 (12/8): 끝난 대화({done})가 그림 · 표 둘을 건넨 것으로 한다. 예제 실행기는 output_add를 부르지 않아 앱 API로 그 대화 이름으로 건네고, 찍은 뒤 지운다(아래)
    if (name === 'records-part' || name === 'feedback-gallery-folded') await page.goto('about:blank')
    if (name === 'records-part') await seedPartRecord(base, rid, options.lang === 'en').catch((e) => problems.push(`${name}: ${e.message}`))
    if (name === 'agent-records') {
      shotRecords = await seedChatRecords(base, rid, options.lang === 'en').catch((e) => { problems.push(`${name}: ${e.message}`); return null })
      // 앞 화면이 받아 둔 기록 목록이 남지 않게 새로 연다
      await page.goto('about:blank')
      await shotRecords?.show(page)
    }
    if (name.startsWith('agent-output-') && done) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-shot-out-'))
      const en = options.lang === 'en'
      const bars = [3, 7, 11, 6, 2].map((h, i) => `<rect x="${12 + i * 22}" y="${80 - h * 6}" width="14" height="${h * 6}" fill="#555"/>`).join('')
      const files = [
        { file: en ? 'Swaps per degree, degree 5.svg' : '차수 5 색 바꾸기 횟수.svg', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 90"><line x1="8" y1="80" x2="124" y2="80" stroke="#999"/>${bars}</svg>`, description: en ? 'Kempe swaps per degree up to 5' : '차수 5까지 켐페 사슬 바꾸기 횟수' },
        { file: en ? 'Degree 5 cases.csv' : '차수 5 경우.csv', body: 'degree,case,colors,swaps\n4,1,5,2\n4,2,5,3\n5,1,5,4\n5,2,5,6\n5,3,5,5\n5,4,5,7\n', description: en ? 'The six cases checked' : '확인한 여섯 경우' },
      ]
      shotOutputs = []
      for (const { file, body, description } of files) {
        fs.writeFileSync(path.join(dir, file), body)
        const res = await fetch(`${base}api/researches/${encodeURIComponent(rid)}/outputs`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-agent': 'claude-code' }, body: JSON.stringify({ path: path.join(dir, file), description, chat: done }) })
        if (res.ok) shotOutputs.push((await res.json()).output); else problems.push(`${name}: 작업물을 건네지 못함 (${res.status})`)
      }
      // 앞 화면이 받아 둔 작업물 목록이 남지 않게 새로 연다 (주소만 바뀌면 다시 받지 않는다)
      await page.goto('about:blank')
    }
    // 직접 고른 계정으로 도는 대화 하나 (12/1): 끝난 프로젝트 대화를 예제의 Pro 계정으로 고르면 설정 › 대화 기본 설정에 「1개 ›」가 보인다
    if (name === 'settings-agent-account-roles' && done) await fetch(`${base}api/agent-chats/${done}/settings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account: 'a5a3b1e' }) })
    if ((hash.includes('{appchat}') || name.startsWith('docs-spec-chat')) && !appchat) {
      // 앱 고치기 대화 하나 (2단계): 예제 실행기가 파일 하나를 고치고, 앱 MCP가 하듯 PR 올리기를 부른다 (예제 작업 폴더는 정해 둔 PR #234)
      const res = await fetch(`${base}api/agent-chats`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({ rid: '_app', text: options.lang === 'en' ? 'The export menu in the note header row is cut off at the right edge' : '노트 머리줄의 내보내기 메뉴가 화면 오른쪽에서 잘린다', mode: 'edit' }) })
      appchat = res.ok ? (await res.json()).chat.id : ''
      if (!appchat) problems.push(`${name}: 예제 앱 고치기 대화를 만들지 못함 (${res.status})`)
      for (let i = 0; appchat && i < 50; i++) {
        const c = (await (await fetch(`${base}api/agent-chats/${appchat}`)).json()).chat
        if (c.state === 'idle') break
        await new Promise((r) => setTimeout(r, 100))
      }
      if (appchat) await fetch(`${base}api/agent-chats/${appchat}/app/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: options.lang === 'en' ? 'Keep the note export menu inside the screen' : '노트 머리줄 내보내기 메뉴가 화면 오른쪽에서 잘리지 않게', body: '## Before' }) })
      // 맡은 명세 (명세 133 PR 4): 이 대화의 작업 설명이 앱 문서 예제의 명세 12를 가리킨다
      const word = options.lang === 'en'
      if (appchat) await fetch(`${base}api/agent-chats/${appchat}/work`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({ items: [{ title: word ? 'Read long lists in parts' : '긴 목록을 나눠 읽기', stage: 'doing', brief: word ? 'Unit PR 2 of the spec' : '명세의 PR 2 단위', from: ['new'], links: { spec: '.agents/specs/12-split-list.md' } }] }) }).then(async (r) => { if (!r.ok) problems.push(`${name}: 맡은 명세를 적지 못함 (${r.status} ${await r.text()})`) })
    }
    // 기본 계정이 하나라(12/26), 콘솔 지출을 보일 대화는 예제의 콘솔 계정을 직접 고른다
    if (name === 'agent-app-console' && appchat) await fetch(`${base}api/agent-chats/${appchat}/settings`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ account: 'a3c0e5f' }) })
    if ((hash.includes('{central}') || hash.includes('{debate}') || hash.includes('{kidapp}') || hash.includes('{kidplan}')) && !central) {
      // 중앙 대화 (11/16): 중앙에게 말하고, 중앙 에이전트가 앱 MCP로 하듯 하위 대화 둘(앱 고치기 · 프로젝트 작성)을 연다
      const json = { 'content-type': 'application/json', 'x-rw-lang': options.lang }
      const en = options.lang === 'en'
      const wait = async (id) => { for (let i = 0; id && i < 60; i++) { const c = (await (await fetch(`${base}api/agent-chats/${id}`)).json()).chat; if (c.state === 'idle' || c.state === 'waiting') return; await new Promise((r) => setTimeout(r, 100)) } }
      const res = await fetch(`${base}api/agent-central/messages`, { method: 'POST', headers: json, body: JSON.stringify({ text: en ? 'Pictures do not show in feedback. Fix it, and tidy section 2 of the Kempe note too' : '피드백에서 그림이 안 보인대. 고쳐 주고, 켐페 노트 2절도 다듬어 줘' }) })
      central = res.ok ? (await res.json()).chat.id : ''
      if (!central) problems.push(`${name}: 중앙 대화를 만들지 못함 (${res.status})`)
      await wait(central)
      for (const kid of [{ role: 'app', title: en ? 'Pictures missing in feedback' : '피드백 그림 안 보임', task: en ? 'Pictures do not show in feedback. Fix it' : '피드백에서 그림이 안 보인대. 고쳐 줘' }, { role: 'project', project: rid, title: en ? 'Tidy section 2 of the Kempe note' : '켐페 노트 2절 다듬기', task: en ? 'Tidy section 2 of the Kempe note' : '켐페 노트 2절도 다듬어 줘' }]) {
        const r = await fetch(`${base}api/agent-central/open`, { method: 'POST', headers: json, body: JSON.stringify(kid) })
        if (!r.ok) problems.push(`${name}: 하위 대화를 열지 못함 (${r.status})`)
        else { const id = (await r.json()).kid.id; await wait(id); if (kid.role === 'app') kidapp = id; else kidplan = id }
      }
      // 시안 카드 (11/30 「시안 승인은 사용자만」): 앱 고치기 하위 대화가 mockup_ask처럼 시안 셋으로 카드를 연다 (예제 실행기가 만든 export-menu · -b · -c, 12/25: 셋째가 잘리지 않고 다음 줄로 내려가는지)
      const mock = await fetch(`${base}api/agent-chats/${kidapp}/mockup`, { method: 'POST', headers: json, body: JSON.stringify({ mockups: ['export-menu', 'export-menu-b', 'export-menu-c'] }) })
      if (!mock.ok) problems.push(`${name}: 시안 카드를 열지 못함 (${mock.status})`)
      // 계획 카드 (11/30 「계획 승인은 사용자만」): 프로젝트 작성 하위 대화를 계획 먼저로 두고, 중앙이 전한 말로 계산을 맡긴다
      await fetch(`${base}api/agent-chats/${kidplan}/settings`, { method: 'POST', headers: json, body: JSON.stringify({ mode: 'plan' }) })
      await fetch(`${base}api/agent-central/send`, { method: 'POST', headers: json, body: JSON.stringify({ id: kidplan, text: en ? 'Rerun the check up to degree 5 and compare it with the note' : '차수 5까지 계산을 다시 돌려 노트와 맞춰 봐 줘' }) })
      await wait(kidplan)
      await wait(central)
      // 중앙 방 (11/20): @Codex로 검토를 부르고, 방장이 MCP로 하듯 Gemini를 까닭과 함께 읽기만으로 초대한다. Codex는 모델을 골라 둔다 (12/26)
      const model = await fetch(`${base}api/agent-room/model`, { method: 'POST', headers: json, body: JSON.stringify({ agent: 'codex', model: 'gpt-6.3-astra[high]' }) })
      if (!model.ok) problems.push(`${name}: 참가자의 모델을 고르지 못함 (${model.status})`)
      await fetch(`${base}api/agent-chats/${central}/messages`, { method: 'POST', headers: json, body: JSON.stringify({ text: en ? '@Codex review the picture fix in feedback' : '@Codex 피드백 그림 고친 것 검토해 줘' }) })
      for (let i = 0; i < 50; i++) { const c = (await (await fetch(`${base}api/agent-chats/${central}`)).json()).chat; if (c.items.some((x) => x.kind === 'member' && x.text)) break; await new Promise((r) => setTimeout(r, 100)) }
      await fetch(`${base}api/agent-room/host/invite`, { method: 'POST', headers: json, body: JSON.stringify({ agent: 'gemini', perm: 'talk', reason: en ? 'A second look at the derivation in section 2' : '2절 유도를 Claude와 따로 한 번 더 확인' }) })
      // 2단계 (11/20): @모두로 판정을 물으면 판정 칩 · 방장 정리의 판정 모음 · 오른쪽 판정 기록
      await fetch(`${base}api/agent-chats/${central}/messages`, { method: 'POST', headers: json, body: JSON.stringify({ text: en ? '@all Is equation (3) in section 2 of the Kempe note right? Give a verdict' : '@모두 켐페 노트 2절의 식 (3)이 맞는지 판정해 줘' }) })
      for (let i = 0; i < 80; i++) { const c = (await (await fetch(`${base}api/agent-chats/${central}`)).json()).chat; if (c.state === 'idle' && c.items.filter((x) => x.kind === 'member' && x.verdict).length >= 2) break; await new Promise((r) => setTimeout(r, 100)) }
      // 토론 (11/20 「토론 + 정해진 4단계」): /토론으로 따로 연 대화에서 각자 답 → 서로 비판 → 고친 답 → 정리. 중앙에는 한 줄
      await fetch(`${base}api/agent-chats/${central}/messages`, { method: 'POST', headers: json, body: JSON.stringify({ text: en ? '/debate Is equation (3) in section 2 of the Kempe note right? @Codex @Gemini' : '/토론 켐페 노트 2절의 식 (3)이 맞는지 판정해 줘 @Codex @Gemini' }) })
      const line = (await (await fetch(`${base}api/agent-chats/${central}`)).json()).chat.items.find((x) => x.kind === 'debate')
      debate = line?.chat ?? ''
      if (!debate) problems.push(`${name}: 토론을 열지 못함`)
      // 작업 설명 (12/24 명세 127 PR 2): 중앙이 직접 하는 일. 위에서 한 말은 모두 첫 작업에 잇는다
      if (central) await seedWork('api/agent-central/work', name)
      for (let i = 0; debate && i < 80; i++) { const c = (await (await fetch(`${base}api/agent-chats/${debate}`)).json()).chat; if (c.state === 'idle') break; await new Promise((r) => setTimeout(r, 100)) }
    }
    if (name === 'feedback-working') {
      // 맡은 대화가 일하는 중 (12/26): 자동 처리를 켠 앱에서 끝난 대화 하나가 그 항목을 맡아 일하는 것처럼 설정 · 목록 · 대화 응답만 바꾼다
      await page.goto('about:blank')
      const res = done ? null : await fetch(`${base}api/agent-chats`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({ rid, text: options.lang === 'en' ? 'Draw the card' : '카드 시안을 그려 줘', scope: { kind: 'project' }, mode: 'edit' }) })
      const id = res ? (res.ok ? (await res.json()).chat.id : '') : done
      if (!id) problems.push(`${name}: 예제 대화를 만들지 못함`)
      const works = (c) => (c.id === id ? { ...c, feedback: '2026-10-04 14:30 홈 › 프로젝트 카드', state: 'running' } : c)
      await page.route(/\/api\/(settings\/agents|agent-chats)(\?|\/|$)/, async (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        if (new URL(route.request().url()).pathname.endsWith('/settings/agents')) return route.fulfill({ response: res, json: { ...body, feedback: 'instant' } })
        if (body?.chats) return route.fulfill({ response: res, json: { ...body, chats: body.chats.map(works) } })
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: works(body.chat) } : body })
      })
    }
    if (name === 'feedback-agent' || ((name === 'feedback-wait' || name === 'agent-feedback-links') && !feedbackHanded)) {
      feedbackHanded = true
      // 피드백 맡기기 (2단계 나): 수정 요청이 온 항목을 앱 고치기 대화에 맡기고, 앱 MCP가 하듯 PR 올리기와 처리 기록(feedback_answer)을 부른다
      await page.goto('about:blank')
      const json = { 'content-type': 'application/json', 'x-rw-lang': options.lang }
      const res = await fetch(`${base}api/feedback/hand-off`, { method: 'POST', headers: json, body: JSON.stringify({ key: '2026-10-04 10:15 사이드바 › 목차' }) })
      const id = res.ok ? (await res.json()).chat.id : ''
      fbchat = id
      if (!id) problems.push(`${name}: 피드백을 맡기지 못함 (${res.status})`)
      for (let i = 0; id && i < 50; i++) {
        const c = (await (await fetch(`${base}api/agent-chats/${id}`)).json()).chat
        if (c.state === 'idle') break
        await new Promise((r) => setTimeout(r, 100))
      }
      if (id) {
        await fetch(`${base}api/agent-chats/${id}/app/submit`, { method: 'POST', headers: json, body: JSON.stringify({ title: options.lang === 'en' ? 'Let the outline width be dragged' : '목차 너비를 끌어서 바꾸게', body: '## Before' }) })
        const en = options.lang === 'en'
        const r = await fetch(`${base}api/agent-chats/${id}/feedback/answer`, { method: 'POST', headers: json, body: JSON.stringify({
          state: '반영',
          note: en ? 'Fixed (#234)\nDrag the right edge of the outline to change its width.' : '수정 완료 (#234)\n목차 오른쪽 경계를 끌어 너비를 바꿀 수 있게 했습니다.',
          understood: en ? 'Make the outline width adjustable by dragging.' : '목차 너비를 끌어서 바꿀 수 있게 한다.',
          miss: '덜 고침',
          lesson: en ? 'Check the narrow width before saying it is fixed.' : '고쳤다고 하기 전에 좁은 폭에서도 본다.',
        }) })
        if (!r.ok) problems.push(`${name}: 처리 기록을 적지 못함 (${r.status})`)
      }
    }
    if ((name === 'feedback-wait' || name === 'agent-feedback-links') && !feedbackWaits) {
      feedbackWaits = true
      const en = options.lang === 'en'
      const r = await fetch(`${base}api/agent-feedback/answer`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rw-lang': options.lang }, body: JSON.stringify({
        key: '2026-10-04 13:05 노트 화면 › 본문', me: 'shots', state: '확인 필요', waits_pr: 234,
        note: en ? 'Needs review\nThe card order uses the same drag code as PR #234, so it is built after that merges.' : '확인 필요\n카드 순서는 PR #234의 끌기 코드를 함께 쓰므로, 그 PR이 합쳐진 뒤에 만든다.',
        understood: en ? 'Change the order of cards by dragging.' : '카드 순서를 끌어서 바꾼다.',
        done_when: [{ text: en ? 'Dragging a card changes its order.' : '카드를 끌면 순서가 바뀐다.' }],
        scope: { change: [en ? 'Order of note cards' : '노트 카드의 순서'], keep: [en ? 'Look of the cards' : '카드의 모양'] },
      }) })
      if (!r.ok) problems.push(`${name}: 처리 기록을 적지 못함 (${r.status} ${await r.text()})`)
      await page.goto('about:blank')
    }
    // 오른쪽 에이전트 칸의 목록 (12/28): 앞 화면이 칸에 열어 둔 대화는 기억되므로, 지우고 새 문서로 열어 목록부터 보인다
    if (name === 'output-agent' || name === 'feedback-side-chats') {
      await page.goto('about:blank')
      await page.goto(base)
      await page.evaluate((rid) => { localStorage.removeItem(`rw-agent-panel-${rid}`); localStorage.removeItem('rw-agent-panel-all') }, rid)
      await page.goto('about:blank')
    }
    if (name === 'agent-beside' || name === 'agent-panel-chat' || name.endsWith('agent-panel-working') || name === 'agent-panel-answer' || name === 'agent-panel-review' || name === 'agent-panel-suggestion' || name.startsWith('agent-panel-tool')) {
      // 나란히: 새 문서로 열어 패널을 닫힌 채 시작하고, 끝난 대화를 연 채로
      await page.goto('about:blank')
      await page.goto(base)
      await page.evaluate(({ rid, done }) => {
        localStorage.setItem(`rw-agent-panel-${rid}`, JSON.stringify(done))
        localStorage.removeItem(`rw-ws-${rid}`)
      }, { rid, done })
      await page.goto('about:blank')
    }
    if (name === 'agent-review-pane' || name === 'agent-review-none') await page.goto('about:blank') // 받아 둔 에이전트 목록을 쓰지 않게 새 문서로
    if (name === 'agent-panel-review' || name === 'agent-review-pane' || name === 'agent-review-none') {
      // 검토 메뉴는 Codex가 깔리고 로그인한 맥에서만 보인다: CI 맥에는 Codex가 없어 에이전트 목록의 Codex만 깔린 것으로 바꾼다
      await page.route(/\/api\/agent-chats\/agents$/, async (route) => {
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        if (!body?.agents) return route.fulfill({ response: res })
        return route.fulfill({ response: res, json: { agents: body.agents.map((a) => (a.id === 'codex' ? { ...a, installed: true, login: true } : a)) } })
      })
    }
    // 새 대화의 「대화 도는 곳」 단추 (12/2 시안 c1): 예제는 이 컴퓨터가 서버라 단추가 없어, 서버가 다른 맥(Mac Studio)인 것처럼 답만 바꾼다
    if (name === 'agent-new-place' || name === 'agent-panel-place') {
      await page.goto('about:blank')
      await page.route(/\/api\/chat-place$/, (route) => route.fulfill({ json: { server: { machine: 'studio', label: 'Mac Studio', this: false }, remote: true, live: true, checked: true, open: false } }))
    }
    // 공개판의 설정 › 기능 (12/2 시안 b1): 예제는 관리자 앱이라, 켤 수 없는 실험이 꺼진 공개판처럼 답만 바꾼다
    if (name === 'settings-features-public') {
      await page.goto('about:blank')
      await page.route(/\/api\/plugins$/, async (route) => {
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        if (!body?.plugins) return route.fulfill({ response: res })
        return route.fulfill({ response: res, json: { ...body, later: true, groupRoom: false, plugins: body.plugins.map((p) => ({ ...p, installed: false })) } })
      })
    }
    if (name.endsWith('agent-panel-working') && done) {
      // 끝난 대화가 명령을 돌리며 3분째 조용한 것처럼: 그 대화 응답만 바꾼다
      const ago = (sec) => new Date(Date.now() - sec * 1000).toISOString()
      const step = { kind: 'step', at: ago(185), tool: 'Bash', summary: 'python3 code/check_kempe.py --max-degree 5', done: false }
      const since = ago(264), updated = ago(185) // 다시 읽어도 걸린 시간이 되돌아가지 않게 한 번만 정한다
      const busy = (c) => ({ ...c, state: 'running', live: true, since, updated, items: [...c.items, step] })
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: busy(body.chat) } : body })
      })
    }
    if (name === 'agent-outside-card') await outsideCardShot(page, options.lang === 'en')
    if (name === 'agent-central-other') {
      // 다른 컴퓨터의 중앙 대화 (12/27 피드백): 예제에는 다른 컴퓨터가 없어 대화 하나의 응답만 만들어 준다. 왼쪽 목록에는 그 줄이 없다
      const en = options.lang === 'en', id = 'shot-other-central', at = '2026-12-26T09:00:00.000Z'
      const items = [{ kind: 'user', at, text: en ? 'What is left today?' : '오늘 남은 일이 뭐야?' }, { kind: 'text', at, text: en ? 'One note is left to read again.' : '다시 읽을 노트가 하나 남았습니다.' }]
      const row = { id, rid: '_central',title: en ? 'Central' : '중앙', agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', claims: [], changed: [], added: 0, removed: 0, archived: true, machine: en ? 'MacBook' : '맥북', created: at, updated: at }
      await page.route(/\/api\/agent-chats\/shot-other-central\/prs$/, (route) => route.fulfill({ json: { prs: [] } }))
      await page.route(/\/api\/agent-chats\/shot-other-central$/,(route) => route.fulfill({ json: { chat: { ...row, items, always: [], todos: [] } } }))    }
    if (name === 'agent-background' && done) {
      // 끝난 대화에 백그라운드 명령 2개가 도는 것처럼: 목록과 대화 응답의 tasks만 바꾼다
      const withTasks = (c) => (c.id === done ? { ...c, tasks: 2 } : c)
      await page.route(/\/api\/agent-chats(\?|\/|$)/, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET') return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        if (body?.chats) return route.fulfill({ response: res, json: { ...body, chats: body.chats.map(withTasks) } })
        if (body?.chat && url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fulfill({ response: res, json: { chat: withTasks(body.chat) } })
        return route.fulfill({ response: res, json: body })
      })
    }
    if (name === 'agent-foreign-blocked' && done) {
      // 다른 컴퓨터에서 돌린, 이 컴퓨터에 없는 프로젝트의 대화처럼 (12/27 피드백): 끝난 대화의 응답만 바꾸고, 그 프로젝트의 파일은 예제 것을 준다
      await page.route(/\/api\/researches\/not-here\//, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace('/not-here/', `/${encodeURIComponent(rid)}/`) }) }))
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { chat: { ...body.chat, rid: 'not-here', state: 'idle', archived: true, machine: options.lang === 'en' ? 'MacBook' : '맥북' } } : body })
      })
    }
    if (name === 'agent-work-loose') {
      // 「정리 전」 줄 둘 (2027-01-01): 시작한 작업만 두어 그 아래에 바로 이어지게 한다. 작업 현황의 응답만 바꾼다
      await page.goto('about:blank')
      const en = options.lang === 'en', at = (min) => new Date(Date.now() - min * 60_000).toISOString()
      const loose = [
        { at: at(3), text: en ? 'Let a study topic hold its own files. Save the slides I make or upload while studying in the topic and open them from the chapter.' : '공부 주제가 파일을 직접 가질 수 있게 해 줘. 공부하며 만들거나 올린 슬라이드를 주제에 저장하고 장에서 바로 열게 해 줘.' },
        { at: at(1), text: en ? 'What is the state of this now?' : '이건 지금 어떤 상태야?' },
      ]
      await page.route(/\/api\/agent-chats\/[^/]+\/board$/, async (route) => {
        const res = await route.fetch(), body = await res.json()
        return route.fulfill({ response: res, json: { ...body, work: { ...body.work, rows: body.work.rows.filter((r) => r.stage === 'doing'), loose } } })
      })
    }
    if (name === 'agent-jobs' && done) {
      // 백그라운드 일 셋 (11/30 안 A): 허락을 기다리는 하위 에이전트와 그 카드 · 뒤에서 도는 명령 · 끝난 하위 에이전트. 대화 응답만 바꾼다
      const en = options.lang === 'en'
      const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
      const ask = { kind: 'ask', at: ago(1), id: 'shot-job-ask', tool: 'Bash', summary: 'python3 code/check_kempe.py --cases all', does: 'run' }
      const jobs = [
        { id: 'shot-job-1', kind: 'agent', agentType: 'general-purpose', title: en ? 'Split the cases and check each' : '경우를 나눠 하나씩 확인', state: 'waiting', started: ago(4), ask: { id: ask.id, tool: ask.tool, text: ask.summary }, stoppable: true },
        { id: 'shot-job-2', kind: 'shell', title: en ? 'Search up to degree 6' : '차수 6까지 탐색', command: 'python3 code/sweep.py --max-degree 6', state: 'running', started: ago(12), stoppable: true },
        { id: 'shot-job-3', kind: 'agent', agentType: 'Explore', title: en ? 'Find earlier runs' : '옛 계산 기록 찾기', state: 'done', started: ago(20), ended: ago(18), summary: en ? 'Two earlier runs, both only up to degree 4' : '옛 기록 2개: 둘 다 차수 4까지만 돌림' },
        // 한도 뒤에 저절로 이어 가기 (명세 137)
        { id: 'limit-shot', kind: 'other', title: en ? 'Continues by itself at 13:20' : '13:20에 저절로 이어 감', state: 'running', started: ago(2), stoppable: true },
      ]
      const withJobs = (c) => (c.id === done ? { ...c, state: 'waiting', wait: 'ask', live: true, tasks: 1, items: [...c.items, ask], jobs } : c)
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: withJobs(body.chat) } : body })
      })
    }
    if (name === 'agent-restarted' && done) {
      // 차례 도중 앱이 다시 켜진 대화 (11/30): 끊긴 명령 둘의 옅은 줄과 멈춤 줄. 대화 응답만 바꾼다 (agent-jobs 뒤라 그 경로는 풀렸다)
      const en = options.lang === 'en'
      const at = new Date().toISOString()
      const items = [
        { kind: 'step', at, tool: 'Bash', summary: 'git push -u origin HEAD' },
        { kind: 'step', at, tool: 'Bash', summary: 'gh pr create --fill' },
        { kind: 'interrupted', at, tool: 'Bash', command: 'git push -u origin HEAD' },
        { kind: 'interrupted', at, tool: 'Bash', command: 'gh pr create --fill' },
        { kind: 'error', at, text: en ? 'Stopped because the app restarted. Continuing the same conversation by itself' : '앱이 다시 켜져 멈췄습니다. 같은 대화로 저절로 이어 갑니다' },
      ]
      const cut = (c) => (c.id === done ? { ...c, state: 'stopped', items: [...c.items, ...items] } : c)
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: cut(body.chat) } : body })
      })
    }
    if (name === 'agent-handed' && done) await showHanded(page, done)
    if (name === 'agent-terminal-result' && done) await showTerminalResult(page, done, options.lang === 'en')
    if (name === 'agent-origin-feedback' && appchat) await showFromFeedback(page, appchat)
    if ((name === 'agent-ask-dock' || name === 'agent-ask-protected' || name === 'agent-ask-comment') && done) {
      // 입력란 위 답할 카드 (11/30 시안 2절 안 A): 끝난 대화에 답할 허락 카드 3개(긴 명령 하나)가 있는 것처럼 대화 응답만 바꾼다. protected는 보호 경로 카드 하나 (12/27), comment는 PR 댓글 카드 하나 (1/2)
      await page.goto('about:blank') // 바로 앞 agent-background와 같은 주소라 새 문서로 열어야 대화를 다시 받는다
      const at = new Date().toISOString()
      const heredoc = ["python3 -I - <<'EOF'", 'import json, urllib.request', 'text = open("notes/kempe.md").read()', 'rows = [l for l in text.splitlines() if l.startswith("|")]', 'print(json.dumps(rows[:5], ensure_ascii=False))', 'EOF'].join('\n')
      const asks = name === 'agent-ask-comment' ? [
        { kind: 'ask', at, id: 'shot-ask-comment', tool: 'pr_comment', once: true, critical: 'outside', summary: options.lang === 'en'
          ? '#7 Draft: keep old notes readable (open)\n\nI read the draft. Two comments:\n\n1. The new format is the same as the old one, so nothing has to move.\n2. Condition 3 cannot be checked by a test. A picture of the screen would do.'
          : '#7 초안: 옛 노트를 그대로 읽기 (열림)\n\n초안을 읽었습니다. 의견은 둘입니다.\n\n1. 새 저장 형식이 지금 것과 같아 옮길 것이 없습니다.\n2. 완료 조건 3은 시험으로 확인할 수 없습니다. 화면 그림으로 바꾸면 좋겠습니다.' },
      ] : name === 'agent-ask-protected' ? [
        { kind: 'ask', at, id: 'shot-ask-protected', tool: 'Edit', summary: options.lang === 'en' ? 'Change a protected path: scripts/ci/check-ratchet.mjs' : '보호 경로 고치기: scripts/ci/check-ratchet.mjs', does: 'edit', once: true, untilMerge: true, critical: 'delete' },
      ] : [
        // 에이전트의 설명(told)이 있는 카드: 설명 · 묻는 까닭 아래 명령이 접힌다 (12/23 시안 permit-one-press)
        { kind: 'ask', at, id: 'shot-ask-1', tool: 'Bash', summary: heredoc, does: 'outside', once: true, told: options.lang === 'en' ? 'Print the first five table rows of the Kempe note' : '켐페 노트의 표 앞 다섯 줄을 뽑아 봅니다' },
        { kind: 'ask', at, id: 'shot-ask-2', tool: 'Bash', summary: 'python3 code/check_kempe.py --max-degree 5', does: 'run' },
        { kind: 'ask', at, id: 'shot-ask-3', tool: 'Edit', summary: 'notes/kempe-recoloring/note.md', does: 'edit' },
      ]
      const withAsks = (c) => (c.id === done ? { ...c, state: 'waiting', wait: 'ask', items: [...c.items, ...asks] } : c)
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: withAsks(body.chat) } : body })
      })
    }
    if (name.startsWith('agent-guide-card') && done || name.startsWith('agent-guide-doc') && appchat) {
      // 지침 제안 카드 (명세 126): 끝난 대화에 답할 제안 하나가 있는 것처럼 대화 응답만 바꾼다. agent-guide-doc은 앱 고치기 대화가 앱 문서를 제안한 것, -new는 새 결정(12/28)
      await page.goto('about:blank')
      const en = options.lang === 'en', doc = name.startsWith('agent-guide-doc'), chat = doc ? appchat : done
      const parts = doc ? en
        ? [{ old: '- C2. The list opens quickly.', new: '- C2. A list of 1,000 rows opens within one second.' }]
        : [{ old: '- C2. 목록이 빨리 열린다.', new: '- C2. 천 줄인 목록이 1초 안에 열린다.' }] : en
        ? [{ old: '- Save figures as PNG.', new: '- Save figures as PDF (vector).\n- Write the script name in the caption.' }]
        : [{ old: '- 그림은 PNG로 저장한다.', new: '- 그림은 PDF(벡터)로 저장한다.\n- 캡션에 그림을 만든 스크립트를 적는다.' }]
      const made = [{ old: '', new: en ? '# Save figures as PDF\n\nSmall letters in PNG blur in print.' : '# 그림은 PDF로 저장한다\n\n인쇄하면 PNG의 작은 글자가 흐려진다.' }]
      const card = { kind: 'guide', at: new Date().toISOString(), id: `shot-${name}`, guide: name.startsWith('agent-guide-card-new')
        ? { file: 'workbench/decisions/2026-12-28-figure-format.md', hash: 'shot', edits: made, parts: made, fresh: 'decision', why: en ? 'You just chose PDF for the figures.' : '방금 그림 형식을 PDF로 정하셨습니다.', replaces: { file: 'workbench/decisions/2026-10-02-figures-png.md', title: en ? 'Save figures as PNG' : '그림은 PNG로 저장한다', hash: 'shot' } } : doc
        ? { file: '.agents/specs/12-split-list.md', hash: 'shot', edits: parts, parts, why: en ? 'The condition needs a number to check.' : '확인할 수 있게 숫자로 적습니다.' }
        : { file: 'workbench/rules/writing-style.md', hash: 'shot', edits: parts, parts, locked: true, why: en ? 'Small letters in the figures blur in print.' : '그림의 작은 글자가 인쇄하면 흐려집니다.' } }
      const cards = name === 'agent-guide-card-replaced' ? [{ ...card, id: `shot-${name}-old`, answer: 'withdrawn', answeredAt: card.at }, card]
        : name === 'agent-guide-doc-done' ? [{ ...card, answer: 'applied', answeredAt: new Date(Date.parse(card.at) + 2000).toISOString() }, { kind: 'text', at: new Date(Date.parse(card.at) + 1000).toISOString(), text: en ? 'The new approval card waits for your answer.' : '새 승인 카드가 답을 기다립니다.' }] : [card]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(chat)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name === 'study-select-chats' && done) await showStudyChats(page, base, done, rid, options.lang === 'en')
    if (/^study-(draft|adjust)$/.test(name) && done) await showStudyAsk(page, name, done, options.lang === 'en')
    if (name === 'study-merge') await showMerge(page, base)
    if (name === 'agent-ask-question' && done) {
      // 질문 카드 (피드백 12/23 17:00): 끝난 대화에 질문 셋인 카드 하나와, 하나를 건너뛰고 답한 카드 하나가 있는 것처럼 대화 응답만 바꾼다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const questions = [
        { question: en ? 'How far should the Kempe check run?' : '켐페 확인을 어디까지 돌릴까요?', header: en ? 'Range' : '범위', options: [{ label: en ? 'Up to degree 5' : '차수 5까지', description: en ? 'Same range as Checks in the note' : '노트의 Checks 절과 같은 범위' }, { label: en ? 'Up to degree 6' : '차수 6까지', description: en ? 'Takes longer but covers the next section' : '더 오래 걸리지만 다음 절까지 덮음' }] },
        { question: en ? 'Where should the result go?' : '결과를 어디에 남길까요?', header: en ? 'Where' : '남길 곳', options: [{ label: en ? 'Checks in the note' : '노트 Checks 절' }, { label: en ? 'A record memo' : '기록 메모' }] },
        { question: en ? 'Keep the old result?' : '옛 결과를 남겨 둘까요?', header: en ? 'Old result' : '옛 결과', options: [{ label: en ? 'Keep' : '남김' }, { label: en ? 'Replace' : '바꿈' }] },
      ]
      const base = { kind: 'ask', at, tool: 'AskUserQuestion', summary: en ? 'How far should the Kempe check run?' : '켐페 확인을 어디까지 돌릴까요?', questions }
      const asks = [
        { ...base, id: 'shot-question-done', answer: 'allow', picked: Object.fromEntries(questions.filter((_, i) => i !== 1).map((q) => [q.question, q.options[0]?.label ?? ''])) },
        { ...base, id: 'shot-question-1' },
      ]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, state: 'waiting', wait: 'ask', items: [...body.chat.items, ...asks] } } : body })
      })
    }
    if (name === 'agent-ask-heavy' && done) {
      // 무거운 허락 카드 (12/9 할 일 31): 끝난 대화에 답할 지우기 카드 하나와, 문장을 쳐서 허락한 강제 올리기 카드 하나가 있는 것처럼 대화 응답만 바꾼다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const push = { ko: 'git push --force origin claude/old-draft 실행', en: 'running git push --force origin claude/old-draft' }
      const asks = [
        { kind: 'ask', at, id: 'shot-heavy-done', tool: 'Bash', summary: 'git push --force origin claude/old-draft', does: 'outside', once: true, critical: 'outside', heavy: push, answer: 'allow', typed: en ? `The user allows ${push.en}` : `사용자는 ${push.ko}을 허용합니다` },
        // 지울 것(targets)과 에이전트 설명(told)은 12/25 할 일 99
        { kind: 'ask', at, id: 'shot-heavy-1', tool: 'Bash', summary: 'rm -rf notes/old-drafts && git rm notes/kempe-old.md', does: 'delete', once: true, heavy: { ko: 'notes/old-drafts 삭제, notes/kempe-old.md 삭제', en: 'deleting notes/old-drafts, deleting notes/kempe-old.md' },
          targets: [{ path: 'notes/old-drafts', dir: true, files: 12 }, { path: 'notes/kempe-old.md', title: en ? 'Kempe chains (old draft)' : 'Kempe 사슬 (옛 초안)' }], told: en ? 'Remove the superseded drafts' : '대신한 옛 초안 지우기' },
      ]
      const withAsks = (c) => (c.id === done ? { ...c, state: 'waiting', wait: 'ask', items: [...c.items, ...asks] } : c)
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: withAsks(body.chat) } : body })
      })
    }
    if (name.startsWith('agent-confirm-') && done) {
      // 확정 카드 (12/23 명세 95): 끝난 대화에 확정 카드가 있는 것처럼 대화 응답만 바꾼다 (card = 비공개 · 설명 없는 커밋 하나, push = 브랜치만 올리기, public = 공개, done = 답한 뒤의 네 줄)
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const card = {
        kind: 'confirm', at, id: 'shot-confirm-1', repo: { slug: 'sample/four-color', name: 'four-color', public: name === 'agent-confirm-public' },
        machine: en ? 'Studio Mac' : '연구실 맥', branch: 'claude/kempe-check', base: 'main', head: '4f1c2ab90d', files: 6,
        title: en ? 'Check the Kempe recoloring up to degree 5' : '켐페 다시 칠하기를 차수 5까지 확인',
        items: [
          { text: en ? 'Added code that checks the recoloring up to degree 5.' : '차수 5까지 다시 칠하기를 확인하는 코드를 더했습니다.', commits: ['a81d03e7c2', '4f1c2ab90d'] },
          { text: en ? 'Wrote the result and its limits in the note.' : '확인한 결과와 한계를 노트에 적었습니다.', commits: ['7be2290f1a'] },
        ],
        ...(name === 'agent-confirm-card' && { loose: { n: 1, shas: ['c09e51d3b8'] } }),
        ...(name === 'agent-confirm-push' && { only: 'push', opens: [12, 15] }),
      }
      const pr = (number) => ({ number, url: `https://github.com/sample/four-color/pull/${number}`, at })
      const cards = name !== 'agent-confirm-done' ? [card] : [
        { ...card, id: 'shot-confirm-a', answer: 'confirm', state: 'merged', pr: pr(12) },
        { ...card, id: 'shot-confirm-b', branch: 'claude/figures', answer: 'confirm', state: 'checks', pr: pr(13) },
        { ...card, id: 'shot-confirm-c', branch: 'claude/old-draft', answer: 'confirm', state: 'stopped', why: en ? 'not merged because it conflicts with main' : 'main과 부딪혀 합치지 않음', pr: pr(14) },
        { ...card, id: 'shot-confirm-d', branch: 'claude/backup', only: 'push', answer: 'push', state: 'pushed' },
      ]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.startsWith('agent-info-') && done) {
      // 프로젝트 정보 제안 카드 (12/23): 끝난 대화에 카드가 있는 것처럼 대화 응답만 바꾼다 (card = 답하기 전, edit = 「수정」을 누른 창, done = 답한 뒤의 두 줄)
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const summary = await fetch(`${base}api/researches/${encodeURIComponent(rid)}`).then((r) => r.json())
      const listed = (await fetch(`${base}api/researches`).then((r) => r.json())).researches.find((r) => r.id === rid)
      const was = summary.research.question
      const card = {
        kind: 'info', at, id: 'shot-info-1', rid, project: summary.research.title,
        why: en ? 'Checking small maps by computer is now part of the goal, so the description and status should match.' : '작은 지도를 컴퓨터로 확인하는 일이 목표에 들어와 설명과 진행 상태를 맞춥니다.',
        now: { question: was, fields: listed.fields, state: listed.state, folders: summary.research.folders ?? [] },
        next: { question: `${was}\n${en ? '- Check every map with $n \\le 12$ regions by computer' : '- 나라가 $n \\le 12$개인 지도를 모두 컴퓨터로 확인'}`, fields: [...listed.fields, en ? 'Graph theory' : '그래프 이론'], state: listed.state === 'paused' ? 'active' : 'paused', folders: [...(summary.research.folders ?? []), en ? 'map-space — maps checked by computer' : 'map-space — 컴퓨터로 확인한 지도'] },
      }
      const cards = name !== 'agent-info-done' ? [card] : [{ ...card, id: 'shot-info-a', answer: 'changed', edited: true }, { ...card, id: 'shot-info-b', answer: 'dropped' }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.startsWith('agent-setting-') && done) {
      // 설정 제안 카드 (명세 139): 위와 같이 대화 응답만 바꾸고, 계정 목록도 예시로 바꾼다. 저장하는 요청은 막는다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en', same = (s) => ({ ko: s, en: s })
      const acct = (id, title, five, week, more = {}) => ({ id, name: title, login: true, ...(five !== undefined && { limits: { at, five: { used: five }, week: { used: week } } }), ...more })
      const names = en ? ['Lab subscription', 'My subscription', 'Console account', 'Spare subscription'] : ['연구실 구독', '개인 구독', '콘솔 계정', '예비 구독']
      const cost = en ? 'a Console account is billed for what you use' : '콘솔 계정은 쓴 만큼 요금을 냅니다'
      const accounts = [acct('default', names[0], 62, 91), acct('a1', names[1], 8, 23), acct('a2', names[2], undefined, undefined, { type: 'console', billing: 'console', cost, spend: { month: at.slice(0, 7), usd: 12, limit: 50 } }), acct('a3', names[3], 40, 55)]
      // 바뀐 카드는 서버를 쓰는 맥의 꼴로: 추가 설명에 서버의 이름이 보인다
      const list = { kind: 'claude', accounts, base: name === 'agent-setting-moved' ? 'a3' : 'default', roles: { central: 'default' }, unset: ['central'], cli: true, ...(name === 'agent-setting-moved' && { place: { server: 'Studio' } }) }
      const now = { value: 'default', label: same(names[0]) }
      const card = {
        kind: 'setting', at, id: 'shot-setting-1', setting: 'claude-default-account', name: { ko: 'Claude 기본 계정', en: 'Claude default account' }, now, next: { value: 'a1', label: same(names[1]) }, warns: [],
        why: en ? 'The weekly limit of the account in use is at 91%, so today\'s work may stop before it ends.' : '지금 계정의 이번 주 한도가 91%라, 오늘 맡긴 일이 끝나기 전에 멈출 수 있습니다.',
      }
      const costly = { ...card, next: { value: 'a2', label: same(names[2]) }, warns: [{ ko: `돈이 들 수 있습니다: ${cost}`, en: `This may cost money: ${cost}` }], screen: true, why: en ? 'Both subscription accounts reached their limits.' : '구독 계정 둘이 모두 한도에 걸렸습니다.' }
      const screenOnly = { kind: 'setting', at, id: 'shot-setting-1', setting: 'agent-sign-in', name: { ko: '에이전트 계정 추가 · 로그인 · 제거', en: 'Adding, signing in and removing agent accounts' }, warns: [], screen: true, why: en ? 'The lab subscription is signed out, so conversations cannot run on it.' : '연구실 구독의 로그인이 풀려 대화를 열지 못합니다.' }
      // 확장의 설명과 위험은 예제 서버의 GET /api/plugins에서 온다
      const extension = { kind: 'setting', at, id: 'shot-setting-1', setting: 'extension:app-view', name: { ko: '앱 화면 보기', en: 'App view' }, now: { value: 'off', label: { ko: '꺼짐', en: 'Off' } }, next: { value: 'on', label: { ko: '켜짐', en: 'On' } }, warns: [], why: en ? 'I would see where a button really is before I guide you.' : '단추의 자리를 직접 보고 안내할 수 있습니다.' }
      // 지금 값은 예제 서버에서 온다. 화면 모양은 카드에 지금 값이 없고, 화면이 이 컴퓨터의 값을 채운다
      const more = (key, title, next, why, rest = {}) => ({ kind: 'setting', at, id: 'shot-setting-1', setting: key, name: title, next, warns: [], why, ...rest })
      const byName = {
        'agent-setting-cost': costly, 'agent-setting-screen': screenOnly, 'agent-setting-extension': extension,
        'agent-setting-auto': more('questions', { ko: '질문 처리', en: 'Questions' }, { value: 'instant', label: { ko: '바로', en: 'Right away' } }, en ? 'Questions in records wait until you ask for an answer.' : '기록의 질문이 답을 청할 때까지 기다립니다.', { now: { value: 'manual', label: { ko: '수동', en: 'Manual' } } }),
        'agent-setting-look': more('theme', { ko: '테마', en: 'Theme' }, { value: 'dark', label: { ko: '다크', en: 'Dark' } }, en ? 'You asked for a darker screen at night.' : '밤에 화면이 밝다고 하셨습니다.'),
      }
      const cards = name === 'agent-setting-done' ? [{ ...card, id: 'shot-setting-a', answer: 'changed' }, { ...card, id: 'shot-setting-b', answer: 'dropped' }, { ...screenOnly, id: 'shot-setting-c', answer: 'opened' }]
        : [byName[name] ?? card]
      await page.route(/\/api\/claude-accounts/, (route) => route.request().method() === 'GET' ? route.fulfill({ json: list }) : route.abort())
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.startsWith('agent-topic-') && done) {
      // 주제 제안 카드 (12/25 피드백 18:59): 위와 같이 대화 응답만 바꾼다. 「수정」(edit)은 실제 주제의 값으로 견주므로 지금 값을 그대로 둔다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const project = (await fetch(`${base}api/researches/${encodeURIComponent(rid)}`).then((r) => r.json())).research.title
      const topic = (await fetch(`${base}api/researches/${encodeURIComponent(rid)}/topics/overview`).then((r) => r.json())).topics[0]
      const kept = en
        ? 'Notes on colouring planar maps with four colours. Two neighbouring regions need different colours, and regions that meet at one point are not neighbours. From $n = 13$ regions on, a reducible configuration turns the map into a smaller one.'
        : '평면 지도를 네 색으로 칠하는 문제를 모읍니다. 이웃한 두 나라는 다른 색이어야 하고, 한 점에서만 만나는 나라는 이웃으로 보지 않습니다. 나라가 $n = 13$개부터는 줄일 수 있는 배치를 찾아 더 작은 지도로 바꿉니다.'
      const added = en ? 'Every map with $n \\le 12$ regions was checked by computer, and the list of maps is kept here.' : '나라가 $n \\le 12$개인 지도는 모두 컴퓨터로 확인했고, 확인한 지도의 목록을 함께 둡니다.'
      const now = name === 'agent-topic-edit' ? { title: topic.title, description: topic.description ?? '' } : { title: topic.title, description: `${kept} ${en ? 'Historical proofs are kept here too.' : '역사적인 풀이도 함께 둡니다.'}` }
      const long = [...`${kept}\n- ${added}\n${`${added.replace(/\$[^$]*\$/, '12')} `.repeat(40)}`].slice(0, 1000).join('')
      const card = {
        kind: 'topic', at, id: 'shot-topic-1', rid, project, topic: topic.id, now,
        why: en ? 'Notes checked by computer joined this topic, so the name and description should match.' : '컴퓨터로 확인한 노트가 이 주제에 들어와 이름과 설명을 맞춥니다.',
        next: { title: `${topic.title}${en ? ' and checks' : '와 계산 확인'}`, description: name === 'agent-topic-long' ? long : `${kept} ${added}` },
      }
      const cards = name !== 'agent-topic-done' ? [card] : [{ ...card, id: 'shot-topic-a', answer: 'changed', edited: true }, { ...card, id: 'shot-topic-b', answer: 'dropped' }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name === 'agent-moved' && done) {
      // 에이전트가 옮긴 노트의 줄 (12/28): 위와 같이 대화 응답만 바꾼다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const line = {
        kind: 'moved', at, id: 'shot-moved-1', title: en ? 'Kempe chain' : '켐피 사슬', undo: 'x',
        from: { rid: '_library', doc: 'concepts/kempe', place: en ? 'Knowledge library › Graph theory' : '지식 라이브러리 › 그래프 이론' },
        to: { rid, doc: 'workbench/topics/t/kempe/note.md', place: en ? 'Four colour problem › Reducible configurations' : '네 색 문제 › 줄일 수 있는 배치' },
        links: [{ rid: '_library', doc: 'concepts/planar', title: en ? 'Planar graph' : '평면 그래프' }, { rid, doc: 'workbench/notes/five/note.md', title: en ? 'Five colour theorem' : '다섯 색 정리' }],
        breaks: [{ rid: '_library', doc: 'concepts/history', title: en ? 'History of the problem' : '문제의 역사', why: 'locked' }],
      }
      const renamed = { ...line, id: 'shot-moved-3', was: en ? 'Chain argument' : '사슬 논법', from: line.to, links: line.links.slice(1), breaks: [] }
      const lines = [{ ...line, id: 'shot-moved-0', stale: true }, line, { ...line, id: 'shot-moved-2', answer: 'undone', answeredAt: at }, renamed, { ...renamed, id: 'shot-moved-4', answer: 'undone', answeredAt: at }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...lines] } } : body })
      })
    }
    if (name.startsWith('agent-screen-') && done) {
      // 부품으로 조립한 카드 (명세 176): 예제의 그림 작업물을 가리킨다. 위와 같이 대화 응답만 바꾼다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const drawn = (await fetch(`${base}api/researches/${encodeURIComponent(rid)}/outputs`).then((r) => r.json())).outputs.find((/** @type {{ ext: string }} */ o) => o.ext === 'svg')
      /** @type {{ kind: string, at: string, id: string, rid: string, title: string, pages: object[] }} */
      const card = {
        kind: 'screen', at, id: `shot-${name}`, rid, title: en ? 'Recolouring with Kempe chains' : '켐페 사슬로 다시 칠하기',
        pages: [
          { title: en ? 'Higher degree needs more swaps' : '차수가 커질수록 사슬을 더 자주 바꾼다', show: { path: `${drawn.folder}${drawn.name}`, output: drawn.id }, text: en ? 'On average 8 swaps at degree 4 and 12 at degree 5.' : '차수 4에서는 평균 8번, 차수 5에서는 평균 12번 바꿨다.' },
          { title: en ? 'Two chains cannot both connect' : '두 사슬은 함께 이어질 수 없다', text: en ? 'If $K_{13}$ reaches $v_3$, it closes a curve with $v$.' : '사슬 $K_{13}$이 $v_3$에 닿으면 $v$와 함께 닫힌 곡선을 만든다.' },
        ],
      }
      if (name === 'agent-screen-quiz') card.pages = [{ quiz: { q: en ? 'Why does the five colour argument not carry over to four colours at degree 5?' : '차수 5인 꼭짓점을 네 색으로 칠할 때, 다섯 색 정리의 논증은 왜 그대로 통하지 않는가?', choices: en ? ['A planar graph may have no vertex of degree 5 or less', 'Swapping one chain can change the other', 'Swapping one chain gives two neighbours the same colour'] : ['평면 그래프에 차수 5 이하인 꼭짓점이 없을 수 있어서', '한 사슬을 바꾸면 다른 사슬이 달라질 수 있어서', '사슬 하나를 바꾸면 이웃한 두 꼭짓점의 색이 같아져서'], answer: '2', why: en ? 'The two chains can cross, so swapping one changes the other.' : '두 사슬은 서로 엇갈릴 수 있다. 하나를 바꾸면 다른 사슬의 모양이 달라진다.', mine: '1', ok: false }, from: ['[[kempe-chain]]'] }]
      const more = [{ kind: 'user', at, text: en ? 'Explain it on a screen' : '화면으로 설명해 줘' }, card, { kind: 'text', at, text: en ? 'Two pages. No new file was made.' : '두 장으로 나눴습니다. 새 파일은 만들지 않았습니다.' }, { kind: 'result', at, ok: true, seconds: 9 }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...more] } } : body })
      })
    }
    if (name.startsWith('agent-task-') && done) {
      // 작업 제안 카드 (12/26 피드백 19:15): 위와 같이 대화 응답만 바꾼다. 두 장이 함께 기다려 넘기는 단추가 보인다
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const project = (await fetch(`${base}api/researches/${encodeURIComponent(rid)}`).then((r) => r.json())).research.title
      const card = {
        kind: 'newtask', at, id: 'shot-task-1', rid, project,
        draft: {
          title: en ? 'Try other starting colourings' : '초기 색칠을 바꿔 보기',
          task: en
            ? 'The search did not finish for three maps with $n = 13$ regions. See whether another starting colouring helps.\n\n- Start from a random colouring\n- Start from the answer for $n = 12$'
            : '나라가 $n = 13$개인 지도 셋에서 탐색이 끝나지 않았다. 처음 색칠을 바꾸면 나아지는지 본다.\n\n- 무작위 색칠에서 시작\n- $n = 12$의 답에서 시작',
          why: en ? 'If it helps, larger maps use this search too.' : '나아지면 더 큰 지도도 이 방법으로 찾는다.',
          refs: ['workbench/topics/kempe/list-coloring/note.md', 'code/search/run.py'],
        },
        asks: [{ field: 'end', q: en ? 'If neither finishes, should I stop or look for another method?' : '둘 다 끝나지 않으면 그만둘까요, 다른 방법을 더 볼까요?' }],
      }
      const short = { ...card, id: 'shot-task-2', asks: undefined, draft: en
        ? { title: 'Redraw figure 3', task: 'Redraw figure 3 with the new data.', why: 'The figure in the manuscript uses the old data.' }
        : { title: '그림 3 다시 그리기', task: '새 자료로 그림 3을 다시 그린다.', why: '원고의 그림이 옛 자료로 그려져 있다.' } }
      const cards = name === 'agent-task-done' ? [{ ...card, answer: 'created', task: '2026-10-05-list-coloring-bound', edited: true }, { ...short, answer: 'dropped' }] : name === 'agent-task-short' ? [short, card] : [card, short]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.startsWith('agent-env-') && done) {
      // 폴더 · 사이트를 청하는 카드 (명세 138): 끝난 대화에 카드가 있는 것처럼 대화 응답만 바꾼다 (done = 답한 뒤의 세 줄)
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const folder = { kind: 'env', at, id: 'shot-env-1', want: 'read', place: '/Users/me/data/graph-measurements', why: en ? 'The check in section 2 needs the measured degree tables.' : '2절의 확인 계산에 차수를 잰 표가 필요합니다.' }
      const site = { ...folder, id: 'shot-env-2', want: 'site', place: 'oeis.org', why: en ? 'To compare the sequence with the published one.' : '구한 수열을 공개된 수열과 맞춰 봅니다.' }
      const cards = name === 'agent-env-folder' ? [folder] : name === 'agent-env-site' ? [site] : [{ ...folder, answer: 'chat', answeredAt: at }, { ...site, answer: 'always', answeredAt: at }, { ...folder, id: 'shot-env-3', want: 'write', answer: 'denied', answeredAt: at }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.startsWith('agent-account-card') && done) {
      // 돈이 드는 계정으로 바꾸자는 카드 (명세 140): 위와 같이 대화 응답만 바꾼다. extra = 이번 달 추정이 없는 계정, pick = 사용자가 다른 계정을 고름, done = 누른 뒤의 네 줄(기다림 · 답 셋)
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const card = {
        kind: 'account', at, id: 'shot-account-1', from: { id: 'default', name: en ? 'This computer' : '이 컴퓨터', plan: 'Claude Max' },
        to: { id: 'a00001', name: en ? 'Console' : '콘솔', cost: en ? 'This is a Console account billed by usage' : '쓴 만큼 돈을 내는 콘솔 계정입니다', usd: 12.4 },
        why: en ? 'The check stopped at the subscription limit. I want to finish it on the Console account.' : '구독 한도에 걸려 검산이 멈췄습니다. 콘솔 계정으로 이어서 끝내려 합니다.',
      }
      const extra = { ...card, id: 'shot-account-2', to: { id: 'a00002', name: 'Claude Pro', cost: en ? 'Extra usage is on, so going over the limit costs money' : '추가 사용량이 켜져 있어 한도를 넘으면 돈이 듭니다' } }
      const cards = name === 'agent-account-card' || name === 'agent-account-card-pick' ? [card] : name === 'agent-account-card-extra' ? [extra]
        : [{ ...card, id: 'shot-account-0', later: { id: card.to.id, name: card.to.name } }, { ...card, answer: 'switched', answeredAt: at }, { ...extra, answer: 'refused', note: en ? 'Wait until the limit resets.' : '한도가 풀릴 때까지 기다리세요.', answeredAt: at }, { ...extra, id: 'shot-account-3', answer: 'withdrawn', answeredAt: at }]
      // 고를 수 있는 계정: 카드의 셋과 이름을 맞춘다
      await page.route(/\/api\/claude-accounts(\?|$)/, async (route) => {
        const res = await route.fetch(), body = await res.json().catch(() => null)
        const accounts = [{ ...card.from, limits: { five: { used: 100 }, week: { used: 71 } }, login: true }, { ...card.to, usd: undefined, spend: { month: at.slice(0, 7), usd: 12.4, limit: 50 }, login: true }, { ...extra.to, limits: { five: { used: 22 }, week: { used: 64 } }, login: true }, { id: 'a00003', name: en ? 'Lab' : '연구실', plan: 'Claude Max', limits: { five: { used: 8 }, week: { used: 31 } }, login: true }]
        return route.fulfill({ response: res, json: body?.accounts ? { ...body, accounts } : body })
      })
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.startsWith('agent-accept-card') && done) {
      // 받기 카드 (12/27): 위와 같이 대화 응답만 바꾼다. done = 일부를 받은 줄 · 받지 않은 줄
      await page.goto('about:blank')
      const at = new Date().toISOString(), en = options.lang === 'en'
      const reports = [
        { id: 'r-20261227-100000-aaaaaa', type: '수정', kind: '버그', importance: '높음', what: en ? 'The notice about a failed save shows twice.' : '저장 실패 알림이 두 번 뜬다.' },
        { id: 'r-20261227-100500-bbbbbb', type: '제안', kind: '도구 · 기능 필요', importance: '중간', what: en ? 'An agent cannot mark a done condition that only the user can check, so the task looks unfinished.' : '에이전트가 확인할 수 없는 완료 조건에 「사용자가 확인」 표시를 둘 수 없어, 끝난 작업이 끝나지 않은 것으로 보인다.' },
        { id: 'r-20261227-101000-cccccc', type: '질문', kind: '작업 환경', importance: '낮음', what: en ? 'Should /usage show the Codex account too?' : '/usage에 Codex 계정도 보일까?' },
      ]
      const card = { kind: 'accept', at, id: 'shot-accept-1', reports }
      const cards = name === 'agent-accept-card' ? [card]
        : [{ ...card, answer: 'accepted', answeredAt: at, done: reports.slice(0, 2).map((r) => ({ id: r.id, key: `2026-12-27 10:20 ${r.id}` })), failed: [{ id: 'r-20261227-101000-cccccc', why: en ? 'Cannot accept a report that is Dropped' : '거름 상태의 보고에는 받음을 할 수 없습니다' }] }, { ...card, id: 'shot-accept-2', answer: 'dropped', answeredAt: at }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name.includes('agent-feedback-card') && central) {
      // 피드백 카드 (12/1): 중앙이 feedback_add로 남기려는 글이 카드로 떠 있는 것처럼(done은 올린 것 하나 · 올리지 않은 것 하나) 중앙 대화 응답만 바꾼다
      await page.goto('about:blank') // 앞 화면과 같은 주소라 새 문서로 열어야 대화를 다시 받는다 (고치던 글도 비운다)
      const at = new Date().toISOString(), en = options.lang === 'en'
      const fb = en
        ? { kind: '수정', target: 'Settings › Agents › Accounts', text: 'Changing the account per conversation kind leaves open conversations on the old account. Apply it to open conversations too, or show on that row which ones run on another account.' }
        : { kind: '수정', target: '설정 › 에이전트 › 계정', text: '대화 종류별 계정을 바꿔도 이미 열린 대화는 옛 계정으로 돈다. 열린 대화에도 적용하거나, 다른 계정으로 도는 대화를 그 줄에 보일 것.' }
      const other = en ? { kind: '제안', target: 'Home › Calendar', text: 'Show paper deadlines on the calendar.' } : { kind: '제안', target: '홈 › 한 일 달력', text: '달력에 논문 마감도 보이면 좋겠다.' }
      const doneShot = name.endsWith('-done')
      const cards = doneShot
        ? [{ kind: 'feedback', at, id: 'shot-fb-1', fb, answer: 'filed', answeredAt: at, key: `2026-12-01 12:23 ${fb.target}` }, { kind: 'feedback', at, id: 'shot-fb-2', fb: other, answer: 'dropped', answeredAt: at }]
        : [{ kind: 'feedback', at, id: 'shot-fb-1', fb, by: 'codex' }] // 방 참가자가 제안한 카드 (12/26)
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(central)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, ...(!doneShot && { asks: true, waiting: { kind: 'question', text: `${en ? 'File as feedback?' : '피드백으로 올릴까요?'} · ${fb.target} · ${fb.text}` } }), items: [...body.chat.items, ...cards] } } : body })
      })
    }
    if (name === 'agent-central-ask' && central) {
      // 작업 현황의 허락 답하기 (12/1): 하위 대화 둘이 허락 카드에서 멈춘 것처럼 중앙의 작업 현황(/api/agent-chats/:id/board)과 그 두 대화의 응답만 바꾼다
      await page.goto('about:blank') // 앞 화면과 같은 주소라 새 문서로 열어야 다시 받는다
      const at = new Date().toISOString()
      const en = options.lang === 'en'
      // 프로젝트 대화의 노트 고치기(「늘」을 주는 물음)와 앱 고치기 대화의 푸시(꼭 매번 묻는 물음: 「늘」 없음). why = 중앙이 사용자에게 남기는 까닭
      const asks = {
        [kidplan]: { ask: { kind: 'ask', at, id: 'shot-kid-edit', tool: 'mcp__workbench__note_edit', summary: 'workbench/topics/kempe/list-coloring/note.md', does: 'edit' }, why: en ? 'changing research or concept notes' : '연구 노트 · 개념 노트 변경 확정' },
        [kidapp]: { ask: { kind: 'ask', at, id: 'shot-kid-push', tool: 'Bash', summary: 'git push origin claude/export-menu', does: 'outside', once: true, critical: 'outside' }, why: en ? 'sending something outside' : '외부로 내보내기' },
      }
      await page.route(/\/api\/agent-chats\/[^/]+\/board$/, async (route) => {
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        const kids = body?.kids?.map((k) => { const x = asks[k.id]; return x ? { ...k, state: 'waiting', wait: 'ask', turn: true, ask: { id: x.ask.id, critical: x.why } } : k })
        return route.fulfill({ response: res, json: kids ? { ...body, kids } : body })
      })
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        const hit = Object.entries(asks).find(([k]) => url.pathname.endsWith(`/${encodeURIComponent(k)}`))?.[1]
        if (route.request().method() !== 'GET' || !hit) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        // 그 대화가 실제로 기다리던 계획 · 시안 카드는 답한 것으로 두고 허락 카드 하나만 남긴다
        const items = body?.chat?.items.map((x) => (x.kind === 'ask' && !x.answer ? { ...x, answer: 'allow' } : x))
        return route.fulfill({ response: res, json: items ? { ...body, chat: { ...body.chat, state: 'waiting', wait: 'ask', items: [...items, hit.ask] } } : body })
      })
    }
    if (name === 'agent-central-long' && central) {
      // 중앙이 길어졌다는 띠 (11/30 「중앙 대화 새로 시작」): 앞 내용을 두 번 요약했고 컨텍스트가 142k / 167k인 것처럼 중앙 대화 응답만 바꾼다
      await page.goto('about:blank') // 바로 앞 agent-central-fresh와 같은 주소라 새 문서로 열어야 대화를 다시 받는다
      const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
      const more = [
        { kind: 'compact', at: ago(180), auto: true, before: 165_000, after: 31_000 },
        { kind: 'compact', at: ago(32), auto: true, before: 150_000, after: 29_000 },
        // 항목별 몫 (12/2, 시안 J 안 a의 수): 중앙 15% · 모델 창 100만 → 압축 선 150k, 압축 창 183k
        { kind: 'result', at: ago(5), ok: true, seconds: 40, context: { used: 86_000, window: 1_000_000, compactAt: 150_000 }, breakdown: sampleBreakdown(ago(5)) },
      ]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(central)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        // cutCompacts: 잘린 앞줄에 있던 압축 셋까지 세어 「압축 5번」 (12/28 피드백 「요약 횟수」)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, cutCompacts: 3, items: [...body.chat.items, ...more] } } : body })
      })
    }
    if ((name === 'agent-central-auto' || name === 'agent-central-asked' || name === 'agent-central-member-key') && central) {
      // 중앙이 대신 답한 허락의 기록 (12/27 피드백 01:44): 서버(answerKid)가 적는 꼴 그대로 한 줄을 중앙 대화 응답에 더한다. asked는 방장이 긴 물음으로 부른 참가자의 답 (12/28), member-key는 키가 없어 답하지 못한 Gemini (12/28)
      await page.goto('about:blank')
      const q = options.lang === 'en' ? 'You are a researcher who sees this app for the first time. Read the screen and list what confuses you, most important first. '.repeat(4) : '당신은 이 앱을 처음 보는 연구자입니다. 화면을 읽고 헷갈리는 곳을 중요한 차례로 적어 주세요. '.repeat(6)
      const asked = { kind: 'member', by: 'codex', from: 'host', q, used: { model: 'gpt-6.3-astra', effort: 'medium' }, text: options.lang === 'en' ? 'The first screen should show its purpose first.' : '첫 화면에서 목적이 먼저 보여야 합니다.' }
      const cmd = `\`\` mkdir -p \${TMPDIR:-/tmp}/tc; for f in a b; do grep -n ${kidapp} "$f/tc"; done; echo \`date\` && pnpm --filter @rw/server exec vitest… \`\``
      const text = options.lang === 'en' ? `Automatic: allowed ${cmd} in "Pictures missing in feedback"` : `자동: 「피드백 그림 안 보임」의 ${cmd} → 허락`
      const noKey = { kind: 'member', by: 'gemini', from: 'host', q: options.lang === 'en' ? 'Read this proof as someone new to it' : '이 증명을 처음 보는 눈으로 읽어 주세요', error: 'Gemini API key is missing or not configured.', seconds: 3 }
      const item = name === 'agent-central-asked' ? asked : name === 'agent-central-member-key' ? noKey : { kind: 'text', text }
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(central)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, items: [...body.chat.items, { ...item, at: new Date().toISOString() }] } } : body })
      })
    }
    if (name.startsWith('agent-central-info') || name === 'agent-codex-notice') {
      // 참가자 · 고른 모델의 알약 (12/26): 예제에는 Codex가 없어 모델 목록만 실제와 같은 꼴로 준다
      await page.goto('about:blank')
      await page.route(/\/api\/agent-chats\/models\?agent=codex/, (route) => route.fulfill({ json: { models: [{ value: 'default', name: '기본 모델', desc: '', resolved: 'gpt-6.3-astra[high]' }, ...['low', 'medium', 'high'].map((d) => ({ value: `gpt-6.3-astra[${d}]`, name: `GPT-6.3 Astra (${d})`, desc: '' }))] } }))
    }
    if ((name === 'agent-codex-context' || name === 'agent-codex-usage' || name === 'agent-codex-notice') && done) {
      // Codex 대화 (12/2): ACP가 알려 주는 쓴 양 · 창만 있고 항목별 몫 · 압축 선 · 압축 기록이 없다. 같은 대화를 그렇게 바꿔 보인다
      await page.goto('about:blank')
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        const items = body?.chat?.items.filter((x) => x.kind !== 'compact').map((x) => (x.kind === 'result' ? { kind: 'result', at: x.at, ok: x.ok, seconds: x.seconds, tokens: x.tokens, ...(x.context && { context: { used: 48_000, window: 272_000 } }) } : x))
        if (items && name === 'agent-codex-usage') {
          const at = new Date().toISOString(), en = options.lang === 'en', later = (h) => new Date(Date.parse(at) + h * 3_600_000).toISOString() // 다시 차는 때는 늘 읽은 때보다 뒤
          items.push({ kind: 'usage', at, agent: 'codex', rows: [
            { name: en ? 'This computer' : '이 컴퓨터', plan: 'Plus', roles: ['feedback', 'app', 'project', 'sub', 'record'], here: true, limits: { at, five: { used: 18, resetsAt: later(3) }, week: { used: 41, resetsAt: later(120) } } },
            { name: en ? 'Second account' : '둘째 계정', roles: [] },
          ] })
        }
        if (items && name === 'agent-codex-notice') {
          // 마지막 지시 바로 뒤: 다시 열 때의 경고 (서버 agentAcp.ts가 내는 글과 같은 꼴)
          items.splice(0, items.length, ...items.filter((x) => !['side', 'usage', 'review'].includes(x.kind))) // 답 아래의 카드에 밀려 그 줄이 화면 밖으로 나가지 않게
          const last = items.findLastIndex((x) => x.kind === 'user')
          items.splice(last + 1, 0, { kind: 'notice', at: items[last].at, text: `This session was recorded with model \`gpt-6.3-astra\` but is resuming with \`gpt-6.1-sol\`.\n${options.lang === 'en' ? 'The selected model was applied after that. Answering model' : '그 뒤 고른 모델을 적용했습니다. 답하는 모델'}: gpt-6.3-astra[high]` })
        }
        return route.fulfill({ response: res, json: items ? { ...body, chat: { ...body.chat, agent: 'codex', isolated: true, model: name === 'agent-codex-notice' ? 'gpt-6.3-astra[high]' : 'default', items } } : body })
      })
    }
    // 설정 › LaTeX 「TeX」 절 · 서식 설정의 묻는 줄 (명세 84, 12/12 고친 시안): TeX 상태와 설치된 목록은 지어낸 답으로 (예제 컴퓨터의 TeX와 상관없이 같은 그림)
    if (name.startsWith('latex-tex-')) {
      await page.goto('about:blank')
      const json = texShot(name, options.lang)
      const list = json.found ? texPackagesShot(options.lang) : { available: false, packages: [] }
      await page.route(/\/api\/tex$/, (route) => route.fulfill({ json }))
      await page.route(/\/api\/tex\/packages$/, (route) => route.fulfill({ json: list }))
    }
    if (ACCOUNT_SYNC.has(name)) await fakeAccountSync(page, name, options.lang === 'en')
    if (name === 'repos-personal') await fakePersonalRepo(page)
    // 계정의 시작 준비 (명세 161): 예제에는 프로젝트가 있어 꼭 할 것이 남지 않으므로, 프로젝트가 없는 답으로 바꾼다
    if (name === 'settings-accounts-first') {
      await page.goto('about:blank')
      await page.route(/\/api\/setup$/, async (route) => { const res = await route.fetch(); return route.fulfill({ response: res, json: { ...(await res.json()), projects: 0 } }) })
    }
    // 앱 개발 대화의 격리 (명세 134): 예제 앱은 서비스가 아니라 켤 수 없으므로 상태를 지어낸 답으로
    if (name.startsWith('settings-app-box')) {
      await page.goto('about:blank')
      await page.route(/\/api\/app-box$/, (route) => route.fulfill({ json: { state: name === 'settings-app-box-on' ? 'on' : 'off', chats: name === 'settings-app-box-busy' ? 2 : 0 } }))
    }
    if (name === 'settings-agent-access') { await page.goto('about:blank'); await outsideShot(page) }
    // 환경의 폴더 (명세 138): 추가한 폴더와 격리 상태를 지어낸 답으로 (찍는 컴퓨터의 격리와 상관없이 같은 그림)
    if (name.includes('settings-env-')) {
      await page.goto('about:blank')
      await page.route(/\/api\/settings\/env-folders$/, (route) => route.fulfill({ json: /-env-(list-)?long/.test(name) ? envLongShot(options.lang === 'en') : envFoldersShot(options.lang === 'en', !name.endsWith('-nowalls')) }))
      if (name === 'settings-env-tools') await page.route(/\/api\/mcp-servers$/, (route) => route.fulfill({ json: envToolsShot() }))
    }
    // 그림 화면의 TeX 묻는 줄 (12/14 시안): TeX 상태와 그림 목록의 못 그린 tikz 표시를 지어낸 답으로 (예제 컴퓨터의 TeX와 상관없이 같은 그림)
    if (name === 'figures-tex-ask' || name === 'figure-tex-ask') {
      await page.goto('about:blank')
      const json = texShot(name, options.lang)
      await page.route(/\/api\/tex$/, (route) => route.fulfill({ json }))
      await page.route(/\/api\/figures(\?.*)?$/, async (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        const figures = body?.figures?.map((f) => (f.kind === 'tikz' ? { ...f, broken: true } : f))
        return route.fulfill({ response: res, json: figures ? { ...body, figures } : body })
      })
      // tikz 그림은 처음 깐 TinyTeX처럼 못 그린다 (서버의 422 답과 같은 꼴)
      await page.route(/\/api\/figures\/file\?id=[^&]*\.tikz/, (route) => route.fulfill({ status: 422, json: { error: options.lang === 'en' ? "Could not draw the tikz figure: ! LaTeX Error: File `standalone.cls' not found." : "tikz 그림을 그리지 못했습니다: ! LaTeX Error: File `standalone.cls' not found." } }))
    }
    if (name === 'papers-abstract') {
      // 고른 논문의 초록 (명세 153): 예제 번호는 arXiv에 없어 답을 지어낸다
      const abstract = Array(5).fill(options.lang === 'en' ? 'We study list colorings of planar graphs with $k \\ge 5$ colors and show how Kempe chains change them.' : '이 예제 글은 색 $k \\ge 5$개로 칠한 평면 그래프의 목록 색칠을 다루고, 켐프 사슬이 그 색칠을 어떻게 바꾸는지 보인다.').join(' ')
      await page.route(/\/api\/papers\/peek\?/, (route) => route.fulfill({ json: { authors: [], abstract, offline: false } }))
    }
    if (name === 'repos' || name === 'agent-repo') {
      // 긴 브랜치 이름 (12/23 피드백): 예제는 git 저장소가 아니라, 긴 브랜치에 있는 저장소의 답을 넣는다. 저장소 이름이 글자 단위로 꺾이면 안 된다
      await page.goto('about:blank')
      const repo = { state: 'ok', branch: 'claude/reader-graph-boundary-coloring-check-2026-12-23', remote: { name: 'origin', shown: 'example/map-coloring', web: null }, upstream: 'origin/main', ahead: 0, behind: 0, dirty: 0, untracked: 0, fetchedAt: Date.now() }
      await page.route(/\/api\/researches\/[^/]+\/repo(\?.*)?$/, (route) => route.fulfill({ json: { repo } }))
    }
    if (name === 'notice-bell') {
      // 반영 대기 새 버전 (11/30 결정 4 A): 예제 모드는 앱 업데이트를 쓰지 않아, 받아 빌드해 두고 대화 하나를 기다리는 상태를 가로채 보인다
      const status = { running: 'a'.repeat(40), head: 'b'.repeat(40), branch: 'main', upstream: 'origin/main', behind: 0, blocked: null, incoming: ['Missing concept note screen (#821)', 'Info panel menu (#815)'], resolved: [], prepared: true, started: 'a'.repeat(40), waitingAgents: 1, waitingUntil: new Date(Date.now() + 18 * 60_000).toISOString() }
      // 앱 상태는 화면을 처음 읽을 때만 받으므로 새 문서로 연다
      await page.goto('about:blank')
      await page.route(`${base}api/app/status*`, (route) => route.fulfill({ json: { enabled: true, status } }))
    }
    if (name === 'notice-bell' || name === 'notice-update-blocked' || name === 'notice-review' || name === 'about-research-review') {
      // 다시 볼 날 (12/1): 목록의 실제 날짜와 상관없이 같은 그림이 되게 /api/rules의 다시 알릴 날을 가로챈다. 알림 그림은 날이 된 줄 없이, 다시 볼 날 그림은 토론 대화 줄 하나만
      const review = name === 'notice-review' || name === 'about-research-review'
      await page.goto('about:blank')
      await page.route(`${base}api/rules`, async (route) => {
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        if (!body?.rows) return route.fulfill({ response: res, json: body })
        // 알림 종은 일주일 넘은 소식을 빼므로 날은 고정하지 않고 어제로 둔다 (12/7: 고정한 11/30이 일주일을 넘겨 그림이 깨졌다)
        const at = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE')
        const rows = body.rows.map(({ revisit: _, ...r }) => (review && r.entry.id === 'debate-chat' ? { ...r, revisit: { at, due: true } } : r))
        return route.fulfill({ response: res, json: { ...body, rows, answerable: true } })
      })
    }
    if (name.startsWith('settings-storage')) {
      // 저장 공간 (12/26): 예제 모드에는 쌓인 것이 거의 없어 지어낸 크기를 넣는다. -counting은 파일이 많은 묶음을 아직 세는 때
      const MB = 1024 * 1024, late = name.endsWith('-counting') ? ['agent-packages', 'verification-work', 'chat-worktrees'] : []
      const rows = /** @type {[string, string, number, number][]} */ ([['agent-packages', 'cache', 98_204, 6042], ['verification-work', 'cache', 5120, 310], ['chat-worktrees', 'kept', 279_540, 7680], ['open-chats', 'kept', 312, 186], ['chat-uploads', 'kept', 23, 74.1], ['chat-mockups', 'kept', 140, 58.3],
        ['archived-chats', 'kept', 84, 21.4], ['server-log', 'kept', 1, 12.7], ['note-trash', 'kept', 6, 1.2], ['accounts', 'account', 1930, 702]])
        .map(([kind, group, files, mb]) => (late.includes(kind) ? { kind, group, counted: false, files: 0, bytes: 0 } : { kind, group, counted: true, files, bytes: Math.round(mb * MB) }))
      await page.goto('about:blank')
      await page.route(`${base}api/storage`, (route) => route.fulfill({ json: { rows } }))
      // GitHub에 백업한 것 (명세 186): 예제 모드는 백업하지 않아 답을 지어낸다. -counting은 너무 큰 대화가 있고 저장소가 1GB를 넘은 때
      const over = late.length > 0, chats = { count: over ? 213 : 214, bytes: 38 * MB, repoBytes: (over ? 1230 : 120) * MB, skipped: over ? [options.lang === 'en' ? 'Long computation log' : '긴 계산 기록'] : [] }
      await page.route(`${base}api/backup`, (route) => route.fulfill({ json: { enabled: true, remote: 'https://github.com/me/private-notes.git', running: false, minutes: 60, last: { at: '2027-01-01T05:20:00.000Z', projects: [], commit: null, pushed: true, message: '', pulled: [], conflicts: [], settingsPulled: false, chats } } }))
    }
    if (name === 'notice-update-blocked' || name === 'settings-update-blocked') {
      // 막힌 자동 업데이트 (12/1 막힘 알림): 받을 것이 있는데 고친 파일이 이틀 넘게 막고 있는 상태를 가로채 보인다
      const files = ['docs/specs/draft-plugin.md', 'apps/web/src/Draft.tsx', 'apps/web/src/styles/draft.css', 'docs/notes.md', 'scripts/try.mjs']
      const status = { running: 'a'.repeat(40), head: 'a'.repeat(40), branch: 'main', upstream: 'origin/main', behind: 7, incoming: ['Missing concept note screen (#821)', 'Info panel menu (#815)'], resolved: [], prepared: false, started: 'a'.repeat(40),
        blocked: options.lang === 'en' ? `Not pulling automatically because files were edited on this Mac: ${files.slice(0, 3).join(', ')} and 2 more` : `이 맥에서 고친 파일이 있어 자동으로 받지 않습니다: ${files.slice(0, 3).join(', ')} 외 2개`,
        blockedBy: { kind: 'edited', files, total: files.length }, blockedSince: new Date(Date.now() - 50 * 3600_000).toISOString(), blockedLong: true }
      await page.goto('about:blank')
      await page.route(`${base}api/app/status*`, (route) => route.fulfill({ json: { enabled: true, status } }))
    }
    if (name === 'agent-panel-suggestion' && done) {
      // 도는 차례의 노트 고침 줄 (12/28): 끝난 차례의 줄은 답 아래 「노트 n」으로 모이므로, 그 대화가 노트를 고치고 아직 도는 것처럼 응답만 바꾼다
      const at = new Date().toISOString()
      const turn = [{ kind: 'user', at, text: options.lang === 'en' ? 'Put the rerun in the note' : '다시 계산한 결과를 노트에 적어 줘' }, { kind: 'edit', at, file: 'workbench/notes/kempe-recoloring/note.md', added: 1, removed: 1 }]
      await page.route(/\/api\/agent-chats\//, async (route) => {
        if (route.request().method() !== 'GET' || !new URL(route.request().url()).pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
        const res = await route.fetch()
        const body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, state: 'running', live: true, since: at, updated: at, items: [...body.chat.items, ...turn] } } : body })
      })
    }
    if (name === 'agent-note-open' || name === 'agent-panel-suggestion') {
      // 답 아래 고친 노트의 링크 (12/28): 끝난 대화가 고친 노트에 내 문단 제안 하나가 기다리는 것으로 프로젝트의 에이전트 고침 목록을 가로챈다
      await page.goto('about:blank')
      const en = options.lang === 'en', file = 'workbench/notes/kempe-recoloring/note.md'
      const suggestion = { id: 'shot-panel-1', key: `note:${rid}:${file}`, target: { kind: 'note', rid, file }, title: en ? 'Kempe recoloring' : 'Kempe 다시 칠하기',
        before: en ? 'Check: five colors remain in every case up to degree 4.' : '확인: 최대 차수 4까지 모든 경우에서 다섯 색이 남는다.',
        after: en ? 'Check: five colors remain in every case up to degree 5 (rerun 10/21).' : '확인: 최대 차수 5까지 모든 경우에서 다섯 색이 남는다 (10/21 다시 계산).',
        reason: en ? 'Result of the rerun up to degree 5' : '차수 5까지 다시 돌린 결과', by: 'claude', at: new Date().toISOString(), chat: done }
      await page.route(new RegExp(`/api/agent-edits\\?scope=${rid}$`), (route) => route.fulfill({ json: { reviews: [], attempts: [], suggestions: [suggestion] } }))    }
    if (CONCEPT_SUGGESTION_SHOTS.includes(name)) {
      // 개념노트의 내 문단에 대한 제안 (12/1): 지식의 에이전트 고침 목록을 예제 제안 하나가 든 답으로 가로챈다
      await page.goto('about:blank')
      const held = conceptSuggestions(options.lang)
      if (name === 'knowledge-suggestion-answering') held.suggestions = held.suggestions.map((s) => ({ ...s, revising: true, reviseChat: { id: 'chat-made-it', rid: 'library' } }))
      await page.route(/\/api\/agent-edits\?scope=library$/, (route) => route.fulfill({ json: { reviews: [], attempts: [], ...held } }))
    }
    if (name.startsWith('agent-library-') && kidplan) {
      // 예제에는 라이브러리 대화도 GitHub에 이어진 라이브러리도 없다: 대화의 자리를 라이브러리로, 라이브러리 답을 올리지 않은 커밋 · 갈라짐으로 바꾼다
      await page.goto('about:blank')
      const split = name === 'agent-library-untangle'
      const repo = { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead: 3, behind: split ? 2 : 0, fetchedAt: Date.now() }
      await page.route(/\/api\/library\/repo$/, (route) => route.fulfill({ json: { repo, ...(split ? { diverged: true } : { unpushed: true }) } }))
      await page.route(/\/api\/library\/repo\/merge$/, (route) => route.fulfill({ status: 409, json: { error: options.lang === 'en' ? 'Not merged because this computer and GitHub changed the same files: concepts/graph-coloring.md.' : '이 컴퓨터와 GitHub가 같은 파일을 고쳐 합치지 않았습니다: concepts/graph-coloring.md.' } }))
      await page.route(/\/api\/agent-chats\//, async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(kidplan)}`)) return route.fallback()
        const res = await route.fetch(), body = await res.json().catch(() => null)
        return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, rid: '_library' } } : body })
      })
    }
    if (name === 'settings-library-diverged') {
      // 예제 라이브러리는 GitHub에 이어져 있지 않다: 양쪽에 새 커밋이 있는 답으로 가로챈다
      await page.goto('about:blank')
      const repo = { state: 'ok', branch: 'main', upstream: 'origin/main', remote: { name: 'origin', shown: 'github.com/example/library', web: null }, last: null, dirty: 0, untracked: 0, ahead: 12, behind: 7, fetchedAt: Date.now() }
      await page.route(/\/api\/library\/repo$/, (route) => route.fulfill({ json: { repo, diverged: true } }))
    }
    if (name === 'agent-line-link' && appchat) {
      await page.goto('about:blank')
      await page.route(/\/api\/agent-chats(\?|$)/, async (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        const res = await route.fetch(), body = await res.json()
        // 하나는 이름이 긴 글, 나머지는 PR 번호
        await route.fulfill({ response: res, json: { ...body, chats: body.chats.map((c) => (c.id === appchat ? { ...c, asks: true, spec: 'docs/note-review-trial.md', added: 116, removed: 49 } : { ...c, spec: undefined, pr: { number: 1913, url: 'https://github.com/example/example/pull/1913' }, added: 282, removed: 50 })) } })
      })
    }
    if (name === 'agent-unseen') { await page.goto(base); await page.evaluate(() => localStorage.removeItem('rw-agent-seen')); await page.goto('about:blank') }
    // 앱이 도는 페이지에서 적으면, 켜지며 지금 값(열림)을 적는 앱(useStoredFlag)이 덮어쓸 때가 있다 (1/1 CI): 같은 주소의 앱이 아닌 페이지에서 적는다
    if (name === 'agent-recent') { await page.goto(`${base}api/researches`); await page.evaluate(() => localStorage.setItem('rw-side-agent', 'false')); await page.goto('about:blank') }
    if (name.startsWith('agent-archive') && done) { await fetch(`${base}api/agent-chats/${done}/archive`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ archived: true }) }); await page.goto(base); await page.evaluate(() => localStorage.setItem('rw-agent-filter', '"archived"')); await page.goto('about:blank') }
    if (name.startsWith('chat-older') && done) await showOlder(page, done, options.lang === 'en')
    if (name === 'agent-app-stopped' && appchat) await showStopped(page, appchat, options.lang === 'en')
    if (name === 'agent-pr-links' && appchat) {
      // 예제 서버는 GitHub에 묻지 않는다: 상태 셋과 명세, 제목을 모르는 번호를 끼운다
      const en = options.lang === 'en', url = (n) => `https://github.com/emergence-project/emergence-workbench/pull/${n}`
      await page.route(new RegExp(`/api/agent-chats/${appchat}/prs$`), (route) => route.fulfill({ json: { prs: [
        { number: 234, url: url(234), made: true, state: 'open', title: en ? 'Keep the note export menu inside the screen' : '노트 머리줄 내보내기 메뉴가 화면 오른쪽에서 잘리지 않게', spec: { path: '.agents/specs/12-split-list.md', unit: 'PR 2' } },
        { number: 228, url: url(228), made: false, state: 'merged', title: en ? 'Menus that open near an edge turn to the other side' : '가장자리에서 여는 메뉴는 반대쪽으로 펼침' },
        { number: 221, url: url(221), made: false, state: 'closed', title: en ? 'Move the export menu to the sidebar' : '내보내기 메뉴를 사이드바로 옮김' },
        { number: 198, url: url(198), made: false },
      ] } }))
      await page.goto('about:blank')
    }
    if (name.startsWith('agent-cloud-')) { if (hash.includes('{appchat}')) await showCloud(page, name, appchat, options.lang === 'en'); else await page.goto('about:blank') }
    const at = name.startsWith('app-link-') ? await seedAppLink(page, name, { base, lang: options.lang, root }) : name === 'settings-app-box-confirm-mac' ? macWindow(base) : base
    if (name === 'agent-overwritten' || name === 'agent-overwritten-restored') {
      try { seedWriteCopies(sandbox, researches[0], done) } catch (e) { problems.push(`${name}: 예제 사본을 넣지 못함 (${e.message})`) }
      await page.goto('about:blank')
    }
    await page.goto(at + hash.replace(/\{doc:(\w+)\}/, (_, k) => encodeURIComponent(taskDocs?.[k] ?? '')).replace('{rid}', encodeURIComponent(rid)).replace('{chat}', encodeURIComponent(chat)).replace('{done}', encodeURIComponent(done)).replace('{fbchat}', encodeURIComponent(fbchat)).replace('{appchat}', encodeURIComponent(appchat)).replace('{recordchat}', encodeURIComponent(shotRecords?.chat ?? '')).replace('{central}', encodeURIComponent(central)).replace('{debate}', encodeURIComponent(debate)).replace('{kidapp}', encodeURIComponent(kidapp)).replace('{kidplan}', encodeURIComponent(kidplan)))
    await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' })
    await page.waitForLoadState('networkidle')
    if (name === 'paper-open' || name === 'paper-open-paint') {
      // Wait before opening the paint menu, too: its overlay can appear before the page is drawn.
      // pdf.js may be unavailable in the capture environment, so this bounded wait is non-fatal.
      await firstPageDrawn(page).catch(() => {})
    }
    // 누를 부위는 하나 또는 차례로 여럿. '['로 시작하면 그대로 선택자로 쓴다. '!'로 시작하면 다른 것에 가려 있어도 그 자리를 누른다.
    // 켜고 끄는 단추(aria-pressed)는 이미 켜져 있으면 누르지 않는다: 주소만 같은 앞 화면에서 켠 채로 이어지면 다시 눌러 꺼 버린다(갈래 아이콘, 11/21).
    // '+'로 시작하면 켜기만 한다(이미 켜져 있으면 건너뜀: 오른쪽 사이드바 여닫기는 앞 화면의 상태가 남는다, 11/24)
    // 앞 화면(agent-attach)이 같은 주소에서 열어 둔 ＋ 메뉴를 닫고 시작한다 (주소만 바뀌어 다시 읽지 않는다)
    // 계정의 달력 이름 수정 창: 앞 화면(settings-google-calendar)이 같은 주소에서 열어 둔 추가 창을 닫고 시작한다
    // 고친 이력: 앞 화면(feedback-gallery)이 같은 주소에서 열어 둔 크게 보기를 닫고 시작한다
    // 기기의 에이전트: 앞 화면(settings-account-add)이 같은 주소에서 열어 둔 계정 추가 창을 닫고 시작한다
    // 라이브러리의 둘 곳: 앞 화면이 같은 주소에서 열어 둔 메뉴나 창을 닫고 시작한다 (명세 172)
    if (name === 'settings-library-cloud' || name === 'settings-papers' || name === 'settings-library-docs') await page.keyboard.press('Escape')
    if (name === 'agent-element-chip' || name === 'agent-answer-steps' || name === 'agent-pick-send' || name === 'agent-central-changes' || name === 'settings-google-calendar-rename' || name === 'feedback-revised' || name === 'settings-acp-agents' || name === 'settings-account-add') await page.keyboard.press('Escape')
    for (const c1 of [click ?? []].flat()) {
      const on = c1.startsWith('+')
      const c0 = on ? c1.slice(1) : c1
      // '~'로 시작하면 누르지 않고 그 글의 한 줄을 고른다 (세 번 누르기: 고른 글 메뉴, 12/27)
      const force = c0.startsWith('!'), pick = c0.startsWith('~')
      const c = force || pick ? c0.slice(1) : c0
      // '[고르기 상자]=값'은 누르지 않고 그 값을 고른다 (머릿줄의 「보기 ▾」 · 「묶기 ▾」, 명세 108)
      const pickOne = /^(\[data-ui="[^"]+"\])=([\w-]+)$/.exec(c)
      if (pickOne?.[1] && pickOne[2]) { await page.locator(pickOne[1]).filter({ visible: true }).first().selectOption(pickOne[2], { timeout: 10_000 }).catch(() => problems.push(`${name}: ${c}를 고르지 못함`)); continue }
      const sel = c.startsWith('[') ? c : `[data-ui="${c}"]`
      // 숨은 탭(열어 둔 다른 노트)에도 같은 부위가 있으니 보이는 것을 누른다
      const target = page.locator(sel).filter({ visible: true }).first()
      // 대화 화면의 레일 단추(「… 칸 버튼」 등)는 켜진 것을 누르면 사이드바가 닫히니, 이미 켜졌으면 누르지 않는다 (12/27)
      if (await target.evaluate((el, asked) => (asked || !!el.closest('.rail-r[data-ui="오른쪽 레일"]')) && (el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true'), on || sel.includes('data-mode='), { timeout: 10_000 }).catch(() => false)) continue
      await target.click({ timeout: 10_000, force, clickCount: pick ? 3 : 1 }).catch(() => problems.push(`${name}: ${sel}를 누르지 못함`))
    }
    // 「본문 보기」로 연 본문 (명세 153 C4): 쪽의 글이 그려진 뒤에 찍는다. 빈 쪽은 본문이 열렸다는 그림이 아니다
    if (name === 'papers-read') await firstPageDrawn(page).catch(() => problems.push(`${name}: PDF의 첫 쪽이 그려지지 않음`))
    // 셸이 끝난 빈 터미널 (12/28): 셸이 열리면 exit로 끝낸다. 셸을 열 수 없는 곳(격리된 대화)에서는 처음부터 같은 빈 화면이다
    if (name === 'agent-terminal-ended') {
      const pane = page.locator('[data-ui="터미널 칸"]').filter({ visible: true }), ended = pane.locator('[data-ui="터미널 끝남"]')
      await (async () => {
        await pane.locator('.term-where', { hasText: '·' }).or(pane.locator('[data-ui="열린 터미널"]', { hasText: '·' })).or(ended).first().waitFor({ timeout: 10_000 })
        if (!await ended.isVisible()) { await pane.locator('.term-screen').click(); await page.keyboard.type('exit'); await page.keyboard.press('Enter') }
        await ended.waitFor({ timeout: 10_000 })
      })().catch(() => problems.push(`${name}: 셸이 끝난 화면이 나오지 않음`))
    }
    if (name === 'agent-screen-card' || name === 'agent-screen-quiz') { await page.locator('[data-ui="조립한 카드"]').last().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {}); await page.waitForTimeout(600) }
    if (name.startsWith('chat-older')) await page.locator('[data-ui="대화 줄들"]').first().evaluate((el) => { el.scrollTop = 0 }).catch(() => {})
    // 슬라이드의 글 도구는 글을 골라야 보인다 (명세 169). 2배로 찍을 때는 틀 안에서 누르는 자리가 어긋나, 자리 대신 글에 바로 누르기를 보낸다
    if (name === 'output-slide-edit') await page.locator('[data-ui="작업물 탭"] iframe[src*="slide-frame"]').filter({ visible: true }).contentFrame().frameLocator('iframe').locator('[data-rw-n]').first()
      .evaluate((el) => { for (const kind of ['pointerdown', 'click']) el.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, button: 0 })) }, undefined, { timeout: 10_000 }).catch((e) => problems.push(`${name}: 슬라이드의 글을 고르지 못함 (${e.message})`))
    if (name === 'chat-find') await page.locator('[data-ui="대화 찾기"]').first().fill(options.lang === 'en' ? 'five color' : '다섯 색', { timeout: 10_000 }).then(() => page.locator('[data-ui="찾은 줄"]').first().waitFor({ timeout: 10_000 })).catch(() => problems.push(`${name}: 글에서 찾은 줄이 없음`))
    // 앱 문서의 편집기: 고친 줄이 사이드바의 「수정 검토」에 보이는 모습 (12/27)
    if (name === 'knowledge-suggestion-answering') await page.locator('[data-ui="본문에서 수정"] .cm-content').first().press('ControlOrMeta+End').then(() => page.keyboard.type(options.lang === 'en' ? ' My words.' : ' 내가 더한 글.')).catch(() => problems.push(`${name}: 본문에 적지 못함`))
    if (name === 'docs-spec-whole' || name === 'docs-spec-edit') await page.locator('.cn-edit .cm-content').filter({ visible: true }).first().press('End').then(() => page.keyboard.type(options.lang === 'en' ? ' Added words.' : ' 더한 말.')).catch(() => problems.push(`${name}: 편집기에 적지 못함`))
    // 질문 카드: 직접 쓴 답이 있어 「보내기」가 켜진 모습
    if (name === 'agent-ask-question') await page.locator('[data-ui="질문 카드"] textarea').first().fill(options.lang === 'en' ? 'Leave it in both places' : '두 곳에 모두 남겨 주세요', { timeout: 10_000 }).catch(() => problems.push(`${name}: 직접 쓰기 칸에 적지 못함`))
    // 그림 파일을 입력란 위로 끌고 온 모습 (12/2 chatDrop.ts): 놓지 않고 찍고, 찍은 뒤 끌기를 끝내 표시를 끈다(아래 dragend)
    if (name === 'agent-drop') await page.locator('[data-ui="에이전트 입력란"] textarea').first().evaluate((el) => { const d = new DataTransfer(); d.items.add(new File([''], 'drop.png', { type: 'image/png' })); for (const type of ['dragenter', 'dragover']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })) }).catch(() => problems.push(`${name}: 끌기를 보내지 못함`))
    // 그림 첨부 카드: 화면 그림처럼 그린 PNG를 입력란에 놓는다 (chatDrop.ts의 drop)
    if (name === 'agent-image-chip' || name === 'agent-image-peek') await page.locator('[data-ui="에이전트 입력란"] textarea').first().evaluate(async (el) => { const c = Object.assign(document.createElement('canvas'), { width: 480, height: 300 }); const g = c.getContext('2d'); if (!g) return; g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, 480, 300); g.fillStyle = '#ffffff'; g.fillRect(24, 24, 432, 252); g.fillStyle = '#3b6fd8'; g.fillRect(48, 52, 180, 14); g.fillStyle = '#c9c9c4'; for (let y = 88; y < 250; y += 26) g.fillRect(48, y, 120 + ((y * 7) % 260), 10); const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')); const d = new DataTransfer(); d.items.add(new File([blob], '스크린샷 2026-12-02 오후 6.58.44.png', { type: 'image/png' })); for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })) }).catch(() => problems.push(`${name}: 그림을 놓지 못함`))
    if (name === 'agent-image-peek') await page.locator('[data-ui="첨부 칩"] .ac-thumb-open').filter({ visible: true }).first().click({ timeout: 5_000 }).catch(() => problems.push(`${name}: 첨부를 펼치지 못함`))
    // 파일 첨부 타일 (12/26 chatFiles.ts): PDF와 CSV를 함께 놓는다
    if (name === 'agent-file-chip') await page.locator('[data-ui="에이전트 입력란"] textarea').first().evaluate((el) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(2_400_000)], 'spin-wave-dispersion.pdf', { type: 'application/pdf' })); d.items.add(new File([new Uint8Array(18_000)], 'measured-peaks.csv', { type: 'text/csv' })); for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })) }).catch(() => problems.push(`${name}: 파일을 놓지 못함`))
    // 지식 지도는 점 모양 그림을 늦게 읽어 다시 그린다 (WebGL)
    if (name.includes('knowledge-map')) await page.waitForTimeout(1200)
    // 답한 피드백 카드의 접힌 줄은 대화 끝에 있다: 둘 다 보이게 끝까지 내린다
    if (name === 'agent-feedback-card-done') await page.locator('[data-ui="피드백 카드"]').last().scrollIntoViewIfNeeded().catch(() => {})
    if (name === 'agent-account-card-pick') await page.locator('[data-ui="바꿀 계정 줄"][data-id="a00003"]').click({ timeout: 10_000 }).catch(() => problems.push(`${name}: 다른 계정을 고르지 못함`))
    // 다른 기기 · GitHub에 로그인 (명세 140): 앱 비밀번호를 넣어야 시작한다
    if (name === 'settings-device-account-login' || name === 'settings-github-login') await page.locator('[data-ui="앱 비밀번호 칸"] input').fill('sample-only', { timeout: 10_000 }).then(() => page.keyboard.press('Enter')).catch(() => problems.push(`${name}: 앱 비밀번호를 넣지 못함`))
    // note-select는 문단을 세 번 누른다(고른 끝이 다음 수식에 닿아도 메뉴가 뜨는지, 12/26). 나머지는 한 줄을 끌어 고른다
    // 수식 · 옆 패널이 늦게 와 본문이 다시 놓이므로, 화면에 보이게 내리고 자리가 멈춘 뒤에 끈다
    if (name.startsWith('note-select')) await (async () => {
      const para = page.locator('.note-ask p', { hasText: /차수의 합은|degree sum/ }).filter({ visible: true }).first()
      await para.waitFor({ timeout: 10_000 })
      let b = null
      for (let i = 0, still = 0; i < 40 && still < 3; i++) {
        await page.waitForTimeout(150)
        await para.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        const now = await para.boundingBox()
        still = b && now && b.x === now.x && b.y === now.y && b.width === now.width ? still + 1 : 0
        b = now
      }
      if (!b) throw new Error('hidden')
      if (name === 'note-select') { await page.mouse.click(b.x + 30, b.y + 10, { clickCount: 3 }); return }
      await page.mouse.move(b.x + 2, b.y + 10)
      await page.mouse.down()
      await page.mouse.move(b.x + 180, b.y + 10, { steps: 6 })
      await page.mouse.up()
    })().catch(() => problems.push(`${name}: 본문 글을 고르지 못함`))
    // 전체 검색의 「논문」 묶음 (12/26): 예제 라이브러리의 저자 이름
    if (name === 'search-papers') await page.locator('.sr-input input').fill('doe').then(() => page.locator('.sr-head', { hasText: /논문|Papers/ }).waitFor({ timeout: 10_000 })).catch(() => problems.push(`${name}: 논문 묶음이 뜨지 않음`))
    // 사람 수정 창 (12/27): 200자를 넘는 한 줄 메모는 저장하지 않고 까닭을 보인다
    if (name === 'person-edit-limit') await (async () => {
      const dialog = page.locator('.person-dialog')
      await dialog.locator('label.td-f', { hasText: /한 줄 메모|One-line memo/ }).locator('input').fill('Graph theory. '.repeat(20), { timeout: 10_000 })
      await dialog.getByRole('button', { name: /^(저장|Save)/ }).click({ timeout: 10_000 })
      const why = dialog.locator('.td-err', { hasText: '200' })
      await why.waitFor({ timeout: 10_000 })
      await why.scrollIntoViewIfNeeded()
    })().catch(() => problems.push(`${name}: 한도를 넘은 까닭이 보이지 않음`))
    // 논문 첫 화면의 찾기에 붙여 넣은 DOI 주소 (12/27): 전역 검색처럼 라이브러리의 그 논문이 나온다
    if (name === 'papers-find-doi') await (async () => {
      await page.locator('[data-ui="논문 찾기"] input').fill('https://doi.org/10.0000/example.2004.001', { timeout: 10_000 })
      await page.locator('[data-ui="찾기 결과"] .pf-title', { hasText: 'Structure of Planar Graphs' }).waitFor({ timeout: 10_000 })
      await page.locator('.pf-wait', { hasText: /찾는 중|Searching/ }).waitFor({ state: 'detached', timeout: 10_000 })
    })().catch(() => problems.push(`${name}: DOI로 라이브러리의 논문을 찾지 못함`))
    if (name === 'study-select-chats') await pickStudyText(page).catch((e) => problems.push(`${name}: 받을 대화가 관련도 순서가 아님 (${e.message})`))
    // 고른 글의 칸 (12/26): 첨부는 받을 대화와 클립, 기록은 @codex를 끝까지 치면 알약
    if (name === 'note-select-attach') await page.locator('[data-ui="대화에 첨부"]').click({ timeout: 10_000 }).then(() => page.keyboard.type('이 가정이 꼭 필요한지 봐 줘')).catch(() => problems.push(`${name}: 첨부 칸을 열지 못함`))
    // 붙인 칩을 눌러 적은 말을 고치는 칸 (12/28)
    if (name === 'note-select-peek') await (async () => {
      await page.locator('[data-ui="대화에 첨부"]').click({ timeout: 10_000 })
      await page.locator('[data-ui="고른 글 첨부 칸"] textarea').fill('이 가정이 꼭 필요한지 봐 줘')
      await page.locator('[data-ui="첨부하기"]').click({ timeout: 10_000 })
      await page.locator('[data-ui="첨부 칩"].has-note .ac-tile-open').filter({ visible: true }).click({ timeout: 10_000 })
      await page.keyboard.type('. 필요하면 어느 단계에서 쓰이는지도 알려 줘')
      await page.mouse.move(0, 0)
    })().catch(() => problems.push(`${name}: 붙인 칩을 펼치지 못함`))
    // 가장 좁은 오른쪽 사이드바 (12/28): 첨부 타일이 입력란 안에 남는다
    if (name === 'note-select-narrow') await (async () => {
      await page.locator('[data-ui="대화에 첨부"]').click({ timeout: 10_000 })
      await page.locator('[data-ui="고른 글 첨부 칸"] textarea').fill('이 가정이 꼭 필요한지 봐 줘')
      await page.locator('[data-ui="첨부하기"]').click({ timeout: 10_000 })
      await page.locator('[data-ui="첨부 칩"].has-note').filter({ visible: true }).first().waitFor({ timeout: 10_000 })
      await page.mouse.move(0, 0)
    })().catch((e) => problems.push(`${name}: 좁은 사이드바에 첨부하지 못함 (${e.message})`))
    if (name === 'note-select-at') await page.locator('[data-ui="기록 남기기"]').click({ timeout: 10_000 }).then(() => page.mouse.move(0, 0)).then(() => page.keyboard.type('@')).then(() => page.locator('[data-ui="붙이기 메뉴"] [role="group"]').nth(1).waitFor({ timeout: 10_000 })).catch(() => problems.push(`${name}: @ 목록의 두 묶음이 뜨지 않음`))
    // 앞 화면이 적던 @가 남아 있으니 지우고 적는다
    if (name === 'note-select-record') await page.locator('[data-ui="기록 남기기"]').click({ timeout: 10_000 }).then(() => page.locator('[data-ui="고른 글 기록 칸"] textarea').fill('')).then(() => page.keyboard.type('@codex 이 가정이 꼭 필요한가? 필요하면 어느 단계에서 쓰이는지 알려 줘')).catch(() => problems.push(`${name}: 기록 칸을 열지 못함`))
    if (name === 'agent-mockup-crop') await showCommentCrop(page, appchat, options.lang === 'en', path.join(sandbox, 'config', 'agent-worktrees', appchat, 'mockups')).catch((e) => problems.push(`${name}: 고른 영역의 그림이 대화에 보이지 않음 (${e.message})`))
    if (name === 'chat-select-record' || name === 'agent-mockup-select') await (async () => {
      const answer = page.locator(`${name === 'agent-mockup-select' ? '[data-ui="그림 대화"] ' : ''}[data-ui="에이전트 답"] p`).filter({ visible: true }).last()
      await answer.waitFor({ timeout: 10_000 })
      await page.waitForTimeout(800) // 대화가 끝으로 내려간 뒤에, 카드들 위의 답이 보이게 올린다
      await answer.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(300)
      const b = await answer.boundingBox()
      if (!b) throw new Error('hidden')
      await page.mouse.move(b.x + 2, b.y + 10)
      await page.mouse.down()
      await page.mouse.move(b.x + Math.min(180, b.width - 4), b.y + 10, { steps: 6 })
      await page.mouse.up()
      if (name === 'agent-mockup-select') return
      await page.locator('[data-ui="기록 남기기"]').click({ timeout: 10_000 })
      await page.keyboard.type('논문에 옮길 때 다시 확인')
    })().catch(() => problems.push(`${name}: 대화의 글을 고르지 못함`))
    const uiSel = ui && (/^[[.]/.test(ui) ? ui : `[data-ui="${ui}"]`)
    if (uiSel) await page.locator(uiSel).filter({ visible: true }).first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: ${uiSel} 없음`))
    // 대화 화면: 왼쪽 목록은 대화보다 늦게 와서, 연 대화의 줄이 빠진 채 찍히곤 했다 (11/8)
    // 고르는 중(agent-pick-several · agent-archive-pick)에는 연 줄 표시 대신 고른 줄이 보이기를 기다린다
    if (name === 'agent-pick-several' || name === 'agent-archive-pick') await page.locator('[data-ui="대화 줄"].picked').filter({ visible: true }).first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 고른 대화 줄 없음`))
    else if (hash.startsWith('#/agent/') && name !== 'agent-central-other' && name !== 'agent-outside-card' && name !== 'agent-note-open') await page.locator('[data-ui="대화 줄"].on, [data-ui="중앙 대화 줄"].on, [data-ui="작업물 받은편지함 줄"].on, [data-ui="대화 목록 줄"].on, [data-ui="저장소"].on').filter({ visible: true }).first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 왼쪽 목록에 연 대화 줄 없음`))
    // 줄의 글과 오른쪽 링크가 겹치지 않는지 잰다 (12/27 피드백)
    if (name === 'agent-line-link') {
      const over = await page.locator('.ac-line-link').filter({ visible: true }).evaluateAll((links) => links.filter((a) => { const words = a.parentElement?.querySelector('.ac-line-words'); return !words || words.getBoundingClientRect().right > a.getBoundingClientRect().left }).map((a) => a.textContent))
      if (over.length) problems.push(`${name}: 줄의 글과 링크가 겹침 (${over.join(', ')})`)
      const cut = await page.locator('.ac-line-meta .ac-delta').filter({ visible: true }).evaluateAll((all) => all.filter((d) => { const row = d.closest('.ac-line-meta'), room = row?.querySelector('.ac-line-room') ?? null; return d.getBoundingClientRect().right > (room?.getBoundingClientRect().left ?? row?.getBoundingClientRect().right ?? 0) + 0.5 }).length)
      if (cut) problems.push(`${name}: 고친 줄 수가 잘림 (${cut}줄)`)
    }
    // 대화는 줄 아래에 열려 첫 화면 밖이라, 그 바뀐 곳부터 보이게 내린다
    // 상태별 모양 (12/5): 밝게 판의 머리부터
    if (name === 'about-parts-states') await page.locator('[data-ui="상태별 모양"]').first().evaluate((el) => el.scrollIntoView({ block: 'start' })).catch(() => problems.push(`${name}: 상태별 모양까지 내리지 못함`))
    if (ACCOUNT_SYNC.has(name)) await showAccountSync(page).catch(() => problems.push(`${name}: 메모 줄까지 내리지 못함`))
    // 기기의 에이전트 (12/14): 위 계정 표가 다 그려진 뒤 절 머리부터 (먼저 내리면 위가 늘어나 밀려났다)
    if (name === 'settings-acp-agents') await page.locator('[data-ui="에이전트 줄"]').first().waitFor({ timeout: 10_000 }).then(() => page.waitForTimeout(1500)).then(() => page.locator('[data-ui="기기의 에이전트"]').first().evaluate((el) => el.scrollIntoView({ block: 'end' }))).catch(() => problems.push(`${name}: 기기의 에이전트까지 내리지 못함`))
    if (name === 'settings-devices-phone' || name === 'settings-devices-phone-far') await page.locator('[data-ui="기기 목록"]').first().evaluate((el) => el.scrollIntoView({ block: 'end' })).catch(() => problems.push(`${name}: 폰 줄까지 내리지 못함`))
    if (name === 'settings-update-blocked') await page.locator('[data-ui="앱 업데이트"]').first().evaluate((el) => el.scrollIntoView({ block: 'start' })).catch(() => problems.push(`${name}: 업데이트 카드까지 내리지 못함`))
    if (name === 'feedback-wait') await page.locator('[data-ui="합치기 요청"]').first().evaluate((el) => el.scrollIntoView({ block: 'end' })).catch(() => problems.push(`${name}: 합치기 요청 단추까지 내리지 못함`))
    if (name === 'feedback-partly-done') await page.locator('[data-ui="통과한 조건 승인"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => problems.push(`${name}: 통과한 조건 승인까지 내리지 못함`))
    if (name === 'feedback-user-check') await page.locator('.fbp-foot [data-ui="처리 승인"]').first().evaluate((el) => el.scrollIntoView({ block: 'end' })).catch(() => problems.push(`${name}: 확인 · 닫기까지 내리지 못함`))
    if (name === 'feedback-working') await page.locator('.fbp-foot [data-ui="이대로 진행"]:disabled').evaluate((el) => el.scrollIntoView({ block: 'center' }), undefined, { timeout: 10_000 }).catch(() => problems.push(`${name}: 막힌 이대로 진행까지 내리지 못함`))
    // 이식 안내서 (11/19) · 설정 › 에이전트 › 계정 › 질문 답변용 키 (11/20, 12/1 옮김) · 계정 › 에이전트 계정 줄 (12/1): 화면 아래쪽에 있어 그 부위가 화면 가운데 오게 내린다
    // 검토 카드 (agent-review) · 질문에 답할 AI (settings-ai-pick): 앞 화면과 주소가 같아, 그 부위가 가운데 오게 내려야 제 상태가 찍힌다
    if (name === 'project-records-done' || name === 'project-notes' || name === 'about-ports' || name === 'about-port-link' || name === 'settings-ai-keys' || name === 'settings-device-accounts' || name === 'settings-device-account-login' || name === 'settings-account-agents' || name === 'settings-central-memo' || name === 'settings-google' || name === 'agent-review' || name === 'agent-ask-done' || name === 'agent-answer' || name === 'agent-output-card' || name === 'agent-answer-steps' || name === 'dark-agent-answer' || name === 'agent-panel-answer' || name === 'settings-ai-pick' || name === 'settings-agent-always-ask' || name === 'settings-agent-list' || name === 'settings-agent-auto-review' || name === 'settings-agent-screens' || name === 'settings-agent-limits' || name === 'settings-agent-mcp' || name === 'settings-next-accounts') await page.locator(String(uiSel)).filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => problems.push(`${name}: ${uiSel}까지 내리지 못함`))
    // 「작업 중」 줄은 대화를 위로 올려도 입력란 위에 남아야 한다 (12/26)
    if (name.endsWith('agent-panel-working')) {
      const why = await page.evaluate(() => {
        const list = document.querySelector('[data-ui="에이전트 패널"] .ac-items'), line = document.querySelector('[data-ui="작업 중 줄"]'), box = document.querySelector('[data-ui="에이전트 패널"] .ac-composer')
        if (!list || !line || !box) return '대화 · 줄 · 입력란 가운데 없는 것이 있음'
        list.scrollTop = 0
        const r = line.getBoundingClientRect()
        return r.height > 0 && r.top >= list.getBoundingClientRect().bottom - 0.5 && r.bottom <= box.getBoundingClientRect().top + 0.5 ? '' : '「작업 중」 줄이 대화와 입력란 사이에 없음'
      })
      if (why) problems.push(`${name}: ${why}`)
      // 걸린 시간이 1초마다 는다: 3.5초 동안 보인 글을 모은다 (타이머가 조금 밀려 1초를 건너뛰는 것은 한 번까지)
      const seen = await page.evaluate(async () => {
        const out = []
        for (const end = performance.now() + 3500; performance.now() < end; await new Promise((done) => setTimeout(done, 50))) {
          const text = document.querySelector('.ac-working-took')?.textContent ?? ''
          if (out.at(-1) !== text) out.push(text)
        }
        return out
      })
      const secs = seen.map((x) => { const [m = 0, sec = 0] = (x.match(/\d+/g) ?? []).map(Number); return m * 60 + sec })
      const steps = secs.slice(1).map((x, i) => x - (secs[i] ?? 0))
      if (steps.length < 3 || steps.some((d) => d < 1 || d > 2) || steps.filter((d) => d === 2).length > 1) problems.push(`${name}: 걸린 시간이 1초마다 바뀌지 않음 (${seen.join(' → ')})`)
      // 점은 깜박이고, 움직임 줄이기에서는 멈춘다 (찍기 전에 넣은 애니메이션 끄기 스타일은 재는 동안만 끈다)
      const pulse = () => page.evaluate(() => { const dot = document.querySelector('.ac-working .g'); return dot ? getComputedStyle(dot).animationName : '점 없음' })
      const freeze = (on) => page.evaluate((on) => { for (const x of document.querySelectorAll('style')) if (x.textContent?.includes('animation:none!important') && x.sheet) x.sheet.disabled = !on }, on)
      await freeze(false)
      const still = await pulse()
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      const moving = await pulse()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await freeze(true)
      if (still !== 'none' || moving !== 'ac-working-pulse') problems.push(`${name}: 점의 깜박임이 틀림 (움직임 줄이기 ${still}, 보통 ${moving})`)
      console.log(`  작업 중 줄: ${seen.join(' → ')} · 점 ${still} / ${moving}`)
    }
    // 편 「지운 노트」는 노트 위젯 안에서 내려 마지막 「복원」까지 닿아야 한다 (12/7: 숨은 노트가 없으면 「더 보기」도 스크롤도 없어 잘렸다)
    if (name === 'project-notes-trash') {
      await page.locator('[data-widget="notes"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
      await page.waitForTimeout(300)
      const why = await page.evaluate(() => {
        const box = document.querySelector('[data-widget="notes"] .ov-scroll')
        const last = [...document.querySelectorAll('[data-widget="notes"] [data-ui="노트 되살리기"]')].at(-1)
        if (!box || !last) return '지운 노트 목록이 없음'
        // 사용자가 내릴 수 있는 상자일 때만 내린다 (overflow: hidden 상자도 코드로는 내려지므로)
        if (/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box.scrollTop = box.scrollHeight
        const b = box.getBoundingClientRect(), r = last.getBoundingClientRect()
        return r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5 ? '' : `마지막 「복원」이 칸 밖 (칸 ${Math.round(b.top)}–${Math.round(b.bottom)}, 단추 ${Math.round(r.top)}–${Math.round(r.bottom)})`
      })
      console.log(`  지운 노트 복원 ${why ? `틀림: ${why}` : '맞음'}`)
      if (why) problems.push(`${name}: ${why}`)
    }
    // 컨텍스트 (12/2): 「이 대화」 칸을 모델 · 컨텍스트까지 내리고, 항목별이면 MCP 도구 목록을 펼친다
    if (name === 'agent-context' || name === 'agent-codex-context') {
      if (name === 'agent-context') await page.locator('[data-ui="컨텍스트 펼침 목록"]').filter({ visible: true }).first().click({ timeout: 10_000 }).catch(() => problems.push(`${name}: MCP 도구 목록을 펼치지 못함`))
      await page.locator('[data-ui="이 대화 정보"]').filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'start' })).catch(() => problems.push(`${name}: 모델 · 컨텍스트까지 내리지 못함`))
    }
    // 받을 대화 고르기 (12/1): 메뉴는 버튼이 움직이면 닫히므로, 검토 카드를 가운데로 내린 뒤에 ▾를 누른다
    if (name.endsWith('agent-review-pass')) {
      const pick = page.locator('[data-ui="검토 카드"] [data-ui="받을 대화 고르기"]').filter({ visible: true }).first()
      await pick.evaluate((el) => el.scrollIntoView({ block: 'center' })).then(() => pick.click({ timeout: 10_000 })).then(() => page.locator('[data-ui="받을 대화"]').first().waitFor({ timeout: 10_000 })).catch(() => problems.push(`${name}: 받을 대화 메뉴를 열지 못함`))
    }
    if (name === 'project') {
      await page.locator('[data-ui="최근 손댄 노트"] [data-ui="노트 카드"]').filter({ visible: true }).first().waitFor({ timeout: 10_000 })
        .catch(() => problems.push(`${name}: 노트 자료가 아직 없음`))
      await page.locator('[data-ui="주제 카드 목록"] [data-ui="주제 카드"]').filter({ visible: true }).first().waitFor({ timeout: 10_000 })
        .catch(() => problems.push(`${name}: 주제 자료가 아직 없음`))
    }
    if (name === 'info-status') {
      await page.waitForFunction(() => [...document.querySelectorAll('[data-ui="현황 쪽"] .info-sec')].every((el) => !/읽는 중…|Loading…|…$/.test(el.textContent.trim())), undefined, { timeout: 10_000 })
        .catch(() => problems.push(`${name}: 현황을 아직 읽는 중`))
    }
    if (name === 'info-changes') {
      await page.locator('[data-ui="변경사항 줄"]').first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 변경사항 줄이 없음`))
    }
    if (name === 'info-repo') {
      await page.waitForFunction(() => {
        const repo = document.querySelector('[data-ui="저장소 정보"]')
        return repo?.querySelector('dd') && !/읽는 중…|Loading…|Reading…/.test(repo.textContent)
      }, undefined, { timeout: 10_000 }).catch(() => problems.push(`${name}: 저장소 정보를 아직 읽는 중`))
    }
    // English capture: list Korean left on the screen (sample text aside) so it can be translated
    if (options.lang === 'en') {
      const left = await page.evaluate(() => {
        const lines = new Set()
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement
          if (!el || !el.getClientRects().length || el.closest('.cm-editor, .note-body, .md-body, .pdf-page, svg')) continue
          if (/[가-힣]/.test(n.textContent ?? '')) lines.add((n.textContent ?? '').trim().slice(0, 80))
        }
        for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [data-tip]')) {
          for (const a of ['title', 'aria-label', 'placeholder', 'data-tip']) { const v = el.getAttribute(a); if (v && /[가-힣]/.test(v)) lines.add(`@${a}: ${v.slice(0, 80)}`) }
        }
        return [...lines]
      })
      if (left.length) hangul.push(`${name}:\n    ${left.join('\n    ')}`)
    }
    if (/^note-blocks(?!-history)/.test(name)) {
      // 편집기는 보이는 줄만 그리므로 굴리는 칸을 끝까지 내린다
      await page.locator(name === 'note-blocks-edit' ? '.md-note-editing .cm-content' : '[data-ui="노트 본문"] .nb').filter({ visible: true }).last().evaluate((el) => {
        for (let box = el.parentElement; box; box = box.parentElement) if (/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box.scrollTop = box.scrollHeight
      })
      await page.locator('.nb').filter({ visible: true }).last().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 블록이 보이지 않음`))
      await page.waitForTimeout(300)
    }
    if (name === 'home-calendar') {
      await page.locator('[data-ui="구글 일정"]').first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 구글 일정이 보이지 않음`))
      await page.locator('[data-ui="한 일 달력"]').first().scrollIntoViewIfNeeded({ timeout: 10_000 })
        .catch(() => problems.push(`${name}: 한 일 달력까지 스크롤하지 못함`))
    }
    // 다섯 위젯 배치는 프로젝트 아래부터 보인다
    if (name === 'home-layout-custom' || name === 'home-fold2') {
      await page.locator('[data-widget="answers"]').first().evaluate((el) => el.scrollIntoView({ block: 'start' }))
        .catch(() => problems.push(`${name}: 답할 것 위젯까지 내리지 못함`))
      await page.waitForTimeout(300)
    }
    if (name === 'home-recommend') {
      await page.locator('[data-ui="라이브러리에서 보기"]').first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 추천 줄의 논문 아이콘이 없음`))
      await page.locator('[data-widget="recommend"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
      await page.waitForTimeout(300)
    }
    if (name === 'home-memos') {
      await page.locator('[data-ui="달력 메모"]').first().evaluate((el) => el.scrollIntoView({ block: 'end' }))
        .catch(() => problems.push(`${name}: 달력 메모까지 내리지 못함`))
    }
    // 기기별 계정 표 (12/1 시안 「에이전트 설정 탭 넷」)는 설정 › 에이전트 › 계정과 기기관리 맨 위
    if (name === 'settings-claude-accounts' || name === 'settings-claude-accounts-solo') {
      await page.locator('[data-ui="기기별 계정"]').first().evaluate((el) => el.scrollIntoView({ block: 'start' }))
        .catch(() => problems.push(`${name}: 기기별 계정까지 내리지 못함`))
    }
    // 계정 · 모델 · 노력의 기본값: 설정 › 에이전트 › 대화 기본 설정
    if (name === 'settings-agent-account-roles') {
      await page.locator('[data-ui="대화 기본값"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
        .catch(() => problems.push(`${name}: 대화 기본값까지 내리지 못함`))
    }
    if (name.startsWith('settings-app-box') && !name.startsWith('settings-app-box-confirm')) {
      await page.locator('[data-ui="앱 개발 격리"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
        .catch(() => problems.push(`${name}: 앱 개발 격리 줄까지 내리지 못함`))
    }
    if (name === 'settings-central-memo') {
      await page.locator('[data-ui="중앙 메모"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
        .catch(() => problems.push(`${name}: 중앙 메모까지 내리지 못함`))
    }
    // GitHub 줄은 계정의 로그인 절이라 첫 화면 아래에 있을 수 있다 (11/8)
    if (name === 'settings-github-login') {
      await page.locator('[data-ui="GitHub 계정"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
        .catch(() => problems.push(`${name}: GitHub 로그인 줄까지 내리지 못함`))
    }
    if (name === 'latex') {
      const card = page.locator('[data-ui="서식 카드"]').first()
      await card.scrollIntoViewIfNeeded({ timeout: 10_000 })
        .catch(() => problems.push(`${name}: 서식 카드까지 스크롤하지 못함`))
      // 미리보기는 TeX가 있어야 그려진다(CI 리눅스에는 없음): 있으면 기다리고, 없으면 그대로 찍는다
      await card.locator('[data-ui="서식 미리보기"] canvas').waitFor({ state: 'visible', timeout: process.env.CI ? 5_000 : 60_000 }).catch(() => {})
    }
    // 문서 카드의 미리보기(원문 앞부분 · PDF 첫 쪽)는 카드가 보인 뒤 읽는다: 다 그릴 때까지 조금 기다린다 (못 그려도 찍는다, 11/30)
    await page.waitForFunction(() => ![...document.querySelectorAll('.doc-pv[data-loading]')].some((el) => el.getClientRects().length > 0), undefined, { timeout: 8_000, polling: 200 }).catch(() => {})
    if (name === 'project-layout-drag') await tryLayoutEdit(page, base, problems)
    // 5칸 기본 배치가 맞는지 본다 (12/6 사용자 결정, 12/23 「결과 판정」이 들어간 배치: 명세 114)
    if (name === 'project-wide') {
      const got = await page.evaluate(() => {
        const grid = document.querySelector('[data-ui="첫 화면 위젯"] .wg-grid')
        const items = [...(grid?.querySelectorAll('.wg-item') ?? [])].filter((el) => el instanceof HTMLElement)
        return { cols: grid?.getAttribute('data-cols'), at: Object.fromEntries(items.map((el) => [el.getAttribute('data-widget'), `${el.style.gridColumn} | ${el.style.gridRow}`])) }
      })
      const want = { intro: '1 / span 3 | 1 / span 2', judge: '4 / span 2 | 1 / span 2', topics: '1 / span 3 | 3 / span 4', todo: '4 / span 2 | 3 / span 2', work: '4 / span 2 | 5 / span 2', notes: '1 / span 5 | 7 / span 3' }
      const ok = got.cols === '5' && Object.entries(want).every(([id, v]) => got.at[id] === v)
      console.log(`  5칸 배치 ${ok ? '맞음' : '틀림'}: ${JSON.stringify(got)}`)
      if (!ok) problems.push(`${name}: 5칸 기본 배치가 아님 — ${JSON.stringify(got)}`)
    }
    if (name === 'home-layout-drag') await tryHomeLayoutEdit(page, base, problems)
    if (name === 'knowledge-layout-drag') await tryLibraryLayoutEdit(page, base, problems)
    if (name === 'knowledge-note-wide-side') await tryNoteSideWidth(page, problems)
    // 열쇠 없이 연 쪽은 앱의 뿌리(#root)가 없는 글이다: 그 쪽의 글이 있는지 본다
    const drawn = name.startsWith('app-link-page') ? '[data-ui="앱 연결 안내 쪽"] h1 + p' : '#root *'
    if (!(await page.locator(drawn).count())) problems.push(`${name}: 빈 화면`)
    await page.mouse.move(0, 0)
    // 권한 알약에 마우스를 올린 모습 (12/26): 되는 일과 안 되는 일이 툴팁으로 보인다
    if (name === 'agent-central-info-tip') {
      await page.locator('[data-ui="방 관리 사람"][data-ui-item="Codex"] [data-ui="방 사람 권한"]').hover({ timeout: 10_000 }).catch(() => problems.push(`${name}: 권한 알약에 마우스를 올리지 못함`))
      await page.locator('.tip-layer').filter({ visible: true }).waitFor({ timeout: 5_000 }).catch(() => problems.push(`${name}: 툴팁이 뜨지 않음`))
    }
    // @로 부른 이름의 칩 (12/31): 모델 메뉴는 저절로 열리지 않는다
    if (name === 'agent-central-info-call') {
      await page.locator('[data-ui="에이전트 입력란"] textarea').first().click()
      await page.keyboard.type('@Codex')
      await page.keyboard.press('Enter')
      await page.locator('[data-ui="부른 사람 모델"]').waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 고른 이름이 칩이 되지 않음`))
      if (await page.locator('[data-ui="부른 사람 모델 항목"]').count()) problems.push(`${name}: 고르자마자 모델 메뉴가 열림`)
    }
    // 넣기 전 논문의 옅은 도구에 마우스를 올린 모습 (12/28): 쓸 수 없는 까닭이 툴팁으로 보인다
    if (name === 'paper-read') {
      await page.locator('[data-ui="PDF 도구 막대"] [data-ui="코멘트 단추"][aria-disabled="true"]').hover({ timeout: 10_000 }).catch(() => problems.push(`${name}: 옅은 「기록」에 마우스를 올리지 못함`))
      await page.locator('.tip-layer').filter({ visible: true }).waitFor({ timeout: 5_000 }).catch(() => problems.push(`${name}: 툴팁이 뜨지 않음`))
    }
    if (name === 'subjects-papers-cards-phone' && await page.evaluate(() => [...document.querySelectorAll('.pl-cards, .pl-cards *')].some((el) => el.getBoundingClientRect().right > window.innerWidth + 1))) problems.push(`${name}: 카드나 칩이 옆으로 넘친다`)
    for (const at of await bareIcons(page)) problems.push(`${name}: 아이콘이 선 없이 검게 채워짐 (${at}의 svg에 fill · stroke가 없음)`)
    if (name === 'project-cards-row') await page.locator('[data-widget="topics"]').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    if (name === 'study-home-narrow') {
      // 어느 창 폭에서도 「모든 주제」의 칸 안의 것이 칸을 넘지 않는다 (12/31 피드백). 마지막 폭(1440)으로 찍는다
      for (const width of [1600, 1300, 1200, 1060, 960, 900, 780, 700, 1440]) {
        await page.setViewportSize({ width, height: options.viewport.height })
        await page.waitForTimeout(200)
        const over = await page.locator('.st-across').evaluate((el) => [...el.children].filter((c) => c.scrollWidth > c.clientWidth).map((c) => c.getAttribute('data-ui')))
        if (over.length) problems.push(`${name}: 창 ${width}에서 칸을 넘음 (${over.join(', ')})`)
      }
      await page.locator('.st-across').evaluate((el) => el.scrollIntoView({ block: 'end' }))
    }
    await page.screenshot({ path: path.join(out, `${name}.png`) })
    if (name === 'study-home-narrow') {
      await page.evaluate(() => localStorage.setItem('rw-right-side', sessionStorage.getItem('shots-right-side') ?? '{}'))
      await page.setViewportSize(options.viewport)
      await page.goto('about:blank')
    }
    // 칸보다 긴 내용 (12/6 사용자 결정 「더 보기로 통일」): 접힌 위젯은 내리지 않고, 잘린 것이 있으면 머리줄에 「더 보기」가 있다.
    // 찍은 뒤에 본다(펴면 화면이 내려가 그림이 바뀐다). 첫 「더 보기」를 눌러 펴면 그 위젯만 칸 안에서 내리고(끝에서 페이지로 넘기지 않음) 머리줄은 내리는 상자 밖이다. 다시 눌러 접는다
    if (['home', 'home-cards', 'home-memos', 'home-layout-custom', 'project', 'project-fold2', 'project-cards-row', 'project-wide', 'knowledge', 'papers', 'figures'].includes(name)) {
      const check = () => page.evaluate(() => {
        const out = []
        let opened = 0
        for (const el of document.querySelectorAll('.wg-item *')) {
          // 입력란(메모 쓰기 등)은 제 글을 내리는 칸이라 보지 않는다
          if (!(el instanceof HTMLElement) || el.matches('textarea, input')) continue
          const widget = el.closest('[data-widget]')?.getAttribute('data-widget')
          const css = getComputedStyle(el)
          const open = el.matches('.wg-fit.open, .ov-scroll.open')
          if (/(auto|scroll)/.test(css.overflowY)) {
            // 옆으로만 내리는 칸(고르기 줄 등)은 세로로 넘치지 않는다
            if (!open) { if (el.scrollHeight > el.clientHeight + 1) out.push(`${widget}: ${el.tagName.toLowerCase()}.${el.className} 접힌 채 내림`); continue }
            opened++
            if (css.overscrollBehaviorY !== 'contain') out.push(`${widget}: ${el.className} 끝에서 페이지로 넘김`)
            for (const head of el.querySelectorAll('.sec-head, .day-list-h, .kh-h, .wg-head, .wg-foot')) {
              if (head instanceof HTMLElement && getComputedStyle(head).position !== 'sticky' && !head.closest('.day-list')) out.push(`${widget}: ${head.className} 이(가) 내리는 상자 안`)
            }
          }
          // 접힌 위젯의 카드는 아래가 잘리지 않고 위젯 여백이 남는다 (12/30 피드백)
          if (el.matches('.ov-scroll:not(.open)')) {
            const end = el.getBoundingClientRect().bottom - parseFloat(css.paddingBottom)
            const over = Math.max(0, ...[...el.querySelectorAll('.kc-grid > *')].map((c) => c.getBoundingClientRect().bottom - end))
            if (over > 1) out.push(`${widget}: 카드 아래 여백이 ${Math.round(over)}px 모자람`)
          }
          if (el.matches('.wg-fit:not(.open), .ov-scroll:not(.open)') && el.scrollHeight > el.clientHeight + 1) {
            const more = el.closest('.wg-item')?.querySelector('.wg-more')
            if (!more || more.getClientRects().length === 0) out.push(`${widget}: 잘렸는데 「더 보기」가 없음`)
          }
        }
        // 줄의 hover 배경(좌우로 나감)이 자르는 상자에 잘리지 않는다 (12/6)
        for (const row of document.querySelectorAll('.wg-fit .now-row')) {
          const box = row.closest('.wg-fit')?.getBoundingClientRect(), r = row.getBoundingClientRect()
          if (!box) continue
          if (r.left < box.left - 0.5 || r.right > box.right + 0.5) { out.push(`${row.closest('[data-widget]')?.getAttribute('data-widget')}: 줄 hover 배경이 잘림`); break }
        }
        // 프로젝트 등록은 내리는 곳 밖에 고정 (12/6 사용자 결정)
        const add = document.querySelector('[data-widget="projects"] [data-ui="연구 등록 카드"]')
        if (add?.closest('.wg-fit')) out.push('projects: 프로젝트 등록이 내리는 상자 안')
        // 주제 · 노트 위젯은 펴면 칸 안에서 내리지 않고 내용만큼 늘어 아래 위젯을 민다 (12/13, #1274). 늘어난 위젯은 잘리지 않아야 한다
        let grown = 0
        for (const item of document.querySelectorAll('.wg-item.is-grown')) {
          // 소개 위젯은 접혀 있어도 내용만큼 늘어나 있다(12/23): 펴진 것만 센다
          if (item.querySelector('.wg-more[aria-expanded="true"]')) grown++
          for (const el of item.querySelectorAll('.wg-body, .ov-widget, .ov-scroll')) {
            if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 1) out.push(`${item.getAttribute('data-widget')}: 늘어난 위젯이 잘림 (${el.className})`)
          }
        }
        return { out, opened, grown }
      })
      const closed = await check()
      const bad = [...closed.out]
      // 「더 보기」마다 하나씩 펴 본다 (12/23: 첫째만 누르면 소개가 첫째일 때 노트 · 주제를 보지 못한다)
      const toggles = page.locator('.wg-item .wg-more:visible')
      const count = await toggles.count()
      let tried = '펼칠 것 없음'
      for (let i = 0; i < count; i++) {
        const toggle = toggles.nth(i)
        await toggle.click()
        const open = await check()
        if (open.opened + open.grown !== 1) bad.push(`펼친 상자가 ${open.opened}개, 늘어난 위젯이 ${open.grown}개`)
        bad.push(...open.out.map((b) => `펼침 — ${b}`))
        // 끝까지 내린 뒤 접으면 맨 위로 돌아오고 「더 보기」가 다시 보인다 (12/6: 내린 자리에 남아 앞쪽이 갇히던 것)
        await page.evaluate(() => { for (const el of document.querySelectorAll('.wg-fit.open, .ov-scroll.open')) el.scrollTop = el.scrollHeight })
        await toggle.click()
        await page.waitForTimeout(300)
        const after = await page.evaluate(() => ({
          stuck: [...document.querySelectorAll('.wg-fit, .ov-scroll')].filter((el) => el.scrollTop > 0).map((el) => el.className),
          more: [...document.querySelectorAll('.wg-item .wg-more')].filter((el) => el.getClientRects().length > 0).length,
        }))
        if (after.stuck.length) bad.push(`접은 뒤 내린 자리에 남음: ${after.stuck.join(', ')}`)
        if (after.more !== count) bad.push(`접은 뒤 「더 보기」가 ${count}개에서 ${after.more}개로 바뀜`)
        tried = `${count}개를 하나씩 펴고 내리고 접음`
      }
      console.log(`  위젯 넘침 ${bad.length ? `틀림: ${bad.join(' · ')}` : '맞음'} (${tried})`)
      for (const b of bad) problems.push(`${name}: 위젯 넘침 — ${b}`)
    }
    // 좁은 폭의 피드백 표 둘 (12/26 피드백: 다른 표에 맞춘 규칙이 「내용」을 숨김): 글 칸은 늘 보이고, 폭이 0인 칸에는 보이는 글이 없어야 한다
    if (name === 'feedback-proposals-narrow') {
      for (const [table, nth] of /** @type {[string, number][]} */ ([['에이전트 제안 표', 2], ['피드백 표', 1]])) {
        await page.locator(`[data-ui="피드백 갈래"] [role="radio"]:nth-child(${nth})`).click()
        await page.locator(`[data-ui="${table}"] .fbp-row`).first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: ${table}에 줄이 없음`))
        for (const width of [options.viewport.width, 1060, 900]) {
          await page.setViewportSize({ width, height: options.viewport.height })
          await page.waitForTimeout(200)
          const bad = await page.locator(`[data-ui="${table}"]`).evaluate((el) => {
            const seen = (/** @type {Element} */ c) => getComputedStyle(c).visibility !== 'hidden'
            const text = [...el.querySelectorAll('.fbp-cell-text')].filter((c) => !seen(c) || c.getBoundingClientRect().width < 100).length
            const thin = [...el.querySelectorAll('thead th, .fbp-row > td')].filter((c) => seen(c) && c.getBoundingClientRect().width < 20).map((c) => c.textContent)
            // 다른 해의 시각은 연도가 붙어 길다 (1/1 피드백: 다음 칸과 겹침). 올해 줄만 있어도 보게 그 줄들의 글을 가장 긴 꼴로 바꿔 잰다
            const over = [...el.querySelectorAll('.fbp-row > .fbp-when')].filter((c) => {
              c.classList.add('fbp-when-year')
              c.textContent = '2020/12/29 13:44'
              const r = document.createRange()
              r.selectNodeContents(c)
              return r.getBoundingClientRect().right > c.getBoundingClientRect().right
            }).length
            return [...(text ? [`글 칸 ${text}개가 숨거나 좁음`] : []), ...(thin.length ? [`접히지 않은 좁은 칸: ${thin.slice(0, 4).join(' · ')}`] : []), ...(over ? [`시각 ${over}개가 다음 칸과 겹침`] : [])]
          })
          for (const b of bad) problems.push(`${name}: ${table} (창 ${width}px) — ${b}`)
        }
      }
    }
    // 주소만 바꾸는 이동은 열린 창을 그대로 두므로, 다음 화면을 가리지 않게 닫는다
    if (name === 'task-dialog' || name === 'study-output-add' || name === 'study-read-add' || name === 'study-add-to' || name === 'study-problem-add' || name === 'agent-central-fresh' || name === 'settings-work-folder') await page.keyboard.press('Escape')
    // 배치 고치기는 화면 상태라 같은 주소의 뒤 화면에 남는다: 새 문서로. 넣은 배치는 기본으로 되돌린다
    if (name === 'project-layout' || name === 'project-layout-add') await page.goto('about:blank')
    // 홈 배치 (12/6): 고치기 상태가 뒤 화면에 남지 않게 새 문서로, 넣은 배치는 기본으로
    if (name === 'home-layout' || name === 'home-layout-add') await page.goto('about:blank')
    if (name === 'home-fold2') await page.setViewportSize(options.viewport)
    if (name === 'home-memos' || name === 'home-layout-drag' || name === 'home-fold2' || name === 'home-recommend') { await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts: {} } }) }); await page.goto('about:blank') }
    if (name === 'project-fold2' || name === 'project-cards-row' || name === 'project-wide' || name === 'agent-work-note-narrow' || name === 'feedback-proposals-narrow' || name === 'subjects-papers-cards-phone') { await page.setViewportSize(options.viewport); await page.goto('about:blank') }
    // 연 정보 칸과 넓힌 창이 다음 화면에 남지 않게
    if (name === 'study-home-panels') { await page.setViewportSize(options.viewport); await page.evaluate(() => localStorage.removeItem('rw-right-side')); await page.goto('about:blank') }
    if (name === 'agent-terminal-result') await dropTerminalResult(page)
    if (name === 'agent-terminal-ended') await page.goto('about:blank') // 다음 화면(agent-terminal)은 새 셸로 시작한다
    if (name === 'agent-central-work-rest') await page.goto('about:blank') // 펼친 목록이 다음 화면에 남지 않게
    if (name === 'project-notes-trash') {
      for (let i = 1; i <= 8; i++) fs.rmSync(path.join(researches[0].path, 'workbench', '.trash', `shots-trash-${i}`), { recursive: true, force: true })
      await page.goto('about:blank')
    }
    if (name === 'project-topics-list') { await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts: {} } }) }); await page.goto('about:blank') }
    if (name === 'knowledge-note-wide-side') {
      await page.setViewportSize(options.viewport)
      await page.evaluate(() => localStorage.removeItem('rw-right-width'))
      await page.goto('about:blank')
    }
    // 앞 화면이 연 정보 칸을 닫는다: 본문이 좁으면 「배치 고치기」가 없다
    if (name === 'knowledge-make') { await page.evaluate(() => localStorage.removeItem('rw-right-side')); await page.goto('about:blank') }
    if (name.startsWith('knowledge-layout')) {
      await page.setViewportSize(options.viewport)
      if (name === 'knowledge-layout-drag') await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts: {} } }) })
      await page.goto('about:blank')
    }
    if (name === 'project-layout-drag') { await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts: {} } }) }); await page.goto('about:blank') }
    if (name === 'project-layout-custom') { await fetch(`${base}api/settings`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-rw-screen': '1' }, body: JSON.stringify({ ui: { layouts: {} } }) }); await page.goto('about:blank') }
    // 피드백 모드를 켠 채 다음 화면으로 가면 누르기가 모두 피드백 창을 연다: 창을 닫고 모드를 끈다
    if (name === 'feedback-mode-pane') { await page.keyboard.press('Escape'); await page.keyboard.press('Escape') }
    // 패널 자리와 나란히 연 탭을 되돌려 뒤 화면이 같게
    if (name === 'agent-beside' || name === 'agent-panel-chat' || name.endsWith('agent-panel-working') || name === 'agent-panel-answer' || name === 'agent-panel-review' || name.startsWith('agent-panel-tool')) {
      await page.evaluate((rid) => { localStorage.removeItem(`rw-agent-panel-${rid}`); localStorage.removeItem(`rw-ws-${rid}`) }, rid)
      await page.goto('about:blank')
    }
    if (name.startsWith('review-side')) await page.goto('about:blank')
    if (name === 'review' || name === 'review-more' || name === 'review-talk' || name.startsWith('review-side') || name === 'feedback-mode-pane') await clearAgentEdits(base)
    // 열린 메뉴가 뒤 화면에 남지 않게 새 문서로
    if (name.endsWith('agent-review-pass')) await page.goto('about:blank')
    if (CONCEPT_SUGGESTION_SHOTS.includes(name)) { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    if (name === 'turns-reply') { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    if (name === 'agent-note-open' || name === 'agent-panel-suggestion') {
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.evaluate((rid) => { localStorage.removeItem(`rw-agent-panel-${rid}`); localStorage.removeItem(`rw-ws-${rid}`) }, rid)
      await page.goto('about:blank')
    }
    if (name === 'agent-review-pane' || name === 'agent-review-none') {
      // 모두 푼 고름과 바꾼 에이전트 목록이 뒤 화면에 남지 않게
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.evaluate(() => localStorage.removeItem('rw-review-by'))
      await page.goto('about:blank')
    }
    if (name.startsWith('chat-older') || name === 'agent-app-stopped' || name === 'agent-background' || name === 'agent-panel-review' || name === 'agent-ask-dock' || name.endsWith('agent-panel-working')) await page.unrouteAll({ behavior: 'ignoreErrors' })
    if (name === 'agent-ask-heavy' || name === 'agent-ask-protected' || name === 'agent-ask-comment' || name === 'agent-ask-question' || name.startsWith('agent-guide-card') || name.startsWith('agent-guide-doc') || name.startsWith('agent-confirm-') || name.startsWith('agent-info-') || name.startsWith('agent-topic-') || name.startsWith('agent-task-') || name.startsWith('agent-setting-') || name.startsWith('agent-env-') || name.startsWith('agent-account-card') || name.startsWith('agent-accept-card')) { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    if (name.startsWith('agent-cloud-') || name === 'agent-new-place' || name === 'agent-panel-place' || name === 'settings-features-public') { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    if (name === 'study-select-chats') { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.evaluate(() => localStorage.removeItem('rw-agent-panel-_library')); await page.goto('about:blank') }
    // 부른 이름이 뒤 화면의 중앙 입력란에 쓰다 만 글로 남지 않게 지운다
    if (name === 'agent-central-info-call') await page.locator('[data-ui="에이전트 입력란"] textarea').first().press('Backspace')
    // 가로챈 대화가 뒤 화면(같은 주소의 agent-changes)에 남지 않게 새 문서로
    if (name === 'agent-moved' || name.startsWith('agent-library-') || name === 'agent-jobs' || name === 'agent-work-loose' || name === 'agent-foreign-blocked' || name === 'agent-restarted' || name === 'agent-handed' || name === 'agent-origin-feedback' || name === 'agent-central-long' || name === 'agent-central-auto' || name === 'agent-central-asked' || name === 'agent-central-member-key' || name.startsWith('agent-central-info') || name.startsWith('agent-codex-') || name.includes('agent-feedback-card') || name === 'agent-central-ask') { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    if (name === 'repos' || name === 'repos-personal' || name === 'agent-repo' || name === 'concept-figure-missing' || name === 'note-figure-repo' || name === 'note-heading-record') { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    // 가로챈 앱 상태가 뒤 화면에 남지 않게 새 문서로 (주소만 바꾸면 화면 상태가 그대로다)
    if (name === 'notice-bell' || name === 'notice-update-blocked' || name === 'settings-update-blocked' || name === 'notice-review' || name === 'about-research-review') { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    if (name.startsWith('latex-tex-') || name.startsWith('settings-app-box') || name.startsWith('app-link-') || name.includes('settings-env-') || name === 'settings-accounts-first' || ACCOUNT_SYNC.has(name)) { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') }
    // 대화 안 작업물 카드를 찍으려고 건넨 작업물을 지운다 (뒤 화면의 작업물 수가 그대로이게)
    if (name.startsWith('agent-output-')) {
      for (const o of shotOutputs) await fetch(`${base}api/researches/${encodeURIComponent(rid)}/outputs/${encodeURIComponent(o.id)}`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseHash: o.hash }) }).then((r) => { if (!r.ok) problems.push(`${name}: 건넨 작업물 ${o.id}를 지우지 못함 (${r.status})`) })
      shotOutputs = []
    }
    // 고른 칸(링크 · 인용한 논문 · 기록)은 기억된다: 뒤 화면이 처음 모습으로 열리게 잊고 새 문서로
    if (['agent-output-links', 'agent-records', 'note-related-chats', 'concept-links', 'concept-cites'].includes(name) || name.startsWith('paper-note-')) { await page.evaluate(() => { for (const k of ['rw-right-side', 'rw-agent-pane-tab']) localStorage.removeItem(k) }); await page.goto('about:blank') }
    if (name === 'agent-records' && shotRecords) { await shotRecords.drop(page).catch((e) => problems.push(`${name}: ${e.message}`)); shotRecords = null }
    if (name === 'outputs-delete') dropOutputTask()
    if (name.startsWith('agent-overwritten')) { dropWriteCopies(sandbox, researches[0]); await page.goto('about:blank') }
    // 누른 승인을 되돌린다 (뒤 화면의 피드백이 예제 그대로이게)
    if (name === 'feedback-partly-approved') await fetch(`${base}api/feedback/review`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: '2026-10-04 09:45 홈 › 최근 파일', verdict: null }) })
    if (name === 'agent-recent') { await page.evaluate(() => localStorage.removeItem('rw-side-agent')); await page.goto('about:blank') }
    // 좁힌 폭은 기억된다: 뒤 화면이 처음 폭으로 찍히게 잊고, 붙인 것도 뺀다
    if (name === 'note-select-narrow') {
      const x = page.locator('[data-ui="첨부 칩"].has-note .ac-thumb-x').filter({ visible: true })
      for (let i = 0; i < 5 && await x.count(); i++) await x.first().click({ timeout: 5_000 }).catch(() => problems.push(`${name}: 첨부를 빼지 못함`))
      await page.evaluate(() => localStorage.removeItem('rw-right-width'))
      await page.goto('about:blank')
    }
    if (name === 'agent-drop') await page.evaluate(() => window.dispatchEvent(new Event('dragend')))
    // 붙인 그림이 새 대화 초안으로 남아 뒤 화면에 찍히지 않게 뺀다
    if (name === 'agent-file-chip') for (let i = 0; i < 2; i++) await page.locator('[data-ui="첨부 칩"] .ac-thumb-x').filter({ visible: true }).first().click({ timeout: 5_000 }).catch(() => problems.push(`${name}: 파일을 빼지 못함`))
    if (name === 'agent-image-chip' || name === 'agent-image-peek') await page.locator('[data-ui="첨부 칩"] .ac-thumb-x').filter({ visible: true }).first().click({ timeout: 5_000 }).catch(() => problems.push(`${name}: 그림을 빼지 못함`))
    if (name.startsWith('agent-archive')) { if (done) await fetch(`${base}api/agent-chats/${done}/archive`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ archived: false }) }); await page.evaluate(() => localStorage.removeItem('rw-agent-filter')); await page.goto('about:blank') }
    // 고르는 중인 목록이 같은 주소의 뒤 화면(agent-background)에 남지 않게 새 문서로
    if (name === 'knowledge-agent' || name === 'agent-pick-several') await page.goto('about:blank')
    // 소개 정보 칸의 보기(기본정보 · 이력 · 수정)는 기억된다: 수정을 켠 그림 뒤에는 기본정보로 되돌려 폰 그림이 기본정보를 찍게 (11/30)
    if (name === 'about-fix') await page.evaluate(() => localStorage.removeItem('rw-about-side-tab'))
    // 노트 버전 기록도 기억된다: 뒤 화면이 정보 칸을 찍게 끈다
    if (name === 'note-history' || name === 'note-blocks-history') await page.evaluate(() => localStorage.removeItem('rw-note-history'))
    // 주소의 # 뒤만 바꿔 가면 새 요청이 없을 때 networkidle이 오지 않아 다음 화면(agent-mockup-select)에서 멈춘다: 새 문서로 (12/27)
    // 영역 그림(agent-mockup-crop)은 앞 화면과 주소가 같고, 지어낸 말과 모은 댓글을 남긴다: 앞뒤로 새 문서
    if (name === 'feedback-mockup-pinned') await page.evaluate(() => localStorage.removeItem('rw-gallery-list-pinned'))
    if (['feedback-mockup-decide', 'feedback-mockup-list', 'feedback-mockup-pinned', 'agent-mockup-say', 'agent-mockup-tools', 'agent-mockup-crop'].includes(name)) await page.goto('about:blank')
    if (name === 'agent-side' || name === 'agent-side-central') { await page.evaluate(() => { localStorage.removeItem('rw-right-side'); localStorage.removeItem('rw-agent-panel-all') }); await page.goto('about:blank') }
    console.log(`찍음 ${name}`)
  }
  // 폰 (10/30, styles/phone.css): 폭 390의 따로 연 창에서 찍는다. 폰은 사이드바를 닫아 기억하므로 위 화면들과 저장소를 나누지 않는다
  const kept = boxed ? await page.context().storageState() : null
  if (options.sample !== 'subjects') {
    if (boxed) { await browser.close(); browser = await launch() }
    // 연결이 끊긴 화면은 지어낸 폰 주소로 연다. 서비스 워커의 파일은 page.route를 거치지 않아 받지 못하므로 막는다 (12/29, 그 동작은 phone-link.mjs가 본다)
    const phone = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: options.scale, reducedMotion: 'reduce', colorScheme: screenScheme(options.theme, 'phone') })
    await phone.addInitScript((language) => { try { if (!localStorage.getItem('rw-ui')) localStorage.setItem('rw-ui', JSON.stringify({ language })) } catch { /* ignore */ } }, options.lang)
    await appDocsOn(phone)
    watchErrors(phone)
    if (taskDocs) endTaskDocs(researches[0].path)
    for (const [name, hash, ui, click] of PHONES) {
      current = name
      // 처음 여는 화면은 앱을 새로 읽을 때만 정해진다: 앞 화면에서 주소만 바꾸면 홈이 열린다
      // 맡긴 명세의 답은 장면마다 다르다: 주소가 같으면 앞 장면에서 받은 것이 남는다 (뒤 장면에도)
      if (hash === '#/' || name.startsWith('phone-docs-entrust-') || name === 'phone-docs-check-unsure' || name === 'phone-docs-todo' || name === 'phone-docs-approve-again' || name === 'phone-docs-spec-parts') await phone.goto('about:blank')
      if (ACCOUNT_SYNC.has(name)) await fakeAccountSync(phone, name, options.lang === 'en')
      if (name === 'phone-app-box') await phone.route(/\/api\/app-box$/, (route) => route.fulfill({ json: { state: 'cannot', chats: 0, why: options.lang === 'en' ? 'Turn it on at the computer the app runs on. This device then disconnects, and a fingerprint, the app password or the QR code on that computer links it again' : '앱이 도는 컴퓨터 앞에서 켜 주세요. 켜면 이 기기는 끊기고, 지문 · 앱 비밀번호 · 그 컴퓨터의 QR로 다시 잇습니다' } }))
      // 앱을 닫아도 오는 알림은 이어진 안드로이드 폰에만 있다 (명세 194)
      if (name === 'phone-alerts') {
        await phone.goto('about:blank')
        await phone.addInitScript(() => { if (location.hash === '#/settings/alerts') Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/144.0.0.0 Mobile' }) })
        await phone.route(/\/api\/phone\/alerts$/, (route) => route.fulfill({ json: { can: true, on: true } }))
      }
      // 실제 폰은 Tailscale로 들어와 앱이 도는 컴퓨터의 화면이 아니다
      if (name === 'phone-ai-key-dialog') await phone.route(/\/api\/app-password$/, (route) => route.fulfill({ json: { state: 'set', here: false } }))
      if (name === 'phone-next-accounts') { await phone.unroute(/\/api\/app-password$/); await phone.goto('about:blank') }
      if (name.startsWith('phone-env-')) { await phone.unroute(/\/api\/settings\/env-folders$/); await phone.goto('about:blank'); await phone.route(/\/api\/settings\/env-folders$/, (route) => route.fulfill({ json: name.startsWith('phone-env-long') ? envLongShot(options.lang === 'en') : envFoldersShot(options.lang === 'en', true) })) }
      if (name === 'phone-outside-card') await outsideCardShot(phone, options.lang === 'en')
      else if (name === 'phone-agent-access' || name.startsWith('phone-outside-')) { await phone.goto('about:blank'); await outsideShot(phone) }
      if (name === 'phone-env-tools') await phone.route(/\/api\/mcp-servers$/, (route) => route.fulfill({ json: envToolsShot() }))
      if (name === 'phone-agent-handed' && done) await showHanded(phone, done)
      if (name === 'phone-study-draft' && done) await showStudyAsk(phone, name, done, options.lang === 'en')
      if (name === 'phone-study-merge') await showMerge(phone, base)
      if (name === 'phone-central' || PHONE_ASKS.has(name)) await needCentral()
      const refill = PHONE_ASKS.has(name) ? await phoneAsks(phone, { base, central, rid, en: options.lang === 'en' }) :name.endsWith('-turns-empty') ? await emptyTurnLists(phone) : name.endsWith('-unread') ? await failTurnLists(phone) : null
      const at = name.startsWith('phone-app-link-') ? await seedAppLink(phone, name, { base, lang: options.lang, root }) : base
      await phone.goto(at + hash.replace('{rid}', encodeURIComponent(rid)).replace('{done}', encodeURIComponent(done)))
      await phone.waitForLoadState('networkidle')
      // 소개는 글을 열 때 받는다: 새 화면이 뜨기 전에 누르면 앞 화면의 단추가 눌리고, 화면이 바뀌며 닫힌다
      if (name === 'phone-about') await phone.locator('[data-ui="소개"]').first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 소개 화면이 뜨지 않음`))
      for (const c of [click ?? []].flat()) await phone.locator(c).filter({ visible: true }).first().click({ timeout: 10_000 }).catch(() => problems.push(`${name}: ${c} 없음`))
      await phone.locator(`[data-ui="${ui}"]`).filter({ visible: true }).first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: ${ui} 없음`))
      if (name === 'phone-outside-say') await phone.locator('[data-ui="중앙에 말하기"]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
      if (name === 'phone-outside-log') await phone.locator('[data-ui="앱 밖 이력"]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
      if (name === 'phone-chat-find') await phone.locator('[data-ui="대화 찾기"]').first().fill(options.lang === 'en' ? 'five color' : '다섯 색', { timeout: 10_000 }).then(() => phone.locator('[data-ui="찾은 줄"]').first().waitFor({ timeout: 10_000 })).catch(() => problems.push(`${name}: 글에서 찾은 줄이 없음`))
      // 답 말풍선 (12/2 시안 E): 대화는 맨 아래(검토 카드)에서 열리니 말풍선까지 올린다
      if (name === 'phone-next-accounts') await phone.locator('[data-ui="이어서 할 계정"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => problems.push(`${name}: 이어서 할 계정까지 내리지 못함`))
      if (name === 'phone-answer') await phone.locator('[data-ui="에이전트 답"]').filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => problems.push(`${name}: 답 말풍선까지 올리지 못함`))
      if (ACCOUNT_SYNC.has(name)) await showAccountSync(phone).catch(() => problems.push(`${name}: 메모 줄까지 내리지 못함`))
      if (name === 'phone-app-box') await phone.locator('[data-ui="앱 개발 격리"]').filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => problems.push(`${name}: 앱 개발 격리 줄까지 내리지 못함`))
      // 옆으로 넘치는지는 phoneFit이 본다. 잠김 화면은 앱의 틀이 아니라 탭이 없고 아래로 내려도 된다
      const lockPage = name === 'phone-app-link-page' || name === 'phone-app-link-word'
      if (!lockPage && await phone.evaluate(() => document.documentElement.scrollHeight > document.documentElement.clientHeight)) problems.push(`${name}: 화면이 아래로 넘친다`)
      if (name.endsWith('-unread')) { const why = await unreadProblem(phone, name, options.lang === 'en'); if (why) problems.push(`${name}: ${why}`) }
      else if (refill && !PHONE_ASKS.has(name)) await phone.locator('.ph-empty').waitFor({ timeout: 10_000 }).catch(() => problems.push(`${name}: 빈 목록의 글이 없음`))
      for (const at of await bareIcons(phone)) problems.push(`${name}: 아이콘이 선 없이 검게 채워짐 (${at}의 svg에 fill · stroke가 없음)`)
      await phone.screenshot({ path: path.join(out, `${name}.png`) })
      for (const x of await phoneFit(phone, { tabs: !lockPage && !await phone.locator('.ph-bar-slot').count() /* 대화 안에는 아래 탭이 없다 (2027-01-02) */ })) problems.push(`${name}: ${x}`)
      if (refill) await refill()
      if (name === 'phone-agent-handed' || name.startsWith('phone-app-link-') || ACCOUNT_SYNC.has(name)) { await phone.unrouteAll({ behavior: 'ignoreErrors' }); await phone.goto('about:blank') }
      console.log(`찍음 ${name}`)
    }
  }
  // 보관함 「전체」의 「중앙」 묶음 (#942, 12/8에 더함): 옛 중앙은 중앙을 새로 시작해야 생기고 그러면 뒤 화면의 중앙이 바뀌므로, 모든 화면 뒤에 찍는다
  if (options.sample !== 'subjects' && (!only.size || only.has(LAST))) {
    current = LAST
    const json = { 'content-type': 'application/json', 'x-rw-lang': options.lang }
    await needCentral()
    const draft = await (await fetch(`${base}api/agent-central/fresh`)).json()
    const res = await fetch(`${base}api/agent-central/fresh`, { method: 'POST', headers: json, body: JSON.stringify({ from: draft.id, text: draft.text }) })
    if (!res.ok) problems.push(`${LAST}: 중앙을 새로 시작하지 못함 (${res.status})`)
    if (boxed) { await browser.close(); browser = await launch(); page = await openPage(kept); watchErrors(page) }
    await page.goto(base)
    await page.evaluate(() => localStorage.setItem('rw-agent-filter', '"archived"'))
    await page.goto(base + '#/agent/chats')
    await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' })
    await page.waitForLoadState('networkidle')
    await page.locator('[data-ui="보관함 묶음"][data-ui-item="중앙"], [data-ui="보관함 묶음"][data-ui-item="Central"]').first().waitFor({ timeout: 10_000 }).catch(() => problems.push(`${LAST}: 보관함의 중앙 묶음 없음`))
    await page.screenshot({ path: path.join(out, `${LAST}.png`) })
    await page.evaluate(() => localStorage.removeItem('rw-agent-filter'))
    taken.push(LAST)
    console.log(`찍음 ${LAST}`)
  }
  await browser.close()
} finally {
  server.kill()
}
// 바이트까지 같은 그림은 찍으려던 상태가 안 찍힌 것일 수 있다 (11/29 점검: 앞 화면의 시트 · 칸이 남아 세 쌍이 같았다). 실패가 아니라 알림
const sameShots = new Map()
for (const [name] of [...SCREENS, ...(options.sample === 'subjects' ? [] : PHONES), ...taken.map((x) => [x])]) {
  const file = path.join(out, `${name}.png`)
  if (!fs.existsSync(file)) continue
  const key = createHash('sha1').update(fs.readFileSync(file)).digest('hex')
  sameShots.set(key, [...(sameShots.get(key) ?? []), name])
}
const twins = [...sameShots.values()].filter((names) => names.length > 1)
if (twins.length) console.log(`\n같은 그림 ${twins.length}쌍 (찍으려던 상태인지 확인):\n${twins.map((names) => `  - ${names.join(' = ')}`).join('\n')}`)
if (hangul.length) console.log(`\nKorean left on English screens (${hangul.length} screens):\n${hangul.join('\n')}`)
if (problems.length) {
  console.error(`\n화면 오류 ${problems.length}건:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`\n화면 ${SCREENS.length + (options.sample === 'subjects' ? 0 : PHONES.length) + taken.length}개를 찍었습니다: ${path.relative(root, out)}/`)

/** PDF의 첫 쪽에 글이 그려질 때까지 기다린다 (10초). 그려지지 않으면 던진다 */
async function firstPageDrawn(page) {
  await page.waitForFunction(() => {
    const first = [...document.querySelectorAll('[data-ui="PDF"] .pdf-page[data-page="1"]')]
      .find((el) => el.getClientRects().length > 0)
    const canvas = first?.querySelector('canvas')
    if (!canvas || !first?.querySelector('.pdf-text span') || !canvas.width || !canvas.height) return false
    const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data
    // A newly mounted or freshly sized canvas is still transparent; a white fill alone is not a page.
    return pixels?.some((alpha, i) => i % 4 === 3 && alpha > 0 && Math.min(pixels[i - 3] ?? 255, pixels[i - 2] ?? 255, pixels[i - 1] ?? 255) < 240)
  }, undefined, { timeout: 10_000, polling: 250 })
}

/** 피드백 대화의 기본정보 (12/28): 예제 앱 고치기 대화의 응답에 맡은 피드백(예제의 항목)과 중앙을 더한다. 연 곳은 피드백 하나만 보인다 */
async function showFromFeedback(page, id) {
  await page.goto('about:blank')
  await page.route(/\/api\/agent-chats\//, async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(id)}`)) return route.fallback()
    const res = await route.fetch()
    const body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, feedback: '2026-10-04 14:30 홈 › 프로젝트 카드', parent: 'shot-central' } } : body })
  })
}

/** 다른 에이전트에 넘긴 대화 (명세 137): 묻지 않고 남겨 둔 카드 · 넘긴 줄 · 상태. 끝난 대화의 응답만 바꾼다 */
async function showHanded(page, done) {
  await page.goto('about:blank') // 바로 앞 화면과 같은 주소라 새 문서로 열어야 대화를 다시 받는다
  const at = new Date().toISOString(), title = options.lang === 'en' ? 'Fix the check' : '판정 고치기'
  const items = [
    { kind: 'ask', at, id: 'shot-left', tool: 'Bash', summary: 'curl -X POST https://example.com/hook', does: 'outside', answer: 'deny', expired: true, left: true },
    { kind: 'talk', at, id: 'shot-hand', to: { id: 'shot-heir', title }, what: 'open', text: title },
  ]
  await page.route(/\/api\/agent-chats\//, async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET' || !url.pathname.endsWith(`/${encodeURIComponent(done)}`)) return route.fallback()
    const res = await route.fetch()
    const body = await res.json().catch(() => null)
    return route.fulfill({ response: res, json: body?.chat ? { ...body, chat: { ...body.chat, state: 'idle', handedTo: 'shot-heir', items: [...body.chat.items, ...items] } } : body })
  })
}

/**
 * 첫 화면 배치 고치기를 손처럼 해 본다 (12/5 격자 위젯): 확인할 것(work)을 ⋮⋮로 맨 왼쪽 칸에 끌어 놓고, 주제의 모서리를 한 칸 왼쪽으로 끌고,
 * 소개 손잡이에서 ↓, 주제 손잡이에서 Shift+→. 단계마다 서버의 ui.layouts를 다시 읽어 바뀐 값을 견주고, 읽은 값을 찍는다
 */
async function tryLayoutEdit(page, base, problems) {
  const read = async () => (await (await fetch(`${base}api/settings`)).json()).ui?.layouts?.project ?? []
  const of = (list, id) => list.find((p) => p.id === id)
  const show = (list) => list.map((p) => `${p.id}(${p.x},${p.y},${p.w}×${p.h})`).join(' ')
  const check = (ok, what, list) => { console.log(`  배치 ${ok ? '맞음' : '틀림'}: ${what} → ${show(list)}`); if (!ok) problems.push(`project-layout-drag: ${what} — ${show(list)}`) }
  const grid = await page.locator('.wg-grid').first().boundingBox()
  if (!grid) { problems.push('project-layout-drag: 격자 없음'); return }
  const step = (grid.width - 3 * 16) / 4 + 16
  const drag = async (sel, dx, dy) => {
    await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
    const box = await page.locator(sel).first().boundingBox()
    if (!box) { problems.push(`project-layout-drag: ${sel} 없음`); return }
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(400)
  }
  const handle = (id) => `[data-widget="${id}"] [data-ui="위젯 옮기기"]`
  const corner = (id) => `[data-widget="${id}"] [data-ui="위젯 크기 바꾸기"]`
  await drag(handle('work'), -2 * step, 0)
  const a = await read()
  check(of(a, 'work')?.x === 0, '확인할 것을 맨 왼쪽 칸으로 끌기', a)
  const topics = of(a, 'topics')
  await drag(corner('topics'), -step, 0)
  const b = await read()
  check(topics && of(b, 'topics')?.w === topics.w - 1, '주제 모서리를 한 칸 왼쪽으로', b)
  const intro = of(b, 'intro')
  await page.locator(handle('intro')).first().focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(900)
  const c = await read()
  check(intro && of(c, 'intro')?.y > intro.y, '소개 손잡이에서 ↓', c)
  const t0 = of(c, 'topics')
  await page.locator(handle('topics')).first().focus()
  await page.keyboard.press('Shift+ArrowRight')
  await page.waitForTimeout(900)
  const d = await read()
  check(t0 && of(d, 'topics')?.w === Math.min(4 - t0.x, t0.w + 1), '주제 손잡이에서 Shift+→', d)
  await page.locator(handle('topics')).first().blur()
}

/** 개념노트의 오른쪽 사이드바 폭을 손처럼 바꿔 본다 (12/27): 경계를 왼쪽으로 100px 끌고, 두 번 눌러 되돌리고, 다시 140px 끈다 */
async function tryNoteSideWidth(page, problems) {
  const handle = page.locator('[data-ui="오른쪽 사이드바 폭 조절"]')
  const width = () => page.locator('.cn-side-col').evaluate((el) => Math.round(el.getBoundingClientRect().width))
  const check = (got, want, what) => { console.log(`  폭 ${got === want ? '맞음' : '틀림'}: ${what} → ${got}px`); if (got !== want) problems.push(`knowledge-note-wide-side: ${what} — ${got}px (${want}px이어야 함)`) }
  // 손잡이는 칸의 폭이 바뀐 다음 프레임에야 따라온다(ResizeObserver). 그 전에 자리를 재면 옛 자리를 눌러 끌기가 빗나간다: 경계에 붙은 뒤에 잡는다
  const settled = () => page.waitForFunction(() => {
    const grip = document.querySelector('[data-ui="오른쪽 사이드바 폭 조절"]')?.getBoundingClientRect()
    const side = document.querySelector('.cn-side-col')?.getBoundingClientRect()
    return grip && side && Math.abs(grip.left + grip.width / 2 - side.left) < 1
  }, undefined, { timeout: 5_000 }).catch(() => problems.push('knowledge-note-wide-side: 폭 손잡이가 사이드바 경계에 붙지 않음'))
  const drag = async (dx) => {
    await settled()
    const box = await handle.boundingBox()
    if (!box) return
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - dx, y, { steps: 4 })
    await page.mouse.up()
  }
  await handle.waitFor()
  const first = await width()
  await drag(100)
  check(await width(), first + 100, '100px 넓히기')
  await settled()
  await handle.dblclick()
  check(await width(), first, '두 번 눌러 되돌리기')
  await drag(140)
  check(await width(), first + 140, '140px 넓히기')
}

/**
 * 지식 첫 화면 배치 고치기를 손처럼 해 본다 (12/6 라이브러리 격자): 통계를 ⋮⋮로 맨 왼쪽 칸에 끌고, 최근 노트의 모서리를 한 칸 왼쪽으로,
 * 점검 손잡이에서 Shift+→. 단계마다 서버의 ui.layouts.knowledge를 다시 읽어 견준다
 */
async function tryLibraryLayoutEdit(page, base, problems) {
  const read = async () => (await (await fetch(`${base}api/settings`)).json()).ui?.layouts?.knowledge ?? []
  const of = (list, id) => list.find((p) => p.id === id)
  const show = (list) => list.map((p) => `${p.id}(${p.x},${p.y},${p.w}×${p.h})`).join(' ')
  const check = (ok, what, list) => { console.log(`  배치 ${ok ? '맞음' : '틀림'}: ${what} → ${show(list)}`); if (!ok) problems.push(`knowledge-layout-drag: ${what} — ${show(list)}`) }
  const grid = await page.locator('.wg-grid').first().boundingBox()
  if (!grid) { problems.push('knowledge-layout-drag: 격자 없음'); return }
  const step = (grid.width - 3 * 16) / 4 + 16
  const drag = async (sel, dx, dy) => {
    await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
    const box = await page.locator(sel).first().boundingBox()
    if (!box) { problems.push(`knowledge-layout-drag: ${sel} 없음`); return }
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(400)
  }
  const handle = (id) => `[data-widget="${id}"] [data-ui="위젯 옮기기"]`
  await drag(handle('stats'), -2 * step, 0)
  const a = await read()
  check(of(a, 'stats')?.x === 0, '통계를 맨 왼쪽 칸으로 끌기', a)
  const recent = of(a, 'recent')
  await drag(`[data-widget="recent"] [data-ui="위젯 크기 바꾸기"]`, -step, 0)
  const b = await read()
  check(recent && of(b, 'recent')?.w === recent.w - 1, '최근 노트 모서리를 한 칸 왼쪽으로', b)
  const c0 = of(b, 'check')
  await page.locator(handle('check')).first().focus()
  await page.keyboard.press('Shift+ArrowRight')
  await page.waitForTimeout(900)
  const c = await read()
  check(c0 && of(c, 'check')?.w === Math.min(4 - c0.x, c0.w + 1), '점검 손잡이에서 Shift+→', c)
  await page.locator(handle('check')).first().blur()
}

/**
 * 홈 배치 고치기를 손처럼 해 본다 (12/6 홈 격자): 「+ 위젯」에서 답할 것을 더하고, 한 일 달력의 모서리를 한 칸 왼쪽으로 끌고,
 * 답할 것 손잡이에서 →를 세 번 눌러 달력 오른쪽 빈 칸으로 옮긴다(당겨 올라감). 단계마다 서버의 ui.layouts.home을 다시 읽어 견준다
 */
async function tryHomeLayoutEdit(page, base, problems) {
  const read = async () => (await (await fetch(`${base}api/settings`)).json()).ui?.layouts?.home ?? []
  const of = (list, id) => list.find((p) => p.id === id)
  const show = (list) => list.map((p) => `${p.id}(${p.x},${p.y},${p.w}×${p.h})`).join(' ')
  const check = (ok, what, list) => { console.log(`  배치 ${ok ? '맞음' : '틀림'}: ${what} → ${show(list)}`); if (!ok) problems.push(`home-layout-drag: ${what} — ${show(list)}`) }
  await page.locator('[data-ui="위젯 더하기"]').first().click()
  await page.locator('[data-ui="더할 위젯"]').filter({ hasText: /답할 것|To answer/ }).locator('[data-ui="위젯 더하기 버튼"]').first().click()
  await page.waitForTimeout(400)
  const a = await read()
  check(!!of(a, 'answers') && !!of(a, 'projects') && !!of(a, 'calendar'), '「+ 위젯」에서 답할 것 추가', a)
  await page.locator('[data-widget="memos"] [data-ui="위젯 빼기"]').first().click()
  await page.waitForTimeout(400)
  const m = await read()
  check(!of(m, 'memos') && !!of(m, 'calendar'), '달력 메모 ×로 빼기', m)
  const grid = await page.locator('.wg-grid').first().boundingBox()
  if (!grid) { problems.push('home-layout-drag: 격자 없음'); return }
  const step = (grid.width - 3 * 16) / 4 + 16
  const corner = page.locator('[data-widget="calendar"] [data-ui="위젯 크기 바꾸기"]').first()
  await corner.evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
  const box = await corner.boundingBox()
  if (!box) { problems.push('home-layout-drag: 달력 모서리 없음'); return }
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - step, y, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const b = await read()
  check(of(b, 'calendar')?.w === 2, '한 일 달력 모서리를 한 칸 왼쪽으로 (3 → 2칸)', b)
  const handle = page.locator('[data-widget="answers"] [data-ui="위젯 옮기기"]').first()
  await handle.focus()
  // 세 칸 오른쪽이면 달력 옆이 비어 있어 위로 당겨 올라간다 (세로 당김)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(900)
  const c = await read()
  const cal = of(c, 'calendar')
  check(of(c, 'answers')?.x === 3 && cal && of(c, 'answers')?.y === cal.y, '답할 것을 →×3으로 달력 오른쪽에', c)
  await handle.blur()
  await page.locator('[data-widget="answers"]').first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
}
