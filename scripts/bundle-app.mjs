// 내려받는 앱(서버를 품은 데스크톱 앱)에 넣을 것을 한 폴더로 모은다. scripts/make-desktop.sh --standalone이 부른다.
//   node scripts/bundle-app.mjs [--arch arm64|x64] [--platform darwin|win32] [--node <node 실행 파일>]
// 윈도우용(--platform win32, 윈도우에서 돌리면 기본)은 GitHub Actions 윈도우 기계가 만든다(.github/workflows/desktop.yml).
// 만드는 것 (desktop/standalone/, git에 넣지 않는다):
//   app/apps/server/dist/server.mjs   서버 한 파일 (esbuild, 의존성 포함)
//   app/scripts/mcp.mjs               에이전트용 MCP 입구 한 파일
//   app/apps/web/dist                 화면 (pnpm --filter @rw/web build)
//   app/templates · app/docs/*.md     서버가 읽는 서식과 에이전트에게 알려 주는 형식 문서
//   app/docs/about/                   앱 소개 절(.md, 12/12 명세 26 PR 4에서 apps/web/src/about/에서 옮김): 서버가 받는 지침을 조립하고 MCP about이 읽는다 (12/4 D1)
//   app/apps/web/src/about/           원칙 쪽 절(principles/*.md)과 차례 파일(.tsx · aboutContent.tsx)
//   app/google-public.json            환경 변수 RW_GOOGLE_CLIENT_ID · RW_GOOGLE_CLIENT_SECRET(릴리스는 CI 비밀값)이 있을 때만: 공용 구글 클라이언트
//                                     (데스크톱 앱 유형, 11/30 사용자 결정). 서버의 publicGoogleClient(google.ts)가 읽는다. 값은 출력하지 않는다
//   node/bin/node                     Node 22 (nodejs.org에서 받아 SHA-256을 맞춘다. --node면 그 파일). 윈도우는 node/node.exe
//   git/                              git이 없는 컴퓨터에서도 프로젝트를 만들고 올리게 한다. 윈도우: MinGit(앱에 넣으라고 Git for Windows가 내는 작은 git).
//                                     맥: git 소스(GIT_SOURCE)를 이 맥에서 만든 것(옮겨도 도는 RUNTIME_PREFIX, 시스템 라이브러리만 씀).
//                                     맥에 개발자 도구의 git이 없을 때만 앱이 쓴다(desktop/src-tauri/src/main.rs)
//   app/vendor/codex-acp/             Codex 연결부(@agentclientprotocol/codex-acp, Apache-2.0, 의존성까지 묶인 한 파일 2MB). 앱 대화의 Codex를
//                                     앱에 든 node로 띄우고, 앱이 받은 codex 실행 파일(codexCli.ts)을 CODEX_PATH로 넘긴다 (agentKinds.ts)
//   app/node_modules/@lydell/node-pty*  터미널(오른쪽 사이드바 › 터미널)의 셸 부품. 네이티브라 묶지 않고, 플랫폼 부품은 npm에서 받아 lock의 SHA-512를 맞춘다
// 서버는 자기 파일 위치에서 세 단계 위를 앱 폴더로 본다(server.ts의 repoRoot). 그래서 저장소와 같은 모양으로 둔다.
// Claude Code 실행 파일(플랫폼마다 200MB 남짓)은 넣지 않는다: 에이전트는 이 컴퓨터에 깐 claude를 쓴다(agentRunner.ts).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const NODE_VERSION = '22.22.0'
// MinGit: 올릴 때는 https://github.com/git-for-windows/git/releases 의 새 MinGit-<번호>-64-bit.zip을 받아 SHA-256을 다시 잰다
export const MINGIT = {
  url: 'https://github.com/git-for-windows/git/releases/download/v2.56.0.windows.4/MinGit-2.56.0.4-64-bit.zip',
  sha256: 'e3bf78351fe777fba47ddee5950082f8a98bb0f02604fdc7ba3ee2cb68ffa877',
}
// 맥 git: git 프로젝트의 공식 저장소에서 이 태그를 받아, 받은 커밋이 아래와 같은지 맞춘 뒤 만든다 (태그는 git 관리자가 서명한다).
// 올릴 때는 git ls-remote https://github.com/git/git.git 'refs/tags/v<번호>^{}'의 커밋을 옮겨 적는다
export const GIT_SOURCE = {
  version: '2.56.1',
  repo: 'https://github.com/git/git.git',
  commit: '03b41523c576f26ad34085378717a0c1b287470f',
}
// 맥 git을 만드는 make 설정: 옮겨도 도는 git, 시스템 라이브러리(libcurl · libiconv · zlib · CommonCrypto)만, 펄 · 파이썬 · Tcl · 번역 · webdav push 없이.
// Homebrew · MacPorts 라이브러리를 집어 오지 않게 막는다(CI 맥에는 깔려 있다). Rust 부분은 끈다(cargo가 칩을 따로 골라 다른 칩용 빌드가 깨진다).
// libcurl은 약하게 잇는다: SDK의 새 curl에만 있는 함수(curl_global_trace, GIT_TRACE_CURL_COMPONENTS를 줄 때만 부른다) 때문에 옛 macOS에서 https 도우미가 안 켜지지 않게
const GIT_MAKE = [
  'prefix=/rw-git', 'RUNTIME_PREFIX=YesPlease', 'NO_HOMEBREW=YesPlease', 'NO_DARWIN_PORTS=YesPlease', 'NO_FINK=YesPlease',
  'NO_RUST=YesPlease', 'NO_GETTEXT=YesPlease', 'NO_PERL=YesPlease', 'NO_PYTHON=YesPlease', 'NO_TCLTK=YesPlease', 'NO_EXPAT=YesPlease',
  'CURL_CONFIG=/usr/bin/curl-config', 'CURL_LDFLAGS=-weak-lcurl', 'SKIP_DASHED_BUILT_INS=YesPlease', 'NO_INSTALL_HARDLINKS=YesPlease',
]
// 앱이 쓰지 않는 서버용 프로그램 (git 서버 · 메일 보내기 · scalar): 크기만 차지한다
const GIT_DROP = ['bin/git-shell', 'bin/scalar', 'libexec/git-core/git-shell', 'libexec/git-core/scalar', 'libexec/git-core/git-daemon',
  'libexec/git-core/git-http-backend', 'libexec/git-core/git-imap-send', 'share/bash-completion']
// 앱과 같은 최소 macOS (desktop/src-tauri/tauri.conf.json의 minimumSystemVersion)
const MAC_MIN = '12.0'
// Codex 연결부: 판과 SHA-512는 서버가 저장소에서 돌 때 받는 것과 같은 apps/server/src/codexAcp.json 하나 (codexAcp.ts).
// 올릴 때는 https://registry.npmjs.org/@agentclientprotocol/codex-acp/<번호> 의 dist.integrity를 그 파일에 옮겨 적는다
export const CODEX_ACP = JSON.parse(fs.readFileSync(new URL('../apps/server/src/codexAcp.json', import.meta.url), 'utf8'))
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'desktop/standalone')

const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const arch = opt('--arch') ?? process.arch
const platform = opt('--platform') ?? (process.platform === 'win32' ? 'win32' : 'darwin')
const localNode = opt('--node')
if (!['arm64', 'x64'].includes(arch)) { console.error(`모르는 --arch: ${arch} (arm64 또는 x64)`); process.exit(1) }
if (!['darwin', 'win32'].includes(platform)) { console.error(`모르는 --platform: ${platform} (darwin 또는 win32)`); process.exit(1) }
const win = platform === 'win32'
if (!win && process.platform !== 'darwin') { console.error('맥 묶음은 맥에서 만듭니다 (묶을 git을 이 맥에서 만든다)'); process.exit(1) }

const step = (s) => console.log(`· ${s}`)
fs.rmSync(out, { recursive: true, force: true })
const app = path.join(out, 'app')

// 1. 서버와 MCP 입구: TypeScript를 그대로 묶는다 (tsx 없이 node로 돈다)
const esbuild = await import(pathToFileURL(pathToEsbuild()).href)
const common = {
  bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
  // 묶은 파일 안의 CommonJS 의존성이 require를 쓴다
  banner: { js: "import { createRequire as __rwRequire } from 'node:module'; const require = __rwRequire(import.meta.url);" },
  // 네이티브 부품(.node)은 묶지 못한다: 아래 3-2에서 app/node_modules에 둔다
  external: ['@lydell/node-pty'],
}
step('서버 묶기')
await esbuild.build({ ...common, entryPoints: [path.join(root, 'apps/server/src/server.ts')], outfile: path.join(app, 'apps/server/dist/server.mjs') })
step('MCP 입구 묶기')
await esbuild.build({
  ...common,
  stdin: { contents: "import { startStdio } from './apps/server/src/mcp.ts'\nawait startStdio()\n", resolveDir: root, sourcefile: 'mcp-entry.ts', loader: 'ts' },
  outfile: path.join(app, 'scripts/mcp.mjs'),
})

// 2. 화면
step('화면 빌드')
// 윈도우의 pnpm은 pnpm.cmd라 셸을 거쳐야 부를 수 있다
execFileSync('pnpm', ['--filter', '@rw/web', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
fs.cpSync(path.join(root, 'apps/web/dist'), path.join(app, 'apps/web/dist'), { recursive: true })

// 3. 서식과 형식 문서
step('서식 · 문서')
fs.cpSync(path.join(root, 'templates'), path.join(app, 'templates'), { recursive: true })
fs.mkdirSync(path.join(app, 'docs'), { recursive: true })
// 이름 사전 docs/names.yaml (STATUS 할 일 16): 소개 › 참조 › 이름 사전과 MCP about이 앱 폴더(appFile)에서 읽는다
for (const f of fs.readdirSync(path.join(root, 'docs'))) if (f.endsWith('.md') || f === 'names.yaml') fs.copyFileSync(path.join(root, 'docs', f), path.join(app, 'docs', f))
// 앱 소개 절과 그 차례 파일 (12/4 D1), 지침 정본 AGENTS.md · .agents/ (12/7): 서버가 대화마다 받는 지침을 엮고(agentGuide.ts) MCP about이 절을 읽는다.
// 저장소와 같은 자리에 둔다(appFile). .agents/는 링크를 따라가지 않고 파일만 복사한다
{
  fs.copyFileSync(path.join(root, 'AGENTS.md'), path.join(app, 'AGENTS.md'))
  fs.cpSync(path.join(root, '.agents'), path.join(app, '.agents'), { recursive: true, filter: (f) => !fs.lstatSync(f).isSymbolicLink() })
  // 앱 안 대화가 받는 지침의 고정 사본 (12/9, core guide.ts APP_GUIDE_DIR)
  fs.cpSync(path.join(root, 'app-guide'), path.join(app, 'app-guide'), { recursive: true, filter: (f) => !fs.lstatSync(f).isSymbolicLink() })
  // 절 파일: docs/about/<쪽>/<절>.md, 원칙 쪽만 apps/web/src/about/principles/ (core ABOUT_MD_DIRS)
  for (const d of fs.readdirSync(path.join(root, 'docs/about'), { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    fs.mkdirSync(path.join(app, 'docs/about', d.name), { recursive: true })
    for (const f of fs.readdirSync(path.join(root, 'docs/about', d.name))) if (f.endsWith('.md')) fs.copyFileSync(path.join(root, 'docs/about', d.name, f), path.join(app, 'docs/about', d.name, f))
  }
  const about = 'apps/web/src/about'
  fs.mkdirSync(path.join(app, about), { recursive: true })
  fs.copyFileSync(path.join(root, 'apps/web/src/aboutContent.tsx'), path.join(app, 'apps/web/src/aboutContent.tsx'))
  for (const d of fs.readdirSync(path.join(root, about), { withFileTypes: true })) {
    if (d.isFile() && d.name.endsWith('.tsx')) fs.copyFileSync(path.join(root, about, d.name), path.join(app, about, d.name))
    if (!d.isDirectory() || d.name === 'prs') continue
    fs.mkdirSync(path.join(app, about, d.name), { recursive: true })
    for (const f of fs.readdirSync(path.join(root, about, d.name))) if (f.endsWith('.md')) fs.copyFileSync(path.join(root, about, d.name, f), path.join(app, about, d.name, f))
  }
}
// 어느 커밋으로 만들었는지 (설정 › 업데이트에 보인다: 서버가 git 대신 이 파일을 읽는다)
let commit = ''
try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD']).toString().trim() } catch { /* 저장소가 아닌 곳에서 묶음 */ }
// 판 번호: 태그(v0.2.2)로 만들면 그 번호. 설치한 앱이 GitHub 릴리스와 비교해 새 버전을 알린다 (releaseCheck.ts)
const ref = process.env.GITHUB_REF ?? ''
const version = opt('--version') ?? (ref.startsWith('refs/tags/v') ? ref.slice('refs/tags/v'.length) : undefined)
fs.writeFileSync(path.join(app, 'build.json'), JSON.stringify({ commit, builtAt: new Date().toISOString(), ...(version && { version }) }, null, 2) + '\n')
// 공용 구글 클라이언트: 둘 다 비어 있으면(fork PR · 비밀값을 아직 넣지 않은 저장소) 넣지 않고 앱은 예전처럼 사용자가 만든 클라이언트를 쓴다.
// 하나만 있거나 모양이 틀리면 멈춘다: 비밀값을 잘못 넣은 릴리스가 조용히 단추 없는 앱으로 나가지 않게. 값은 어디에도 출력하지 않는다
{
  const clientId = (process.env.RW_GOOGLE_CLIENT_ID ?? '').trim()
  const clientSecret = (process.env.RW_GOOGLE_CLIENT_SECRET ?? '').trim()
  if (clientId || clientSecret) {
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('RW_GOOGLE_CLIENT_ID가 비었거나 구글 클라이언트 ID 모양(….apps.googleusercontent.com)이 아닙니다')
    if (clientSecret.length < 8) throw new Error('RW_GOOGLE_CLIENT_SECRET이 비었거나 너무 짧습니다')
    fs.writeFileSync(path.join(app, 'google-public.json'), JSON.stringify({ clientId, clientSecret }) + '\n')
    step('공용 구글 클라이언트 넣음')
  } else step('공용 구글 클라이언트 없음 (RW_GOOGLE_CLIENT_ID 없음): 사용자가 만든 클라이언트로 연결')
}

/**
 * 받기: GitHub 릴리스 · npm · nodejs.org가 5xx를 줄 때가 있어(11/8 GitHub 릴리스 504가 한 시간 넘게, 11/9에도 몇 분씩 이어짐)
 * 여덟 번까지 5초 · 15초 · 30초 · 1분 · 2분 · 3분 · 5분 쉬고 다시 받는다(모두 약 12분). 4xx는 주소가 틀린 것이라 바로 멈춘다
 */
const WAITS = [5, 15, 30, 60, 120, 180, 300]
async function download(url, what) {
  for (let i = 0; ; i++) {
    /** @type {number | string} */
    let status
    try {
      const res = await fetch(url)
      if (res.ok) return Buffer.from(await res.arrayBuffer())
      status = res.status
    } catch (e) {
      status = String(e?.cause?.code ?? e?.message ?? e)
    }
    const retry = typeof status !== 'number' || status >= 500 || status === 429
    const wait = WAITS[i]
    if (!retry || wait === undefined) throw new Error(`${what}을(를) 받지 못했습니다 (${status})`)
    console.log(`  ${what}: ${status}, ${wait}초 뒤 다시`)
    await new Promise((r) => setTimeout(r, wait * 1000))
  }
}

// 3-1. Codex 연결부 (npm 저장소의 묶음 파일, SHA-512를 맞춘다)
{
  step(`Codex 연결부 ${CODEX_ACP.version} 받기`)
  const buf = await download(CODEX_ACP.url, 'Codex 연결부')
  const got = `sha512-${createHash('sha512').update(buf).digest('base64')}`
  if (got !== CODEX_ACP.integrity) throw new Error(`Codex 연결부의 SHA-512가 다릅니다: ${got} ≠ ${CODEX_ACP.integrity}`)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-codex-acp-'))
  fs.writeFileSync(path.join(tmp, 'a.tgz'), buf)
  execFileSync(windowsTar(), ['-xzf', 'a.tgz'], { cwd: tmp })
  const dest = path.join(app, 'vendor/codex-acp')
  fs.mkdirSync(dest, { recursive: true })
  // package.json도 둔다: index.js가 ES 모듈("type": "module")이고 버전이 거기 있다
  fs.copyFileSync(path.join(tmp, 'package/dist/index.js'), path.join(dest, 'index.js'))
  for (const f of ['LICENSE', 'package.json']) fs.copyFileSync(path.join(tmp, 'package', f), path.join(dest, f))
  fs.rmSync(tmp, { recursive: true, force: true })
}

// 3-2. 터미널 부품 (@lydell/node-pty): 이 판의 index.js가 플랫폼 부품(@lydell/node-pty-<플랫폼>-<arch>)을 require한다.
// 플랫폼 부품은 만드는 기계와 칩이 다를 수 있어(--arch) npm에서 받고, pnpm-lock.yaml의 SHA-512를 맞춘다
{
  // Windows에서는 git이 CRLF로 꺼낼 수 있다
  const lock = fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8').replace(/\r\n/g, '\n')
  const version = lock.match(/^  '@lydell\/node-pty@([^']+)':$/m)?.[1]
  if (!version) throw new Error('pnpm-lock.yaml에 @lydell/node-pty가 없습니다')
  const name = `node-pty-${platform}-${arch}`
  const integrity = lock.match(new RegExp(`^  '@lydell/${name}@${version.replace(/\./g, '\\.')}':\n    resolution: \\{integrity: (sha512-[^}]+)\\}`, 'm'))?.[1]
  if (!integrity) throw new Error(`pnpm-lock.yaml에 @lydell/${name}@${version}의 SHA-512가 없습니다`)
  step(`터미널 부품 ${version} 받기 (${name})`)
  const dest = path.join(app, 'node_modules/@lydell')
  fs.mkdirSync(dest, { recursive: true })
  fs.cpSync(fs.realpathSync(path.join(root, 'apps/server/node_modules/@lydell/node-pty')), path.join(dest, 'node-pty'), { recursive: true, dereference: true })
  const buf = await download(`https://registry.npmjs.org/@lydell/${name}/-/${name}-${version}.tgz`, '터미널 부품')
  const got = `sha512-${createHash('sha512').update(buf).digest('base64')}`
  if (got !== integrity) throw new Error(`터미널 부품의 SHA-512가 다릅니다: ${got} ≠ ${integrity}`)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-node-pty-'))
  fs.writeFileSync(path.join(tmp, 'a.tgz'), buf)
  execFileSync(windowsTar(), ['-xzf', 'a.tgz'], { cwd: tmp })
  fs.cpSync(path.join(tmp, 'package'), path.join(dest, name), { recursive: true })
  fs.rmSync(tmp, { recursive: true, force: true })
}

// 4. Node (tauri의 묶은 서버 자리와 같게: desktop/src-tauri/src/main.rs의 bundled_paths)
const nodeBin = path.join(out, win ? 'node/node.exe' : 'node/bin/node')
fs.mkdirSync(path.dirname(nodeBin), { recursive: true })
if (localNode) {
  step(`Node: ${localNode}`)
  fs.copyFileSync(localNode, nodeBin)
} else {
  const name = `node-v${NODE_VERSION}-${win ? 'win' : 'darwin'}-${arch}`
  const file = `${name}.${win ? 'zip' : 'tar.gz'}`
  step(`Node ${NODE_VERSION} 받기 (${file})`)
  const base = `https://nodejs.org/dist/v${NODE_VERSION}`
  const sums = (await download(`${base}/SHASUMS256.txt`, 'Node 체크섬')).toString('utf8')
  const want = sums.split('\n').find((l) => l.endsWith(`  ${file}`))?.split(/\s+/)[0]
  if (!want) throw new Error(`SHASUMS256.txt에 ${file}이 없습니다`)
  const buf = await download(`${base}/${file}`, 'Node')
  const got = createHash('sha256').update(buf).digest('hex')
  if (got !== want) throw new Error(`Node 파일의 SHA-256이 다릅니다: ${got} ≠ ${want}`)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-node-'))
  fs.writeFileSync(path.join(tmp, file), buf)
  const inside = win ? `${name}/node.exe` : `${name}/bin/node`
  execFileSync(windowsTar(), ['-xf', file, inside], { cwd: tmp })
  fs.copyFileSync(path.join(tmp, inside), nodeBin)
  fs.rmSync(tmp, { recursive: true, force: true })
}
if (!win) fs.chmodSync(nodeBin, 0o755)

// 5. 윈도우: git (MinGit). 앱이 PATH 맨 뒤에 둬서 이미 깐 git이 있으면 그것을 쓴다(desktop/src-tauri/src/main.rs)
if (win) {
  if (arch !== 'x64') throw new Error('윈도우 묶음은 x64만 만듭니다 (MinGit 64-bit)')
  step('MinGit 받기')
  const buf = await download(MINGIT.url, 'MinGit')
  const got = createHash('sha256').update(buf).digest('hex')
  if (got !== MINGIT.sha256) throw new Error(`MinGit 파일의 SHA-256이 다릅니다: ${got} ≠ ${MINGIT.sha256}`)
  const gitDir = path.join(out, 'git')
  fs.mkdirSync(gitDir, { recursive: true })
  fs.writeFileSync(path.join(out, 'mingit.zip'), buf)
  execFileSync(windowsTar(), ['-xf', path.join(out, 'mingit.zip')], { cwd: gitDir })
  fs.rmSync(path.join(out, 'mingit.zip'))
  if (!fs.existsSync(path.join(gitDir, 'cmd/git.exe'))) throw new Error('MinGit에 cmd/git.exe가 없습니다')
}

// 5-2. 맥: git. 한 번 만든 것은 desktop/.git-build/<판>-<칩>-<설정 해시>/에 두고 다시 쓴다(git에 넣지 않는다). SOURCE.txt가 다 만든 표시다
if (!win) {
  const flags = createHash('sha256').update(JSON.stringify([GIT_SOURCE, GIT_MAKE, GIT_DROP, MAC_MIN])).digest('hex').slice(0, 8)
  const cache = path.join(root, 'desktop/.git-build', `${GIT_SOURCE.version}-${arch}-${flags}`)
  if (!fs.existsSync(path.join(cache, 'SOURCE.txt'))) buildMacGit(cache)
  else step(`git ${GIT_SOURCE.version} (만들어 둔 것)`)
  const gitDir = path.join(out, 'git')
  fs.cpSync(cache, gitDir, { recursive: true, verbatimSymlinks: true })
  checkMacGit(gitDir)
}

/** 폴더 크기(MB). du가 없는 윈도우에서도 되게 직접 센다 */
const size = (p) => fs.readdirSync(p, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).reduce((n, e) => n + fs.statSync(path.join(e.parentPath, e.name)).size, 0) / 2 ** 20
const gitSize = ` · git ${size(path.join(out, 'git')).toFixed(1)}MB`
console.log(`만듦: ${path.relative(root, out)} (앱 ${size(app).toFixed(1)}MB · Node ${size(path.dirname(nodeBin)).toFixed(1)}MB${gitSize})`)

/** 맥 git을 소스에서 만들어 dest에 둔다. cc · make · git은 Xcode 명령줄 도구의 것(이 앱을 만드는 맥에는 있다) */
function buildMacGit(dest) {
  step(`git ${GIT_SOURCE.version} 만들기 (소스에서, 몇 분)`)
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-git-'))
  const src = path.join(work, 'src')
  execFileSync('git', ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', `v${GIT_SOURCE.version}`, GIT_SOURCE.repo, src], { stdio: 'inherit' })
  const head = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  if (head !== GIT_SOURCE.commit) throw new Error(`git v${GIT_SOURCE.version}의 커밋이 다릅니다: ${head} ≠ ${GIT_SOURCE.commit}`)
  const cpu = arch === 'arm64' ? 'arm64' : 'x86_64'
  const target = `-arch ${cpu} -mmacosx-version-min=${MAC_MIN}`
  const stage = path.join(work, 'stage')
  execFileSync('make', [`-j${os.availableParallelism()}`, ...GIT_MAKE, `CFLAGS=-O2 ${target}`, `LDFLAGS=${target}`, `DESTDIR=${stage}`, 'install'],
    { cwd: src, stdio: ['ignore', 'ignore', 'inherit'] })
  const built = path.join(stage, 'rw-git')
  for (const f of GIT_DROP) fs.rmSync(path.join(built, f), { recursive: true, force: true })
  // 크기를 줄이고(디버그 기호), 줄이면 깨지는 서명은 임시 서명(-)으로 다시 한다. Developer ID 서명은 CI의 서명 단계가 덮어 한다
  for (const f of machO(built)) {
    execFileSync('strip', ['-x', f])
    execFileSync('codesign', ['--force', '--sign', '-', f], { stdio: 'ignore' })
  }
  // git은 GPLv2(xdiff는 LGPL-2.1): 사용 허가와, 이 파일을 만든 소스 · 설정을 함께 둔다. SOURCE.txt를 맨 끝에 써서 다 만든 표시로 쓴다
  fs.copyFileSync(path.join(src, 'COPYING'), path.join(built, 'COPYING'))
  fs.copyFileSync(path.join(src, 'LGPL-2.1'), path.join(built, 'LGPL-2.1'))
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.cpSync(built, dest, { recursive: true, verbatimSymlinks: true })
  fs.writeFileSync(path.join(dest, 'SOURCE.txt'), [
    `git ${GIT_SOURCE.version}, built from ${GIT_SOURCE.repo} tag v${GIT_SOURCE.version} (commit ${GIT_SOURCE.commit}).`,
    `make ${GIT_MAKE.join(' ')} CFLAGS="-O2 ${target}" LDFLAGS="${target}" install`,
    `Then removed ${GIT_DROP.join(', ')}; strip -x and an ad-hoc signature on each executable. Licenses: COPYING (GPLv2), LGPL-2.1 (xdiff).`, '',
  ].join('\n'))
  fs.rmSync(work, { recursive: true, force: true })
}

/** 묶을 맥 git이 쓸 만한지: 칩이 맞고, 시스템 밖의 라이브러리에 잇지 않고, 옮긴 자리에서 제 도우미(git-core)를 찾는다 */
function checkMacGit(dir) {
  const git = path.join(dir, 'bin/git')
  const files = machO(dir)
  if (!fs.existsSync(git) || !fs.existsSync(path.join(dir, 'libexec/git-core/git-remote-https'))) throw new Error('맥 git에 bin/git이나 git-remote-https가 없습니다')
  const cpu = arch === 'arm64' ? 'arm64' : 'x86_64'
  for (const f of files) {
    if (!execFileSync('file', ['-b', f], { encoding: 'utf8' }).includes(cpu)) throw new Error(`맥 git의 ${path.relative(dir, f)}가 ${cpu}용이 아닙니다`)
    const libs = execFileSync('otool', ['-L', f], { encoding: 'utf8' }).split('\n').slice(1).map((l) => l.trim().split(' (')[0] ?? '').filter(Boolean)
    const outside = libs.filter((l) => !l.startsWith('/usr/lib/') && !l.startsWith('/System/Library/'))
    if (outside.length) throw new Error(`맥 git의 ${path.relative(dir, f)}가 시스템 밖 라이브러리에 잇습니다: ${outside.join(', ')}`)
  }
  if (arch === process.arch) {
    // 빈 환경에서도 자기 자리의 git-core를 쓰는지 (RUNTIME_PREFIX)
    const env = { PATH: '/usr/bin:/bin', HOME: os.tmpdir() }
    const exec = execFileSync(git, ['--exec-path'], { encoding: 'utf8', env }).trim()
    if (fs.realpathSync(exec) !== fs.realpathSync(path.join(dir, 'libexec/git-core'))) throw new Error(`맥 git이 묶음 밖의 git-core를 봅니다: ${exec}`)
    const version = execFileSync(git, ['version'], { encoding: 'utf8', env }).trim()
    if (!version.includes(GIT_SOURCE.version)) throw new Error(`맥 git의 판이 다릅니다: ${version}`)
    step(`${version} (${files.length}개 실행 파일)`)
  } else step(`맥 git: 이 맥(${process.arch})과 칩이 달라 켜 보기는 건너뜀`)
}

/** 폴더 안의 Mach-O 파일 (실행 파일 · 라이브러리) */
function machO(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name))
    .filter((f) => { const b = Buffer.alloc(4); const fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return [0xfeedfacf, 0xcffaedfe, 0xcafebabe, 0xbebafeca].includes(b.readUInt32BE(0)) })
}

/** 윈도우의 tar(bsdtar, zip도 푼다). Git의 GNU tar가 PATH 앞에 있을 수 있어 자리를 정해 부른다 */
function windowsTar() {
  return process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
}

/** esbuild는 vite가 이미 쓰는 것을 빌린다 (새 의존성을 더하지 않는다) */
function pathToEsbuild() {
  const vite = fs.realpathSync(path.join(root, 'apps/web/node_modules/vite'))
  const fromVite = path.join(vite, '..', 'esbuild')
  if (fs.existsSync(fromVite)) return path.join(fromVite, 'lib/main.js')
  throw new Error('esbuild를 찾지 못했습니다. pnpm install을 먼저 하세요')
}
