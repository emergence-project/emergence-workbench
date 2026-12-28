// 서버가 git을 부르는 곳 하나 (2026-10-15 종합 검토 묶음 C). 모두 비동기라 git이 도는 동안에도 다른 요청을 받는다.
// 앱 화면이 쓰지 않는 CLI 검사(agentChanges.ts)와 테스트 도우미는 그대로 동기로 부른다.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

/** 시간 한도 한 표 */
export const GIT_TIMEOUT = {
  /** 받아 둔 ref만 보는 읽기: 홈 · STATUS의 앞섬 · 뒤처짐 */
  read: 5_000,
  /** 그 밖의 로컬 작업과 GitHub와 주고받기: 받기 · 올리기 · 앱 업데이트 */
  remote: 60_000,
  /** 개인 저장소 · 백업 사본 */
  backup: 120_000,
  /** 새로 받기(clone) */
  clone: 300_000,
} as const

const MB = 1024 * 1024

export interface GitOptions {
  timeout?: number
  /** 이 호출에만 더하는 환경 변수 */
  env?: Record<string, string>
  maxBuffer?: number
  /** 표준 입력으로 줄 글 (hash-object --stdin-paths 등) */
  input?: string
  /** 이 호출에만 서버 환경에서 빼고 넘길 변수 (libraryGitPlan.ts: 서버 환경의 GIT_DIR 등이 다른 저장소를 가리키지 않게) */
  unsetEnv?: string[]
}

/**
 * git 전체 설정에 이름 · 이메일이 없을 때 커밋에 대신 적을 것 (내려받은 앱, 11/8 "GitHub를 모르는 친구").
 * 비어 있으면 git이 커밋을 거절해 기록 · 노트를 저장소에 남기지 못하므로, 사용자가 계정에서 적기 전까지 이것을 쓴다.
 * git 설정 파일은 고치지 않고 이 서버가 부르는 git에만 환경 변수로 준다
 */
let fallbackIdentity: { name: string; email: string } | null = null
export function setFallbackIdentity(id: { name: string; email: string } | null): void { fallbackIdentity = id }
export function getFallbackIdentity(): { name: string; email: string } | null { return fallbackIdentity }
/**
 * 계정 › 커밋 이름 창에서 적은 이름 (11/19 피드백 22:11 「앱으로 하는 git 활동에만」): 앱 설정(config.yaml gitIdentity)에 두고
 * 이 서버의 git과 앱 안 에이전트 대화에만 쓴다. git 전체 설정은 바꾸지 않는다. 적어 두면 GitHub 로그인이 덮지 않는다
 */
let appIdentity = false
export function setAppIdentity(id: { name: string; email: string } | null): void { fallbackIdentity = id; appIdentity = !!id }
export const hasAppIdentity = (): boolean => appIdentity
/**
 * 앱 저장소와 앱 고치기의 작업 폴더에서 하는 커밋의 이메일 (12/28 피드백 「PR 합치기」, appEmail.ts). 저장소가 공개이고, PR을 합치면 GitHub가 커밋의 이메일을 합친 글에 Co-authored-by로 적는다.
 * 계정 › 커밋 이름과 git 설정의 이메일보다 앞선다. 이름은 그대로 둔다. file = 같은 이메일을 적은 git 설정 파일 (agentGitEnv가 가리킨다)
 */
let publicEmail: { roots: string[]; email: string; file?: string } | null = null
export function setPublicEmail(v: { roots: string[]; email: string; file?: string } | null): void { publicEmail = v }
/** 에이전트의 git이 읽어야 하는 그 파일. 대화의 벽이 이 파일 하나를 읽게 연다 (envFolders.ts wallForRun) */
export const publicEmailFile = (): string[] => (publicEmail?.file ? [publicEmail.file] : [])
const inPublic = (dir: string): boolean => !!publicEmail?.roots.some((r) => { const at = path.resolve(dir); return at === r || at.startsWith(r + path.sep) })
/** 이 서버가 부르는 git의 이름 · 이메일. dir = 커밋하는 폴더 */
export const gitIdentityEnv = (dir?: string): Record<string, string> => ({
  ...(fallbackIdentity && { GIT_AUTHOR_NAME: fallbackIdentity.name, GIT_AUTHOR_EMAIL: fallbackIdentity.email, GIT_COMMITTER_NAME: fallbackIdentity.name, GIT_COMMITTER_EMAIL: fallbackIdentity.email }),
  ...(publicEmail && dir !== undefined && inPublic(dir) && { GIT_AUTHOR_EMAIL: publicEmail.email, GIT_COMMITTER_EMAIL: publicEmail.email }),
})

const EMAIL_KEYS = ['user.email', 'author.email', 'committer.email']
/** git의 조건 `gitdir:`에 적을 무늬: 폴더 이름의 무늬 글자는 글자 그대로 (윈도우의 \는 /로) */
const under = (root: string) => `${(path.sep === '\\' ? root.replace(/\\/g, '/') : root).replace(/[\\*?[]/g, '\\$&')}/`
/**
 * 에이전트 프로세스에 주는 이름 · 이메일. 한 프로세스가 여러 저장소에 커밋하므로 이메일은 환경 변수로 고정하지 않는다 (환경 변수는 git 설정을 이긴다. 12/28 독립 검토):
 * 계정 › 커밋 이름의 이메일을 git 설정으로 주고, 커밋하는 저장소가 앱 저장소 · 작업 폴더면 그 뒤에 읽는 파일(publicEmail.file)의 이메일이 이긴다.
 * git은 커밋할 때마다 그 파일을 읽으므로, 띄운 뒤에 찾은 계정도 바로 쓴다.
 * - count: GIT_CONFIG_COUNT. Claude Code의 격리는 이 뒤에 제 것을 이어 붙이고 GIT_CONFIG_PARAMETERS는 덮어쓴다
 * - parameters: GIT_CONFIG_PARAMETERS. Codex · Gemini는 이름에 KEY가 든 변수를 뺄 수 있고, GIT_CONFIG_KEY_n이 빠지면 git이 모두 실패한다
 */
export function agentGitEnv(how: 'count' | 'parameters', base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  if (!publicEmail) return gitIdentityEnv()
  const { file, email } = publicEmail
  // 파일을 쓰지 못했으면 저장소를 가려 줄 길이 없다: 어디에 커밋하든 이 이메일로 고정한다. 연구 저장소에도 적히지만, 실제 이메일이 공개되는 것보다 낫다
  if (!file) return { ...gitIdentityEnv(), GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_EMAIL: email }
  const mine = fallbackIdentity, set = [
    ...(mine ? EMAIL_KEYS.map((k) => [k, mine.email] as const) : []),
    ...publicEmail.roots.map((r) => [`includeIf.gitdir${process.platform === 'linux' ? '' : '/i'}:${under(r)}.path`, file] as const),
  ]
  const who = { ...(mine && { GIT_AUTHOR_NAME: mine.name, GIT_COMMITTER_NAME: mine.name }), GIT_AUTHOR_EMAIL: undefined, GIT_COMMITTER_EMAIL: undefined }
  if (how === 'parameters') {
    const quote = (s: string) => `'${s.replace(/['!]/g, `'\\$&'`)}'`
    return { ...who, GIT_CONFIG_PARAMETERS: [...(base.GIT_CONFIG_PARAMETERS ? [base.GIT_CONFIG_PARAMETERS] : []), ...set.map(([k, v]) => `${quote(k)}=${quote(v)}`)].join(' ') }
  }
  const had = Number(base.GIT_CONFIG_COUNT) || 0
  return { ...who, GIT_CONFIG_COUNT: String(had + set.length), ...Object.fromEntries(set.flatMap(([k, v], i) => [[`GIT_CONFIG_KEY_${had + i}`, k], [`GIT_CONFIG_VALUE_${had + i}`, v]])) }
}

/**
 * 앱 안에서 GitHub로 로그인했으면 그 열쇠 (githubAccount.ts, 11/8). github.com과 주고받는 git이 이것으로 붙는다.
 * git 설정 파일에 적지 않고 이 서버가 부르는 git에만 환경 변수(GIT_CONFIG_*)로 머리글을 준다: 맥 키체인 · gh 로그인은 그대로
 */
let githubHeader: string | null = null
let githubTokenValue: string | null = null
export function setGithubToken(token: string | null): void {
  githubTokenValue = token
  githubHeader = token ? `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` : null
}
/** 앱 안 GitHub 로그인의 열쇠 (개인 저장소가 비공개인지 물을 때, personalRepo.ts githubVisibility) */
export const appGithubToken = (): string | null => githubTokenValue
const authEnv = (): Record<string, string> => githubHeader
  ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: githubHeader }
  : {}

/** 에이전트가 쓰는 작업 폴더의 git을 격리로 감싼다 (gitBox.ts). 앞에 붙일 프로그램과 인자를 돌려준다 */
type GitBox = (dir: string, args: string[]) => { file: string; args: string[]; error?: (e: unknown) => Error } | undefined
let box: GitBox | undefined
export function setGitBox(b: GitBox | undefined): void { box = b }

/** 값을 다음 자리에 받는 git의 전역 옵션 (`--git-dir=값`처럼 붙인 것은 한 자리다) */
const VALUED = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env', '--attr-source'])
const CHOSEN = new Set(['--ignore-submodules', '--recurse-submodules', '--no-recurse-submodules'])
/**
 * 하위 저장소 안에서 git을 돌리지 않게 한다 (명세 138, 12/25): status · diff · fetch · pull은 그 안에서 git을 또 부르고, 그 git은 하위 저장소의 설정에 적힌 프로그램을 돌린다.
 * 설정(diff.ignoreSubmodules)으로는 대화가 고칠 수 있는 .gitmodules를 이기지 못해 인자로 넘긴다. 하위 저장소의 커밋이 바뀐 것은 전처럼 보이고, 그 안의 커밋하지 않은 고침은 보이지 않는다.
 * add에는 이런 인자가 없다: 폴더를 넘기는 곳은 withoutInner로 뺀다
 */
export function stayOut(args: string[]): string[] {
  let i = 0
  while (args[i]?.startsWith('-')) i += VALUED.has(args[i]!) ? 2 : 1
  const flag = args[i] === 'status' || args[i] === 'diff' ? '--ignore-submodules=dirty' : args[i] === 'fetch' || args[i] === 'pull' ? '--no-recurse-submodules' : undefined
  const end = args.indexOf('--', i), names = args.slice(i + 1, end < 0 ? undefined : end).map((a) => a.split('=')[0]!)
  return flag && !names.some((n) => CHOSEN.has(n)) ? [...args.slice(0, i + 1), flag, ...args.slice(i + 1)] : args
}
/** `ls-files -s -z`의 출력에서 하위 저장소로 등록된 경로 */
export const gitlinksIn = (listed: string): string[] => listed.split('\0').filter((l) => l.startsWith('160000 ')).map((l) => l.slice(l.indexOf('\t') + 1))
/** 이 경로들 안에 등록된 하위 저장소 (저장소 맨 위 기준) */
export const innerIn = async (root: string, paths: string[]): Promise<string[]> => gitlinksIn(await git(root, ['ls-files', '-s', '-z', '--full-name', '--', ...paths]))
/** 하위 저장소를 빼는 경로 무늬 (add에 덧붙인다) */
export const withoutInner = (links: string[]): string[] => links.map((p) => `:(top,exclude,literal)${p}`)

const run = (given: string[], o: GitOptions) => {
  // 격리로 감싼 git(앱 고치기의 clone)은 전과 같다: 다른 프로그램을 띄우지 못한다
  const b = given[0] === '-C' && given[1] ? box?.(given[1], given.slice(2)) : undefined, args = b ? given : stayOut(given), r = plain(args, o)
  return { ...r, ...(b && { file: b.file, args: [...b.args, ...r.args], error: b.error }) }
}
const plain = (args: string[], o: GitOptions) => ({
  file: 'git',
  timeout: o.timeout ?? GIT_TIMEOUT.remote,
  maxBuffer: o.maxBuffer ?? 64 * MB,
  env: { ...(o.unsetEnv ? Object.fromEntries(Object.entries(process.env).filter(([k]) => !o.unsetEnv?.includes(k))) : process.env), GIT_TERMINAL_PROMPT: '0', ...gitIdentityEnv(args[0] === '-C' ? args[1] : undefined), ...authEnv(), ...o.env },
  // 한글 · 비ASCII 경로를 따옴표 · 8진수로 감싸지 않고 그대로 받는다 (안정성 검토 #2): 감싼 이름으로는 파일을 찾지 못해
  // 기록 올리기에서 빠지거나(blobOf) 보호 검사를 지나쳐(existsSync) 덮어썼다. 모든 git 호출이 여기를 지나므로 한 곳에서 끈다
  args: ['-c', 'core.quotepath=false', ...args],
})

/** 격리로 감싼 git의 오류에는 격리 규칙이 통째로 든다: 보통 git처럼 보이게 줄인다 */
const short = (r: { file: string; args: string[]; error?: (e: unknown) => Error }) => (e: unknown): never => {
  if (r.error) throw r.error(e)
  if (r.file !== 'git' && e instanceof Error) e.message = e.message.replace([r.file, ...r.args.slice(0, 2)].join(' '), '(sandboxed)')
  throw e
}

/** git args (작업 폴더 없이: clone · merge-file). 출력을 그대로 돌려준다. 실패하면 execFile의 오류(stderr 포함)를 그대로 던진다 */
export async function gitRun(args: string[], o: GitOptions = {}): Promise<string> {
  const r = run(args, o), opts = { timeout: r.timeout, maxBuffer: r.maxBuffer, env: r.env }
  if (o.input === undefined) return (await exec(r.file, r.args, opts).catch(short(r))).stdout
  return new Promise<string>((resolve, reject) => {
    const p = execFile(r.file, r.args, opts, (e, out) => (e ? reject(e) : resolve(out)))
    p.stdin?.on('error', () => {}) // git이 입력을 다 읽기 전에 끝나면 EPIPE: 까닭은 위의 결과에 있다 (gitBox.ts와 같음)
    p.stdin?.end(o.input)
  }).catch(short(r))
}

/**
 * 에이전트의 작업 폴더에서 다른 저장소로 받을 때 붙일 인자: 보내는 쪽 git(upload-pack)도 그 폴더의 격리 안에서 돈다. 격리가 없으면 빈 배열
 * (fetch를 부르는 git은 받는 저장소의 것이라 감싸지 않는다)
 */
export function sendBoxed(dir: string): string[] {
  const b = box?.(dir, ['upload-pack'])
  return b ? [`--upload-pack=${[b.file, ...b.args, 'upload-pack'].map((a) => `'${a.replace(/'/g, `'\\''`)}'`).join(' ')}`] : []
}

/** 제 .git 폴더에 commondir이 있으면 git이 다른 저장소에 쓴다. git이 만드는 일은 없으니(worktree의 .git은 파일이다) 돌리지 않는다 (12/22 명세 58) */
function notMoved(root: string): void {
  const at = path.join(root, '.git', 'commondir')
  if (fs.existsSync(at)) throw new Error(`git not run: ${at} points to another repository`)
}

/** git -C root args. 앞뒤 공백을 뗀 출력. -z 출력은 첫 항목 앞 공백(status의 ' M')도 뜻이 있어 그대로 */
export async function git(root: string, args: string[], o: GitOptions = {}): Promise<string> {
  notMoved(root)
  const out = await gitRun(['-C', root, ...args], o)
  return args.includes('-z') ? out : out.trim()
}

/** git -C root args의 출력을 바이트 그대로 (파일 내용) */
export async function gitBuffer(root: string, args: string[], o: GitOptions = {}): Promise<Buffer> {
  notMoved(root)
  const r = run(['-C', root, ...args], o)
  return (await exec(r.file, r.args, { timeout: r.timeout, maxBuffer: r.maxBuffer, env: r.env, encoding: 'buffer' }).catch(short(r))).stdout
}

/**
 * 이 컴퓨터에서 git을 부를 수 있는가 (12/1 처음 만드는 라이브러리를 git 저장소로). 없어도 되는 일(새 폴더의 git init)을 하기 전에 본다.
 * 맥의 /usr/bin/git은 명령줄 도구가 없으면 설치 창을 띄우는 껍데기라 부르지 않고, 창을 띄우지 않는 xcode-select -p로 도구가 있는지 본다.
 * PATH의 다른 git(Homebrew 등)이 먼저면 그것을 쓴다.
 * xcode-select의 답은 30초 쥔다 (기록을 쓸 때마다 · 첫 화면마다 프로세스를 띄우지 않게). 시간 한도를 넘기면 전에 본 답을 쓴다:
 * 한 번 느렸다고 실제 저장소를 「git 없음」으로 보이지 않게
 */
let xcodeTools: { at: number; ok: boolean } | null = null
const XCODE_TOOLS_MS = 30_000
export async function gitUsable(envPath = process.env.PATH ?? process.env.Path ?? '', platform: NodeJS.Platform = process.platform): Promise<boolean> {
  const names = platform === 'win32' ? ['git.exe', 'git.cmd', 'git'] : ['git']
  const found = envPath.split(platform === 'win32' ? ';' : ':').filter(Boolean).flatMap((d) => names.map((n) => path.join(d, n))).find((f) => { try { return fs.statSync(f).isFile() } catch { return false } })
  if (!found) return false
  if (platform !== 'darwin' || found !== '/usr/bin/git') return true
  if (xcodeTools && Date.now() - xcodeTools.at < XCODE_TOOLS_MS) return xcodeTools.ok
  const ok = await exec('/usr/bin/xcode-select', ['-p'], { timeout: GIT_TIMEOUT.read }).then(() => true, (e: { killed?: boolean }) => (e.killed && xcodeTools ? xcodeTools.ok : false))
  xcodeTools = { at: Date.now(), ok }
  return ok
}
