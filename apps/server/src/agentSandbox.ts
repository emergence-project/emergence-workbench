/**
 * 연구 · 지식 대화의 OS 격리 (2026-11-27, 설계 .agents/notes/designs/2026-11-27-agent-sandbox.md). 명령 판정(agentPolicy)은 명령 글을 읽어 묻고,
 * 판정이 놓친 명령도 폴더 밖을 쓰거나 비밀을 읽지 못하게 하는 벽은 OS가 한다: 에이전트 라이브러리의 sandbox 옵션 (맥 Seatbelt · 리눅스 bwrap · 윈도우 다른 사용자).
 * - 쓰기: 대화의 작업 폴더(cwd)와 임시 폴더, 그 작업 폴더의 Lean 꾸러미 폴더(agentCache.ts, 12/23)만 (읽기 전용 대화 · 중앙 대화는 작업 폴더와 그 git 폴더도 막는다). git 의 훅 · 설정과 git 이 따라가는 자리 파일(commondir · gitdir · .git 파일),
 *   함께 읽는 폴더(additionalDirectories로 주면 쓰기가 열린다)는 막는다. 작업 폴더가 git worktree면 커밋이 쓰는 본체의 objects · refs · logs 만 연다
 * - 읽기: 앱 설정 폴더(대화 기록 · 계정 · 열쇠), 열쇠 · 로그인 파일, Claude Code 계정 폴더의 로그인 파일과 대화 기록(projects/, 이 대화의 세션 폴더만 다시 엶, 12/2)은 막는다.
 *   나머지는 열려 있다 (TeX · 파이썬 · 글꼴이 읽는 곳). 맥에서 격리가 걸리면 홈 · 다른 디스크 · 임시 폴더도 닫고 환경의 폴더만 연다 (명세 138, envFolders.ts wallFor)
 * - 네트워크: 새 호스트마다 앱에 묻는다(canUseTool 'SandboxNetworkAccess' {host}, 판정이 「웹 보기」와 같이 본다).
 *   이 컴퓨터(루프백 · 「폰에서 보기」 이름)는 묻지 않고 막는다 (12/1, network.deniedDomains · ownComputer): 물음에는 포트가 없고, 한 번 허락하면
 *   라이브러리가 그 대화 내내 그 호스트의 모든 포트(앱 서버 · 터미널 길 포함)를 열어 두기 때문이다
 * - 판정은 명령마다 본다(autoAllowBashIfSandboxed: false: 절대 금지 목록을 거절하려고). 격리가 실제로 걸린 대화의 명령은 거의 묻지 않는다(12/2, boxedBash). 에이전트가 격리를 끄고 돌리는 길은 닫는다
 * 중앙 대화도 넣는다 (12/2 사용자 결정 「절대 안 되는 것은 OS 격리로, 판정은 단순하게」, 설계 7절): 읽기 전용 대화처럼 작업 폴더도 쓰지 못한다.
 * gh 는 격리 안에서 로그인 파일을 읽지 못해 돌지 않으니 서버가 대신 읽어 준다 (MCP github_read, centralGh.ts)
 * 앱 고치기 대화(피드백 처리 · 화면 대화 · 그 하위 대화)는 스위치를 켰을 때 넣는다 (12/22 명세 58, appBox.ts). 다른 점:
 * - 작업 폴더가 떼어 낸 clone일 때만. 전에 만든 worktree 대화는 끝날 때까지 격리 밖의 판정을 쓴다 (앱 저장소의 .git을 함께 써서 벽이 되지 않는다)
 * - 이 컴퓨터의 포트를 연다(시험 · 화면 그림). 도는 앱은 열쇠가 없는 요청을 받지 않는다 (appKey.ts)
 * - clone 안에 다른 .git을 만들지 못한다: 서버와 에이전트 라이브러리가 격리 밖에서 부르는 git이, 하위 저장소에 적힌 프로그램(core.fsmonitor 등)을 돌리지 않게
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import type { SandboxSettings } from '@anthropic-ai/claude-agent-sdk'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { commandKind, curlsLoopback, HOME_SECRETS, neverBypassBoxed, type NeverBypass } from '@rw/core'
import type { PolicyCtx, Verdict } from './agentPolicy.js'
import type { RunInput } from './agentRun.js'
import { appHostNames, boxedDenied, centralBoxed } from './agentLoopback.js'
import { ACP_AGENTS } from './agentKinds.js'
import { sandboxReady } from './agentIsolation.js'
import { KEEP } from './agentCache.js'
import { appBoxOn } from './appBox.js'
import { isClone } from './appClone.js'
import { isInside } from './fsutil.js'
import { lockedGuides } from './guideLocks.js'
import { t } from './i18n.js'
import { git } from './git.js'
import { wallRoots } from './envFolderParts.js'
import type { Wall } from './envFolders.js'

export const SANDBOX_NET_TOOL = 'SandboxNetworkAccess'

/** 앱이 넣는 격리 설정 (SDK 의 SandboxSettings 꼴, 시험에서 칸을 바로 보려고 고정한 것) */
export type SandboxPlan = SandboxSettings & {
  enabled: true
  filesystem: { allowWrite: string[]; denyWrite: string[]; denyRead: string[]; allowRead?: string[] }
  network: { deniedDomains: string[]; allowLocalBinding?: boolean }
}

/**
 * 묻지 않고 막는 이 컴퓨터의 주소 (12/1, 프록시를 거친 연결에 듣는다. 프록시 없이 바로 붙는 연결은 격리가 이미 막는다).
 * 라이브러리는 거절 목록을 허락 목록 · 물음보다 먼저 보고, 주소를 URL 이 읽는 꼴로 고쳐 견준다(0x7f.1 · 2130706433 · 127.1 → 127.0.0.1).
 * 이름이 이 주소로 풀리는 연결(localtest.me · *.localhost 류)도 물음 뒤에 「거절 목록의 주소」로 막는다(허락해도). 넣지 못하는 꼴: *.localhost · 127.0.0.0/8
 * (라이브러리가 받지 않는 무늬). 그런 꼴(127.0.0.2 · 대화를 띄운 뒤 생긴 주소)은 물음으로 오고 판정(agentPolicy judgeNet → ownComputer)이 거절한다.
 * 맥(2.1.291 · 2.1.329)에서 시험했다: .agents/notes/designs/2026-11-27-agent-sandbox.md 6절
 */
export const LOOPBACK_DENIED = ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0', '[::]', '[::ffff:127.0.0.1]']
/** 거절 목록에 넣을 수 있는 이름 꼴 (라이브러리가 받는 것: 점이 든 맨 이름). 「폰에서 보기」의 Tailscale 이름이 이 꼴이다 */
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/

/** 이 컴퓨터의 네트워크 주소 (LAN · Tailscale · 루프백): IPv6 의 %구역은 뗀다 */
const ownAddresses = (): string[] => Object.values(os.networkInterfaces()).flatMap((l) => (l ?? []).map((a) => a.address.replace(/%.*$/, '')))

/** 호스트를 URL 이 읽는 꼴로: 소문자 · 끝 점 · [] 없이, 숫자로 적은 IPv4(16진수 · 8진수 · 10진수 · 줄인 꼴)는 점 넷으로. 읽지 못하면 다듬은 글 그대로 */
function canonHost(raw: string): string {
  // 스킴 · 포트가 붙은 꼴(http://localhost · localhost:5174 · [::1]:5174)도 호스트만 본다
  const bare = raw.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/\/.*$/, '')
  const h = bare.replace(/^\[([^\]]*)\](?::\d+)?$/, '$1').replace(/^([^:]*):\d+$/, '$1').replace(/%.*$/, '').replace(/\.$/, '')
  try { return new URL(`http://${h.includes(':') ? `[${h}]` : h}/`).hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '') } catch { return h }
}
/** IPv4 를 품은 IPv6(::ffff:7f00:1 · ::7f00:1)의 IPv4. 아니면 그대로 */
function unmapped(h: string): string {
  const m = /^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h)
  if (!m) return h
  const a = parseInt(m[1]!, 16), b = parseInt(m[2]!, 16)
  return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`
}

/**
 * 호스트가 이 컴퓨터인가 (12/1): 격리의 네트워크 물음에서 사용자에게 「허락」을 내주지 않을 곳.
 * 루프백(localhost · *.localhost · 127.x · 0.x · ::1 · :: · IPv4 를 품은 IPv6, 다른 진법으로 적은 꼴), 이 컴퓨터의 네트워크 주소(LAN · Tailscale) ·
 * 컴퓨터 이름(.local 있든 없든), 서버가 아는 이름(「폰에서 보기」). 이름이 어디로 풀리는지는 보지 않는다 (그것은 라이브러리가 본다: LOOPBACK_DENIED)
 */
export function ownComputer(raw: string, o: { names?: string[]; addresses?: string[]; hostname?: string } = {}): boolean {
  const h = unmapped(canonHost(raw))
  if (!h) return false
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::' || /^(127|0)\.\d+\.\d+\.\d+$/.test(h)) return true
  const addresses = o.addresses ?? ownAddresses()
  if (addresses.some((a) => unmapped(canonHost(a)) === h)) return true
  const name = (o.hostname ?? os.hostname()).toLowerCase().replace(/\.$/, '')
  const short = name.replace(/\.local$/, '')
  if (name && (h === name || h === short || h === `${short}.local`)) return true
  return (o.names ?? appHostNames()).some((n) => canonHost(n) === h)
}

/** 이 컴퓨터나 내부 네트워크의 이름 · 주소 */
export const LOCAL_HOST = /^(localhost|.+\.localhost|.+\.local|127\.|0\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[?::1?\]?$|\[?::ffff:|\[?f[cd][0-9a-f]{0,2}:|\[?fe[89ab][0-9a-f]?:)|^[^.:]+$/
/** 페이지 주소가 이 컴퓨터나 내부 네트워크의 것이면 그 호스트 (judgeWeb) */
export function nearHost(url: string): string | undefined {
  let host: string
  try { host = new URL(url).hostname.toLowerCase().replace(/\.$/, '') } catch { return undefined }
  return ownComputer(host) || LOCAL_HOST.test(host) ? host : undefined
}
/** 이 컴퓨터(ownComputer)로 나가는 네트워크 물음의 거절 (judgeNet) */
export function ownComputerDenied(host: string): Verdict {
  return {
    kind: 'deny',
    reason: t(`격리 안의 명령은 이 컴퓨터에 접속하지 못합니다 · ${host}`, `Commands in the sandbox cannot connect to this computer · ${host}`),
    message: `Blocked: sandboxed commands cannot connect to this computer (${host}), on any port, and the user cannot allow it. `
      + 'Do not retry with another address, name, port or proxy; use the workbench MCP tools to read app data, or tell the user what you need.',
  }
}

/** 명령이 볼 수 없게 할 환경 변수 (에이전트 프로세스는 서버의 환경을 물려받는다) */
const SECRET_VARS = [...new Set(['RW_KEY', 'GITHUB_TOKEN', 'GH_TOKEN', 'ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'HF_TOKEN', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN',
  // 앱이 아는 다른 에이전트의 로그인 (agentKinds.ts): 손 목록에서 빠지지 않게 거기서 가져온다 (12/2 검토)
  ...Object.values(ACP_AGENTS).flatMap((a) => a.loginEnv)])]
/**
 * 홈에서 읽기를 막을 곳: 판정과 함께 쓰는 목록(core HOME_SECRETS: 열쇠 · 로그인 · 셸 기록 · 브라우저 프로필)과 앱이 아는 다른 에이전트의 로그인 파일.
 * .claude.json: 기본 계정의 Claude Code 설정, MCP 서버의 env 토큰을 품을 수 있다 (12/2 Opus 재검토)
 */
const READ_DENIED = [...new Set([...HOME_SECRETS, ...Object.values(ACP_AGENTS).flatMap((a) => a.loginFiles)])]

/** 이 컴퓨터의 Claude Code 계정 폴더 (로그인 · 모든 대화의 기록) */
const claudeDirOf = (home: string, env: NodeJS.ProcessEnv, account?: string) => real(account || env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'))
/** 홈에서 에이전트의 명령이 읽지 못하는 곳 모두. 에이전트의 폴더에서 서버가 부르는 git도 같다 (gitBox.ts) */
export const homeDenied = (home = os.homedir(), env: NodeJS.ProcessEnv = process.env, account?: string): string[] => [...READ_DENIED.map((p) => path.join(home, p)), claudeDirOf(home, env, account)]

/** Claude Code 계정 폴더를 통째로 막은 뒤 다시 여는 곳: 명령마다 읽는 셸 환경 (PATH 등). 이 대화의 세션 폴더 · session-env/<세션>은 따로 연다 */
const CLAUDE_OPEN = ['shell-snapshots']
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Claude Code가 작업 폴더를 기록 폴더 이름으로 바꾸는 꼴 (영숫자 밖은 -). 200자를 넘으면 해시를 붙이므로 그때는 열지 않는다 (읽기가 막힐 뿐) */
export const projectSlug = (cwd: string): string | undefined => { const s = cwd.replace(/[^a-zA-Z0-9]/g, '-'); return s.length <= 200 ? s : undefined }
/** 이 대화의 세션 폴더: 작업 폴더를 적힌 대로 · 실제 자리로 둘 다 (맥의 /var → /private/var) */
function sessionDirs(claudeDir: string, cwd: string, session: string): string[] {
  return [...new Set([cwd, real(cwd)].map(projectSlug).filter((s): s is string => !!s))].map((s) => path.join(claudeDir, 'projects', s, session))
}

/**
 * cwd 의 git 폴더들: 보통은 cwd/.git, worktree 면 .git 파일이 가리키는 폴더와 그 본체(commondir). 없으면 빈 값
 */
export function gitDirsOf(cwd: string): { gitDir?: string; commonDir?: string } {
  const dotGit = path.join(cwd, '.git')
  let st: fs.Stats
  try { st = fs.statSync(dotGit) } catch { return {} }
  if (st.isDirectory()) return { gitDir: dotGit, commonDir: dotGit }
  const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))
  if (!m) return {}
  const gitDir = path.resolve(cwd, m[1]!.trim())
  let commonDir = gitDir
  try { commonDir = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim()) } catch { /* commondir 없음: 그 자체가 본체 */ }
  return { gitDir, commonDir }
}

/** 있으면 실제 경로 (맥의 /var → /private/var 같은 링크를 푼다: 격리 규칙이 실제 경로와 맞게) */
const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
const ls = (d: string) => { try { return fs.readdirSync(d) } catch { return [] } }

/**
 * cwd가 정말 그 본체의 worktree면 두 git 폴더의 실제 경로, 아니면 undefined (12/27 피드백). 작업 폴더의 .git 파일만 보지 않고 본체의 기록과 견준다:
 * 제 git 폴더가 본체의 worktrees/ 바로 아래에 있고, 거기 적힌 gitdir이 이 작업 폴더의 .git을 되가리켜야 한다. 본체는 작업 폴더 밖에 있고 objects · refs · logs가 링크가 아니어야 한다
 */
function worktreeDirs(cwd: string, dirs: { gitDir?: string; commonDir?: string }): { gitDir: string; commonDir: string } | undefined {
  const tree = pointedBack(cwd, dirs)
  return tree && !['objects', 'refs', 'logs'].some((d) => fs.lstatSync(path.join(tree.commonDir, d), { throwIfNoEntry: false })?.isSymbolicLink()) ? tree : undefined
}
/** worktreeDirs에서 링크만 보지 않은 것: 읽거나, 실제 자리로 쓰기를 막는 격리 안에서 쓸 때는 링크가 다른 곳을 열지 못한다 */
function pointedBack(cwd: string, dirs: { gitDir?: string; commonDir?: string }): { gitDir: string; commonDir: string } | undefined {
  if (!dirs.gitDir || !dirs.commonDir || !gitNotDir(cwd, 'file')) return undefined
  const at = real(cwd), gitDir = real(dirs.gitDir), commonDir = real(dirs.commonDir)
  if (path.dirname(gitDir) !== path.join(commonDir, 'worktrees') || isUnder(commonDir, at)) return undefined
  try {
    // 상대 경로(worktree.useRelativePaths)는 제 git 폴더에서 푼다. .git 자체는 풀지 않는다: 다른 worktree의 .git으로 건 링크를 제 것으로 보지 않게
    const back = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'gitdir'), 'utf8').trim())
    return path.basename(back) === '.git' && real(path.dirname(back)) === at ? { gitDir, commonDir } : undefined
  } catch { return undefined }
}

/**
 * 작업 폴더 밖까지 열어도 되는 이 폴더의 git 폴더들 (실제 경로, 12/27 피드백). 작업 폴더의 .git은 에이전트가 꾸밀 수 있으므로, 밖의 것은 거기 적힌 기록이 이 폴더를 되가리킬 때만 제 것으로 본다:
 * worktree는 본체의 worktrees/<이름>/gitdir, 하위 저장소는 제 git 폴더의 core.worktree. .git이 없으면 빈 값, 되가리키지 않으면 foreign.
 * 되가리킴은 에이전트가 쓸 수 있는 폴더에서는 본체째 꾸밀 수 있다. 그래서 그 폴더를 통째로 믿지 않는다: 그 안의 다른 `.git`은 부르는 쪽이 막은 채 둔다 (codexProfile.ts · gitBox.ts gitProfile의 body).
 * 따로 둔 git 폴더(--separate-git-dir)에는 git이 되가리킴을 적지 않아 foreign이다: core.worktree를 적으면 하위 저장소와 같게 본다
 */
export function ownGitDirs(cwd: string): { gitDir?: string; commonDir?: string; foreign?: true } {
  const dirs = gitDirsOf(cwd)
  if (!dirs.gitDir || !dirs.commonDir) return {}
  const at = real(cwd), gitDir = real(dirs.gitDir), commonDir = real(dirs.commonDir)
  if (isUnder(gitDir, at) && isUnder(commonDir, at)) return { gitDir, commonDir }
  const tree = pointedBack(cwd, dirs)
  if (tree) return tree
  // .git이 링크여도 같다: 보는 기록은 가리킨 git 폴더 안에 있다. 다른 worktree의 .git으로 건 링크는 본체가 따로라 여기 오지 않는다
  return gitDir === commonDir && worksAt(gitDir, at) ? { gitDir, commonDir } : { foreign: true }
}

/** 이 git 폴더의 core.worktree가 그 폴더인가. 파일만 읽는다 (include는 따르지 않는다) */
const worksAt = (gitDir: string, at: string): boolean => ['config.worktree', 'config'].some((f) => {
  try {
    if (!fs.statSync(path.join(gitDir, f)).isFile()) return false // 파이프면 git이 끝나지 않고 서버를 세운다
    const to = execFileSync('git', ['config', '--file', path.join(gitDir, f), '--no-includes', '--get', 'core.worktree'], { cwd: '/', encoding: 'utf8', timeout: 5_000, stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\n$/, '')
    return !!to && real(path.resolve(gitDir, to)) === at
  } catch { return false }
})

/** .git이 폴더가 아닌가 (worktree · 하위 저장소의 자리 파일, 링크): 바꿔 놓으면 git이 다른 저장소의 설정을 읽는다 */
const gitNotDir = (d: string, only?: 'file'): boolean => { const st = fs.lstatSync(path.join(d, '.git'), { throwIfNoEntry: false }); return !!st && (only ? st.isFile() : !st.isDirectory()) }
/** git이 프로그램 이름 · 다른 폴더를 읽는 자리: 고치면 격리 밖에서 도는 git이 그것을 돌린다 */
const GIT_KEPT = ['hooks', 'config', 'config.worktree', 'commondir', 'modules', 'info']
/** 커밋과 브랜치가 쓰는 본체의 자리 */
const GIT_WRITTEN = ['objects', 'refs', 'logs', 'HEAD', 'index', 'packed-refs', 'worktrees']
/** 대소문자를 가리지 않는 무늬 (hooks → [hH][oO][oO][kK][sS]) */
const foldCase = (s: string) => s.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)

/** 이름을 무늬로: 무늬 앞의 폴더는 격리가 옮기거나 지우지도 못하게 하므로, 곁 폴더가 거기에 걸리지 않게 글자 하나를 [x]로 적는다 */
const asGlob = (n: string) => { const s = n.replace(/[*?[\]]/g, '?'); return s.includes('?') ? s : s.replace(/[A-Za-z0-9]/, (c) => `[${c}]`) }
/**
 * 추가한 「읽기와 수정」 폴더(d) 안의 다른 저장소의 .git을 막는 무늬. 이 대화의 저장소(keep)만 뺀다: 거기서는 커밋이 되어야 하고, 그 훅 · 설정은 위의 칸들이 막는다.
 * 격리의 무늬에는 「이것만 빼고」가 없어 곁의 폴더를 하나씩 적는다. 대화를 연 뒤에 생긴 곁 폴더의 .git은 훅 · 설정만 막는다
 */
function othersGit(d: string, keep: string[], top = true): string[] {
  const dot = foldCase('.git'), own = top || keep.includes(d) ? [] : [path.join(d, dot)]
  if (!keep.some((k) => k !== d && isUnder(k, d))) return [...own, `${d}/*/**/${dot}`]
  let names: string[] = []
  try { names = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.toLowerCase() !== '.git').map((e) => e.name) } catch { /* 없는 폴더 */ }
  const on = (n: string) => keep.some((k) => isUnder(k, path.join(d, n))), aside = names.filter((n) => !on(n))
  // 곁의 폴더가 아주 많으면 저장소인 것만 (격리 설정은 명령 줄로 넘어가 길이에 한도가 있다)
  return [...own, ...names.filter(on).flatMap((n) => othersGit(path.join(d, n), keep, false)), ...(aside.length > 300 ? aside.filter((n) => fs.existsSync(path.join(d, n, '.git'))) : aside).map((n) => `${d}/${asGlob(n)}/**/${dot}`),
    ...(top ? GIT_KEPT.map((k) => `${d}/*/**/${dot}/${foldCase(k)}`) : [])]
}

export interface SandboxInput {
  cwd: string
  readable: string[]
  app: boolean
  /** 앱 고치기 대화를 격리에 넣는가 (appBox.ts의 스위치) */
  appBox?: boolean
  central: boolean
  /** 읽기 전용 대화와 중앙 대화는 작업 폴더도 쓰지 못한다 */
  readOnly: boolean
  configDir: string
  /** git 이 실제로 쓰는 훅 폴더 (git rev-parse --git-path hooks). core.hooksPath · include 를 git 이 푼 값 */
  hooksDir?: string
  /** 더한 계정의 CLAUDE_CONFIG_DIR: 명령마다 읽는 셸 스냅숏만 다시 연다. 없으면 이 컴퓨터의 계정 폴더(CLAUDE_CONFIG_DIR · ~/.claude) */
  accountDir?: string
  /** 이 대화의 세션 id (실행기가 시작 전에 정한다): 그 세션의 기록 폴더(도구 출력)만 읽기를 다시 연다 */
  session?: string
  home?: string
  env?: NodeJS.ProcessEnv
  /** 이 컴퓨터를 가리키는 바깥 이름 (「폰에서 보기」의 Tailscale 이름). 없으면 서버가 지금 아는 이름 */
  appHosts?: string[]
  /** 이 컴퓨터의 네트워크 주소. 없으면 지금의 주소 */
  addresses?: string[]
  /** 이 작업 폴더의 Lean 꾸러미 폴더 (agentCache.ts leanDirFor): 앱 고치기 · 중앙 · 읽기 전용 대화에는 열지 않는다 */
  leanDir?: string
  /** 이 컴퓨터가 격리를 띄울 수 있나 (없으면 sandboxReady). 참이면 못 띄울 때 명령이 실패하고(failIfUnavailable), 앱은 그 명령을 묻지 않는다(boxedBash) */
  ready?: boolean
  /** 환경의 폴더로 세우는 벽 (명세 138). 못 띄우면 명령이 실패하는 격리에만 더한다 */
  wall?: Wall
}

/**
 * 대화 하나의 격리 설정. RW_AGENT_SANDBOX=0 이거나, 앱 고치기 대화인데 스위치가 꺼졌거나 작업 폴더가 clone이 아니면 넣지 않는다(undefined)
 */
export function sandboxFor(input: SandboxInput): SandboxPlan | undefined {
  const o = { ...input, readOnly: input.readOnly || input.central }
  const env = o.env ?? process.env
  if (env.RW_AGENT_SANDBOX === '0' || (o.app && !(o.appBox && isClone(o.cwd)))) return undefined
  const home = o.home ?? os.homedir()
  const cwd = real(o.cwd), configDir = real(o.configDir)
  const written = gitDirsOf(cwd), tree = worktreeDirs(cwd, written), worktree = !!tree
  const { gitDir, commonDir } = tree ?? written
  // worktree라고 적혔는데 본체가 되가리키지 않으면 그 폴더들을 통째로 막는다: 라이브러리(CLI)도 .git 파일을 보고 본체를 열 수 있다. 작업 폴더를 품은 폴더는 통째로 막으면 작업 폴더까지 막히므로 그 안의 git 자리만 막는다
  // 그 자체가 저장소면(HEAD · objects · refs를 갖춤) 이름이 worktrees 아래여도 worktree의 칸이 아니다: worktree의 칸은 objects를 갖지 않는다
  const inTrees = !!gitDir && path.basename(path.dirname(gitDir)) === 'worktrees' && !['HEAD', 'objects', 'refs'].every((n) => fs.existsSync(path.join(gitDir, n)))
  const strange = !worktree && gitDir && commonDir && (gitDir !== commonDir || inTrees)
    ? [gitDir, commonDir, ...(inTrees ? [path.dirname(path.dirname(gitDir))] : [])].flatMap((d) => [d, real(d)])
      .flatMap((d) => !isUnder(cwd, d) ? [d] : d === cwd ? [] : [...GIT_KEPT, ...GIT_WRITTEN].map((n) => path.join(d, n)).filter((p) => !isUnder(cwd, p))) : []
  // worktree: 커밋은 제 git 폴더와 본체의 objects · refs · logs 에 쓴다 (본체의 index · HEAD · 다른 worktree 는 열지 않는다)
  // Lean 꾸러미 폴더 (12/23 명세 125, agentCache.ts): 쓰는 연구 대화에만 연다. 안의 KEEP을 막아, 폴더 자체를 옮기거나 링크로 바꿔 놓지 못하게 한다
  const lean = o.leanDir && !o.app && !o.readOnly ? o.leanDir : undefined
  const allowWrite = [...(o.readOnly || !worktree ? [] : [gitDir!, ...['objects', 'refs', 'logs'].map((d) => path.join(commonDir!, d))]), ...(lean ? [lean] : [])]
  const git = commonDir ? [
    ...strange,
    ...GIT_KEPT.map((d) => path.join(commonDir, d)),
    // 다른 worktree 의 자리 파일 (그 worktree 에서 돌 git 을 다른 설정으로 돌릴 수 있다)
    ...ls(path.join(commonDir, 'worktrees')).map((w) => path.join(commonDir, 'worktrees', w)).filter((w) => w !== gitDir),
    // worktree: 라이브러리(CLI)가 본체의 git 폴더를 통째로 열어 두므로(11/27 시험), 본체 작업 폴더의 HEAD · index 도 막는다
    ...(worktree ? ['commondir', 'gitdir', 'config.worktree'].map((f) => path.join(gitDir!, f)).concat(path.join(cwd, '.git'), path.join(commonDir, 'HEAD'), path.join(commonDir, 'index')) : []),
    // 읽기 전용 · 중앙: 그렇게 열린 제 git 폴더와 본체도 통째로 막는다 (12/2 시험: 작업 폴더는 막혔는데 두 곳에는 써졌다)
    ...(worktree && o.readOnly ? [gitDir!, commonDir] : []),
    ...(gitNotDir(cwd, 'file') ? [path.join(cwd, '.git'), ...(process.platform === 'darwin' ? [path.join(cwd, foldCase('.git'))] : [])] : []),
  ] : []
  // 맥의 파일 시스템은 대소문자를 가리지 않는데 격리 규칙은 가린다 (12/22 시험): .git/COMMONDIR 로 쓰면 git은 commondir 로 읽는다. 대소문자를 모두 막는 꼴도 넣는다
  const anyCase = commonDir && process.platform === 'darwin' ? GIT_KEPT.map((d) => path.join(commonDir, foldCase(d))) : []
  // 앱 고치기: 작업 폴더 아래 어디에도 .git(폴더 · 파일 · 링크)을 새로 만들지 못한다. 제 .git 자체는 위의 칸들이 막히면서 다른 것으로 바꿔 놓지 못한다 (시험)
  const nested = o.app ? [`${cwd}/*/**/${foldCase('.git')}`] : []
  // husky 는 .husky/_ 의 훅이 .husky/<이름> 을 돌린다: 그 위 폴더까지
  const hooks = o.hooksDir ? [real(o.hooksDir), ...(path.basename(o.hooksDir) === '_' ? [real(path.dirname(o.hooksDir))] : [])] : []
  const denyWrite = [...new Set([...(o.readOnly ? [cwd] : []), ...git, ...anyCase, ...nested, ...hooks, ...(lean ? [KEEP, ...(process.platform === 'darwin' ? [foldCase(KEEP)] : [])].map((f) => path.join(lean, f)) : []), ...o.readable.map(real).filter((d) => !isUnder(d, cwd))])]
  // 작업 폴더가 앱 설정 폴더 안이면(그런 대화는 없어야 하지만) 그 폴더를 품은 칸만 빼고 나머지 칸을 막는다
  // 앱 고치기의 clone은 늘 설정 폴더 안이다: 나중에 생기는 파일까지 막게 설정 폴더를 통째로 막고, 작업 폴더만 다시 연다 (allowRead)
  const config = o.app ? [configDir] : isUnder(cwd, configDir) ? ls(configDir).map((n) => path.join(configDir, n)).filter((d) => !isUnder(cwd, d)) : [configDir]
  // Claude Code 계정 폴더 (12/2): 통째로 막고(로그인 파일 · 모든 대화의 기록 · history.jsonl · file-history …), 셸 환경과 이 대화의 세션 폴더
  // (tool-results · 하위 에이전트)만 다시 연다. Claude Code는 로그인과 대화 기록을 한 폴더에 두고 나누는 설정이 없다. 더한 계정 · 기본 계정 모두 같게
  const claudeDir = claudeDirOf(home, env, o.accountDir)
  const denyRead = [...new Set([...config, ...homeDenied(home, env, o.accountDir)])]
  const own = o.session && SESSION_ID.test(o.session) ? [...sessionDirs(claudeDir, o.cwd, o.session), path.join(claudeDir, 'session-env', o.session)] : []
  const allowRead = [...(o.app ? [cwd] : []), ...CLAUDE_OPEN.map((d) => path.join(claudeDir, d)), ...own]
  const up = o.ready ?? sandboxReady(env).ready, wall = up ? o.wall : undefined
  // 추가한 「읽기와 수정」 폴더: 작업 폴더처럼 git의 훅 · 설정은 쓰지 못한다. .git이 폴더가 아니면 그것과 가리키는 git 폴더를 통째로, 다른 저장소의 .git도 막는다
  const kept = (wall?.write ?? []).flatMap((d) => {
    const g = gitDirsOf(d)
    // 본체의 이름이 .git일 때만 뺀다: 무늬는 그 이름만 막으므로 다른 이름의 본체는 뺄 것이 없고, 꾸민 본체가 곁의 저장소를 빼 주지도 못한다
    return [...othersGit(d, [cwd, ...(worktree && path.basename(commonDir!) === '.git' ? [path.dirname(commonDir!)] : [])]), ...(!g.commonDir ? [path.join(d, foldCase('.git'))] : gitNotDir(d) ? [path.join(d, '.git'), path.join(d, foldCase('.git')), g.gitDir!, ...(g.commonDir === commonDir ? [] : [g.commonDir])] : GIT_KEPT.flatMap((k) => [path.join(g.commonDir!, k), path.join(g.commonDir!, foldCase(k))]))]
  })
  // 잠긴 지침 (명세 126 C6, guideLocks.ts): 지금 잠긴 것만. 맥에서는 대소문자를 모두 막는 꼴도 (anyCase와 같은 까닭). 그 위 폴더를 옮기는 것도 격리가 막는다
  const locked = o.app ? [] : [cwd, ...(wall?.write ?? [])].flatMap((d) => lockedGuides(d).flatMap((f) => [f, ...(process.platform === 'darwin' && isUnder(f, d) ? [path.join(d, foldCase(path.relative(d, f).toLowerCase()))] : [])]))
  denyWrite.push(...locked.filter((f) => !denyWrite.includes(f)))
  return {
    enabled: true,
    // 격리를 띄울 수 있다고 보면 못 띄울 때 명령을 격리 없이 돌리지 않고 실패하게 한다(12/2 검토): 앱이 그 대화의 명령을 묻지 않으므로(boxedBash).
    // 이 값이 실행기의 알림(onSandbox 의 둘째 값)이 되어 boxedBash 를 쓸지 정한다. 띄울 수 없는 컴퓨터는 전처럼 격리 없이 보통 판정으로
    failIfUnavailable: up,
    autoAllowBashIfSandboxed: false,
    allowUnsandboxedCommands: false,
    filesystem: !wall ? { allowWrite, denyWrite, denyRead, allowRead } : {
      allowWrite: [...allowWrite, ...wall.allowWrite], denyWrite: [...new Set([...denyWrite, ...wall.denyWrite, ...kept])],
      denyRead: [...new Set([...denyRead, ...wall.closed])], allowRead: [...new Set([...allowRead, ...wall.opened])],
    },
    credentials: { envVars: SECRET_VARS.map((name) => ({ name, mode: 'deny' as const })), files: [{ path: path.join(claudeDir, '.credentials.json'), mode: 'deny' as const }] },
    // 이 컴퓨터로 가는 연결은 묻지 않고 막는다: 루프백, 이 컴퓨터의 네트워크 주소(그 주소로 풀리는 이름도 막힌다), 「폰에서 보기」 이름.
    // 대화를 띄울 때의 주소 · 이름으로 정해진다. 그 뒤에 바뀐 주소 · 켠 이름은 물음에서 판정이 거절한다 (ownComputer)
    // 앱 고치기: 포트를 열고 붙는 시험 · 화면 그림이 돌게 이 컴퓨터의 포트를 연다 (앱은 열쇠로 막는다)
    network: { ...(o.app && { allowLocalBinding: true }), deniedDomains: [...new Set([
      ...LOOPBACK_DENIED,
      ...(o.addresses ?? ownAddresses()).filter((a) => net.isIP(a)).map((a) => (net.isIPv6(a) ? `[${a.toLowerCase()}]` : a)),
      ...(o.appHosts ?? appHostNames()).map((n) => n.toLowerCase().replace(/\.$/, '')).filter((n) => DOMAIN.test(n)),
    ])] },
  }
}

/** a 가 b 안(같은 곳 포함)인지 */
const isUnder = (a: string, b: string) => isInside(path.resolve(b), path.resolve(a))

/** 실행기가 부르는 것: git 에게 실제 훅 폴더를 묻고(include · 홈 설정의 hooksPath 까지 git 이 푼다), 대화의 계정 폴더 · 읽기 전용을 넘긴다 */
export async function sandboxForRun(input: Pick<RunInput, 'cwd' | 'extraDirs' | 'appChat' | 'central' | 'write' | 'env'>, configDir: string, session?: string, leanDir?: string, wall?: Wall): Promise<SandboxPlan | undefined> {
  if (input.appChat && !appBoxOn()) return undefined
  const hooksDir = await git(input.cwd, ['rev-parse', '--path-format=absolute', '--git-path', 'hooks']).catch(() => '')
  return sandboxFor({ cwd: input.cwd, readable: input.extraDirs, app: !!input.appChat, appBox: appBoxOn(), central: !!input.central, readOnly: input.write === 'read', configDir, ...(hooksDir && { hooksDir }), ...(input.env?.CLAUDE_CONFIG_DIR && { accountDir: input.env.CLAUDE_CONFIG_DIR }), ...(session && { session }), ...(leanDir && { leanDir }), ...(wall && { wall }) })
}

/**
 * Claude Code 자신이 읽지 못할 곳 (disallowedTools의 Read 규칙). Claude Code는 지시 · 스킬 글의 `@경로`를 도구도 물음도 없이 격리 밖에서 읽어 넣는다
 * (12/22 시험): 에이전트가 쓴 글이 스킬이나 다른 차례의 지시로 들어가면 앱의 읽기 판정(canUseTool)을 거치지 않는다. 링크로 가리켜도 이 규칙이 막는다.
 * 앱 열쇠는 모든 대화에서, 격리에 든 앱 고치기 대화는 격리가 막는 곳 모두를. 거절 안에 다시 연 곳(작업 폴더 · 이 대화의 세션 폴더)이 있으면 그 곁의 것을 하나씩 적는다.
 * own: 이 대화의 기록 파일(<세션>.jsonl)은 적지 않는다 (12/26 피드백). 이어 연 대화에서는 그 파일이 이미 있어 세션 폴더의 곁으로 함께 막혔다. 셸에는 열지 않는다
 */
export function readRules(configDir: string, plan?: SandboxPlan, home = os.homedir(), own?: { cwd: string; session: string; account?: string | undefined }): string[] {
  // 환경의 벽(명세 138)이 통째로 닫은 곳은 넣지 않는다: 연 폴더의 곁을 하나씩 적으면 규칙이 끝없이 는다. 그쪽은 Claude Code의 읽기 벽이 맡는다 (agentRunner.ts)
  const roots = wallRoots(home)
  const logs = own && SESSION_ID.test(own.session) ? sessionDirs(claudeDirOf(home, process.env, own.account), own.cwd, own.session).map((d) => `${d}.jsonl`).filter((p) => real(p) === p) : [] // 링크면 빼지 않는다: 가리키는 곳까지 읽힌다
  const open = [...(plan?.filesystem.allowRead ?? []).map(real), ...logs]
  const closed = (d: string): string[] => open.some((o) => isUnder(d, o)) ? [] : open.some((o) => isUnder(o, d)) ? ls(d).flatMap((n) => closed(path.join(d, n))) : [d]
  const all = [path.join(real(configDir), 'app-key'), ...(plan?.filesystem.denyRead ?? []).filter((d) => !roots.includes(d) && !d.includes('*')).map(real).flatMap(closed)]
  return [...new Set(all)].flatMap((p) => [`Read(/${p})`, `Read(/${p}/**)`])
}

const NEVER: Record<NeverBypass, [string, string]> = {
  'force-push': ['강제 푸시', 'force push'],
  'reset-hard': ['git reset --hard', 'git reset --hard'],
  'delete-main': ['main 브랜치 지우기', 'deleting the main branch'],
  'rm-outside-temp': ['임시 폴더 밖 rm -rf', 'rm -rf outside temp folders'],
  'workbench-write': ['연구 저장소 workbench/ 쓰기', 'writing under workbench/ of a research repository'],
}
/** 허락으로도 풀지 않는 명령의 거절 (agentPolicy 의 중앙 판정과 boxedBash) */
export function neverVerdict(why: NeverBypass, who = 'the central conversation'): Verdict {
  const [ko, en] = NEVER[why]
  return {
    kind: 'deny',
    reason: t(`허락으로도 풀 수 없는 명령입니다: ${ko}`, `Not allowed even with permission: ${en}`),
    message: `This command never runs from ${who}, even with the user's permission (${en}). Do not try it another way: tell the user what should be done, or hand it to a sub-conversation whose own rules apply.`,
  }
}
/** $TMPDIR 로 적은 workbench/ 쓰기를 막을 때 더하는 말 (명세 125): 판정은 격리 안의 $TMPDIR 값을 모른다. 실제 경로로 적으면 그 자리를 보고 다시 판정한다 */
const TEMP_COPY_HINT = 'One exception: if every workbench/ path this command writes is a copy inside the temp folder, run echo "$TMPDIR" first, then write the command again with that literal path instead of $TMPDIR, without a double slash (the app cannot see where $TMPDIR points). This is only for temp copies, never for the workbench/ of a repository.'
/** 앱 고치기 대화에서 workbench/ 쓰기를 막을 때 더하는 말 (12/28 피드백): 앱 저장소의 예제(fixtures/…/workbench/)는 파일 도구로 고친다. 셸 판정은 그대로다 */
const APP_EXAMPLE_HINT = 'For a workbench/ file inside this conversation\'s own work folder (such as the examples under fixtures/) the way that is allowed is this: change or create it with the Edit or Write tool, not a shell command, then run the rest of this command without that write (none of it ran). To delete or move one, tell the user. This is never for the workbench/ of a research repository.'
/** $TMPDIR 자리에 임시 폴더의 실제 경로를 넣으면 막히지 않는 줄인가. 안내를 붙일지만 정한다: 판정은 원래 줄로 이미 났다 */
function literalPasses(cmd: string): boolean {
  const literal = cmd.replace(/\$(?:TMPDIR(?![A-Za-z0-9_])|\{TMPDIR\})/g, '/tmp/copy')
  return literal !== cmd && !neverBypassBoxed(literal)
}

/**
 * OS 격리가 실제로 걸린 대화의 Bash (12/2 사용자 결정 「최소 · 필수 안전장치만, 일반 앱과 같게」, 설계 .agents/notes/designs/2026-11-27-agent-sandbox.md 8절).
 * 벽은 격리다: 묻지 않고 돌리고 둘만 거절한다. 격리 안에서 반드시 실패하는 줄(중앙의 gh · git fetch · 루프백 curl, 헛된 시도를 줄이는 알림),
 * 허락으로도 풀지 않는 목록(neverBypassBoxed: 격리가 막는 임시 폴더 밖 rm -rf 는 뺀다). 계획 승인 전에는 읽기만 여기서 허락하고 나머지는 보통 판정으로 넘긴다.
 * 모드 · 토글 · 「늘」은 듣지 않고, 새 인터넷 호스트는 격리가 따로 묻는다(judgeNet).
 * 실행기가 격리를 넣었고(sandboxed) 못 띄우면 명령이 실패하게 넘겼다고(failIfUnavailable, sandboxUp) 알렸을 때만. 아니면 undefined: 보통 판정
 */
export function boxedBash(ctx: PolicyCtx, cmd: string): Verdict | undefined {
  if (!ctx.sandboxed?.() || !ctx.sandboxUp?.()) return undefined
  // 앱 고치기는 이 컴퓨터의 포트에 붙을 수 있다: 시험 서버를 curl로 본다
  const fails = ctx.rid === CENTRAL_RID ? centralBoxed(ctx, 'Bash', { command: cmd }) : ctx.scope.kind !== 'app' && curlsLoopback(cmd) ? boxedDenied() : undefined
  if (fails) return fails
  const never = neverBypassBoxed(cmd)
  if (never) {
    const v = neverVerdict(never, 'this conversation')
    if (never !== 'workbench-write' || v.kind !== 'deny') return v
    return { ...v, message: [v.message, ...(literalPasses(cmd) ? [TEMP_COPY_HINT] : []), ...(ctx.scope.kind === 'app' ? [APP_EXAMPLE_HINT] : [])].join(' ') }
  }
  if (ctx.mode === 'plan' && !ctx.planOk && commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true }) !== 'read') return undefined
  return { kind: 'allow' }
}

/**
 * 격리가 걸린 대화의 첫 안내 한 줄 (12/2): 묻지 않고 돈다 · 쓸 수 있는 곳 · 못 하는 것 · 막히면 다시 하지 말 것 · 절대 금지.
 * 격리가 막는 것을 늘어놓지 않는다 (막히면 operation not permitted 로 안다)
 */
export function sandboxBrief(o: { readOnly?: boolean; central?: boolean; lean?: boolean } = {}): string {
  const reads = o.central || o.readOnly
  const where = reads ? 'temp folders only' : 'the work folder and temp folders'
  // 중첩 .git은 작업 폴더에서 막힌다: Lake가 꾸러미를 받는 길을 알린다 (12/23 명세 125, 시험한 차례 그대로). Lean 프로젝트의 쓰는 대화에만 (agentCache.ts isLeanProject)
  const lean = reads || !o.lean ? '' : ' A nested .git cannot be written in the work folder, so before `lake update` link the Lean packages out: if .lake/packages is missing or is a link to a folder outside $RW_LEAN_DIR, `mkdir -p .lake "${RW_LEAN_DIR:?}/<name>" && ln -sfn "$RW_LEAN_DIR/<name>" .lake/packages` (one <name> per Lean project; prebuilt Mathlib comes from cache.mathlib.org). If RW_LEAN_DIR is unset, tell the user. If a Lean version is missing, add ELAN_HOME="$RW_LEAN_DIR/elan" to the lake commands.'
  // 절대 금지는 NEVER 표 가운데 격리 안에서 듣는 넷을 짧게 (임시 폴더 밖 rm -rf 는 격리가 막는다)
  return `Shell commands run without asking in an OS sandbox: writes only to ${where}; no keys, app settings or connections to this computer (app data: workbench MCP tools); a new internet host asks the user when Web is off.${lean} If blocked ("operation not permitted"), follow the note the app adds; do not retry another way. Never, even if allowed: force push, git reset --hard, deleting main, writing workbench/.`
}
