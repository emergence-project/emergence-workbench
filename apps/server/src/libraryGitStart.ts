// 설정 › 라이브러리 관리의 「git 저장소로 시작」 (12/1, #908 후속): git 저장소가 아닌 라이브러리를 사용자가 누를 때만 로컬 git 저장소로 만들고 첫 커밋을 한다.
// 원격 · 올리기는 하지 않는다. 무엇을 담고 빼는지는 libraryGitPlan.ts (미리보기와 같은 계산).
//
// 이 기능은 어떤 차례에서도 자기가 만들지 않은 것을 지우거나 덮지 않는다 (12/1 독립 검토):
// - 라이브러리의 git 폴더 자리는 지우지 않는다. 저장소는 임시 폴더에서 init · add · commit까지 다 만든 뒤,
//   라이브러리 안의 유일한 이름(.rw-git-start-<난수>, 표시 파일을 둠)으로 들여와 git 폴더 자리가 비어 있을 때만 한 번에 놓는다.
// - 실패하면 임시 폴더와 그 유일한 이름만 치운다. 서버가 도중에 꺼져 남은 유일한 이름의 폴더는 이름 꼴과 표시 파일이 맞을 때만 다음에 누를 때 치운다.
// - 사용자의 .gitignore는 저장소를 놓은 뒤에 뒤에 붙이기만 한다(읽은 뒤 바뀌었으면 쓰지 않는다). 되돌릴 것이 없다.
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git, gitRun, gitUsable, GIT_TIMEOUT } from './git.js'
import { broadFolder, errorField, planFor, reasonOf, shownPlan, STAGE_NAME, type FullPlan, type PlanOptions, type StartPlan } from './libraryGitPlan.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

const BIG_BUFFER = 256 * 1024 * 1024
/** 유일한 이름의 폴더 안에 두는 표시 파일: 이것이 있어야 이 기능이 만든 폴더로 본다 */
const MARK_FILE = 'rw-library-git-start.json'
const MARK_BY = 'emergence-workbench library git start'
/** 다른 컴퓨터 · 알 수 없는 프로세스가 만든 표시는 이만큼 지나야 남은 것으로 본다 */
const STALE_MS = 60 * 60_000

type Step = 'checked' | 'planned' | 'inited' | 'added' | 'committed' | 'reserved'
export interface StartOptions extends PlanOptions {
  /** 시험이 단계 사이에 끼어드는 자리 */
  hooks?: Partial<Record<Step, () => void | Promise<void>>>
}
export interface Started { files: number; ignoreWritten: boolean }

/** 지금 시작하는 라이브러리 (두 번 누름 막기) */
const running = new Set<string>()
/** 지금 이 서버가 쓰는 유일한 이름의 폴더 (남은 것으로 보고 치우지 않게) */
const active = new Set<string>()
let waiters: (() => void)[] = []
let blocker: (() => boolean) | null = null
/** 같은 폴더에 git init을 하는 다른 일(계정 동기화, routes/account.ts)이 도는 중인지 알리는 함수를 건다 */
export function setLibraryStartBlocker(f: (() => boolean) | null): void { blocker = f }
/** 시작하는 중이면 끝날 때까지 기다린다 (계정 동기화가 그동안 같은 폴더를 건드리지 않게) */
export function libraryStartIdle(): Promise<void> {
  return running.size ? new Promise((resolve) => { waiters.push(resolve) }) : Promise.resolve()
}

const refuse = (ko: string, en: string, status = 409) => new WorkbenchError(status, t(ko, en))
const codeOf = (e: unknown): string => String(errorField(e, 'code') ?? '')

/** 시작할 수 없으면 그 까닭 (WorkbenchError). 시작할 수 있으면 라이브러리의 실제 경로 */
async function checkStartable(library: string | undefined, home?: string): Promise<string> {
  if (!library || !fs.existsSync(library)) throw refuse('라이브러리 폴더가 없습니다.', 'There is no library folder.', 404)
  const lib = fs.realpathSync.native(library)
  if (!fs.statSync(lib).isDirectory()) throw refuse('라이브러리 경로가 폴더가 아닙니다.', 'The library path is not a folder.')
  const broad = broadFolder(lib, home)
  if (broad) throw refuse(`라이브러리 경로가 ${broad}라 통째로 git 저장소로 시작하지 않습니다. 계정 › 공용 라이브러리에서 그 안의 폴더를 골라 주세요.`, `The library path is ${broad}, so it is not started as a Git repository as a whole. Pick a folder inside it in Account › Shared library.`)
  if (!await gitUsable()) throw refuse('이 컴퓨터에서 git을 쓸 수 없습니다.', 'Git is not available on this computer.')
  // 링크(끊어진 것 포함) · 파일 · 폴더 어느 것이든 그 이름이 있으면 건드리지 않는다
  const dot = fs.lstatSync(path.join(lib, '.git'), { throwIfNoEntry: false })
  if (dot?.isDirectory() && !fs.readdirSync(path.join(lib, '.git')).length) throw refuse('라이브러리에 빈 .git 폴더가 있어 시작하지 않습니다. 그 빈 폴더를 직접 지운 뒤 다시 눌러 주세요.', 'The library has an empty .git folder, so nothing is started. Delete that empty folder yourself and try again.')
  if (dot) throw refuse('이미 git 저장소입니다 (.git이 있음).', 'It is already a Git repository (.git exists).')
  // 다른 저장소 안인지: 「저장소가 아님」이라는 답일 때만 밖으로 본다 (시간 초과 · safe.directory 같은 오류를 밖으로 읽지 않는다)
  const outside = await git(lib, ['rev-parse', '--show-toplevel'], { timeout: GIT_TIMEOUT.read, env: { LC_ALL: 'C', LANGUAGE: 'C' } }).then(() => false, (e: unknown) => {
    if (/not a git repository/i.test(String(errorField(e, 'stderr') ?? ''))) return true
    throw refuse(`다른 git 저장소 안인지 확인하지 못해 시작하지 않습니다: ${reasonOf(e, [lib])}`, `Couldn't check whether the folder is inside another Git repository, so nothing is started: ${reasonOf(e, [lib])}`)
  })
  if (!outside) throw refuse('다른 git 저장소 안의 폴더라 저장소를 따로 만들지 않습니다.', 'The folder is inside another Git repository, so no separate repository is made.')
  return lib
}

/** 유일한 이름의 폴더가 이 기능의 것인가: 비었으면 empty, 표시 파일이 맞으면 그 표시, 아니면 null (건드리지 않는다) */
function markOf(dir: string): 'empty' | { pid: number; host: string; at: number } | null {
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return null
  if (!fs.readdirSync(dir).length) return 'empty'
  if (!fs.lstatSync(path.join(dir, MARK_FILE), { throwIfNoEntry: false })?.isFile()) return null
  try {
    const m: unknown = JSON.parse(fs.readFileSync(path.join(dir, MARK_FILE), 'utf8'))
    if (!m || typeof m !== 'object' || !('by' in m) || m.by !== MARK_BY) return null
    return { pid: 'pid' in m ? Number(m.pid) : 0, host: 'host' in m ? String(m.host) : '', at: 'at' in m ? Number(m.at) : 0 }
  } catch { return null }
}

/** 이 기능이 만든 유일한 이름의 폴더만 치운다: 라이브러리 바로 아래 · 이름 꼴 · 링크 아님 · (비었거나 표시 파일이 맞음) */
function removeStage(lib: string, dir: string): void {
  if (path.dirname(dir) !== lib || !STAGE_NAME.test(path.basename(dir))) return
  const mark = markOf(dir)
  if (mark === 'empty') fs.rmdirSync(dir)
  else if (mark) fs.rmSync(dir, { recursive: true, force: true })
}

const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true } catch (e) { return codeOf(e) === 'EPERM' } }

/** 도중에 꺼져 남은 유일한 이름의 폴더를 치운다. 다른 곳에서 지금 만드는 중이면 거절한다 */
function sweepStale(lib: string): void {
  for (const name of fs.readdirSync(lib).filter((n) => STAGE_NAME.test(n))) {
    const dir = path.join(lib, name)
    if (active.has(dir)) continue
    const mark = markOf(dir)
    if (!mark) continue
    const stale = mark === 'empty' || mark.pid === process.pid || (mark.host === os.hostname() && !alive(mark.pid)) || Date.now() - mark.at > STALE_MS
    if (!stale) throw refuse('다른 곳에서 이 라이브러리를 git 저장소로 시작하는 중입니다.', 'This library is being started as a Git repository elsewhere.')
    removeStage(lib, dir)
  }
}

class Taken extends Error {}

/**
 * 다 만든 git 폴더(from)를 라이브러리의 git 폴더 자리에 놓는다. 그 자리에 무엇이든 있으면 놓지 않는다(Taken).
 * 맥 · 리눅스: 폴더 만들기는 그 이름이 없을 때만 되므로 먼저 빈 폴더로 자리를 잡고, 그 위로 옮긴다. 옮기기는 대상이 빈 폴더일 때만 되므로
 * 그사이 누가 그 폴더를 채웠으면 실패하고 채운 것은 그대로 남는다. 윈도우: 옮기기가 있는 폴더를 덮지 못하므로 없음을 확인하고 바로 옮긴다
 */
async function place(lib: string, from: string, reserved?: () => void | Promise<void>): Promise<void> {
  const to = path.join(lib, '.git')
  if (process.platform === 'win32') {
    if (fs.lstatSync(to, { throwIfNoEntry: false })) throw new Taken()
    try { fs.renameSync(from, to) } catch (e) { if (fs.lstatSync(to, { throwIfNoEntry: false })) throw new Taken(); throw e }
    return
  }
  try { fs.mkdirSync(to) } catch (e) { if (codeOf(e) === 'EEXIST') throw new Taken(); throw e }
  if (reserved) await reserved()
  try { fs.renameSync(from, to) } catch (e) {
    if (['ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(codeOf(e))) throw new Taken()
    throw refuse(`저장소를 제자리에 놓지 못했습니다(${codeOf(e) || '오류'}). 라이브러리에 빈 .git 폴더가 남았으면 직접 지운 뒤 다시 눌러 주세요.`, `Couldn't put the repository in place (${codeOf(e) || 'error'}). If an empty .git folder is left in the library, delete it yourself and try again.`, 500)
  }
}

/** 놓은 뒤 .gitignore에 줄을 붙인다. 읽은 뒤 바뀌었거나 링크가 되었으면 쓰지 않는다(false). 있던 바이트는 그대로 두고 뒤에만 쓴다 */
function writeIgnore(lib: string, before: Buffer | null, after: Buffer): boolean {
  const file = path.join(lib, '.gitignore')
  try {
    if (before === null) { fs.writeFileSync(file, after, { flag: 'wx' }); return true }
    const fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_APPEND | (fs.constants.O_NOFOLLOW ?? 0))
    try {
      if (!fs.fstatSync(fd).isFile() || !fs.readFileSync(fd).equals(before)) return false
      fs.writeSync(fd, after.subarray(before.length))
      return true
    } finally { fs.closeSync(fd) }
  } catch { return false }
}

/** 미리보기: 시작할 수 있는지 확인하고 계획을 돌려준다 (라이브러리에 쓰지 않는다) */
export async function previewStart(library: string | undefined, o: PlanOptions = {}): Promise<StartPlan> {
  try {
    return shownPlan(await planFor(await checkStartable(library, o.home), o))
  } catch (e) {
    if (e instanceof WorkbenchError) throw e
    throw new WorkbenchError(500, t(`커밋할 파일을 세지 못했습니다: ${reasonOf(e, [library ?? '', os.tmpdir()])}`, `Couldn't count the files to commit: ${reasonOf(e, [library ?? '', os.tmpdir()])}`))
  }
}

/** 임시 폴더에 저장소를 만들고 첫 커밋까지 한다. 라이브러리에는 쓰지 않는다. 만든 git 폴더와 제외 파일의 처음 · 지금 내용 */
async function build(lib: string, tmp: string, plan: FullPlan, hooks: StartOptions['hooks']): Promise<{ gitDir: string; excludeDefault: Buffer; excludeOurs: Buffer }> {
  const repo = path.join(tmp, 'repo')
  await gitRun(['init', '--quiet', '-b', 'main', repo], { timeout: GIT_TIMEOUT.read })
  const gitDir = path.join(repo, '.git')
  const at = ['--git-dir', gitDir, '--work-tree', lib]
  const excludeFile = path.join(gitDir, 'info', 'exclude')
  fs.mkdirSync(path.dirname(excludeFile), { recursive: true })
  const excludeDefault = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile) : Buffer.alloc(0)
  const excludeOurs = Buffer.concat([excludeDefault, Buffer.from(`\n${plan.excludes.join('\n')}\n`, 'utf8')])
  fs.writeFileSync(excludeFile, excludeOurs)
  await hooks?.inited?.()
  await git(lib, [...at, 'add', '--', '.'], { timeout: GIT_TIMEOUT.backup })
  if (plan.ignoreAfter) {
    // 사용자의 .gitignore는 아직 고치지 않고, 커밋에 넣을 내용만 따로 담는다
    const file = path.join(tmp, 'gitignore')
    fs.writeFileSync(file, plan.ignoreAfter)
    const blob = await git(lib, [...at, 'hash-object', '-w', '--path=.gitignore', file], { timeout: GIT_TIMEOUT.read })
    await git(lib, [...at, 'update-index', '--add', '--cacheinfo', `100644,${blob},.gitignore`], { timeout: GIT_TIMEOUT.read })
  }
  const staged = (await git(lib, [...at, 'diff', '--cached', '--name-only', '-z'], { timeout: GIT_TIMEOUT.remote, maxBuffer: BIG_BUFFER })).split('\0').filter(Boolean)
  const want = new Set(plan.ignoreAfter ? [...plan.kept, '.gitignore'] : plan.kept)
  if (staged.length !== want.size || staged.some((f) => !want.has(f))) throw refuse('확인한 뒤 라이브러리 파일이 바뀌어 시작하지 않았습니다. 다시 확인해 주세요.', 'Library files changed after the check, so nothing was started. Check again.')
  await hooks?.added?.()
  await git(lib, [...at, 'commit', '--quiet', '-m', 'Start the library repository from Emergence Workbench'], { timeout: GIT_TIMEOUT.backup })
  // 옮긴 뒤에도 맞도록 작업 폴더 경로가 설정에 적히지 않았는지 본다
  if (await git(lib, [...at, 'config', '--local', '--get', 'core.worktree'], { timeout: GIT_TIMEOUT.read }).catch(() => '')) throw new Error('core.worktree is set')
  return { gitDir, excludeDefault, excludeOurs }
}

/**
 * git 저장소로 시작. hash는 사용자가 본 미리보기의 지문이고, 지금 계획과 다르면 만들지 않는다(409).
 * 실패하면 이 기능이 만든 임시 폴더와 유일한 이름의 폴더만 치운다: 라이브러리의 다른 것은 지우거나 옮기거나 고치지 않는다
 */
export async function startLibraryGit(library: string | undefined, hash: string, o: StartOptions = {}): Promise<Started> {
  const key = path.resolve(library ?? '')
  if (running.has(key)) throw refuse('이미 git 저장소로 시작하는 중입니다.', 'Already starting the Git repository.')
  if (blocker?.()) throw refuse('계정 동기화가 도는 중입니다. 끝난 뒤 다시 눌러 주세요.', 'Account sync is running. Try again when it finishes.')
  running.add(key)
  let tmp = ''; let lib = ''; let stage = ''
  try {
    lib = await checkStartable(library, o.home)
    await o.hooks?.checked?.()
    sweepStale(lib)
    const plan = await planFor(lib, o)
    if (plan.hash !== hash) throw refuse('미리보기 뒤에 라이브러리가 바뀌어 시작하지 않았습니다. 바뀐 미리보기를 확인하고 다시 눌러 주세요.', 'The library changed after the preview, so nothing was started. Check the new preview and press again.')
    await o.hooks?.planned?.()
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libgit-'))
    const built = await build(lib, tmp, plan, o.hooks)
    await o.hooks?.committed?.()
    // 라이브러리 안으로 들여온다: 유일한 이름의 폴더(표시 파일)를 만들고 그 안에 둔다. 다른 디스크면 옮기지 못해 복사한다
    stage = path.join(lib, `.rw-git-start-${randomBytes(8).toString('hex')}`)
    fs.mkdirSync(stage)
    active.add(stage)
    fs.writeFileSync(path.join(stage, MARK_FILE), JSON.stringify({ by: MARK_BY, pid: process.pid, host: os.hostname(), at: Date.now() }) + '\n', { flag: 'wx' })
    const inside = path.join(stage, 'git')
    try { fs.renameSync(built.gitDir, inside) } catch (e) { if (codeOf(e) !== 'EXDEV') throw e; fs.cpSync(built.gitDir, inside, { recursive: true }) }
    await place(lib, inside, o.hooks?.reserved)
    // 여기부터는 저장소가 놓였다: 아래가 실패해도 지우거나 되돌릴 것이 없다
    const ignoreWritten = plan.ignoreAfter ? writeIgnore(lib, plan.ignoreBefore, plan.ignoreAfter) : true
    if (ignoreWritten) {
      // 빼는 줄이 .gitignore에 들어갔으니 git 폴더의 제외 파일은 처음 내용으로 (우리가 쓴 그대로일 때만)
      try {
        const file = path.join(lib, '.git', 'info', 'exclude')
        if (fs.readFileSync(file).equals(built.excludeOurs)) fs.writeFileSync(file, built.excludeDefault)
      } catch { /* 제외 줄이 남아도 빠지는 것은 같다 */ }
    }
    return { files: plan.files, ignoreWritten }
  } catch (e) {
    if (e instanceof WorkbenchError) throw e
    if (e instanceof Taken) throw refuse('시작하는 사이에 라이브러리에 다른 .git이 생겨 그대로 두었습니다. 이 앱이 만들던 것만 치웠습니다.', 'Another .git appeared in the library meanwhile and was left as it is. Only what this app was making was removed.')
    throw new WorkbenchError(500, t(`git 저장소로 시작하지 못했습니다: ${reasonOf(e, [lib, tmp, library ?? ''])}`, `Couldn't start the Git repository: ${reasonOf(e, [lib, tmp, library ?? ''])}`))
  } finally {
    try { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 임시 폴더는 다음에 치워진다 */ }
    try { if (stage) removeStage(lib, stage) } catch { /* 남으면 다음에 누를 때 표시 파일로 알아보고 치운다 */ }
    active.delete(stage)
    running.delete(key)
    if (!running.size) { const w = waiters; waiters = []; for (const f of w) f() }
  }
}
