// 내려받는 앱에 묶은 서버가 그 OS에서 도는지 본다 (윈도우 설치 파일을 만드는 .github/workflows/desktop.yml이 부른다).
//   node scripts/ci/desktop-smoke.mjs [--standalone <폴더>] [--shots <폴더>] [--chrome <크롬 실행 파일>] [--print]
// "계정 없는 사람"으로 본다: 빈 집 폴더(문서 폴더만 있음), git 이름 없음, GitHub · 구글 · Claude 없음(git은 묶은 것만),
// PATH에 개발 도구(Homebrew · 깐 Node 등) 없음.
// desktop/standalone/(scripts/bundle-app.mjs가 만든 것)의 Node로 서버를 켜고 (--standalone: 설치한 앱 · dmg에서 꺼낸 앱 안의 그 폴더, release-gate.mjs가 넘긴다):
//   1. 첫 화면 · API 안내가 답하는지
//   2. 처음 켠 앱이 문서 폴더에 라이브러리 · PDF 폴더를 만들고, git 이름을 대신 채우는지 (starter.ts, git.ts)
//   3. 「새로 만들기」로 프로젝트를 만들면 폴더 · git 저장소 · workbench/가 생기고 목록에 오르는지
//   4. PDF를 끌어다 놓듯 올리면 논문이 라이브러리에 들어가는지
//   5. 창처럼 열쇠를 넘겨 켠 서버가 열쇠 없는 요청을 받지 않는지 (appKey.ts, 공용 PC에서 남의 앱이 열리지 않게)
//   5-1. 처음 켠 앱이 피드백을 관리자에게 저절로 보내지 않는지 (배포 계약 4)
//   5-2. 처음 켠 앱의 화면 언어가 영어인지 (12/2 사용자 결정 「배포 버전은 영어를 기본으로」)
//   6. (--shots) 크롬으로 첫 화면 · 프로젝트 · 논문 · 설정을 찍고 콘솔 오류가 없는지. --print면 그림을 기록에 base64 JPEG로도 남긴다(CI 기록에서 보려고)
// 하나라도 어긋나면 실패한다. 서버 기록은 끝에 보인다.
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const standalone = path.resolve(opt('--standalone') ?? path.join(root, 'desktop/standalone'))
const win = process.platform === 'win32'
const node = path.join(standalone, win ? 'node/node.exe' : 'node/bin/node')
const entry = path.join(standalone, 'app/apps/server/dist/server.mjs')
const shots = opt('--shots')
const chrome = opt('--chrome')
// 창(main.rs)처럼 5174가 아닌 포트와 새 열쇠로 켠다
// 관문이 한 번 더 켤 때(release-gate.mjs의 격리 표시 사본)는 앞 서버가 아직 쥐고 있을 수 있어 다른 포트를 준다
const PORT = Number(process.env.SMOKE_PORT) || 51874
const KEY = crypto.randomBytes(24).toString('hex')
const base = `http://127.0.0.1:${PORT}`

for (const f of [node, entry]) if (!fs.existsSync(f)) { console.error(`없음: ${f} (scripts/bundle-app.mjs를 먼저 돌리세요)`); process.exit(1) }

const print = args.includes('--print')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-smoke-'))
const home = path.join(tmp, 'home')
fs.mkdirSync(path.join(home, 'Documents'), { recursive: true })
const starter = path.join(home, 'Documents', 'EmergenceWorkbench')
let log = ''
// 윈도우: git이 없는 컴퓨터처럼 PATH에 시스템 폴더와 묶은 git(MinGit)만 둔다 (앱이 PATH 맨 뒤에 묶은 git을 두는 것과 같은 결과)
const sys = process.env.SystemRoot ?? 'C:\\Windows'
/** @type {NodeJS.ProcessEnv} */
const env = { ...process.env, RW_STATIC: '1', RW_PORT: String(PORT), RW_KEY: KEY, HOME: home, USERPROFILE: home, GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig') }
delete env.RW_CONFIG_DIR
// 공용 구글 클라이언트는 묶음의 파일에서 읽는지 본다 (환경 변수가 있으면 서버가 그것을 먼저 쓴다)
delete env.RW_GOOGLE_CLIENT_ID
delete env.RW_GOOGLE_CLIENT_SECRET
if (win) {
  for (const k of Object.keys(env)) if (k.toLowerCase() === 'path') delete env[k]
  env.Path = [path.join(standalone, 'git/cmd'), path.join(sys, 'System32'), sys, path.join(sys, 'System32/WindowsPowerShell/v1.0')].join(';')
} else {
  // 맥: 처음 산 맥처럼 시스템 폴더만 (Homebrew · 깐 Node · pnpm 없이 묶은 것만으로 돌아야 한다).
  // 개발자 도구가 없는 맥의 앱처럼 묶은 git을 /usr/bin(도구가 없으면 설치 창만 띄우는 git) 앞에 둔다 (main.rs). CI 맥에는 도구가 있어 이렇게 해야 묶은 git을 본다
  env.PATH = [path.join(standalone, 'git/bin'), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':')
}
const server = spawn(node, [entry], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
})
server.stdout.on('data', (d) => { log += d })
server.stderr.on('data', (d) => { log += d })

const fails = []
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails.push(what) }
const headers = { origin: base, 'content-type': 'application/json', 'x-rw-key': KEY }
const get = (url) => fetch(base + url, { headers: { origin: base, 'x-rw-key': KEY } })

try {
  // 서버가 답할 때까지 (처음 켤 때 윈도우 디펜더 검사로 느릴 수 있다)
  let up = false
  for (let i = 0; i < 120 && !up; i++) {
    if (server.exitCode !== null) break
    try { up = (await get('/api')).ok } catch { await new Promise((r) => setTimeout(r, 500)) }
  }
  check(up, '서버가 켜져 /api에 답함')
  if (!up) throw new Error('서버가 답하지 않습니다')

  const locked = await fetch(base + '/api', { headers: { origin: base } })
  check(locked.status === 401, `열쇠 없는 요청은 받지 않음 (${locked.status})`)
  const opened = await fetch(`${base}/__open?k=${KEY}&to=${encodeURIComponent('/#/settings')}`, { redirect: 'manual' })
  const cookie = String(opened.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  check(opened.status === 303 && cookie === `rw_k_${PORT}=${KEY}`, `창은 /__open으로 열쇠를 건네고 쿠키를 받음 (${opened.status})`)
  check((await fetch(base + '/api', { headers: { origin: base, cookie } })).ok, '그 쿠키로 화면 · API가 열림')

  // 배포 계약 4 (.agents/reference/release-contract.md): 처음 켠 앱은 관리자에게 아무것도 저절로 보내지 않는다.
  // 피드백 중계는 12/12에 지웠다: 피드백 상태에 중계 칸이 다시 생기면 여기서 막고 계약 4의 검사를 새로 정한다
  const fbRes = await get('/api/feedback')
  const fb = fbRes.ok ? await fbRes.json() : null
  check(!!fb && typeof fb.enabled === 'boolean' && !('relay' in fb), `처음 켠 앱에 피드백을 관리자에게 보내는 길이 없음 (${!fb ? `/api/feedback ${fbRes.status}` : 'relay' in fb ? '중계 칸이 있음' : '중계 없음'})`)

  // 새 설치는 시스템 언어를 따른다 (12/12 사용자 결정 「시스템 언어 따르기」, 그 전 12/2부터는 English): 처음 켠 앱(새 설치 표식 firstRun)의 화면 언어는 system, 설정 › 화면 › 언어에서 바꾼다
  const ui = await (await get('/api/settings')).json().catch(() => null)
  check(ui?.ui?.language === 'system', `처음 켠 앱은 시스템 언어를 따름 (language=${ui?.ui?.language})`)

  // 공용 구글 클라이언트 (11/30, 배포 계약 4의 예외): 묶음에 들었으면 서버가 읽어 「구글에 연결」이 켜지고, 화면에는 있다는 것만 간다. 값은 출력하지 않는다
  const pub = (() => { try { return JSON.parse(fs.readFileSync(path.join(standalone, 'app/google-public.json'), 'utf8')) } catch { return null } })()
  const gRes = await get('/api/google')
  const gText = gRes.ok ? await gRes.text() : ''
  const g = gText ? JSON.parse(gText) : null
  const leaked = !!pub && [pub.clientId, pub.clientSecret].some((v) => typeof v === 'string' && v && gText.includes(v))
  check(!!g && g.builtIn === !!pub && g.configured === !!pub && !leaked, `공용 구글 클라이언트 ${pub ? '있음: 서버가 읽고, 화면에는 값을 보내지 않음' : '없음: 사용자가 만든 클라이언트로 연결'} (${!g ? `/api/google ${gRes.status}` : `builtIn=${g.builtIn}, configured=${g.configured}${leaked ? ', 값이 응답에 보임' : ''}`})`)

  const term = await (await get('/api/terminal')).json()
  check(term.available === true, `터미널 부품(node-pty)을 읽음 (${term.reason ?? 'ok'})`)

  const home = await get('/')
  check(home.ok && (await home.text()).includes('<div id="root"'), '첫 화면(HTML)이 열림')

  const setup = await (await get('/api/setup')).json()
  check(setup.library?.path && fs.realpathSync.native(setup.library.path) === fs.realpathSync.native(path.join(starter, 'library')), `처음 켜면 라이브러리를 문서 폴더에 만듦 (${setup.library?.path})`)
  check(fs.existsSync(path.join(starter, 'papers')), 'PDF 폴더도 만듦')
  check(!!setup.gitAuto?.name && !setup.git?.name, `git 이름이 없으면 앱이 대신 채움 (${setup.gitAuto?.name} <${setup.gitAuto?.email}>)`)

  if (!win) {
    // 맥에 묶은 git: 묶음 안의 git-core를 쓰고, https 도우미가 시스템 libcurl로 켜지는지 (켜지지 못하면 dyld가 멈추고 신호로 끝난다)
    const git = path.join(standalone, 'git/bin/git')
    const exec = fs.existsSync(git) ? spawnSync(git, ['--exec-path'], { env, encoding: 'utf8' }).stdout?.trim() : ''
    check(!!exec && fs.realpathSync(exec).startsWith(fs.realpathSync(standalone)), `맥 앱에 묶은 git이 제 git-core를 씀 (${exec || 'git 없음'})`)
    const https = path.join(standalone, 'git/libexec/git-core/git-remote-https')
    const r = fs.existsSync(https) ? spawnSync(https, [], { env, encoding: 'utf8' }) : null
    check(!!r && r.signal === null && r.status === 1 && !/dyld|Library not loaded|Symbol not found/.test(r.stderr ?? ''), `묶은 git의 https 도우미가 켜짐 (${r ? `${r.status ?? r.signal} ${(r.stderr ?? '').trim().split('\n')[0]}` : '없음'})`)
  }
  const made = await fetch(base + '/api/researches/new', { method: 'POST', headers, body: JSON.stringify({ parent: setup.cloneDir, title: 'Smoke test' }) })
  const item = made.ok ? await made.json() : undefined
  check(made.ok && typeof item?.id === 'string', `「새로 만들기」가 프로젝트를 만듦 (${made.status}${made.ok ? '' : ' ' + await made.text()})`)
  if (item) {
    const dir = item.path
    check(fs.realpathSync.native(path.dirname(dir)) === fs.realpathSync.native(starter), `새 프로젝트의 기본 자리가 문서 폴더 (${dir})`)
    check(fs.existsSync(path.join(dir, '.git')), `git 저장소로 시작함 (묶은 ${win ? 'MinGit' : 'git'})`)
    check(fs.existsSync(path.join(dir, 'workbench/research.yaml')), 'workbench/research.yaml이 생김')
    const list = await (await get('/api/researches')).json()
    check(Array.isArray(list) ? list.some((r) => r.id === item.id) : JSON.stringify(list).includes(item.id), '프로젝트 목록에 오름')
    for (const url of [`/api/researches/${item.id}`, '/api/agent-overview']) {
      const r = await get(url)
      check(r.status < 500, `${url} → ${r.status}`)
    }
  }

  const pdf = fs.readFileSync(path.join(root, 'fixtures/sandbox-papers/pdf/readerGraph2010.pdf'))
  const sent = await fetch(base + '/api/papers/upload?name=readerGraph2010.pdf&id=1706.03762', { method: 'PUT', headers: { origin: base, 'content-type': 'application/octet-stream', 'x-rw-key': KEY }, body: pdf })
  const paper = sent.ok ? await sent.json() : undefined
  const sentText = sent.ok ? paper?.key : await sent.text()
  // arXiv · Crossref가 막거나(403 · 429) 고장 나서(5xx) 답을 거절한 것만 묶은 서버의 잘못이 아니라 경고로 넘긴다 (12/2 arXiv API 403).
  // 연결 자체가 안 되는 것(fetch failed: DNS · TLS 인증서)과 우리 요청이 잘못된 다른 4xx는 그대로 실패다 (paperAdd.ts · app.ts의 502)
  if (sent.status === 502 && /(arXiv|Crossref)\D*\((403|429|5\d\d)\)/.test(sentText ?? '')) console.log(`::warning::PDF 올리기는 바깥 논문 정보가 답을 거절해 건너뜀 (${sentText})`)
  else check(sent.ok && !!paper?.key, `PDF를 올리면 논문으로 들어감 (${sent.status} ${sentText})`)

  // ChatGPT로 답하기 (11/8): 앱이 이 OS용 Codex를 npm 저장소에서 받아 풀고 실행할 수 있어야 한다 (로그인은 사람이 해야 해서 시험하지 않는다)
  if (process.env.SMOKE_CODEX !== '0') {
    const started = await fetch(base + '/api/settings/codex/install', { method: 'POST', headers: { origin: base, 'x-rw-key': KEY } })
    check(started.ok, `Codex 받기 시작 (${started.status})`)
    let codex = await started.json().catch(() => ({}))
    const until = Date.now() + 10 * 60_000
    while (codex.busy && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 3000))
      codex = await (await get('/api/settings/codex')).json()
    }
    check(codex.installed && !!codex.version && !codex.error, `Codex를 받아 실행함 (${codex.version ?? codex.error ?? JSON.stringify(codex)})`)
  }

  if (shots) await takeShots(item?.id, paper?.key)
} catch (e) {
  fails.push(String(e?.message ?? e))
} finally {
  server.kill()
  if (fails.length) console.log(`\n--- 서버 기록 ---\n${log.slice(-6000)}`)
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 윈도우는 방금 끈 프로세스가 파일을 잠깐 쥐고 있다 */ }
}
if (fails.length) { console.error(`\n실패 ${fails.length}개:\n- ${fails.join('\n- ')}`); process.exit(1) }
console.log('\n묶은 서버가 이 OS에서 돕니다.')

/** 크롬으로 주요 화면을 찍는다. 콘솔 오류 · 페이지 오류가 있으면 실패 */
async function takeShots(rid, key) {
  if (!shots) return
  const { chromium } = await import('playwright-core')
  fs.mkdirSync(shots, { recursive: true })
  const browser = await chromium.launch({ executablePath: chrome, args: ['--lang=ko-KR'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' })
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  // 창처럼 처음 한 번 열쇠를 건네 쿠키를 받는다
  await page.goto(`${base}/__open?k=${KEY}&to=%2F`, { waitUntil: 'networkidle' })
  const screens = [['home', '/'], ...(rid ? [['project', `/#/r/${rid}`]] : []), ['papers', '/#/papers/list'], ...(key ? [['paper', `/#/papers/open/${key}`]] : []), ['settings', '/#/settings'], ['agents', '/#/settings/agents'], ['accounts', '/#/account']]
  for (const [name, url] of screens) {
    await page.goto(base + url, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await page.screenshot({ path: path.join(shots, `${name}.png`) })
    if (print) console.log(`SHOT ${name} ${(await page.screenshot({ type: 'jpeg', quality: 45, scale: 'css' })).toString('base64')}`)
    check(true, `그림: ${name}.png`)
  }
  await browser.close()
  check(errors.length === 0, `화면 콘솔 오류 없음${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)
}
