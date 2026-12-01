// 「git 저장소로 시작」의 계획 (12/1): 첫 커밋에 무엇이 들고 무엇이 빠지는지. 미리보기와 만들기(libraryGitStart.ts)가 같은 계산을 쓴다.
// 라이브러리에는 아무것도 쓰지 않는다: 임시 폴더의 빈 git 저장소로 라이브러리를 작업 폴더 삼아 git이 담을 파일을 묻는다.
// 빼는 것: 라이브러리 안 PDF 폴더 · 1MB 넘는 파일 · 안의 다른 git 저장소 · 비밀값으로 보이는 이름 · .DS_Store와 ._* (맥이 남기는 파일)
// 이 기능의 git은 사용자의 전역 훅 · 템플릿 · fsmonitor · 서명 · 필터 프로그램을 돌리지 않는다 (SAFE, 12/1 두 번째 검토): 그런 프로그램은 라이브러리를 작업 폴더 삼아 돌며 파일을 고칠 수 있다
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { gitRun, GIT_TIMEOUT, type GitOptions } from './git.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

/** 이보다 큰 파일은 커밋하지 않는다 (그림 규칙: 한 장 1MB 아래만 Git) */
export const BIG_FILE_BYTES = 1024 * 1024
/** 첫 커밋에 담는 파일 수의 상한: 넘으면 라이브러리 폴더가 아닌 큰 폴더로 보고 거절한다 */
export const MAX_COMMIT_FILES = 20_000
/** 라이브러리 안의 기본 PDF 폴더 (registry.ts defaultPdfFolder) */
const PDF_DIR = 'pdfs'
/** 맥이 남기는 파일: 틀(templates/shared-library/.gitignore)과 같은 .DS_Store 줄, 그리고 다른 디스크에 생기는 AppleDouble ._* */
const JUNK = ['.DS_Store', '._*']
/** 경로의 어느 마디든 (._로 시작하는 폴더 안의 것도 .gitignore의 ._* 줄이 뺀다) */
const isJunk = (f: string) => f.split('/').some((n) => n === '.DS_Store' || n.startsWith('._'))
export const IGNORE_HEADER = '# Emergence Workbench: left out of git when the repository was started'
const BIG_BUFFER = 256 * 1024 * 1024
/** 이 기능이 라이브러리 안에 잠깐 두는 폴더의 이름 꼴 (libraryGitStart.ts) */
export const STAGE_NAME = /^\.rw-git-start-[0-9a-f]{16}$/
/** 계획을 셀 때 임시 폴더에 잠깐 두는 폴더의 이름 꼴 (mkdtemp) */
export const SCRATCH_NAME = /^rw-libgit-[A-Za-z0-9]{6}$/
/** 이 기능이 만든 폴더 안에 두는 표시 파일: 이것이 있어야 이 기능이 만든 폴더로 본다 */
export const MARK_FILE = 'rw-library-git-start.json'
export const MARK_BY = 'emergence-workbench library git start'
/** 이 서버 프로세스의 id (표시 파일에 적는다: pid가 다시 쓰여도 가린다) */
export const SERVER_ID = randomBytes(8).toString('hex')
/** reserved: 이 폴더의 주인이 라이브러리의 git 폴더 자리를 빈 폴더로 잡았다(잡으려 한다)는 기록 */
export function writeMark(dir: string, reserved = false): void {
  fs.writeFileSync(path.join(dir, MARK_FILE), JSON.stringify({ by: MARK_BY, pid: process.pid, server: SERVER_ID, host: os.hostname(), at: Date.now(), ...(reserved && { reserved: true }) }) + '\n', { flag: 'wx' })
}
/** 지금 이 서버가 쓰는 임시 폴더 (남은 것으로 보고 치우지 않게) */
export const activeScratch = new Set<string>()

/**
 * 이 기능의 모든 git 호출 앞에 붙인다: 훅(전역 core.hooksPath) · fsmonitor 프로그램 · 서명 프로그램 · 전역 속성 파일 · 뒤에서 도는 gc와 maintenance를 끈다.
 * 이름 · 이메일은 전역 설정에서 오므로 전역 설정을 통째로 끄지는 않는다. init은 --template= 로 템플릿의 훅을 받지 않는다
 */
export const SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgsign=false', '-c', 'core.attributesFile=/dev/null', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false']
/** 서버 환경에 있어도 이 기능의 git에는 넘기지 않는 변수: 다른 저장소 · 색인 · 객체 폴더를 가리킨다 */
const UNSET_ENV = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']
export const safeGit = (args: string[], o: GitOptions = {}): Promise<string> => gitRun([...SAFE, ...args], { ...o, unsetEnv: UNSET_ENV })

export interface PlanOptions {
  /** 설정의 PDF 폴더 (절대 경로). 라이브러리 안의 것은 뺀다 */
  pdfFolders?: string[]
  /** 집 폴더 (시험에서 바꾼다) */
  home?: string
  maxFiles?: number
}

/** 화면에 보이는 계획 (계약 LibraryGitPlan) */
export interface StartPlan {
  /** 계획의 지문: 「시작」이 이 값을 보내고, 그사이 달라졌으면 만들지 않는다 */
  hash: string
  /** 첫 커밋에 들어갈 파일 수 (.gitignore 포함) */
  files: number
  /** 빼는 PDF 폴더 (라이브러리 기준, 끝에 /)와 그 안 파일 수 */
  pdfDirs: string[]
  pdfs: number
  /** 빼는 1MB 넘는 파일 */
  big: string[]
  /** 담지 않는 안의 다른 git 저장소 (끝에 /) */
  repos: string[]
  /** 빼는, 비밀값으로 보이는 이름의 파일 */
  secrets: string[]
  /** 빼는 .DS_Store · ._* 수 */
  junk: number
  /** 담지만 확인할 파일: 이름만으로는 비밀값인지 알 수 없는 것 (.key는 열쇠 파일일 수도 Keynote 문서일 수도 있다) */
  review: string[]
  /** 함께 커밋하는 맨 위 숨김 항목 (폴더는 끝에 /)과 그 안 파일 수 */
  hidden: { name: string; files: number }[]
  /** .gitignore에 더할 줄 (이미 있는 줄은 빼고) */
  add: string[]
}

/** 만들기가 쓰는 계획: 담을 파일 목록 · 임시 git 폴더에 적을 제외 줄 · 읽은 .gitignore 바이트 */
export interface FullPlan extends StartPlan {
  kept: string[]
  excludes: string[]
  ignoreBefore: Buffer | null
  /** 커밋에 넣고 끝에 라이브러리에 쓸 .gitignore 내용 (더할 줄이 없으면 null) */
  ignoreAfter: Buffer | null
}

const esc = (rel: string) => rel.replace(/[\\*?[\]]/g, (c) => `\\${c}`).replace(/ $/, '\\ ')
const noBreak = (rel: string) => {
  if (/[\r\n]/.test(rel)) throw new WorkbenchError(409, t(`이름에 줄바꿈이 든 빼야 할 파일이 있어 시작하지 않았습니다: ${JSON.stringify(rel)}`, `A file to leave out has a line break in its name, so nothing was started: ${JSON.stringify(rel)}`))
  return rel
}
/** gitignore 무늬로 읽히지 않게 한 파일 경로를 그대로 적는다 (맨 앞 / 로 라이브러리 맨 위에 묶음) */
export const ignoreLine = (rel: string): string => '/' + esc(noBreak(rel))
/** 폴더 하나 (rel은 끝의 / 없이) */
const dirLine = (rel: string): string => `/${esc(noBreak(rel))}/`

/** 비밀값으로 보이는 파일 이름 (열쇠 · 토큰 · 로그인 정보). 보기 파일(.env.example 등)과 공개 열쇠(.pub)는 아니다 */
export function looksSecret(rel: string): boolean {
  if (`/${rel}`.toLowerCase().includes('/.ssh/')) return true
  const name = rel.slice(rel.lastIndexOf('/') + 1).toLowerCase()
  if (/^\.env(\..+)?$/.test(name)) return !/\.(example|sample|template|dist)$/.test(name)
  if (/^id_(rsa|dsa|ecdsa|ed25519)$/.test(name)) return true
  if (/\.(pem|p12|pfx|ppk|gpg|asc|keystore|jks|kdbx)$/.test(name)) return true
  if (['.netrc', '.npmrc', '.pypirc', '.htpasswd', '.git-credentials', 'kubeconfig', 'credentials', 'credentials.json', 'token.json'].includes(name)) return true
  return /^client_secret.*\.json$/.test(name) || /^service-account.*\.json$/.test(name) || /^secrets?\.(json|ya?ml|toml|txt)$/.test(name)
}
/** 이름만으로는 비밀값인지 알 수 없어 담되 미리보기에 「확인할 파일」로 보이는 것 */
export const needsReview = (rel: string): boolean => /\.key$/i.test(rel)

/**
 * 통째로 저장소로 만들지 않는 흔한 큰 폴더: 디스크 맨 위(외장 디스크 포함) · 집 폴더와 그 위 · 문서 · 데스크톱 · 내려받기 · 사진 · 동영상 · 음악 · 라이브러리(맥) · 클라우드 폴더 맨 위.
 * 그런 폴더면 화면에 보일 이름
 */
export function broadFolder(lib: string, home = os.homedir()): string | null {
  const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
  const h = real(home)
  if (lib === path.parse(lib).root) return t('디스크 맨 위', 'a disk root')
  if (path.dirname(lib) === '/Volumes') return t('외장 디스크 맨 위', 'the top of an external disk')
  if (lib === h || h.startsWith(lib + path.sep)) return t('집 폴더', 'the home folder')
  if (path.dirname(lib) === real(path.join(h, 'Library/CloudStorage'))) return t('클라우드 폴더 맨 위', 'the top of a cloud storage folder')
  const named: [string, string][] = [
    ['Documents', t('문서 폴더', 'the Documents folder')], ['Desktop', t('데스크톱', 'the Desktop')], ['Downloads', t('내려받기 폴더', 'the Downloads folder')],
    ['Pictures', t('사진 폴더', 'the Pictures folder')], ['Movies', t('동영상 폴더', 'the Movies folder')], ['Videos', t('동영상 폴더', 'the Videos folder')], ['Music', t('음악 폴더', 'the Music folder')],
    ['Library', t('맥의 라이브러리 폴더', 'the macOS Library folder')], ['Library/Mobile Documents', 'iCloud'], ['Library/Mobile Documents/com~apple~CloudDocs', 'iCloud Drive'],
    ['Library/CloudStorage', t('클라우드 폴더', 'the cloud storage folder')], ['OneDrive', 'OneDrive'], ['Dropbox', 'Dropbox'], ['Google Drive', 'Google Drive'],
  ]
  return named.find(([rel]) => real(path.join(h, rel)) === lib)?.[1] ?? null
}

/** 오류 객체의 칸 하나 (execFile의 stderr · killed, fs의 code) */
export const errorField = (e: unknown, key: string): unknown => (e !== null && typeof e === 'object' ? Reflect.get(e, key) : undefined)

/** 사용자에게 보일 오류 까닭: git의 말에서 명령줄을 떼고 경로를 가린다 */
export function reasonOf(e: unknown, hide: string[]): string {
  if (errorField(e, 'killed')) return t('시간이 너무 오래 걸렸습니다', 'it took too long')
  const stderr = errorField(e, 'stderr')
  let text = String((typeof stderr === 'string' && stderr.trim()) || errorField(e, 'message') || e).split('\n').filter((l) => !l.startsWith('Command failed:')).join(' ').trim()
  for (const p of hide.filter(Boolean).sort((a, b) => b.length - a.length)) text = text.split(p).join('…')
  return text.slice(0, 300) || t('까닭을 알 수 없음', 'unknown reason')
}

/**
 * git이 첫 커밋에 담을 파일 (이미 있는 .gitignore와 전체 제외 설정을 따름). excludes는 임시 저장소의 info/exclude에 적는다.
 * attributes면 라이브러리의 모든 .gitattributes(제외된 것도)도 함께 낸다
 */
async function listing(lib: string, excludes: string[], attributes = false): Promise<{ files: string[]; attributes: string[] }> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libgit-'))
  activeScratch.add(scratch)
  try {
    writeMark(scratch)
    const repo = path.join(scratch, 'repo')
    await safeGit(['init', '--quiet', '--template=', repo], { timeout: GIT_TIMEOUT.read })
    // 템플릿을 받지 않으면 info/가 없다
    fs.mkdirSync(path.join(repo, '.git', 'info'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.git', 'info', 'exclude'), `${excludes.join('\n')}\n`)
    const at = ['--git-dir', path.join(repo, '.git'), '--work-tree', lib]
    const list = async (...more: string[]) => (await safeGit([...at, 'ls-files', '-z', '--others', ...more], { timeout: GIT_TIMEOUT.remote, maxBuffer: BIG_BUFFER })).split('\0').filter(Boolean)
    return { files: await list('--exclude-standard'), attributes: attributes ? await list('--', ':(glob)**/.gitattributes') : [] }
  } finally { activeScratch.delete(scratch); fs.rmSync(scratch, { recursive: true, force: true }) }
}

/**
 * 라이브러리의 .gitattributes에 filter가 있으면 거절한다: git add가 그 이름의 필터 프로그램(filter.<이름>.clean, LFS 등)을 라이브러리에서 돌린다.
 * 제외된 .gitattributes도 git은 읽으므로 모두 본다
 */
function refuseFilters(lib: string, files: string[]): void {
  for (const f of files) {
    const st = fs.lstatSync(path.join(lib, f), { throwIfNoEntry: false })
    if (!st?.isFile()) continue
    if (st.size > BIG_FILE_BYTES || /(^|[ \t])filter=/m.test(fs.readFileSync(path.join(lib, f), 'utf8'))) {
      throw new WorkbenchError(409, t(`${f}에 filter 속성이 있어(Git LFS 등) 시작하지 않습니다: 그 필터 프로그램이 라이브러리 파일에 돌게 됩니다. 터미널에서 직접 git 저장소를 만들어 주세요.`, `${f} sets a filter attribute (Git LFS and the like), so nothing is started: that filter program would run on the library files. Make the Git repository yourself in a terminal.`))
    }
  }
}

/** 지금 있는 .gitignore의 바이트. 링크 · 폴더면 거절한다 (링크를 따라 라이브러리 밖 파일에 쓰지 않게) */
function readIgnore(lib: string): Buffer | null {
  const file = path.join(lib, '.gitignore')
  const st = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!st) return null
  if (st.isSymbolicLink()) throw new WorkbenchError(409, t('.gitignore가 링크라 시작하지 않습니다. 링크를 보통 파일로 바꾼 뒤 다시 해 주세요.', '.gitignore is a link, so nothing is started. Replace the link with a regular file and try again.'))
  if (!st.isFile()) throw new WorkbenchError(409, t('.gitignore가 보통 파일이 아니라 시작하지 않습니다.', '.gitignore is not a regular file, so nothing is started.'))
  return fs.readFileSync(file)
}

/** 설정의 PDF 폴더 중 라이브러리 안의 것 (라이브러리 기준 경로, / 구분). 기본 pdfs는 늘 든다 */
function pdfDirsIn(lib: string, folders: string[]): string[] {
  const rels = folders.map((f) => {
    let abs = path.resolve(f)
    try { abs = fs.realpathSync.native(abs) } catch { /* 아직 없는 폴더 */ }
    return path.relative(lib, abs)
  }).filter((r) => r && r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r)).map((r) => r.split(path.sep).join('/'))
  return [...new Set([PDF_DIR, ...rels])].sort()
}

/** 무엇이 커밋되고 무엇이 빠지는지. lib는 실제 경로(realpath)이고 시작할 수 있는지는 부르는 쪽이 먼저 본다 */
export async function planFor(lib: string, o: PlanOptions = {}): Promise<FullPlan> {
  const ignoreBefore = readIgnore(lib)
  // 도중에 꺼져 남은 이 기능의 폴더는 세지 않는다 (만들기가 확인하고 치운다)
  const stages = fs.readdirSync(lib).filter((n) => STAGE_NAME.test(n)).map((n) => `/${n}/`)
  const first = await listing(lib, stages, true)
  refuseFilters(lib, first.attributes)
  const list = first.files
  const pdfDirs = pdfDirsIn(lib, o.pdfFolders ?? [])
  const inPdf = (f: string) => pdfDirs.some((d) => f.startsWith(`${d}/`))
  const kept: string[] = []; const big: string[] = []; const repos: string[] = []; const secrets: string[] = []; const review: string[] = []
  let pdfs = 0; let junk = 0
  for (const f of list) {
    if (inPdf(f)) pdfs++
    else if (isJunk(f)) junk++
    // git은 안의 다른 저장소를 「폴더/」 한 줄로 낸다: 그대로 담으면 내용 없는 gitlink가 된다
    else if (f.endsWith('/')) repos.push(f)
    else if (looksSecret(f)) secrets.push(f)
    else if ((fs.lstatSync(path.join(lib, f), { throwIfNoEntry: false })?.size ?? 0) > BIG_FILE_BYTES) big.push(f)
    else { kept.push(f); if (needsReview(f)) review.push(f) }
  }
  for (const a of [kept, big, repos, secrets, review]) a.sort()
  const max = o.maxFiles ?? MAX_COMMIT_FILES
  if (kept.length > max) throw new WorkbenchError(409, t(`커밋할 파일이 ${kept.length}개로 너무 많아(상한 ${max}개) 시작하지 않습니다. 라이브러리 폴더가 맞는지 확인해 주세요.`, `There are too many files to commit (${kept.length}, limit ${max}), so nothing is started. Check that this is the library folder.`))

  const text = ignoreBefore?.toString('utf8') ?? ''
  const existing = new Set(text.split(/\r?\n/).map((l) => l.trim()))
  const has = (...lines: string[]) => lines.some((l) => existing.has(l))
  const lines = [
    ...pdfDirs.filter((d) => !has(d, `${d}/`, `/${d}`, `/${d}/`)).map(dirLine),
    ...JUNK.filter((j) => !has(j, `**/${j}`)),
    ...repos.map((r) => dirLine(r.slice(0, -1))), ...secrets.map(ignoreLine), ...big.map(ignoreLine),
  ]
  const add = lines.filter((l) => !existing.has(l))
  // 임시 git 폴더에는 이미 있는 줄과 상관없이 모두 적는다 (.gitignore는 끝에야 고치므로)
  const excludes = [...stages, ...pdfDirs.map(dirLine), ...JUNK, ...repos.map((r) => dirLine(r.slice(0, -1))), ...secrets.map(ignoreLine), ...big.map(ignoreLine)]
  // 제외 줄을 적은 채 다시 물어, 빼려던 것이 정말 빠지는지 본다 (하위 폴더 .gitignore의 「!」 줄은 제외를 되돌린다)
  const again = new Set((await listing(lib, excludes)).files)
  const keptSet = new Set(kept)
  const back = list.filter((f) => again.has(f) && !keptSet.has(f))
  if (back.length) throw new WorkbenchError(409, t(`이미 있는 .gitignore의 「!」 줄이 다시 넣어서 뺄 수 없는 파일이 있어 시작하지 않습니다: ${back.slice(0, 3).join(', ')}${back.length > 3 ? ` 외 ${back.length - 3}개` : ''}`, `An existing .gitignore "!" line re-includes files that should be left out, so nothing is started: ${back.slice(0, 3).join(', ')}${back.length > 3 ? ` and ${back.length - 3} more` : ''}`))
  if (again.size !== kept.length || kept.some((f) => !again.has(f))) throw new WorkbenchError(409, t('파일을 세는 동안 라이브러리 파일이 바뀌었습니다. 다시 확인해 주세요.', 'Library files changed while counting. Check again.'))

  let ignoreAfter: Buffer | null = null
  if (add.length) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lead = ignoreBefore?.length ? `${/\n$/.test(text) ? '' : eol}${eol}` : ''
    ignoreAfter = Buffer.concat([ignoreBefore ?? Buffer.alloc(0), Buffer.from(`${lead}${IGNORE_HEADER}${eol}${add.join(eol)}${eol}`, 'utf8')])
  }
  const tops = new Map<string, number>()
  for (const f of kept) {
    if (!f.startsWith('.') || f === '.gitignore' || f === '.gitattributes') continue
    const slash = f.indexOf('/')
    const name = slash < 0 ? f : f.slice(0, slash + 1)
    tops.set(name, (tops.get(name) ?? 0) + 1)
  }
  const hidden = [...tops].map(([name, files]) => ({ name, files })).sort((a, b) => a.name.localeCompare(b.name))
  // .gitignore를 새로 만들면 첫 커밋에 함께 들어간다
  const files = kept.length + (ignoreAfter && !keptSet.has('.gitignore') ? 1 : 0)
  const shown = { files, pdfDirs: pdfDirs.map((d) => `${d}/`), pdfs, big, repos, secrets, junk, review, hidden, add }
  const hash = createHash('sha256').update(JSON.stringify({ v: 1, kept, ...shown, ignore: ignoreBefore ? createHash('sha256').update(ignoreBefore).digest('hex') : null })).digest('hex').slice(0, 32)
  return { hash, ...shown, kept, excludes, ignoreBefore, ignoreAfter }
}

/** 화면에 보낼 것만 */
export function shownPlan(p: FullPlan): StartPlan {
  return { hash: p.hash, files: p.files, pdfDirs: p.pdfDirs, pdfs: p.pdfs, big: p.big, repos: p.repos, secrets: p.secrets, junk: p.junk, review: p.review, hidden: p.hidden, add: p.add }
}
