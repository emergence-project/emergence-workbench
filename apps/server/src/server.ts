import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isOutside } from './fsutil.js'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.js'
import { appActivity } from './appActivity.js'
import { AppHistory, noteError, setAppHistory } from './appHistory.js'
import { sampleAgentRunner } from './agentSample.js'
import { sampleAppWork } from './appWorktree.js'
import { tikzCachePath, tikzSetup } from './figures.js'
import { usePaperFetcher } from './paperAdd.js'
import { Google, mockGoogleFetch, publicGoogleClient } from './google.js'
import { CalendarFeeds, mockIcalFetch, SAMPLE_FEED_URL } from './calendarFeeds.js'
import { secretStore } from './secretStore.js'
import { macSteps, promoteNextBuild } from './appupdate.js'
import { ensurePersonalClone, personalRemote, pullPersonal, pullsBeforeOpening } from './personalRepo.js'
import { adoptLocalFeedback } from './feedback.js'
import { DEFAULT_AUTHORS } from '@rw/core'
import { COMMON_RULES_FILE } from './agentRules.js'
import { Registry } from './registry.js'
import { markFirstRun } from './registryConfig.js'
import { prepareStarter } from './starter.js'
import { gitUsable, setAppIdentity, setFallbackIdentity } from './git.js'
import { serveStatic } from './static.js'
import { ensureServerKey, writeServerInfo } from './appKey.js'
import { appBoxAsked, freshKeyForBox, setAppBox } from './appBox.js'
import { useGitBox } from './gitBox.js'
import { startSteps } from './startSteps.js'
import { BUSY_RESTART_GAP_MS } from './restartHold.js'
import { appPushAtStart } from './appPush.js'
import { keepEmailPrivate } from './appEmail.js'
import { realIO } from './githubRepos.js'
import { loop } from './scheduler.js'
import { stopOwned } from './childStop.js'
import { exitOnSignal, exitWithParent } from './parentLink.js'

// 켤 때 단계마다 걸린 시간 (켜진 뒤 로그 한 줄)
const steps = startSteps()
steps.done('코드 읽기')

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.RW_PORT ?? 8130)

/**
 * Sample mode (RW_SANDBOX=1) in English: RW_SAMPLE_LANG=en builds a separate .sandbox-en/ from the same
 * fixtures with the English overlay fixtures/en/ copied on top (same paths, only human text differs).
 */
const sampleEn = process.env.RW_SAMPLE_LANG === 'en'
// RW_SANDBOX_DIR: another sample folder (pnpm shots builds its own fresh one each run, scripts/shots/shots.mjs)
const sandboxRoot = process.env.RW_SANDBOX_DIR ? path.resolve(process.env.RW_SANDBOX_DIR) : path.join(repoRoot, sampleEn ? '.sandbox-en' : '.sandbox')
function cpSample(src: string, dst: string, opts: { recursive?: boolean; filter?: (src: string) => boolean } = {}): void {
  fs.cpSync(src, dst, { recursive: true, ...opts })
  const rel = path.relative(path.join(repoRoot, 'fixtures'), src)
  const overlay = path.join(repoRoot, 'fixtures/en', rel)
  if (sampleEn && !isOutside(rel) && fs.existsSync(overlay)) fs.cpSync(overlay, dst, { recursive: true, force: true, ...(opts.filter && { filter: (s: string) => opts.filter!(s) }) })
}

/**
 * 설정 폴더.
 * - RW_SANDBOX=1 (개발용 `pnpm dev` 기본값): 저장소 안 .sandbox/config를 쓰고, 예제 연구를 복사해 등록한다.
 *   실제 ~/.config와 실제 연구 저장소는 건드리지 않는다.
 * - 그 밖: RW_CONFIG_DIR 또는 ~/.config/research-workspace
 */
function resolveConfigDir(): string {
  if (process.env.RW_SANDBOX === '1') return path.join(sandboxRoot, process.env.RW_SUBJECTS_FIXTURE === '1' ? 'subjects-config' : 'config')
  return process.env.RW_CONFIG_DIR ?? path.join(os.homedir(), '.config/research-workspace')
}

const configDir = resolveConfigDir()
// 내려받은 앱(scripts/bundle-app.mjs)은 git 저장소가 아니다: 묶은 커밋을 build.json에서 읽고, 스스로 받아 오지 않는다(appRepo 없음).
// git을 부르지 않는 것은 git이 없는 맥에서 명령어 도구 설치 창이 뜨지 않게 하려는 것이기도 하다.
const bundled: { commit?: string; builtAt?: string; version?: string } | null = (() => { try { return JSON.parse(fs.readFileSync(path.join(repoRoot, 'build.json'), 'utf8')) } catch { return null } })()
// 지금 돌고 있는 코드의 커밋을 시작할 때 기억한다
const running = bundled ? null : (() => { try { return execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD']).toString().trim() } catch { return null } })()
// 서버를 끝내는 오류도 앱 이력에 남긴다. 켜지는 도중의 것도 남게 맨 앞에서 듣는다 (12/29). 듣기만 한다: 프로세스는 전과 같이 끝난다
setAppHistory(new AppHistory(configDir, running ?? bundled?.commit))
process.on('uncaughtExceptionMonitor', (e) => { noteError({ kind: 'process', title: e?.message ?? String(e), text: e?.stack ?? String(e) }) })
// 새 설치 표식 (12/2 공개 배포 준비): 이 컴퓨터에서 처음 켜면 실험 기능(흐름 · 에이전트 제안 · 단체방 · 토론)을 처음에 꺼 둔다.
// 설정 파일이나 대화가 이미 있는 맥은 그대로. 예제 모드는 지금 그림(실험 켜짐)을 지키려고 표식을 적지 않는다
if (process.env.RW_SANDBOX !== '1' && markFirstRun(configDir)) console.log(`새 설치: 설정 파일을 만들었습니다 (${configDir}). 실험 기능은 처음에 꺼져 있습니다`)

/** 예제의 원본(fixtures/ · templates/shared-library) 내용 도장. 경로와 내용만 보므로 다시 받아도(checkout) 같다 */
function fixtureStamp(): string {
  const h = createHash('sha256')
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) h.update(path.relative(repoRoot, p)).update('\0').update(fs.readFileSync(p)).update('\0')
    }
  }
  for (const d of ['fixtures', 'templates/shared-library']) walk(path.join(repoRoot, d))
  return h.digest('hex').slice(0, 16)
}
/** 예제 모드에서 fixtures로 만드는 폴더. 설정(config)은 두고 이것만 다시 만든다 */
const SAMPLE_DIRS = ['sample-research', 'sample-work', 'shared-library', 'papers-pdf', 'study', 'topic-reviews', 'subjects-library', 'feedback']

// 앱이 파일 감시를 시작하기 전에 예제 연구를 등록해 둔다.
if (process.env.RW_SANDBOX === '1') {
  // fixtures가 바뀌었으면(도장이 다르면) 예제를 새로 복사한다. 없던 예제 폴더는 아래에서 처음 만든다
  const stampFile = path.join(sandboxRoot, '.fixture-stamp')
  const stamp = fixtureStamp()
  const made = SAMPLE_DIRS.filter((d) => fs.existsSync(path.join(sandboxRoot, d)))
  let oldStamp: string | null = null
  try { oldStamp = fs.readFileSync(stampFile, 'utf8').trim() } catch { /* 처음이거나 도장 전 예제 */ }
  if (made.length && oldStamp !== stamp) {
    console.log(`fixtures가 바뀌어 예제를 새로 만듭니다: ${made.join(', ')} (${sandboxRoot}, 설정은 그대로)`)
    for (const d of made) fs.rmSync(path.join(sandboxRoot, d), { recursive: true, force: true })
  }
  const research = path.join(sandboxRoot, 'sample-research')
  if (!fs.existsSync(path.join(research, 'workbench'))) {
    cpSample(path.join(repoRoot, 'fixtures/sample-research'), research, { recursive: true, filter: (src) => !src.includes('.build') })
    // 화면 확인용 덧붙임: 메인 노트(장·부록), 상태가 다른 노트, 진술. 서버 테스트는 위의 작은 예제만 쓴다
    cpSample(path.join(repoRoot, 'fixtures/sandbox-extra'), research, { recursive: true, filter: (src) => !sampleEn || !/[가-힣]/.test(path.basename(src)) }) // 한국어 이름의 운영 문서 폴더는 영어 예제에 영어 이름으로 따로 있다
  }
  const registry = new Registry(configDir)
  // The sample opens in its own language: Korean sample in Korean, RW_SAMPLE_LANG=en in English (a saved choice in Settings wins)
  if (!fs.existsSync(path.join(configDir, 'config.yaml'))) {
    registry.setUi({ language: sampleEn ? 'en' : 'ko' })
    // 저자 예: 실사용은 처음에 저자가 없다(이름을 넣기 전에 예시 이름이 원고에 들어가지 않게, 10/21 맥미니)
    registry.setAuthors(DEFAULT_AUTHORS)
    // Claude 계정 예 (11/16): 기본 계정에 더한 Pro 계정 하나, 중앙은 Pro로. 이 컴퓨터의 claude는 띄우지 않는다 (routes/claudeAccounts.ts가 예제 계정으로 보인다)
    // 중앙 메모 예 (11/16): 사용자가 정한 오래 갈 사실 (실사용은 개인 저장소 agent/central-memo.md)
    fs.writeFileSync(path.join(configDir, 'central-memo.md'), sampleEn ? '- Captions under before/after pictures are "Before" and "After".\n- Feedback is always handled by feedback sub-conversations.\n' : '- 전후 그림의 설명은 「전」 「후」로 쓴다.\n- 피드백은 늘 피드백 하위 대화가 처리한다.\n')
    // 콘솔 계정 예 (11/30 API 키 1단계): 월 한도 500달러
    fs.writeFileSync(path.join(configDir, 'claude-accounts.json'), `${JSON.stringify({ accounts: [{ id: 'a5a3b1e', name: 'Pro' }, { id: 'a3c0e5f', name: sampleEn ? 'Console' : '콘솔', type: 'console', limit: 500 }], roles: { central: 'a5a3b1e' } }, null, 2)}\n`)
    // Codex 계정 예 (11/20 시안 4절): 더한 Plus 계정 하나, 그것이 기본
    fs.writeFileSync(path.join(configDir, 'codex-accounts.json'), `${JSON.stringify({ accounts: [{ id: 'a7c0d3e', name: 'Plus' }], base: 'a7c0d3e', roles: {} }, null, 2)}\n`)
    // 이어서 할 계정 예 (명세 137): Pro는 90%까지, 그다음 이 컴퓨터의 Codex
    fs.writeFileSync(path.join(configDir, 'next-accounts.json'), `${JSON.stringify({ list: [{ kind: 'claude', id: 'a5a3b1e', upTo: 90 }, { kind: 'codex', id: 'default', upTo: 80 }] }, null, 2)}\n`)
  }
  if (!registry.list().some((r) => r.path === fs.realpathSync(research))) {
    const { id } = registry.register(research)
    // 홈의 분야 이름표 예 (개념노트 분류의 이름)
    registry.setProfile(id, { fields: ['Graph Theory', 'Combinatorics'] })
  }
  // 홈 목록 · 카드 예: 성격이 업무인 두 번째 프로젝트 (작은 예제를 복사해 이름만 바꾼다)
  const work = path.join(sandboxRoot, 'sample-work')
  if (!fs.existsSync(path.join(work, 'workbench'))) {
    cpSample(path.join(repoRoot, 'fixtures/sample-research'), work, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.writeFileSync(path.join(work, 'workbench/research.yaml'), sampleEn ? 'title: Sample work — sensor performance table\nquestion: Summarize the required gravity-sensor performance in a table and report it.\nstarted: 2026-10-01\n' : 'title: 예제 업무 — 센서 성능 표\nquestion: 중력 센서 요구 성능을 표로 정리해 보고한다.\nstarted: 2026-10-01\n')
  }
  // 예제를 새로 만들어도 등록은 설정에 남아 있다: 두 번 등록하지 않는다
  if (!registry.list().some((r) => r.path === fs.realpathSync(work))) {
    const { id } = registry.register(work)
    registry.setProfile(id, { kind: 'work', fields: ['Graph Theory'] })
  }
  // 예제용 라이브러리: 저장소의 templates/shared-library를 복사해 쓴다
  const library = path.join(sandboxRoot, 'shared-library')
  if (!fs.existsSync(library)) fs.cpSync(path.join(repoRoot, 'templates/shared-library'), library, { recursive: true })
  if (!registry.libraryPath) registry.setLibrary(library)
  // 지식 화면 예제: Study vault · Topic Review · 개념노트·문헌노트 몇 개, 개념노트 기록 .workbench/comments (fixtures/knowledge)
  const knowledge = path.join(repoRoot, 'fixtures/knowledge')
  for (const kind of ['concepts', 'papers', '.workbench', 'study']) {
    const dir = path.join(library, kind)
    if (!fs.existsSync(dir)) cpSample(path.join(knowledge, 'library', kind), dir, { recursive: true })
  }
  // 네트워킹 화면 예제: 분야 이름표가 여럿인 사람과 저자가 아닌 관심 연구자 (사람 카드의 "+2", 분야별 차례, 프로필이 보이게)
  if (!registry.people.length) {
    registry.setPeople([
      { name: 'Ada E. Example', tags: ['Graph Theory', 'Combinatorics'], homepage: 'https://example.org/aexample' },
      { name: 'Gus Grey', affiliations: ['Example Institute of Mathematics, Example City, EX, USA'], tags: ['Combinatorics', 'Graph Theory', 'Map Coloring'], note: sampleEn ? 'Kempe chains, discharging' : 'Kempe 사슬·방전법' },
    ])
  }
  // 공부할 것 예제: 기다림 · 읽을 초안 · 앎 (Learn.tsx)
  if (!fs.existsSync(path.join(library, 'to-learn.yaml'))) cpSample(path.join(knowledge, 'to-learn.yaml'), path.join(library, 'to-learn.yaml'))
  if (!fs.existsSync(path.join(library, 'references.bib')))cpSample(path.join(knowledge, 'library', 'references.bib'), path.join(library, 'references.bib'))
  // 논문 화면 예제: PDF 폴더(이 맥에 있는 PDF 둘, 클라우드에만 있는 것 하나), 논문·책 몇 편, 옛 형식의 논문 정리 (fixtures/sandbox-papers/comments: 앱이 켤 때 기록 .workbench/comments/paper-<키>.md로 옮긴다, 11/29)
  const paperPdfs = path.join(sandboxRoot, 'papers-pdf')
  if (!fs.existsSync(paperPdfs)) {
    const extra = path.join(repoRoot, 'fixtures/sandbox-papers')
    cpSample(path.join(extra, 'pdf'), paperPdfs, { recursive: true })
    fs.appendFileSync(path.join(library, 'references.bib'), fs.readFileSync(path.join(extra, 'extra.bib'), 'utf8'))
    cpSample(path.join(extra, 'comments'), path.join(library, 'comments'), { recursive: true })
    fs.writeFileSync(path.join(library, 'papers.yaml'), 'exampleDischarging2022:\n  projects: [sample-research]\ndoeStructurePlanar2004:\n  projects: [sample-research]\n')
  }
  if (!registry.pdfFoldersSetByUser) registry.setPdfFolders([paperPdfs])
  // 라이브러리의 큰 파일을 둘 곳 예제 (명세 172): 이 컴퓨터에 연결된 클라우드 셋 (예제의 홈, routes/libraryPlaces.ts)
  for (const c of ['Mobile Documents/com~apple~CloudDocs', 'CloudStorage/GoogleDrive-lab@example.com/My Drive', 'CloudStorage/GoogleDrive-me@example.com/My Drive']) fs.mkdirSync(path.join(sandboxRoot, 'home', 'Library', c), { recursive: true })
  // 논문 첫 화면 예제: 최근 확인한 논문(이 맥에서 연 때)과 추천 논문(바깥에 묻지 않고 정해 둔 답)
  const openedFile = path.join(configDir, 'papers-opened.json')
  if (!fs.existsSync(openedFile)) cpSample(path.join(repoRoot, 'fixtures/sandbox-papers/opened.json'), openedFile)
  const sampleRecommend = fs.readFileSync(path.join(repoRoot, 'fixtures/sandbox-papers/recommend.json'), 'utf8')
  const sampleRecommendJson: unknown = JSON.parse(sampleRecommend)
  const sampleRecommendList = sampleRecommendJson && typeof sampleRecommendJson === 'object' && 'recommendedPapers' in sampleRecommendJson && Array.isArray(sampleRecommendJson.recommendedPapers) ? sampleRecommendJson.recommendedPapers : []
  const sampleRecommendReversed = JSON.stringify({ recommendedPapers: [...sampleRecommendList].reverse() })
  // 넣기 전에 읽기 (11/5): 추천 논문의 arXiv 정보 · PDF와 Crossref 초록도 정해 둔 답으로
  const samplePeek: Record<string, { title: string; authors: string[]; abstract: string }> = JSON.parse(fs.readFileSync(path.join(repoRoot, 'fixtures/sandbox-papers/peek.json'), 'utf8'))
  const samplePdf = path.join(repoRoot, 'fixtures/sandbox-papers/pdf/doeStructurePlanar2004.pdf')
  usePaperFetcher((url, init) => {
    // 분류 예제(관심 분야 두 개)에서는 둘째 기준 논문의 답을 거꾸로 돌려 줄 끝 분야 표시가 번갈아 보이게 한다
    if (url.includes('/recommendations/')) return Promise.resolve(new Response(process.env.RW_SUBJECTS_FIXTURE === '1' && url.includes('0000.00003') ? sampleRecommendReversed : sampleRecommend))
    const ax = /export\.arxiv\.org\/api\/query\?id_list=([^&]+)/.exec(url)?.[1]
    const pdf = /arxiv\.org\/pdf\/(.+)$/.exec(url)?.[1]
    const doi = /api\.crossref\.org\/works\/(10\.[^?]+)$/.exec(url)?.[1]
    const p = samplePeek[decodeURIComponent(ax ?? pdf ?? doi ?? '')]
    if (p && ax) return Promise.resolve(new Response(`<feed><entry><id>http://arxiv.org/abs/${decodeURIComponent(ax)}v1</id><published>2026-10-27T00:00:00Z</published><title>${p.title}</title><summary>${p.abstract}</summary>${p.authors.map((a) => `<author><name>${a}</name></author>`).join('')}</entry></feed>`))
    if (p && pdf) return Promise.resolve(new Response(fs.readFileSync(samplePdf)))
    if (p && doi) return Promise.resolve(new Response(JSON.stringify({ message: { type: 'journal-article', title: [p.title], author: p.authors.map((a) => ({ given: a.split(' ')[0], family: a.split(' ').slice(1).join(' ') })), abstract: `<jats:p>${p.abstract}</jats:p>`, issued: { 'date-parts': [[2026]] } } })))
    return fetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
  })
  // 그림 화면 예제: 공용 그림 셋(tikz 하나)과 예제 연구 전용 그림 둘 (fixtures/sandbox-figures).
  // tikz는 맥의 TeX로 SVG를 만드는데, 예제 모드는 TeX가 없어도 보이게 미리 그린 SVG를 캐시에 둔다
  const libFigures = path.join(library, 'figures')
  if (!fs.existsSync(libFigures)) {
    const figs = path.join(repoRoot, 'fixtures/sandbox-figures')
    cpSample(path.join(figs, 'library'), libFigures, { recursive: true })
    cpSample(path.join(figs, 'project'), path.join(research, 'workbench', 'figures'), { recursive: true })
    const cache = tikzCachePath(configDir, path.join(libFigures, 'single-country.tikz'), tikzSetup(library, registry.engine))
    fs.mkdirSync(path.dirname(cache), { recursive: true })
    cpSample(path.join(figs, 'single-country.cache.svg'), cache)
  }
  // L5 screenshots use a separate sample library; the default legacy sample stays unchanged.
  if (process.env.RW_SUBJECTS_FIXTURE === '1') {
    const classified = path.join(sandboxRoot, 'subjects-library')
    if (!fs.existsSync(classified)) {
      fs.cpSync(library, classified, { recursive: true })
      cpSample(path.join(repoRoot, 'fixtures/subjects/library'), classified, { recursive: true })
    }
    const cache = tikzCachePath(configDir, path.join(classified, 'figures/single-country.tikz'), tikzSetup(classified, registry.engine))
    if (!fs.existsSync(cache)) { fs.mkdirSync(path.dirname(cache), { recursive: true }); cpSample(path.join(repoRoot, 'fixtures/sandbox-figures/single-country.cache.svg'), cache) }
    registry.setLibrary(classified)
  }
  for (const [name, set] of [['study', (p: string) => registry.setStudy(p)], ['topic-reviews', (p: string) => registry.setReviews(p)]] as const) {
    const dir = path.join(sandboxRoot, name)
    if (!fs.existsSync(dir)) cpSample(path.join(knowledge, name), dir, { recursive: true })
    set(dir)
  }
  fs.writeFileSync(stampFile, `${stamp}\n`)
}

// 개인 저장소 (personalRepo.ts): 저장소에서 돌리는 실사용 앱만. 앱 설정·workbench 백업·피드백을 둔다.
// 설치판은 개인 저장소 사본을 받지 않는다: 피드백은 GitHub 이슈나 피드백 파일로 보내고(routes/feedback.ts, 12/12에 중계를 지움),
// 앱 설정 · 프로젝트 목록은 로그인한 계정의 계정 저장소와 백업이 맞춘다(accountSync.ts, 11/8)
steps.done('설정 준비')
const personal = process.env.RW_SANDBOX !== '1' && !bundled ? await personalRemote(configDir) : null
const personalDir = path.join(configDir, 'personal')
// 옛 피드백: 설정 폴더 feedback/에만 쌓인 것과, 개인 저장소에 처리 기록이 없을 때의 앱 폴더 feedback/. 아래에서 사본으로 옮긴다
const legacyFeedback = path.join(repoRoot, 'feedback')
const oldFeedback = [path.join(configDir, 'feedback'), ...(fs.existsSync(path.join(personalDir, 'feedback/status.yaml')) ? [] : [path.join(legacyFeedback, 'status.yaml')])]
// 있는 사본으로 앱을 먼저 열고, 받기는 연 뒤에 한다 (명세 141, routes/feedback.ts)
const pullLater = !!personal && !pullsBeforeOpening(personalDir, { waiting: oldFeedback, elsewhere: !!process.env.RW_FEEDBACK_DIR })
if (personal && !pullLater) {
  try { await ensurePersonalClone(personalDir, personal); await pullPersonal(personalDir) } catch (e) { console.warn(`개인 저장소(${personal})를 받지 못했습니다: ${(e as Error).message.split('\n')[0]}`) }
}
steps.done('개인 저장소 받기')
// 앱 피드백: 실사용은 개인 저장소 사본의 feedback/ (RW_FEEDBACK_DIR로 바꿈), 개발용 예제 모드는 .sandbox/feedback/
// 개인 저장소를 정하지 않았으면 이 컴퓨터의 설정 폴더에만 쌓고 올리지 않는다
const feedbackDir = process.env.RW_SANDBOX === '1' ? path.join(sandboxRoot, 'feedback') : process.env.RW_FEEDBACK_DIR ?? (personal ? path.join(personalDir, 'feedback') : path.join(configDir, 'feedback'))
// 개인 저장소를 정하기 전(또는 알아보지 못한 동안) 설정 폴더 feedback/에만 쌓인 것을 개인 저장소 사본으로 옮긴다
if (personal && !process.env.RW_FEEDBACK_DIR && process.env.RW_SANDBOX !== '1' && fs.existsSync(path.join(personalDir, '.git'))) {
  try {
    const { files, skipped } = adoptLocalFeedback(path.join(configDir, 'feedback'), feedbackDir)
    if (files || skipped.length) console.log(`이 컴퓨터에만 있던 피드백 ${files}개를 개인 저장소로 옮겼습니다${skipped.length ? ` (이름이 겹쳐 두고 온 것: ${skipped.join(', ')})` : ''}`)
  } catch (e) { console.warn(`이 컴퓨터에만 있던 피드백을 옮기지 못했습니다: ${(e as Error).message}`) }
}
// 예전 위치(앱 폴더의 feedback/)에서 한 번 옮긴다: 개인 저장소에 아직 처리 기록이 없을 때만, 있는 파일은 덮어쓰지 않고. 예전 폴더는 그대로 둔다
if (personal && !process.env.RW_FEEDBACK_DIR && fs.existsSync(path.join(personalDir, '.git')) && !fs.existsSync(path.join(feedbackDir, 'status.yaml')) && fs.existsSync(path.join(legacyFeedback, 'status.yaml'))) {
  fs.cpSync(legacyFeedback, feedbackDir, { recursive: true, force: false, errorOnExist: false })
}
// 예제 모드의 피드백 화면 예: 처리 · 반려 · 다시 처리 · 승인을 주고받은 항목 몇 개 (fixtures/sandbox-feedback)
if (process.env.RW_SANDBOX === '1' && !fs.existsSync(feedbackDir)) cpSample(path.join(repoRoot, 'fixtures/sandbox-feedback'), feedbackDir, { recursive: true })
// 예제 모드의 공통 규칙 (설정 › 공통 규칙, 각 프로젝트 STATUS의 공통 규칙 절): fixtures/sandbox-rules
const sandboxRules = path.join(configDir, COMMON_RULES_FILE)
if (process.env.RW_SANDBOX === '1' && !process.env.RW_COMMON_RULES && !fs.existsSync(sandboxRules)) { fs.mkdirSync(path.dirname(sandboxRules), { recursive: true }); cpSample(path.join(repoRoot, 'fixtures/sandbox-rules/research.md'), sandboxRules) }
// 앱 업데이트(설정 화면): 실사용만
const appRepo = process.env.RW_SANDBOX !== '1' && running ? { root: repoRoot, running, steps: macSteps() } : undefined
// 구글 연결: 예제 모드는 가짜 구글(이번 주 일정 몇 개)에 미리 연결해 둔다. 실사용은 계정 화면에서 연결.
// 설치판에 든 공용 클라이언트(google-public.json, 개발은 환경 변수 RW_GOOGLE_CLIENT_ID · _SECRET)가 있으면 단추 하나로 연결된다 (11/30)
// 저장소에서 돌리는 맥은 설정 폴더에서도 찾는다: 앱 폴더를 옮겨도 읽히게 (12/1, google.ts). 설치판은 묶음에 든 것만 본다
const builtInGoogle = publicGoogleClient(repoRoot, process.env, bundled ? [] : [configDir])
let google: Google
if (process.env.RW_SANDBOX === '1' && builtInGoogle) {
  // 예제 모드에 공용 클라이언트를 주면 공용 클라이언트가 든 앱을 처음 켠 모양(연결 전)을 본다: 그림용. 구글 대신 가짜 구글이 답한다
  google = new Google(configDir, mockGoogleFetch(), false, builtInGoogle)
} else if (process.env.RW_SANDBOX === '1') {
  google = new Google(configDir, mockGoogleFetch(), true)
  if (!google.status().connected) await google.finish('mock', new URL(google.authUrl('http://127.0.0.1/api/google/callback', '/')).searchParams.get('state')!)
} else google = new Google(configDir, fetch, false, builtInGoogle)
// 한 일 달력에 겹쳐 보는 달력 주소 (11/30): 예제 모드는 가짜 달력 주소 하나를 미리 넣어 둔다(공용 클라이언트 그림용 예제는 넣기 전 모양).
// 예제의 주소는 지어낸 것이라 키체인 대신 예제 설정 폴더의 파일(secrets/)에 둔다
let calendars: CalendarFeeds | undefined
if (process.env.RW_SANDBOX === '1') {
  calendars = new CalendarFeeds(configDir, secretStore(configDir, 'linux'), mockIcalFetch())
}
// 맥에만 있는 workbench/ 백업: 실사용만. 개인 저장소에 올린다.
// 설치판은 개인 저장소(계정 저장소)를 로그인한 뒤에 정하므로 주소를 비워 두고 맞출 때마다 설정에서 읽는다. 다른 컴퓨터가 새 프로젝트를 곧 보게 10분마다
const backup = bundled && process.env.RW_SANDBOX !== '1'
  ? { dir: path.join(configDir, 'backup'), remote: null, intervalMs: 10 * 60_000, settings: path.join(configDir, 'config.yaml') }
  : appRepo && personal ? { dir: path.join(configDir, 'backup'), remote: personal, intervalMs: 60 * 60_000, settings: path.join(configDir, 'config.yaml') } : undefined
// 계정 › 커밋 이름에 적은 것이 있으면 앱의 커밋에 그것을 쓴다 (git.ts setAppIdentity, 11/19)
const ownIdentity = process.env.RW_SANDBOX === '1' ? undefined : new Registry(configDir).gitIdentity
if (ownIdentity) setAppIdentity(ownIdentity)
// 내려받은 앱: git 전체 설정에 이름 · 이메일이 없으면 이 컴퓨터의 사용자 이름으로 커밋한다 (git.ts setFallbackIdentity, 계정에서 바꿈)
// git을 쓸 수 없는 컴퓨터(맥의 명령줄 도구 없음)에서는 git을 부르지 않는다: /usr/bin/git이 설치 창을 띄운다 (12/1, git.ts gitUsable). 그때도 이름은 정해 둔다
else if (bundled && process.env.RW_SANDBOX !== '1') {
  const canGit = await gitUsable()
  const global = (key: string) => { if (!canGit) return ''; try { return execFileSync('git', ['config', '--global', key], { windowsHide: true }).toString().trim() } catch { return '' } }
  if (!global('user.name') || !global('user.email')) {
    const user = (() => { try { return os.userInfo().username } catch { return '' } })() || 'workbench'
    setFallbackIdentity({ name: global('user.name') || user, email: global('user.email') || `${user.replace(/[^\w.-]/g, '') || 'workbench'}@localhost` })
  }
}
// 내려받은 앱을 처음 켰으면 라이브러리 · PDF 폴더를 문서 폴더에 만든다 (starter.ts). 저장소에서 돌리는 앱은 건드리지 않는다
if (bundled && process.env.RW_SANDBOX !== '1') {
  try {
    const lib = await prepareStarter(new Registry(configDir), path.join(repoRoot, 'templates/shared-library'))
    if (lib) console.log(`처음 켬: 라이브러리와 PDF 폴더를 만들었습니다 (${path.dirname(lib)})`)
  } catch (e) { console.warn(`처음 켤 때 라이브러리를 만들지 못했습니다: ${(e as Error).message}`) }
}
// 설치 파일로 깐 앱: 창이 켤 때마다 만든 열쇠(appKey.ts). 예제 모드는 쓰지 않는다
const windowKey = process.env.RW_SANDBOX !== '1' && process.env.RW_KEY ? process.env.RW_KEY : undefined
// 저장소에서 돌리는 실사용 서버: 설정 폴더에 둔 열쇠를 쓴다 (명세 58). 요구하는 것은 앱 고치기 대화의 격리를 켰을 때다 (appBox.ts, `pnpm app:box on`). 끄면 나눠 주기만 한다
const keepKey = !windowKey && process.env.RW_SANDBOX !== '1' && process.env.RW_STATIC === '1'
const boxed = keepKey && appBoxAsked(configDir)
if (boxed && freshKeyForBox(configDir)) console.log('앱 고치기 대화의 격리를 켰습니다: 앱 열쇠를 새로 만들어, 열려 있던 브라우저 · 폰은 앱을 다시 이어야 합니다 (pnpm app:open)')
const serverKey = windowKey ?? (keepKey ? ensureServerKey(configDir) : undefined)
const keyMode = keepKey ? { required: boxed || process.env.RW_KEY_REQUIRED === '1', keep: true } : undefined
setAppBox(boxed)
useGitBox(boxed ? configDir : undefined)
// 열쇠는 이 서버만 쥔다 (11/27 보안 검토): 이 서버가 띄우는 git · 에이전트 · 터미널이 물려받지 않게 환경에서 뺀다. 앱 안 에이전트의 MCP는 열쇠를 따로 받고,
// 바깥 MCP 입구(pnpm mcp)는 포트도 없으면 server.json(이 사용자만 읽음)에서 포트와 열쇠를 함께 찾는다 (appKey.ts serverTarget)
if (process.env.RW_KEY) { delete process.env.RW_KEY; delete process.env.RW_PORT }
// 물려받은 Anthropic 열쇠 (11/30 「API 키로 에이전트 돌리기」 0단계): 이 서버를 ANTHROPIC_API_KEY · ANTHROPIC_AUTH_TOKEN 이 있는 셸에서 켜면 모든 에이전트가
// 고른 계정 대신 그 열쇠로 청구되고, 에이전트의 명령도 그 값을 본다. 계정은 설정 › 에이전트 › 계정에서 고르므로 환경에서 뺀다
for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) {
  if (process.env[name] !== undefined) { delete process.env[name]; console.log(`환경의 ${name}는 쓰지 않습니다: 에이전트 계정은 설정 › 에이전트 › 계정에서 고릅니다`) }
}
// 앱 고치기는 앱 저장소에 올릴 권한이 있는 관리자 앱에서만 (appPush.ts, 12/12). 바깥 앱이면 묻지 않는다
const outside = process.env.RW_SANDBOX !== '1' && !personal && !process.env.RW_FEEDBACK_DIR
steps.done('피드백 · 계정 준비')
// 지난번에 올릴 수 있었으면 기다리지 않고, 연 뒤에 다시 묻는다 (명세 141)
const push = appRepo && !outside ? await appPushAtStart(repoRoot, configDir) : { push: null }
steps.done('올릴 권한 확인')
// 앱 저장소의 커밋에 사용자의 이메일이 남지 않게 (appEmail.ts, 12/28). 앱을 만들기 전에 막고, 계정은 뒤에서 찾는다 (켜지는 것을 기다리게 하지 않는다)
if (appRepo && !outside) loop({ first: 0, every: 10 * 60_000, run: keepEmailPrivate(repoRoot, configDir, realIO) })
const app = buildApp({ configDir, google, ...(process.env.RW_EXIT_WITH_PARENT === '1' && { agentKeeper: { quits: true } }), ...(calendars && { calendars }), ...(process.env.RW_SANDBOX === '1' && { agentRunner: sampleAgentRunner, agentApp: sampleAppWork(path.join(configDir, 'agent-worktrees'), path.join(feedbackDir, 'pictures')) }), watch: true, sandbox: process.env.RW_SANDBOX === '1', ...(process.env.RW_SANDBOX === '1' && running && { aboutRepo: { root: repoRoot, running } }), feedbackDir, feedbackPublish: process.env.RW_SANDBOX !== '1' && (!!personal || !!process.env.RW_FEEDBACK_DIR), feedbackAutoPublishMs: 30_000, outside, appPush: push.push, ...(push.again && { appPushAgain: push.again }), feedbackSync: personal && !process.env.RW_FEEDBACK_DIR ? () => pullPersonal(personalDir) : undefined, feedbackSyncOnOpen: pullLater, personalDir: personal ? personalDir : undefined, appRepo, appAutoUpdate: { everyMs: 10 * 60_000, idleMs: 5 * 60_000, busyGapMs: BUSY_RESTART_GAP_MS }, researchAutoPullMs: process.env.RW_SANDBOX === '1' ? undefined : 10 * 60_000, peoplePapersMs: process.env.RW_SANDBOX === '1' ? undefined : 6 * 60 * 60_000, recordsAutoPublishMs: process.env.RW_SANDBOX === '1' ? undefined : 30_000, appVersion: (running ?? bundled?.commit)?.slice(0, 7), ...(bundled && { bundled: { commit: bundled.commit ?? '', builtAt: bundled.builtAt ?? '', ...(bundled.version && { version: bundled.version }) } }), backup, port, ...(serverKey && { key: serverKey }), ...(keyMode && { keyMode }) })
// 예제 달력은 앱을 만든 뒤에 넣는다: 달력 이름(X-WR-CALNAME)이 설정의 화면 언어를 따르게
if (calendars && !builtInGoogle && !calendars.count) await calendars.add(SAMPLE_FEED_URL)

// RW_STATIC=1 (실사용 서비스): 빌드한 화면을 이 서버가 함께 내보낸다
if (process.env.RW_STATIC === '1') {
  const dist = path.join(repoRoot, 'apps/web/dist')
  // 자동 업데이트가 이 커밋으로 미리 빌드해 둔 화면이 있으면 바꿔 단다 (appupdate.ts)
  try {
    if (running && await promoteNextBuild(repoRoot, running)) console.log('미리 빌드한 화면으로 바꿨습니다 (apps/web/dist-next → dist)')
  } catch (e) { console.error(`미리 빌드한 화면을 바꿔 달지 못했습니다: ${(e as Error).message}`) }
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error(`화면이 빌드되지 않았습니다: ${dist} — pnpm build 먼저`)
  serveStatic(app, dist)
}

// 이 컴퓨터 안에서만 접속을 받는다.
await app.listen({ host: '127.0.0.1', port })
appActivity()?.started()
const quit = (why: string): void => {
  console.log(why)
  // 닫히지 않는 요청이 있어도 끝낸다. launchd는 종료 신호 5초쯤 뒤에 강제로 끄므로 그보다 먼저
  setTimeout(() => process.exit(0), 4000).unref()
  void app.close().finally(() => stopOwned(1500)).finally(() => process.exit(0))
}
// 서비스 재시작 · 터미널의 Ctrl-C: 대화와 파일 쓰기를 정리하고 끝낸다 (parentLink.ts)
exitOnSignal(process, () => quit('종료 신호를 받아 서버를 끝냅니다'))
// 내려받는 앱이 켠 서버: 앱이 어떻게 끝나든(종료 신호 · 강제 종료 포함) 앱이 쥔 표준 입력이 닫히면 함께 끝난다 (parentLink.ts)
if (process.env.RW_EXIT_WITH_PARENT === '1') {
  exitWithParent(process.stdin, () => quit('앱이 끝나 서버도 끝냅니다'))
}
steps.done('앱 만들고 열기')
console.log(steps.line())
// 앱 밖에서 등록한 에이전트의 MCP 입구가 이번 포트와 열쇠를 찾게 한다 (mcp.ts serverTarget)
// 저장소에서 다른 포트로 잠깐 켠 둘째 서버는 적지 않는다: 끄고 나면 MCP 입구가 죽은 포트를 부른다
if (serverKey && (!keepKey || port === 5174)) {
  try { writeServerInfo(configDir, { url: `http://127.0.0.1:${port}`, key: serverKey, pid: process.pid }) } catch (e) { console.warn(`server.json을 쓰지 못했습니다: ${(e as Error).message}`) }
}
console.log(`research-workspace server: http://127.0.0.1:${port}  config=${configDir}`)
