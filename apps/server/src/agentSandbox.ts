/**
 * 연구 · 지식 대화의 OS 격리 (2026-11-27, 설계 .agents/notes/designs/2026-11-27-agent-sandbox.md). 명령 판정(agentPolicy)은 명령 글을 읽어 묻고,
 * 판정이 놓친 명령도 폴더 밖을 쓰거나 비밀을 읽지 못하게 하는 벽은 OS가 한다: 에이전트 라이브러리의 sandbox 옵션 (맥 Seatbelt · 리눅스 bwrap · 윈도우 다른 사용자).
 * - 쓰기: 대화의 작업 폴더(cwd)와 임시 폴더, 그 저장소의 Lean 꾸러미 폴더(agentCache.ts, 12/23)만 (읽기 전용 대화 · 중앙 대화는 작업 폴더와 그 git 폴더도 막는다). git 의 훅 · 설정과 git 이 따라가는 자리 파일(commondir · gitdir · .git 파일),
 *   함께 읽는 폴더(additionalDirectories로 주면 쓰기가 열린다)는 막는다. 작업 폴더가 git worktree면 커밋이 쓰는 본체의 objects · refs · logs 만 연다
 * - 읽기: 앱 설정 폴더(대화 기록 · 계정 · 열쇠), 열쇠 · 로그인 파일, Claude Code 계정 폴더의 로그인 파일과 대화 기록(projects/, 이 대화의 세션 폴더만 다시 엶, 12/2)은 막는다.
 *   나머지는 열려 있다 (TeX · 파이썬 · 글꼴이 읽는 곳)
 * - 네트워크: 새 호스트마다 앱에 묻는다(canUseTool 'SandboxNetworkAccess' {host}, 판정이 「웹 보기」와 같이 본다).
 *   이 컴퓨터(루프백 · 「폰에서 보기」 이름)는 묻지 않고 막는다 (12/1, network.deniedDomains · ownComputer): 물음에는 포트가 없고, 한 번 허락하면
 *   라이브러리가 그 대화 내내 그 호스트의 모든 포트(앱 서버 · 터미널 길 포함)를 열어 두기 때문이다
 * - 판정은 명령마다 본다(autoAllowBashIfSandboxed: false: 절대 금지 목록을 거절하려고). 격리가 실제로 걸린 대화의 명령은 거의 묻지 않는다(12/2, boxedBash). 에이전트가 격리를 끄고 돌리는 길은 닫는다
 * 중앙 대화도 넣는다 (12/2 사용자 결정 「절대 안 되는 것은 OS 격리로, 판정은 단순하게」, 설계 7절): 읽기 전용 대화처럼 작업 폴더도 쓰지 못한다.
 * gh 는 격리 안에서 로그인 파일을 읽지 못해 돌지 않으니 서버가 대신 읽어 준다 (MCP gh_read, centralGh.ts)
 * 앱 고치기 대화(피드백 처리 · 화면 대화 · 그 하위 대화)는 스위치를 켰을 때 넣는다 (12/22 명세 58, appBox.ts). 다른 점:
 * - 작업 폴더가 떼어 낸 clone일 때만. 전에 만든 worktree 대화는 끝날 때까지 격리 밖의 판정을 쓴다 (앱 저장소의 .git을 함께 써서 벽이 되지 않는다)
 * - 이 컴퓨터의 포트를 연다(시험 · 화면 그림). 도는 앱은 열쇠가 없는 요청을 받지 않는다 (appKey.ts)
 * - clone 안에 다른 .git을 만들지 못한다: 서버와 에이전트 라이브러리가 격리 밖에서 부르는 git이, 하위 저장소에 적힌 프로그램(core.fsmonitor 등)을 돌리지 않게
 */
import crypto from 'node:crypto'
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
import { isInside, readJsonKeepingCorrupt, writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { git } from './git.js'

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
 * Lean 꾸러미 폴더의 열쇠가 되는 저장소의 자리 (12/23 명세 125). worktree 면 본 폴더(bare 저장소면 그 git 폴더), 그 밖에는 모두 작업 폴더 자체다.
 * 작업 폴더의 .git 은 에이전트가 바꿀 수 있다. 그래서 다른 자리를 답하는 길은 하나뿐이다: .git 이 진짜 파일이고, 가리키는 곳이 작업 폴더 밖의 <공통 git 폴더>/worktrees/<이름> 이고,
 * 그 안의 gitdir 에 이 작업 폴더의 실제 경로가 적혀 있을 때(samePlace). .git 이 링크이거나 다른 저장소의 .git 을 바로 가리키면 믿지 않는다.
 * 파일만 읽고 git 을 돌리지 않는다: 에이전트가 고친 git 설정의 명령이 격리 밖에서 돌지 않는다
 */
export function leanRepoOf(cwd: string): string {
  const root = real(cwd)
  try {
    const dotGit = path.join(root, '.git')
    if (!fs.lstatSync(dotGit).isFile()) return root
    const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))
    if (!m) return root
    const gitDir = fs.realpathSync.native(path.resolve(root, m[1]!.trim()))
    if (isInside(root, gitDir) || path.basename(path.dirname(gitDir)) !== 'worktrees') return root
    const back = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'gitdir'), 'utf8').trim())
    if (!samePlace(back, dotGit)) return root
    const common = path.dirname(path.dirname(gitDir))
    return path.basename(common) === '.git' ? path.dirname(common) : common
  } catch { return root }
}

/**
 * 적힌 경로가 링크 없이 그 자리인가. 링크를 풀지 않는다: 지운 worktree 의 자리에 에이전트가 이 작업 폴더로 가는 링크를 둘 수 있다.
 * git 은 링크를 푼 경로를 적지만 대소문자는 친 그대로 둔다. 그래서 대소문자만 다르면, 위 폴더까지 하나하나가 같은 폴더(inode)일 때만 같다고 본다 (링크는 제 inode 를 가진다)
 */
function samePlace(written: string, at: string): boolean {
  if (written === at) return true
  const fold = (s: string) => s.normalize('NFC').toLowerCase()
  if (fold(written) !== fold(at)) return false
  for (let a = written, b = at; a !== path.dirname(a); a = path.dirname(a), b = path.dirname(b)) {
    const x = fs.lstatSync(a), y = fs.lstatSync(b)
    if (x.ino !== y.ino || x.dev !== y.dev) return false
  }
  return true
}

/** lean-repos.json 의 한 줄. id: 정할 때 그 폴더의 dirId, own: 자기만의 폴더로 바꿀 때 붙인 새 이름 */
interface LeanPin { repo: string; id: string; own?: string }

/** 폴더를 지우고 같은 경로에 다시 만들면 달라지는 값. 리눅스는 inode 를 곧 다시 쓰므로 만든 시각도 본다 (맥은 inode 를 다시 쓰지 않고, 만든 시각은 touch 로 바뀐다) */
const dirId = (d: string) => { const s = fs.statSync(d); return process.platform === 'darwin' ? `${s.ino}` : `${s.ino}:${s.birthtimeMs}` }

/**
 * 이 작업 폴더의 Lean 폴더를 정하는 저장소 (12/23 명세 125). 쓰는 대화를 처음 열 때, 에이전트가 시작하기 전에 leanRepoOf 로 정해
 * 에이전트가 읽지도 쓰지도 못하는 앱 설정 폴더의 lean-repos.json 에 적는다.
 * 다시 열 때는 적은 것과 견주기만 한다. 같은 경로의 폴더가 다른 것이 되었거나(dirId), worktree 인데 본체와 더는 이어지지 않으면(leanRepoOf)
 * 다른 저장소가 온 것으로 보고, 새 이름(own)을 붙인 자기만의 폴더로 바꾼다. .git 을 보고 다른 저장소로 옮겨 가는 길은 없다:
 * 지운 worktree 의 등록은 본체에 남을 수 있어, 새로 온 저장소의 에이전트가 .git 을 꾸미면 leanRepoOf 를 통과한다.
 * 본체도 같게 견준다 (본체 자리에 다른 저장소가 왔을 때). 적지 못하면 없음 (폴더를 열지 않는다)
 */
export function leanRepoFor(cwd: string, configDir: string): { repo: string; own?: string } | undefined {
  const at = real(cwd), file = path.join(configDir, 'lean-repos.json')
  try {
    if (isInside(at, real(configDir))) return undefined // 에이전트가 이 파일을 쓸 수 있는 자리
    const pins = readJsonKeepingCorrupt<Record<string, LeanPin>>(file) ?? {}
    let changed = false
    const pinOf = (d: string): LeanPin => {
      const id = dirId(d), old = pins[d]
      if (old && old.id === id && (old.repo === d || leanRepoOf(d) === old.repo)) return old
      changed = true
      return pins[d] = old ? { repo: d, id, own: crypto.randomUUID() } : { repo: leanRepoOf(d), id }
    }
    const pin = pinOf(at), main = pin.repo === at ? pin : pinOf(pin.repo)
    if (changed) writeAtomic(file, `${JSON.stringify(pins, null, 2)}\n`)
    return main.repo === pin.repo ? { repo: main.repo, ...(main.own && { own: main.own }) } : undefined
  } catch { return undefined }
}

/** git이 프로그램 이름 · 다른 폴더를 읽는 자리: 고치면 격리 밖에서 도는 git이 그것을 돌린다 */
const GIT_KEPT = ['hooks', 'config', 'config.worktree', 'commondir', 'modules', 'info']
/** 대소문자를 가리지 않는 무늬 (hooks → [hH][oO][oO][kK][sS]) */
const foldCase = (s: string) => s.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)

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
  /** 이 저장소의 Lean 꾸러미 폴더 (agentCache.ts leanDirFor): 앱 고치기 · 중앙 · 읽기 전용 대화에는 열지 않는다 */
  leanDir?: string
  /** 이 컴퓨터가 격리를 띄울 수 있나 (없으면 sandboxReady). 참이면 못 띄울 때 명령이 실패하고(failIfUnavailable), 앱은 그 명령을 묻지 않는다(boxedBash) */
  ready?: boolean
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
  const { gitDir, commonDir } = gitDirsOf(cwd)
  const worktree = !!gitDir && !!commonDir && gitDir !== commonDir
  // worktree: 커밋은 제 git 폴더와 본체의 objects · refs · logs 에 쓴다 (본체의 index · HEAD · 다른 worktree 는 열지 않는다)
  // Lean 꾸러미 폴더 (12/23 명세 125, agentCache.ts): 쓰는 연구 대화에만 연다. 안의 KEEP을 막아, 폴더 자체를 옮기거나 링크로 바꿔 놓지 못하게 한다
  const lean = o.leanDir && !o.app && !o.readOnly ? o.leanDir : undefined
  const allowWrite = [...(o.readOnly || !worktree ? [] : [gitDir!, ...['objects', 'refs', 'logs'].map((d) => path.join(commonDir!, d))]), ...(lean ? [lean] : [])]
  const git = commonDir ? [
    ...GIT_KEPT.map((d) => path.join(commonDir, d)),
    // 다른 worktree 의 자리 파일 (그 worktree 에서 돌 git 을 다른 설정으로 돌릴 수 있다)
    ...ls(path.join(commonDir, 'worktrees')).map((w) => path.join(commonDir, 'worktrees', w)).filter((w) => w !== gitDir),
    // worktree: 라이브러리(CLI)가 본체의 git 폴더를 통째로 열어 두므로(11/27 시험), 본체 작업 폴더의 HEAD · index 도 막는다
    ...(worktree ? ['commondir', 'gitdir', 'config.worktree'].map((f) => path.join(gitDir!, f)).concat(path.join(cwd, '.git'), path.join(commonDir, 'HEAD'), path.join(commonDir, 'index')) : []),
    // 읽기 전용 · 중앙: 그렇게 열린 제 git 폴더와 본체도 통째로 막는다 (12/2 시험: 작업 폴더는 막혔는데 두 곳에는 써졌다)
    ...(worktree && o.readOnly ? [gitDir!, commonDir] : []),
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
  return {
    enabled: true,
    // 격리를 띄울 수 있다고 보면 못 띄울 때 명령을 격리 없이 돌리지 않고 실패하게 한다(12/2 검토): 앱이 그 대화의 명령을 묻지 않으므로(boxedBash).
    // 이 값이 실행기의 알림(onSandbox 의 둘째 값)이 되어 boxedBash 를 쓸지 정한다. 띄울 수 없는 컴퓨터는 전처럼 격리 없이 보통 판정으로
    failIfUnavailable: o.ready ?? sandboxReady(env).ready,
    autoAllowBashIfSandboxed: false,
    allowUnsandboxedCommands: false,
    filesystem: { allowWrite, denyWrite, denyRead, allowRead },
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
export async function sandboxForRun(input: Pick<RunInput, 'cwd' | 'extraDirs' | 'appChat' | 'central' | 'write' | 'env'>, configDir: string, session?: string, leanDir?: string): Promise<SandboxPlan | undefined> {
  if (input.appChat && !appBoxOn()) return undefined
  const hooksDir = await git(input.cwd, ['rev-parse', '--path-format=absolute', '--git-path', 'hooks']).catch(() => '')
  return sandboxFor({ cwd: input.cwd, readable: input.extraDirs, app: !!input.appChat, appBox: appBoxOn(), central: !!input.central, readOnly: input.write === 'read', configDir, ...(hooksDir && { hooksDir }), ...(input.env?.CLAUDE_CONFIG_DIR && { accountDir: input.env.CLAUDE_CONFIG_DIR }), ...(session && { session }), ...(leanDir && { leanDir }) })
}

/**
 * Claude Code 자신이 읽지 못할 곳 (disallowedTools의 Read 규칙). Claude Code는 지시 · 스킬 글의 `@경로`를 도구도 물음도 없이 격리 밖에서 읽어 넣는다
 * (12/22 시험): 에이전트가 쓴 글이 스킬이나 다른 차례의 지시로 들어가면 앱의 읽기 판정(canUseTool)을 거치지 않는다. 링크로 가리켜도 이 규칙이 막는다.
 * 앱 열쇠는 모든 대화에서, 격리에 든 앱 고치기 대화는 격리가 막는 곳 모두를. 거절 안에 다시 연 곳(작업 폴더 · 이 대화의 세션 폴더)이 있으면 그 곁의 것을 하나씩 적는다
 */
export function readRules(configDir: string, plan?: SandboxPlan): string[] {
  const open = (plan?.filesystem.allowRead ?? []).map(real)
  const closed = (d: string): string[] => open.some((o) => isUnder(d, o)) ? [] : open.some((o) => isUnder(o, d)) ? ls(d).flatMap((n) => closed(path.join(d, n))) : [d]
  const all = [path.join(real(configDir), 'app-key'), ...(plan?.filesystem.denyRead ?? []).map(real).flatMap(closed)]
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
    return never === 'workbench-write' && v.kind === 'deny' && literalPasses(cmd) ? { ...v, message: `${v.message} ${TEMP_COPY_HINT}` } : v
  }
  if (ctx.mode === 'plan' && !ctx.planOk && commandKind(cmd, { cwd: ctx.repo, home: os.homedir(), inside: () => true }) !== 'read') return undefined
  return { kind: 'allow' }
}

/**
 * 격리가 걸린 대화의 첫 안내 한 줄 (12/2): 묻지 않고 돈다 · 쓸 수 있는 곳 · 못 하는 것 · 막히면 다시 하지 말 것 · 절대 금지.
 * 격리가 막는 것을 늘어놓지 않는다 (막히면 operation not permitted 로 안다)
 */
export function sandboxBrief(o: { readOnly?: boolean; central?: boolean } = {}): string {
  const reads = o.central || o.readOnly
  const where = reads ? 'temp folders only' : 'the work folder and temp folders'
  // 중첩 .git은 작업 폴더에서 막힌다: Lake가 꾸러미를 받는 길을 알린다 (12/23 명세 125, 시험한 차례 그대로)
  const lean = reads ? '' : ' A nested .git cannot be written in the work folder, so before `lake update` link the Lean packages out: if .lake/packages is missing, `mkdir -p .lake "${RW_LEAN_DIR:?}/<name>" && ln -s "$RW_LEAN_DIR/<name>" .lake/packages` (one <name> per Lean project; prebuilt Mathlib comes from cache.mathlib.org). If RW_LEAN_DIR is unset, tell the user. If a Lean version is missing, add ELAN_HOME="$RW_LEAN_DIR/elan" to the lake commands.'
  // 절대 금지는 NEVER 표 가운데 격리 안에서 듣는 넷을 짧게 (임시 폴더 밖 rm -rf 는 격리가 막는다)
  return `Shell commands run without asking in an OS sandbox: writes only to ${where}; no keys, app settings or connections to this computer (app data: workbench MCP tools); a new internet host asks the user when Web is off.${lean} If blocked ("operation not permitted"), tell the user; do not retry another way. Never, even if allowed: force push, git reset --hard, deleting main, writing workbench/.`
}
