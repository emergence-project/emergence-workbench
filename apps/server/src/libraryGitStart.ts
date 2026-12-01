// 설정 › 라이브러리 관리의 「git 저장소로 시작」 (12/1, #908 후속): git 저장소가 아닌 라이브러리를 사용자가 누를 때만 로컬 git 저장소로 만들고 첫 커밋을 한다.
// 이미 있는 라이브러리에는 PDF · 큰 파일이 있을 수 있어, 라이브러리 안 PDF 폴더(pdfs/)와 1MB 넘는 파일은 .gitignore에 적어 빼고 커밋한다
// (소개 › 설정의 그림 규칙 「한 장 1MB 아래 작은 그림은 Git으로 보관」과 같은 기준). 원격 · 올리기는 하지 않는다.
// 미리보기(무엇이 커밋되는지)와 만들기는 같은 계산(planFor)을 쓴다. 실패하면 방금 만든 .git만 치우고 고친 .gitignore를 되돌린다: 그 밖의 파일은 지우거나 옮기지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git, gitRun, gitUsable, GIT_TIMEOUT } from './git.js'
import { isInside } from './fsutil.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

/** 이보다 큰 파일은 커밋하지 않는다 (그림 규칙: 한 장 1MB 아래만 Git) */
export const BIG_FILE_BYTES = 1024 * 1024
/** 라이브러리 안의 기본 PDF 폴더 (registry.ts defaultPdfFolder) */
const PDF_DIR = 'pdfs'
const PDF_LINE = `/${PDF_DIR}/`
const HEADER = '# Emergence Workbench: PDFs and files over 1 MB stay out of git'
const BIG_BUFFER = 256 * 1024 * 1024

export interface StartPlan {
  /** 첫 커밋에 들어갈 파일 수 (.gitignore 포함) */
  files: number
  /** 빼는 pdfs/ 안 파일 수 */
  pdfs: number
  /** 빼는 1MB 넘는 파일 (라이브러리 기준 경로, / 구분) */
  big: string[]
  /** .gitignore에 더할 줄 (이미 있는 줄은 빼고) */
  add: string[]
}

/** 지금 시작하는 라이브러리 (두 번 누름 막기) */
const running = new Set<string>()

/** gitignore 무늬로 읽히지 않게 한 파일 경로를 그대로 적는다 (맨 앞 / 로 라이브러리 맨 위에 묶음) */
export function ignoreLine(rel: string): string {
  if (/[\r\n]/.test(rel)) throw new WorkbenchError(409, t(`이름에 줄바꿈이 든 큰 파일이 있어 시작하지 않았습니다: ${JSON.stringify(rel)}`, `A large file has a line break in its name, so nothing was started: ${JSON.stringify(rel)}`))
  return '/' + rel.replace(/[\\*?[\]]/g, (c) => `\\${c}`).replace(/ $/, '\\ ')
}

/** 시작할 수 없으면 그 까닭 (WorkbenchError). 시작할 수 있으면 라이브러리의 실제 경로 */
async function checkStartable(library: string | undefined): Promise<string> {
  if (!library || !fs.existsSync(library)) throw new WorkbenchError(404, t('라이브러리 폴더가 없습니다.', 'There is no library folder.'))
  const lib = fs.realpathSync.native(library)
  if (!fs.statSync(lib).isDirectory()) throw new WorkbenchError(409, t('라이브러리 경로가 폴더가 아닙니다.', 'The library path is not a folder.'))
  // 집 폴더나 디스크 맨 위를 통째로 커밋하지 않는다
  if (lib === path.parse(lib).root || lib === fs.realpathSync.native(os.homedir())) throw new WorkbenchError(409, t('집 폴더나 디스크 맨 위는 git 저장소로 시작하지 않습니다.', 'A home folder or a disk root is not started as a Git repository.'))
  if (!await gitUsable()) throw new WorkbenchError(409, t('이 컴퓨터에서 git을 쓸 수 없습니다.', 'Git is not available on this computer.'))
  if (fs.existsSync(path.join(lib, '.git'))) throw new WorkbenchError(409, t('이미 git 저장소입니다.', 'It is already a Git repository.'))
  const top = await git(lib, ['rev-parse', '--show-toplevel'], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  if (top) throw new WorkbenchError(409, t('다른 git 저장소 안의 폴더라 저장소를 따로 만들지 않습니다.', 'The folder is inside another Git repository, so no separate repository is made.'))
  return lib
}

/** git이 첫 커밋에 담을 파일(이미 있는 .gitignore와 전체 제외 설정을 따름). 라이브러리에는 아무것도 쓰지 않는다: 임시 폴더의 빈 저장소로 본다 */
async function untracked(lib: string): Promise<string[]> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libgit-'))
  try {
    await gitRun(['init', '--quiet', scratch], { timeout: GIT_TIMEOUT.read })
    const out = await gitRun(['--git-dir', path.join(scratch, '.git'), '--work-tree', lib, 'ls-files', '-z', '--others', '--exclude-standard'], { timeout: GIT_TIMEOUT.remote, maxBuffer: BIG_BUFFER })
    return out.split('\0').filter(Boolean)
  } finally { fs.rmSync(scratch, { recursive: true, force: true }) }
}

const hasPdfLine = (text: string) => text.split(/\r?\n/).some((l) => ['pdfs', 'pdfs/', '/pdfs', '/pdfs/'].includes(l.trim()))

/** 무엇이 커밋되고 무엇이 빠지는지 (미리보기와 만들기가 함께 쓴다) */
export async function planFor(lib: string): Promise<StartPlan> {
  const list = await untracked(lib)
  const inPdfs = (f: string) => f === `${PDF_DIR}/` || f.startsWith(`${PDF_DIR}/`)
  const big = list.filter((f) => {
    if (inPdfs(f) || f.endsWith('/')) return false
    const abs = path.join(lib, f)
    if (!isInside(lib, abs)) return false
    try { return fs.lstatSync(abs).size > BIG_FILE_BYTES } catch { return false }
  }).sort()
  const ignoreFile = path.join(lib, '.gitignore')
  const before = fs.existsSync(ignoreFile) ? fs.readFileSync(ignoreFile, 'utf8') : null
  const existing = new Set((before ?? '').split(/\r?\n/).map((l) => l.trim()))
  const add = [...(before !== null && hasPdfLine(before) ? [] : [PDF_LINE]), ...big.map(ignoreLine).filter((l) => !existing.has(l))]
  const bigSet = new Set(big)
  const kept = list.filter((f) => !inPdfs(f) && !bigSet.has(f))
  // .gitignore를 새로 만들면 첫 커밋에 함께 들어간다
  const files = kept.length + (add.length && !kept.includes('.gitignore') ? 1 : 0)
  return { files, pdfs: list.filter(inPdfs).length, big, add }
}

/** 미리보기: 시작할 수 있는지 확인하고 계획을 돌려준다 (라이브러리에 쓰지 않는다) */
export async function previewStart(library: string | undefined): Promise<StartPlan> {
  return planFor(await checkStartable(library))
}

/**
 * git 저장소로 시작: .gitignore에 줄을 더하고 git init · 첫 커밋. 실패하면 방금 만든 .git만 치우고 .gitignore를 되돌린 뒤 오류를 던진다.
 * 커밋한 파일이 계획과 다르면(그사이 파일이 바뀜 등) 커밋하지 않고 되돌린다
 */
export async function startLibraryGit(library: string | undefined): Promise<StartPlan> {
  const key = library ?? ''
  if (running.has(key)) throw new WorkbenchError(409, t('이미 git 저장소로 시작하는 중입니다.', 'Already starting the Git repository.'))
  running.add(key)
  try {
    const lib = await checkStartable(library)
    const plan = await planFor(lib)
    const ignoreFile = path.join(lib, '.gitignore')
    const dotGit = path.join(lib, '.git')
    const before = fs.existsSync(ignoreFile) ? fs.readFileSync(ignoreFile) : null
    const undo = () => {
      // 이 기능이 방금 만든 .git만 치운다 (checkStartable이 .git이 없음을 확인함)
      if (isInside(lib, dotGit) && dotGit !== lib) fs.rmSync(dotGit, { recursive: true, force: true })
      if (before === null) { if (plan.add.length) fs.rmSync(ignoreFile, { force: true }) } else fs.writeFileSync(ignoreFile, before)
    }
    try {
      if (plan.add.length) {
        const text = before?.toString('utf8') ?? ''
        const lead = text && !text.endsWith('\n') ? '\n' : ''
        fs.writeFileSync(ignoreFile, `${text}${lead}${text ? '\n' : ''}${HEADER}\n${plan.add.join('\n')}\n`)
      }
      await git(lib, ['init', '--quiet', '-b', 'main'], { timeout: GIT_TIMEOUT.read })
      await git(lib, ['add', '--', '.'], { timeout: GIT_TIMEOUT.backup })
      const staged = (await git(lib, ['diff', '--cached', '--name-only', '-z'], { timeout: GIT_TIMEOUT.remote, maxBuffer: BIG_BUFFER })).split('\0').filter(Boolean)
      const bigSet = new Set(plan.big)
      if (staged.length !== plan.files || staged.some((f) => f.startsWith(`${PDF_DIR}/`) || bigSet.has(f))) {
        throw new WorkbenchError(409, t('확인한 뒤 라이브러리 파일이 바뀌어 시작하지 않았습니다. 다시 확인해 주세요.', 'Library files changed after the check, so nothing was started. Check again.'))
      }
      await git(lib, ['commit', '--quiet', '-m', 'Start the library repository from Emergence Workbench'], { timeout: GIT_TIMEOUT.backup })
      return plan
    } catch (e) {
      try { undo() } catch { /* 되돌리기 실패는 원래 오류를 가리지 않는다 */ }
      if (e instanceof WorkbenchError) throw e
      throw new WorkbenchError(500, t(`git 저장소로 시작하지 못했습니다: ${(e as Error).message}`, `Couldn't start the Git repository: ${(e as Error).message}`))
    }
  } finally { running.delete(key) }
}
