// 「git 저장소로 시작」의 계획 (12/1): 첫 커밋에 무엇이 들고 무엇이 빠지는지. 미리보기와 만들기(libraryGitStart.ts)가 같은 계산을 쓴다.
// 라이브러리에는 아무것도 쓰지 않는다: 임시 폴더의 빈 git 저장소로 라이브러리를 작업 폴더 삼아 git이 담을 파일을 묻는다.
// 빼는 것: 라이브러리 안 PDF 폴더 · 1MB 넘는 파일 · 안의 다른 git 저장소 · 비밀값으로 보이는 이름 · .DS_Store
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gitRun, GIT_TIMEOUT } from './git.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

/** 이보다 큰 파일은 커밋하지 않는다 (그림 규칙: 한 장 1MB 아래만 Git) */
export const BIG_FILE_BYTES = 1024 * 1024
/** 첫 커밋에 담는 파일 수의 상한: 넘으면 라이브러리 폴더가 아닌 큰 폴더로 보고 거절한다 */
export const MAX_COMMIT_FILES = 20_000
/** 라이브러리 안의 기본 PDF 폴더 (registry.ts defaultPdfFolder) */
const PDF_DIR = 'pdfs'
/** 틀(templates/shared-library/.gitignore)과 같은 줄 */
const JUNK = '.DS_Store'
export const IGNORE_HEADER = '# Emergence Workbench: left out of git when the repository was started'
const BIG_BUFFER = 256 * 1024 * 1024
/** 이 기능이 라이브러리 안에 잠깐 두는 폴더의 이름 꼴 (libraryGitStart.ts) */
export const STAGE_NAME = /^\.rw-git-start-[0-9a-f]{16}$/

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
  /** 빼는 .DS_Store 수 */
  junk: number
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
  const name = rel.slice(rel.lastIndexOf('/') + 1).toLowerCase()
  if (/^\.env(\..+)?$/.test(name)) return !/\.(example|sample|template|dist)$/.test(name)
  if (/^id_(rsa|dsa|ecdsa|ed25519)$/.test(name)) return true
  if (/\.(pem|key|p12|pfx|keystore|jks|kdbx)$/.test(name)) return true
  if (['.netrc', '.npmrc', '.pypirc', '.htpasswd', 'credentials', 'credentials.json', 'token.json'].includes(name)) return true
  return /^client_secret.*\.json$/.test(name) || /^secrets?\.(json|ya?ml|toml|txt)$/.test(name)
}

/**
 * 통째로 저장소로 만들지 않는 흔한 큰 폴더: 디스크 맨 위 · 집 폴더와 그 위 · 문서 · 데스크톱 · 내려받기 · 라이브러리(맥) · 클라우드 폴더 맨 위.
 * 그런 폴더면 화면에 보일 이름
 */
export function broadFolder(lib: string, home = os.homedir()): string | null {
  const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
  const h = real(home)
  if (lib === path.parse(lib).root) return t('디스크 맨 위', 'a disk root')
  if (lib === h || h.startsWith(lib + path.sep)) return t('집 폴더', 'the home folder')
  const named: [string, string][] = [
    ['Documents', t('문서 폴더', 'the Documents folder')], ['Desktop', t('데스크톱', 'the Desktop')], ['Downloads', t('내려받기 폴더', 'the Downloads folder')],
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

/** git이 첫 커밋에 담을 파일 (이미 있는 .gitignore와 전체 제외 설정을 따름). excludes는 임시 저장소의 info/exclude에 적는다 */
async function listing(lib: string, excludes: string[]): Promise<string[]> {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-libgit-'))
  try {
    const repo = path.join(scratch, 'repo')
    await gitRun(['init', '--quiet', repo], { timeout: GIT_TIMEOUT.read })
    if (excludes.length) fs.appendFileSync(path.join(repo, '.git', 'info', 'exclude'), `\n${excludes.join('\n')}\n`)
    const out = await gitRun(['--git-dir', path.join(repo, '.git'), '--work-tree', lib, 'ls-files', '-z', '--others', '--exclude-standard'], { timeout: GIT_TIMEOUT.remote, maxBuffer: BIG_BUFFER })
    return out.split('\0').filter(Boolean)
  } finally { fs.rmSync(scratch, { recursive: true, force: true }) }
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
  const list = await listing(lib, stages)
  const pdfDirs = pdfDirsIn(lib, o.pdfFolders ?? [])
  const inPdf = (f: string) => pdfDirs.some((d) => f.startsWith(`${d}/`))
  const kept: string[] = []; const big: string[] = []; const repos: string[] = []; const secrets: string[] = []
  let pdfs = 0; let junk = 0
  for (const f of list) {
    if (inPdf(f)) pdfs++
    // git은 안의 다른 저장소를 「폴더/」 한 줄로 낸다: 그대로 담으면 내용 없는 gitlink가 된다
    else if (f.endsWith('/')) repos.push(f)
    else if (f === JUNK || f.endsWith(`/${JUNK}`)) junk++
    else if (looksSecret(f)) secrets.push(f)
    else if ((fs.lstatSync(path.join(lib, f), { throwIfNoEntry: false })?.size ?? 0) > BIG_FILE_BYTES) big.push(f)
    else kept.push(f)
  }
  for (const a of [kept, big, repos, secrets]) a.sort()
  const max = o.maxFiles ?? MAX_COMMIT_FILES
  if (kept.length > max) throw new WorkbenchError(409, t(`커밋할 파일이 ${kept.length}개로 너무 많아(상한 ${max}개) 시작하지 않습니다. 라이브러리 폴더가 맞는지 확인해 주세요.`, `There are too many files to commit (${kept.length}, limit ${max}), so nothing is started. Check that this is the library folder.`))

  const text = ignoreBefore?.toString('utf8') ?? ''
  const existing = new Set(text.split(/\r?\n/).map((l) => l.trim()))
  const has = (...lines: string[]) => lines.some((l) => existing.has(l))
  const lines = [
    ...pdfDirs.filter((d) => !has(d, `${d}/`, `/${d}`, `/${d}/`)).map(dirLine),
    ...(has(JUNK, `**/${JUNK}`) ? [] : [JUNK]),
    ...repos.map((r) => dirLine(r.slice(0, -1))), ...secrets.map(ignoreLine), ...big.map(ignoreLine),
  ]
  const add = lines.filter((l) => !existing.has(l))
  // 임시 git 폴더에는 이미 있는 줄과 상관없이 모두 적는다 (.gitignore는 끝에야 고치므로)
  const excludes = [...stages, ...pdfDirs.map(dirLine), JUNK, ...repos.map((r) => dirLine(r.slice(0, -1))), ...secrets.map(ignoreLine), ...big.map(ignoreLine)]
  // 제외 줄을 적은 채 다시 물어, 빼려던 것이 정말 빠지는지 본다 (하위 폴더 .gitignore의 「!」 줄은 제외를 되돌린다)
  const again = new Set(await listing(lib, excludes))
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
  const shown = { files, pdfDirs: pdfDirs.map((d) => `${d}/`), pdfs, big, repos, secrets, junk, hidden, add }
  const hash = createHash('sha256').update(JSON.stringify({ v: 1, kept, ...shown, ignore: ignoreBefore ? createHash('sha256').update(ignoreBefore).digest('hex') : null })).digest('hex').slice(0, 32)
  return { hash, ...shown, kept, excludes, ignoreBefore, ignoreAfter }
}

/** 화면에 보낼 것만 */
export function shownPlan(p: FullPlan): StartPlan {
  return { hash: p.hash, files: p.files, pdfDirs: p.pdfDirs, pdfs: p.pdfs, big: p.big, repos: p.repos, secrets: p.secrets, junk: p.junk, hidden: p.hidden, add: p.add }
}
