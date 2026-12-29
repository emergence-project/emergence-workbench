/**
 * 격리에 든 앱 고치기 대화의 작업 폴더(clone)에서 앱이 부르는 git을 좁은 격리 안에서 돌린다 (명세 58 PR 4, 12/22 독립 검토 「높음」 둘).
 * 작업 폴더는 에이전트가 마음대로 쓴다. 격리 밖의 git은 거기 심어 둔 것을 따라간다: 하위 저장소의 설정에 적힌 프로그램을 돌리고, refs를 가리키는 링크를 따라 앱 저장소의 브랜치를 옮긴다.
 * 길을 하나씩 막지 않고 git이 할 수 있는 일을 줄인다:
 * - 쓰기는 그 작업 폴더만 (제 `.git`의 설정 · 훅 자리는 빼고).
 * - GitHub와 주고받지 않는 git은 git 말고 다른 프로그램을 띄우지 못하고, 인터넷을 쓰지 못하고, 앱 설정과 홈의 열쇠를 읽지 못한다.
 * - GitHub와 주고받는 git(push · fetch origin)은 로그인이 있어야 해서 인터넷 · 프로그램 · git의 로그인 자리(LOGIN)를 연다. 작업 폴더의 파일과 하위 저장소는 보지 않게 한다.
 *   연 자리를 링크로 가리키면 git이 그 글을 오류에 적으므로, 오류는 정해 둔 줄만 돌려준다 (netError). 오류 글은 에이전트에게 간다.
 * Claude Code가 스스로 부르는 git도 같다: PATH 맨 앞의 boxbin/git이 이 격리로 돌린다.
 */
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { homeDenied } from './agentSandbox.js'
import { boxedClone } from './appBox.js'
import { isInside } from './fsutil.js'
import { setGitBox } from './git.js'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'boxbin')
const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
/** 그 git 스크립트 하나 (적힌 자리와 실제 자리). 에이전트의 명령도 PATH에서 이것을 먼저 만나므로 대화의 벽이 이 파일은 읽게 연다 (envFolders.ts wallFor). 닫혀 있으면 sh · node가 부르는 git이 거기서 멈춘다 */
export const GIT_WRAPPER = [...new Set([path.join(BIN, 'git'), real(path.join(BIN, 'git'))])]
const q= (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`
const under = (p: string) => `(subpath ${q(p)})`

/** 제 .git에서 쓰지 못하는 자리 (agentSandbox.ts GIT_KEPT와 같은 까닭). 맥의 파일 이름은 대소문자를 가리지 않는다 */
const KEPT = ['hooks', 'config', 'config\\.lock', 'config\\.worktree', 'commondir', 'modules', 'info']
const anyCase = (s: string) => s.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const regex = (s: string) => `(regex ${JSON.stringify(s).replace(/^"/, '#"').replace(/\\\\/g, '\\')})`
const DOT_GIT = anyCase('.git').replace('.', '\\.')
/** 커밋이 쓰는 본체의 폴더와, 제 git 폴더 바로 아래의 파일. 이름을 하나씩 적는다: 폴더를 본체로 꾸미고 그 안의 잠긴 파일로 링크를 걸어도 쓰지 못하게 */
const BODY = ['objects', 'refs', 'logs', 'reftable']
// 커밋을 끝낼 때 지우는 것까지 (git 2.54 builtin/commit.c · sequencer.c sequencer_post_commit_cleanup). merge · cherry-pick · rebase 중에는 git이 고른 파일만의 커밋을 거절하므로 그 표시(MERGE_HEAD · CHERRY_PICK_HEAD)는 없다
const BODY_FILES = '(HEAD|index|COMMIT_EDITMSG|AUTO_MERGE|SQUASH_MSG|MERGE_MSG|REVERT_HEAD|next-index-[0-9]+|sharedindex[._][^/]+)(\\.lock)?'

/** git이 저절로 하는 일 가운데 작업 폴더의 것을 따라가는 것을 끈다. 서명은 열쇠를 읽어야 해서 하지 않는다 (격리 안의 커밋도 같다) */
export const QUIET = ['core.fsmonitor=false', 'core.hooksPath=/dev/null', 'submodule.recurse=false', 'fetch.recurseSubmodules=false', 'push.recurseSubmodules=no', 'gc.auto=0', 'maintenance.auto=false', 'commit.gpgSign=false']
  .flatMap((c) => ['-c', c])

/** 이 컴퓨터의 git: 맥의 /usr/bin/git은 진짜를 찾아 돌리는 껍데기라 진짜 자리를 쓴다 */
let found: { git: string; dir: string } | undefined
export function gitHere(): { git: string; dir: string } {
  if (!found) {
    const dir = real(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim())
    found = { dir, git: real(path.join(dir, 'git')) }
  }
  return found
}

/** git이 로그인할 때 읽는 홈의 자리: GitHub와 주고받을 때만 연다 */
const LOGIN = ['.ssh', '.config/gh', '.git-credentials', '.config/git', '.netrc', 'Library/Keychains']

/** GitHub와 주고받는 git의 오류에서 돌려줄 줄: 거절된 브랜치, GitHub가 보낸 말, 연결 · 로그인 실패. 나머지는 읽어서는 안 되는 파일의 글일 수 있다 */
const NET_LINE = /^(?: ! \[(?:remote )?rejected\] |remote: |fatal: (?:unable to access 'https?:|Authentication failed for 'https?:|could not read (?:Username|Password) for 'https?:|Could not read from remote repository|couldn't find remote ref )|ssh: |git@[\w.-]+: Permission denied)/
export function netError(e: unknown): Error {
  const text = e && typeof e === 'object' && 'stderr' in e ? String(e.stderr) : ''
  const lines = text.split('\n').filter((l) => NET_LINE.test(l))
  return new Error(`git could not exchange with the remote repository.\n${lines.length ? lines.join('\n') : 'Its output is not shown, because it may quote files outside the work folder.'}`)
}

/** 격리 규칙 글. net = GitHub와 주고받는 git. shell = 앱 저장소에서 받는 fetch: git이 보내는 쪽 git을 sh로 띄운다. run = git 말고 돌릴 명령 하나. also = 함께 쓸 폴더. wall = 대화의 벽: 읽기도 그 대화가 읽는 곳만 (codexCommit.ts). body = 작업 폴더 밖에 있는 제 git 폴더와 본체 (agentSandbox.ts ownGitDirs) */
export function gitProfile(dir: string, configDir: string, o: { net?: boolean; shell?: boolean; run?: string; also?: string; body?: { gitDir: string; commonDir: string }; wall?: { closed: string[]; opened: string[] } } = {}): string {
  const at = real(dir), git = gitHere(), home = os.homedir()
  // 본체는 통째로 열지 않는다: 커밋이 쓰는 자리만 실제 자리로 연다. 에이전트가 쓸 수 있는 폴더를 본체로 꾸며도, 거기 둔 링크나 그 안의 다른 저장소에는 쓰지 못한다
  const body = o.body && { own: real(o.body.gitDir), common: real(o.body.commonDir) }
  const login = LOGIN.map((p) => path.join(home, p)), secret = homeDenied().filter((p) => !o.net || !login.some((l) => p === l || p.startsWith(l + path.sep)))
  const open = [at, ...(o.also ? [real(o.also)] : [])]
  return ['(version 1)', '(allow default)', '(deny file-write*)',
    `(allow file-write* ${open.map(under).join(' ')} (literal "/dev/null"))`,
    ...(body ? [
      `(allow file-write* ${[...new Set([body.own, body.common])].flatMap((d) => BODY.map((n) => under(path.join(d, n)))).join(' ')} ${under(path.join(body.own, 'sequencer'))} ${regex(`^${literal(body.own)}/${BODY_FILES}$`)} ${regex(`^${literal(body.common)}/packed-refs(\\.lock|\\.new)?$`)})`,
      `(deny file-write* ${[...new Set([body.own, body.common])].flatMap((d) => [regex(`^${literal(d)}/(${[...KEPT, 'gitdir'].map(anyCase).join('|')})(/|$)`), regex(`^${literal(d)}/(.*/)?${DOT_GIT}(/|$)`)]).join(' ')})`,
    ] : []),
    `(deny file-write* ${regex(`^${literal(at)}/${DOT_GIT}/(${KEPT.map(anyCase).join('|')})(/|$)`)})`,
    // 벽: 닫고, 여는 곳을 열고, 그 안의 열쇠 · 앱 설정은 아래 줄이 다시 닫는다. 무늬로 적은 닫는 곳은 통째로 닫는 임시 폴더 안이다
    ...(o.wall ? [`(deny file-read-data ${o.wall.closed.filter((p) => !p.includes('*')).map(under).join(' ')})`, `(allow file-read-data ${o.wall.opened.map(under).join(' ')})`] : []),
    `(deny file-read-data ${[real(configDir), ...secret].map(under).join(' ')})`,
    `(allow file-read-data ${[...open, ...(body ? [body.own, body.common] : [])].map(under).join(' ')})`,
    ...(o.net ? [] : [
      '(deny network*)',
      '(deny process-exec*)',
      `(allow process-exec* (literal ${q(o.run ?? git.git)}) (literal ${q(git.git)}) ${under(git.dir)}${o.shell ? ' (literal "/bin/sh") (literal "/bin/bash")' : ''})`,
    ])].join('\n')
}

let config: string | undefined
/** 이 폴더의 일을 격리로 돌리는가: 대화의 작업 폴더(<설정 폴더>/agent-worktrees/<대화>)만. 앱 저장소 · 연구 저장소의 git은 전과 같다. 이 서버가 이미 격리 안이면(에이전트가 돌리는 시험) 자식도 그 안이다: 격리를 겹쳐 띄울 수 없다 */
const boxed = (dir: string): string | undefined => (config && process.env.SANDBOX_RUNTIME !== '1' && real(path.dirname(dir)) === path.join(real(config), 'agent-worktrees') && !path.basename(dir).startsWith('.clone-') && boxedClone(dir) ? config : undefined)
const subcommand = (args: string[]) => { let i = 0; while (args[i] === '-c') i += 2; return args[i] }

/** git이 돌 때마다 그 폴더를 보고 격리로 감싼다 (git.ts). 앱이 켜질 때 스위치와 함께 켠다 (server.ts) */
export function useGitBox(configDir: string | undefined): void {
  config = configDir
  setGitBox(configDir === undefined ? undefined : (dir, args) => {
    const at = boxed(dir)
    if (!at) return undefined
    const sub = subcommand(args), net = sub === 'push' || (sub === 'fetch' && args.includes('origin'))
    return { file: '/usr/bin/sandbox-exec', args: ['-p', gitProfile(dir, at, { net, shell: sub === 'fetch' }), gitHere().git, ...QUIET], ...(net && { error: netError }) }
  })
}

/** Claude Code가 스스로 부르는 git을 같은 격리로 (agentRunner.ts의 env) */
export function gitBoxEnv(dir: string, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const at = boxed(dir)
  return at ? { PATH: `${BIN}:${env.PATH ?? ''}`, RW_GIT_BOX: gitProfile(dir, at), RW_GIT_REAL: gitHere().git } : {}
}

/** 작업 폴더의 파일을 바꾸는 명령 하나를 같은 격리 안에서 (rm · mv · tee): 확인한 뒤 링크로 바꿔 놓아도 폴더 밖은 바뀌지 않는다 */
function change(dir: string, at: string, run: string, args: string[], o: { also?: string; input?: string | Buffer } = {}): Promise<void> {
  return new Promise((ok, fail) => {
    const p = execFile('/usr/bin/sandbox-exec', ['-p', gitProfile(dir, at, { run, ...(o.also && { also: o.also }) }), run, ...args], { cwd: '/', timeout: 120_000 }, (e) => (e ? fail(e) : ok()))
    // 명령이 글을 다 읽기 전에 끝나면 EPIPE가 난다. 듣는 곳이 없으면 서버가 꺼진다. 명령의 실패는 위의 콜백이 알린다
    p.stdin?.on('error', () => {})
    p.stdin?.end(o.input ?? '')
  })
}

/** 작업 폴더의 파일들을 지운다 */
export async function removeIn(dir: string, files: string[]): Promise<void> {
  const at = boxed(dir)
  if (!at) { for (const f of files) fs.rmSync(path.join(dir, f), { force: true }); return }
  for (let i = 0; i < files.length; i += 500) await change(dir, at, '/bin/rm', ['-f', '--', ...files.slice(i, i + 500).map((f) => path.join(dir, f))])
}

/** 작업 폴더에 파일 하나를 쓴다. mode를 주면 그 모드로 둔다 (있던 파일을 덮으면 옛 모드가 남는다) */
export async function writeIn(dir: string, file: string, text: string | Buffer, mode?: '644' | '755'): Promise<void> {
  const to = path.join(dir, file), at = boxed(dir)
  if (!at) {
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text)
    if (mode) fs.chmodSync(to, mode)
    return
  }
  await change(dir, at, '/bin/mkdir', ['-p', '--', path.dirname(to)])
  await change(dir, at, '/usr/bin/tee', ['--', to], { input: text })
  if (mode) await change(dir, at, '/bin/chmod', [mode, to])
}

/**
 * 작업 폴더의 파일 하나를 읽는다 (서버가 읽어 에이전트나 화면에 내줄 때). 링크와 폴더 밖의 것은 읽지 않는다: undefined.
 * 본 뒤에 링크로 바꿔 놓을 수 있으므로, 격리에 든 폴더면 에이전트가 읽지 못하는 곳을 함께 막은 격리 안에서 읽는다
 */
export function readIn(dir: string, file: string): Buffer | undefined {
  const from = path.join(dir, file), at = boxed(dir)
  try {
    if (!fs.lstatSync(from).isFile() || !isInside(real(dir), real(from))) return undefined
    return at ? execFileSync('/usr/bin/sandbox-exec', ['-p', gitProfile(dir, at, { run: '/bin/cat' }), '/bin/cat', '--', from], { cwd: '/', timeout: 10_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }) : fs.readFileSync(from)
  } catch { return undefined }
}

/** 격리에 든 작업 폴더인가: 그 폴더의 설정을 읽어 프로그램을 띄우는 다른 에이전트(Gemini)는 여기서 돌리지 않는다 */
export const inGitBox = (dir: string): boolean => boxed(dir) !== undefined

/** 폴더를 옮긴다: from과 to 가운데 하나는 작업 폴더, 하나는 앱이 만든 임시 폴더(stage) 안 */
export async function moveIn(dir: string, stage: string, from: string, to: string): Promise<void> {
  const at = boxed(dir)
  if (!at) { fs.renameSync(from, to); return }
  await change(dir, at, '/bin/mv', ['--', from, to], { also: stage })
}
