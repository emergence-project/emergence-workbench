// 설정 › 라이브러리 관리의 「git 저장소로 시작」 (12/1, #908 후속): git 저장소가 아닌 라이브러리를 사용자가 누를 때만 로컬 git 저장소로 만들고 첫 커밋을 한다.
// 원격 · 올리기는 하지 않는다. 무엇을 담고 빼는지는 libraryGitPlan.ts (미리보기와 같은 계산).
//
// 이 기능은 어떤 차례에서도 자기가 만들지 않은 것을 지우거나 덮지 않는다 (12/1 독립 검토 두 번):
// - 저장소는 라이브러리 안의 유일한 이름 폴더(.rw-git-start-<난수>, 표시 파일을 둠)에서 init · add · commit까지 다 만든 뒤
//   (라이브러리와 같은 디스크라 git이 재는 파일 모드 · 대소문자 · 링크 설정이 맞다), git 폴더 자리가 비어 있을 때만 한 번에 놓는다.
// - 실패하면 이번에 만든 유일한 이름과, 이번에 잡은 빈 자리(빈 폴더만 지우는 rmdir)만 치운다. 서버가 도중에 꺼져 남은 것은 이름 꼴과 표시 파일이 맞을 때만,
//   지문 확인을 지난 다음 누름에서 치운다. 남은 빈 git 폴더 자리는 「자리 잡음」을 적은 자기 남은 폴더가 있을 때만 자기 것으로 보고 그 위에 놓는다(지우지 않는다).
// - 사용자의 .gitignore는 저장소를 놓은 뒤에 뒤에 붙이기만 한다(읽은 뒤 바뀌었으면 쓰지 않는다). 되돌릴 것이 없다.
// - 사용자의 전역 훅 · 템플릿 · fsmonitor · 필터 프로그램을 돌리지 않는다 (libraryGitPlan.ts SAFE).
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gitUsable, GIT_TIMEOUT, type GitOptions } from './git.js'
import { activeScratch, broadFolder, errorField, MARK_BY, MARK_FILE, planFor, reasonOf, safeGit, SCRATCH_NAME, SERVER_ID, shownPlan, STAGE_NAME, writeMark, type FullPlan, type PlanOptions, type StartPlan } from './libraryGitPlan.js'
import { writeAtomic } from './fsutil.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

const BIG_BUFFER = 256 * 1024 * 1024
/** 이 컴퓨터의 살아 있는 다른 프로세스가 만든 표시는 이만큼(모든 단계의 시간 한도를 더한 것보다 길게) 지나야 남은 것으로 본다: pid가 다시 쓰였을 수 있다 */
const STALE_HERE_MS = 15 * 60_000
/** 다른 컴퓨터가 만든 표시 (함께 쓰는 폴더) */
const STALE_FAR_MS = 60 * 60_000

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
export const libraryStartBusy = (): boolean => running.size > 0
/** 시작하는 중이면 끝날 때까지 기다린다 (계정 동기화가 그동안 같은 폴더를 건드리지 않게) */
export function libraryStartIdle(): Promise<void> {
  return running.size ? new Promise((resolve) => { waiters.push(resolve) }) : Promise.resolve()
}

const refuse = (ko: string, en: string, status = 409) => new WorkbenchError(status, t(ko, en))
const codeOf = (e: unknown): string => String(errorField(e, 'code') ?? '')
const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false })
/** git -C lib … (출력의 앞뒤 공백을 뗀다) */
const gitIn = async (lib: string, args: string[], o: GitOptions = {}) => (await safeGit(['-C', lib, ...args], o)).trim()

/**
 * 시작할 수 없으면 그 까닭 (WorkbenchError). 시작할 수 있으면 라이브러리의 실제 경로와, 빈 git 폴더 자리가 이 기능이 잡다 남긴 것인지(reserved).
 * 아무것도 지우지 않는다. 빈 git 폴더 자리는 「자리 잡음」을 적은 자기 남은 폴더가 있을 때만 자기 것으로 보고, 아니면 거절한다
 * (다른 쪽이 막 만든 폴더나 동기화가 내려받는 중인 폴더일 수 있다)
 */
async function checkStartable(library: string | undefined, home: string | undefined): Promise<{ lib: string; reserved: boolean }> {
  if (!library || !fs.existsSync(library)) throw refuse('라이브러리 폴더가 없습니다.', 'There is no library folder.', 404)
  const lib = fs.realpathSync.native(library)
  if (!fs.statSync(lib).isDirectory()) throw refuse('라이브러리 경로가 폴더가 아닙니다.', 'The library path is not a folder.')
  const broad = broadFolder(lib, home)
  if (broad) throw refuse(`라이브러리 경로가 ${broad}라 통째로 git 저장소로 시작하지 않습니다. 계정 › 공용 라이브러리에서 그 안의 폴더를 골라 주세요.`, `The library path is ${broad}, so it is not started as a Git repository as a whole. Pick a folder inside it in Account › Shared library.`)
  if (!await gitUsable()) throw refuse('이 컴퓨터에서 git을 쓸 수 없습니다.', 'Git is not available on this computer.')
  // 그 이름이 무엇으로든 있으면 건드리지 않는다. 빈 폴더만 저장소도 남의 것도 아니다
  const place = path.join(lib, '.git')
  const dot = lstat(place)
  if (dot && !dot.isDirectory()) throw refuse('.git이라는 이름의 링크나 파일이 있어 시작하지 않습니다 (다른 곳의 저장소에 이어진 폴더일 수 있습니다).', 'There is a link or file named .git, so nothing is started (the folder may be attached to a repository elsewhere).')
  if (dot) {
    if (fs.readdirSync(place).length) {
      if (lstat(path.join(place, 'HEAD'))) throw refuse('이미 git 저장소입니다.', 'It is already a Git repository.')
      throw refuse('저장소가 아닌 .git 폴더가 있어 시작하지 않습니다. 그 폴더 안을 확인하고 필요 없으면 직접 지운 뒤 다시 눌러 주세요.', 'There is a .git folder that is not a repository, so nothing is started. Check what is in it and, if it is not needed, delete it yourself and try again.')
    }
    if (!reservedLeftover(lib)) throw refuse('라이브러리에 빈 .git 폴더가 있어 시작하지 않습니다. 필요 없는 폴더면 직접 지운 뒤 다시 눌러 주세요.', 'There is an empty .git folder in the library, so nothing is started. If it is not needed, delete it yourself and try again.')
  }
  // 다른 저장소 안인지: 「저장소가 아님」이라는 답일 때만 밖으로 본다 (시간 초과 · safe.directory 같은 오류를 밖으로 읽지 않는다)
  const outside = await gitIn(lib, ['rev-parse', '--show-toplevel'], { timeout: GIT_TIMEOUT.read, env: { LC_ALL: 'C', LANGUAGE: 'C' } }).then(() => false, (e: unknown) => {
    if (/not a git repository/i.test(String(errorField(e, 'stderr') ?? ''))) return true
    throw refuse(`다른 git 저장소 안인지 확인하지 못해 시작하지 않습니다: ${reasonOf(e, [lib])}`, `Could not check whether the folder is inside another Git repository, so nothing is started: ${reasonOf(e, [lib])}`)
  })
  if (!outside) throw refuse('다른 git 저장소 안의 폴더라 저장소를 따로 만들지 않습니다.', 'The folder is inside another Git repository, so no separate repository is made.')
  return { lib, reserved: !!dot }
}

interface Mark { pid: number; server: string; host: string; at: number; reserved: boolean }
/** 폴더가 이 기능의 것인가: 비었으면 empty, 표시 파일이 맞으면 그 표시, 아니면 null (건드리지 않는다). 링크는 폴더로 보지 않는다 */
function markOf(dir: string): 'empty' | Mark | null {
  if (!lstat(dir)?.isDirectory()) return null
  if (!fs.readdirSync(dir).length) return 'empty'
  if (!lstat(path.join(dir, MARK_FILE))?.isFile()) return null
  try {
    const m: unknown = JSON.parse(fs.readFileSync(path.join(dir, MARK_FILE), 'utf8'))
    if (errorField(m, 'by') !== MARK_BY) return null
    return { pid: Number(errorField(m, 'pid')), server: String(errorField(m, 'server') ?? ''), host: String(errorField(m, 'host') ?? ''), at: Number(errorField(m, 'at')), reserved: errorField(m, 'reserved') === true }
  } catch { return null }
}

/** 라이브러리에 「자리 잡음」을 적은 이 기능의 남은 폴더가 있는가 (지금 이 서버가 쓰는 것은 빼고) */
function reservedLeftover(lib: string): boolean {
  return fs.readdirSync(lib).filter((n) => STAGE_NAME.test(n)).some((n) => {
    const dir = path.join(lib, n)
    const mark = active.has(dir) ? null : markOf(dir)
    return !!mark && mark !== 'empty' && mark.reserved
  })
}

/** 이 서버가 만드는 중인 폴더의 표시를 새로 쓴다 (심장 박동: 다른 서버가 남은 것으로 보지 않게. reserved: 자리를 잡는다는 기록). 표시가 이 서버의 것이 아니면 던진다 */
function beat(stage: string, reserved: boolean): void {
  const mark = markOf(stage)
  if (!mark || mark === 'empty' || mark.server !== SERVER_ID) throw new Error('the staging folder was removed or changed')
  writeAtomic(path.join(stage, MARK_FILE), JSON.stringify({ by: MARK_BY, pid: process.pid, server: SERVER_ID, host: os.hostname(), at: Date.now(), ...((reserved || mark.reserved) && { reserved: true }) }) + '\n')
}

/** 이 기능이 만든 폴더만 치운다: parent 바로 아래 · 이름 꼴 · 링크 아님 · (비었거나 표시 파일이 맞음) */
function removeOwn(parent: string, dir: string, name: RegExp): void {
  if (path.dirname(dir) !== parent || !name.test(path.basename(dir))) return
  const mark = markOf(dir)
  if (mark === 'empty') fs.rmdirSync(dir)
  else if (mark) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}

const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true } catch (e) { return codeOf(e) === 'EPERM' } }
/**
 * 표시가 남은 것인가 (지금 만드는 중이 아닌가). 이 서버의 것은 부르는 쪽이 먼저 가린다(active).
 * 같은 pid인데 서버 id가 다르면 예전 프로세스의 것이고(pid가 다시 쓰임), 이 컴퓨터의 다른 pid는 끝났거나 한 번의 시작이 걸릴 수 있는 시간을 넘겼으면 남은 것이다
 */
function stale(mark: 'empty' | Mark): boolean {
  if (mark === 'empty') return true
  const age = Date.now() - mark.at
  if (mark.host !== os.hostname()) return !(age < STALE_FAR_MS)
  if (mark.pid === process.pid) return true
  return !alive(mark.pid) || !(age < STALE_HERE_MS)
}

/** 도중에 꺼져 남은 유일한 이름의 폴더를 치운다. 다른 곳에서 지금 만드는 중이면 거절한다 */
function sweepStale(lib: string): void {
  for (const name of fs.readdirSync(lib).filter((n) => STAGE_NAME.test(n))) {
    const dir = path.join(lib, name)
    if (active.has(dir)) continue
    const mark = markOf(dir)
    if (!mark) continue
    if (!stale(mark)) throw refuse('다른 곳에서 이 라이브러리를 git 저장소로 시작하는 중입니다.', 'This library is being started as a Git repository elsewhere.')
    removeOwn(lib, dir, STAGE_NAME)
  }
}

/** 계획을 세다가 꺼져 임시 폴더에 남은 것(표시 파일이 맞는 것만)을 치운다. 못 치워도 시작을 막지 않는다 */
function sweepScratch(): void {
  try {
    const tmp = os.tmpdir()
    for (const name of fs.readdirSync(tmp).filter((n) => SCRATCH_NAME.test(n))) {
      const dir = path.join(tmp, name)
      if (activeScratch.has(dir)) continue
      const mark = markOf(dir)
      if (mark && mark !== 'empty' && stale(mark)) { try { removeOwn(tmp, dir, SCRATCH_NAME) } catch { /* 다음에 */ } }
    }
  } catch { /* 임시 폴더를 읽지 못함 */ }
}

/**
 * 끝난 뒤 이번에 만든 폴더를 치운다. 놓지 못했는데 빈 git 폴더 자리가 남아 있고 이 폴더가 「자리 잡음」 기록을 가졌으면,
 * 만든 저장소만 치우고 폴더와 표시 파일은 둔다: 그 기록이 있어야 다음 누름이 그 빈 자리를 자기 것으로 알아본다
 */
function cleanUp(lib: string, stage: string, placed: boolean): void {
  const mark = markOf(stage)
  const dot = path.join(lib, '.git')
  const emptyDot = !!lstat(dot)?.isDirectory() && !fs.readdirSync(dot).length
  if (!placed && emptyDot && mark && mark !== 'empty' && mark.reserved && path.dirname(stage) === lib && STAGE_NAME.test(path.basename(stage))) {
    fs.rmSync(path.join(stage, 'w'), { recursive: true, force: true, maxRetries: 3 })
    return
  }
  removeOwn(lib, stage, STAGE_NAME)
}

class Taken extends Error {}

/**
 * 다 만든 git 폴더(from)를 라이브러리의 git 폴더 자리에 놓는다. 그 자리에 무엇이든 있으면 놓지 않는다(Taken).
 * 대상이 없을 때만 되는 옮기기는 Node에 없다. 맥 · 리눅스: 폴더 만들기는 그 이름이 없을 때만 되므로 먼저 빈 폴더로 자리를 잡고, 그 위로 옮긴다.
 * 옮기기는 대상이 빈 폴더일 때만 되므로 그사이 누가 그 폴더를 채웠으면 실패하고 채운 것은 그대로 남는다. 실패하면 이번에 잡은 자리를 rmdir로 치운다:
 * 빈 폴더만 지워지므로 그사이 채워진 것은 지워지지 않는다.
 * ownEmpty: 지난번에 이 기능이 잡다 남긴 빈 자리(「자리 잡음」 기록으로 확인)가 있다. 지우지 않고 그 위로 옮긴다(빈 폴더일 때만 된다).
 * 윈도우: 옮기기가 있는 폴더를 덮지 못하므로 없음을 확인하고 바로 옮기고, 자기 것으로 확인한 빈 자리만 옮기기 직전에 rmdir로 치운다
 */
async function place(lib: string, from: string, ownEmpty: boolean, reserved?: () => void | Promise<void>): Promise<void> {
  const to = path.join(lib, '.git')
  if (process.platform === 'win32') {
    if (lstat(to)) {
      if (!ownEmpty) throw new Taken()
      try { fs.rmdirSync(to) } catch { throw new Taken() }
    }
    try { fs.renameSync(from, to) } catch (e) { if (lstat(to)) throw new Taken(); throw e }
    return
  }
  let made = false
  try { fs.mkdirSync(to); made = true } catch (e) {
    if (codeOf(e) !== 'EEXIST') throw e
    if (!ownEmpty) throw new Taken()
  }
  try {
    if (reserved) await reserved()
    fs.renameSync(from, to)
  } catch (e) {
    if (made) { try { fs.rmdirSync(to) } catch { /* 그사이 채워졌으면 그쪽 것이다: 그대로 둔다 */ } }
    if (['ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(codeOf(e))) throw new Taken()
    throw e
  }
}

/** git 폴더가 온전한가: 커밋의 트리가 읽히고 빠진 객체가 없다. 아니면 던진다 (다른 서버가 남은 것으로 보고 치우는 중이었을 수 있다) */
async function sound(gitDir: string): Promise<void> {
  await safeGit(['--git-dir', gitDir, 'rev-parse', '--verify', '--quiet', 'HEAD^{tree}'], { timeout: GIT_TIMEOUT.read })
  await safeGit(['--git-dir', gitDir, 'fsck', '--connectivity-only'], { timeout: GIT_TIMEOUT.backup })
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
    return shownPlan(await planFor((await checkStartable(library, o.home)).lib, o))
  } catch (e) {
    if (e instanceof WorkbenchError) throw e
    throw new WorkbenchError(500, t(`커밋할 파일을 세지 못했습니다: ${reasonOf(e, [library ?? '', os.tmpdir()])}`, `Could not count the files to commit: ${reasonOf(e, [library ?? '', os.tmpdir()])}`))
  }
}

/**
 * 유일한 이름의 폴더(stage) 안에 저장소를 만들고 첫 커밋까지 한다. 라이브러리의 다른 것에는 쓰지 않는다.
 * 만든 git 폴더와 제외 파일의 처음 · 지금 내용
 */
async function build(lib: string, stage: string, plan: FullPlan, hooks: StartOptions['hooks']): Promise<{ gitDir: string; excludeDefault: Buffer; excludeOurs: Buffer }> {
  // 다른 쪽의 git(그사이 이 폴더에 저장소를 만든 쪽)이 이 폴더를 담지 않게
  fs.writeFileSync(path.join(stage, '.gitignore'), '*\n', { flag: 'wx' })
  const repo = path.join(stage, 'w')
  await safeGit(['init', '--quiet', '--template=', '-b', 'main', repo], { timeout: GIT_TIMEOUT.read })
  const gitDir = path.join(repo, '.git')
  const at = ['--git-dir', gitDir, '--work-tree', lib]
  const info = path.join(gitDir, 'info')
  fs.mkdirSync(info, { recursive: true })
  const excludeDefault = Buffer.alloc(0)
  const excludeOurs = Buffer.from(`/${path.basename(stage)}/\n${plan.excludes.join('\n')}\n`, 'utf8')
  fs.writeFileSync(path.join(info, 'exclude'), excludeOurs)
  // 필터 프로그램은 계획에서 거절하지만, 그 뒤에 생긴 .gitattributes도 프로그램을 돌리지 못하게 만드는 동안 모든 필터를 끈다
  const attributes = path.join(info, 'attributes')
  fs.writeFileSync(attributes, '* -filter\n', { flag: 'wx' })
  beat(stage, false)
  await hooks?.inited?.()
  await gitIn(lib, [...at, 'add', '--', '.'], { timeout: GIT_TIMEOUT.backup })
  if (plan.ignoreAfter) {
    // 사용자의 .gitignore는 아직 고치지 않고, 커밋에 넣을 내용만 따로 담는다 (모드는 git이 그 파일에 준 것 그대로)
    const file = path.join(stage, 'gitignore-to-commit')
    fs.writeFileSync(file, plan.ignoreAfter, { flag: 'wx' })
    const mode = /^(\d{6}) /.exec(await gitIn(lib, [...at, 'ls-files', '--stage', '--', '.gitignore'], { timeout: GIT_TIMEOUT.read }))?.[1] ?? '100644'
    const blob = await gitIn(lib, [...at, 'hash-object', '-w', '--path=.gitignore', file], { timeout: GIT_TIMEOUT.read })
    await gitIn(lib, [...at, 'update-index', '--add', '--cacheinfo', `${mode},${blob},.gitignore`], { timeout: GIT_TIMEOUT.read })
  }
  const staged = (await safeGit(['-C', lib, ...at, 'diff', '--cached', '--name-only', '-z'], { timeout: GIT_TIMEOUT.remote, maxBuffer: BIG_BUFFER })).split('\0').filter(Boolean)
  // 디스크에 따라 git이 한글 이름의 자모를 합쳐 내거나 풀어 낸다: 같은 이름으로 견준다
  const want = new Set((plan.ignoreAfter ? [...plan.kept, '.gitignore'] : plan.kept).map((f) => f.normalize('NFC')))
  if (staged.length !== want.size || staged.some((f) => !want.has(f.normalize('NFC')))) throw refuse('확인한 뒤 라이브러리 파일이 바뀌어 시작하지 않았습니다. 다시 확인해 주세요.', 'Library files changed after the check, so nothing was started. Check again.')
  beat(stage, false)
  await hooks?.added?.()
  await gitIn(lib, [...at, 'commit', '--quiet', '--no-verify', '-m', 'Start the library repository from Emergence Workbench'], { timeout: GIT_TIMEOUT.backup })
  beat(stage, false)
  // 만드는 동안만 쓴 필터 끄기를 뺀다 (이 기능이 방금 만든 폴더 안의, 방금 쓴 파일)
  fs.unlinkSync(attributes)
  // 옮긴 뒤에도 맞도록 작업 폴더 경로가 설정에 적히지 않았는지 본다
  if (await gitIn(lib, [...at, 'config', '--local', '--get', 'core.worktree'], { timeout: GIT_TIMEOUT.read }).catch(() => '')) throw new Error('core.worktree is set')
  return { gitDir, excludeDefault, excludeOurs }
}

/**
 * git 저장소로 시작. hash는 사용자가 본 미리보기의 지문(담을 파일 이름 · 빼는 것 · 더할 줄)이고, 지금 계획과 다르면 만들지 않는다(409).
 * 실패하면 이번에 만든 유일한 이름의 폴더(와 이번에 잡은 빈 자리)만 치운다: 라이브러리의 다른 것은 지우거나 옮기거나 고치지 않는다.
 * 지문이 맞기 전에는 아무것도 지우지 않는다 (지난번에 남은 것 치우기도 그 뒤)
 */
export async function startLibraryGit(library: string | undefined, hash: string, o: StartOptions = {}): Promise<Started> {
  const key = path.resolve(library ?? '')
  if (running.has(key)) throw refuse('이미 git 저장소로 시작하는 중입니다.', 'Already starting the Git repository.')
  if (blocker?.()) throw refuse('계정 동기화가 도는 중입니다. 끝난 뒤 다시 눌러 주세요.', 'Account sync is running. Try again when it finishes.')
  running.add(key)
  let lib = ''; let stage = ''; let placed = false
  try {
    const ok = await checkStartable(library, o.home)
    lib = ok.lib
    await o.hooks?.checked?.()
    const plan = await planFor(lib, o)
    if (plan.hash !== hash) throw refuse('미리보기 뒤에 라이브러리가 바뀌어 시작하지 않았습니다. 바뀐 미리보기를 확인하고 다시 눌러 주세요.', 'The library changed after the preview, so nothing was started. Check the new preview and press again.')
    await o.hooks?.planned?.()
    sweepStale(lib)
    sweepScratch()
    stage = path.join(lib, `.rw-git-start-${randomBytes(8).toString('hex')}`)
    fs.mkdirSync(stage)
    active.add(stage)
    // 지난번에 잡다 남은 빈 자리가 있으면 그 기록을 이어받는다 (방금 그 기록을 가진 남은 폴더를 치웠다)
    writeMark(stage, ok.reserved)
    const built = await build(lib, stage, plan, o.hooks)
    await o.hooks?.committed?.()
    // 놓기 직전: 만든 것이 온전하고 이 폴더가 아직 이 서버의 것인지 보고, 자리를 잡는다는 기록을 남긴다
    await sound(built.gitDir)
    beat(stage, true)
    await place(lib, built.gitDir, ok.reserved, o.hooks?.reserved)
    placed = true
    // 놓은 직후: 옮기는 사이 다른 서버가 이 폴더를 치우고 있었다면 깨진 것이 놓였을 수 있다. 성공으로 알리지 않는다(놓인 것은 지우지 않는다)
    await sound(path.join(lib, '.git')).catch((e: unknown) => {
      throw refuse(`저장소를 놓았지만 온전하지 않습니다(만드는 사이 다른 프로세스가 건드린 것으로 보입니다): ${reasonOf(e, [lib])}. 라이브러리의 .git 폴더를 확인해 주세요. 이 앱은 그 폴더를 지우지 않습니다.`, `The repository was put in place but is not intact (another process seems to have touched it meanwhile): ${reasonOf(e, [lib])}. Check the library's .git folder. This app does not delete it.`, 500)
    })
    // 여기부터는 저장소가 놓였다: 아래가 실패해도 지우거나 되돌릴 것이 없다
    const ignoreWritten = plan.ignoreAfter ? writeIgnore(lib, plan.ignoreBefore, plan.ignoreAfter) : true
    if (ignoreWritten) {
      // 빼는 줄이 .gitignore에 들어갔으니 git 폴더의 제외 파일은 비운다 (우리가 쓴 그대로일 때만)
      try {
        const file = path.join(lib, '.git', 'info', 'exclude')
        if (fs.readFileSync(file).equals(built.excludeOurs)) fs.writeFileSync(file, built.excludeDefault)
      } catch { /* 제외 줄이 남아도 빠지는 것은 같다 */ }
    }
    return { files: plan.files, ignoreWritten }
  } catch (e) {
    if (e instanceof WorkbenchError) throw e
    if (e instanceof Taken) throw refuse('시작하는 사이에 라이브러리에 다른 .git이 생겨 그대로 두었습니다. 이 앱이 만들던 것만 치웠습니다.', 'Another .git appeared in the library meanwhile and was left as it is. Only what this app was making was removed.')
    throw new WorkbenchError(500, t(`git 저장소로 시작하지 못했습니다: ${reasonOf(e, [stage, lib, library ?? ''])}`, `Could not start the Git repository: ${reasonOf(e, [stage, lib, library ?? ''])}`))
  } finally {
    // 남으면 다음에 누를 때 표시 파일로 알아보고 치운다 (sweepStale)
    try { if (stage) cleanUp(lib, stage, placed) } catch { /* 위와 같다 */ }
    active.delete(stage)
    running.delete(key)
    if (!running.size) { const w = waiters; waiters = []; for (const f of w) f() }
  }
}
