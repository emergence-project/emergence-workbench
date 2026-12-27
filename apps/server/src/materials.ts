import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { detex } from './bibText.js'
import { fileCache } from './readCache.js'
import path from 'node:path'
import { WorkbenchError, assertRealInside, type ProjectSources } from './workbench.js'
import { t } from './i18n.js'
import type { BibEntry, MaterialFile } from '@rw/core/contract/research'
export type { BibEntry, MaterialFile }

/**
 * 프로젝트 자료: 읽을 논문(저장소 맨 위 *.bib)과 받아 둔 파일(workbench/materials/).
 * - 논문 PDF는 arXiv 번호(eprint)가 있으면 앱이 받아 materials/<인용 키>.pdf로 둔다.
 * - 발표자료·그림 등 다른 파일은 사용자가 materials/에 넣는다. PDF는 앱 안에서 보고, 그 밖(pptx·key 등)은 맥 앱으로 연다.
 * - materials/ 안에 자기 자신까지 무시하는 .gitignore를 두어 연구 저장소 git에 아무것도 나타나지 않게 한다. 저장소의 다른 파일은 건드리지 않는다.
 */

export const MATERIALS_DIR = 'materials'
const MAX_DOWNLOAD = 60 * 1024 * 1024

/** 아주 단순한 BibTeX 읽기: @type{key, field = {…} | "…" | 숫자, …}. 중괄호 안의 중괄호를 센다 */
export function parseBib(text: string, source = ''): BibEntry[] {
  const out: BibEntry[] = []
  const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const type = m[1]!.toLowerCase()
    if (type === 'comment' || type === 'string' || type === 'preamble') continue
    const entry: BibEntry = { key: m[2]!, type, source }
    let i = re.lastIndex
    let depth = 1
    // 항목 끝(바깥 중괄호)까지 필드를 읽는다
    while (i < text.length && depth > 0) {
      const f = /\s*,?\s*(\w+)\s*=\s*/y
      f.lastIndex = i
      const fm = f.exec(text)
      if (!fm) {
        if (text[i] === '}') { depth = 0; i++; break }
        i++
        continue
      }
      i = f.lastIndex
      let value = ''
      if (text[i] === '{') {
        let d = 0
        const start = i
        for (; i < text.length; i++) {
          if (text[i] === '{') d++
          else if (text[i] === '}' && --d === 0) { i++; break }
        }
        value = text.slice(start + 1, i - 1)
      } else if (text[i] === '"') {
        // 중괄호 안의 따옴표({\"o})는 값의 끝이 아니다. 짝이 맞지 않는 중괄호면(필드의 } 를 넘어감) 첫 따옴표에서 끝낸다
        let end = -1
        for (let k = i + 1, d = 0; k < text.length && d >= 0; k++) {
          if (text[k] === '{') d++
          else if (text[k] === '}') d--
          else if (text[k] === '"' && d === 0) { end = k; break }
          else if (text[k] === '@' && text[k - 1] === '\n') break
        }
        if (end < 0) end = text.indexOf('"', i + 1)
        value = text.slice(i + 1, end < 0 ? text.length : end)
        i = end < 0 ? text.length : end + 1
      } else {
        const vm = /[^,}\s]+/y
        vm.lastIndex = i
        value = vm.exec(text)?.[0] ?? ''
        i = vm.lastIndex || i + 1
      }
      const name = fm[1]!.toLowerCase()
      if (name === 'title' || name === 'author' || name === 'editor' || name === 'journal' || name === 'booktitle' || name === 'publisher') entry[name] = detex(value)
      else if (name === 'year' || name === 'eprint' || name === 'doi') entry[name] = value.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
    }
    re.lastIndex = i
    out.push(entry)
  }
  return out
}

const kindOf = (name: string): MaterialFile['kind'] => {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.pdf') return 'pdf'
  if (ext === '.pptx' || ext === '.ppt' || ext === '.key' || ext === '.odp') return 'slides'
  if (/^\.(png|jpe?g|gif|svg|webp)$/.test(ext)) return 'image'
  return 'other'
}

export function materialsDir(wbRoot: string): string { return path.join(wbRoot, MATERIALS_DIR) }

/** materials/를 만들고, 받은 파일이 연구 저장소 git에 들어가지 않게 자체 .gitignore를 둔다 */
export function ensureMaterialsDir(wbRoot: string): string {
  const dir = materialsDir(wbRoot)
  fs.mkdirSync(dir, { recursive: true })
  const ignore = path.join(dir, '.gitignore')
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '# 연구 작업대: 받은 논문·자료는 git에 넣지 않는다 (용량). 이 파일까지 무시해 저장소 git status에 나타나지 않는다. 목록의 정본은 refs.bib\n*\n')
  return dir
}

const NO_SOURCES: ProjectSources = { canon: [], bib: [], materials: [], reviews: [], manuscripts: [] }

/** 참고 자료에 두는 읽을 자료 (10/28 피드백 20:56): PDF · 발표 · 그림과 글 문서. 코드(.py · .jl · .ipynb …)와 데이터는 저장소 파일 나무에서 본다 */
const READABLE_DOC = /^\.(md|txt|docx?|rtf|odt|html?)$/
const isReadable = (name: string) => kindOf(name) !== 'other' || READABLE_DOC.test(path.extname(name).toLowerCase())

function filesIn(dir: string, nameOf: (file: string) => string): MaterialFile[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((n) => !n.startsWith('.') && isReadable(n)).flatMap((n) => {
    const st = fs.statSync(path.join(dir, n))
    return st.isFile() ? [{ name: nameOf(n), size: st.size, mtime: st.mtimeMs, kind: kindOf(n) }] : []
  })
}

const cachedBib = fileCache((raw) => parseBib(raw))
export function listMaterials(wbRoot: string, sources: ProjectSources = NO_SOURCES): { bib: BibEntry[]; files: MaterialFile[]; dir: string } {
  const repo = path.dirname(wbRoot)
  const dir = materialsDir(wbRoot)
  const files: MaterialFile[] = [
    ...filesIn(dir, (n) => n),
    ...sources.materials.flatMap((d) => filesIn(path.join(repo, d), (n) => `${d}/${n}`)),
  ]
  // bib: research.yaml의 sources.bib, 없으면 저장소 맨 위 *.bib
  const bibFiles = sources.bib.length ? sources.bib : fs.readdirSync(repo).filter((n) => n.endsWith('.bib')).sort()
  const bib = bibFiles.flatMap((n) => cachedBib(path.join(repo, n)).map((e) => ({ ...e, source: n })))
  for (const e of bib) {
    const f = files.find((x) => x.name === `${e.key}.pdf`)
    if (f) { e.file = f.name; f.bibKey = e.key }
  }
  return { bib, files: files.sort((a, b) => b.mtime - a.mtime), dir }
}

/** 자료 파일 경로. workbench/materials/의 이름이거나, sources.materials 폴더 바로 아래 파일의 저장소 기준 경로만 받는다 */
export function materialPath(wbRoot: string, name: string, sources: ProjectSources = NO_SOURCES): string {
  if (!name || name.startsWith('.') || name.includes('..') || path.basename(name).startsWith('.')) throw new WorkbenchError(400, t('파일 이름이 올바르지 않음', 'Invalid file name'))
  const base = name.includes('/') ? path.dirname(name) : null
  if (base !== null && !sources.materials.includes(base)) throw new WorkbenchError(400, t('자료 폴더 밖의 파일', 'File outside the materials folders'))
  const file = base !== null ? path.join(path.dirname(wbRoot), name) : path.join(materialsDir(wbRoot), name)
  if (!fs.existsSync(file)) throw new WorkbenchError(404, t(`자료가 없음: ${name}`, `No such material: ${name}`))
  assertRealInside(base !== null ? path.join(path.dirname(wbRoot), base) : materialsDir(wbRoot), file, t('자료 폴더 밖의 파일', 'File outside the materials folders'))
  return file
}

export const contentTypeOf = (name: string): string => ({
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
} as Record<string, string>)[path.extname(name).toLowerCase()] ?? 'application/octet-stream'

/** bib 키를 파일 이름으로 써도 되는지: 경로 구분자·`..`·앞의 점이 없는 것만 */
export const isSafeKey = (k: string): boolean => /^[A-Za-z0-9][A-Za-z0-9_:.+-]{0,120}$/.test(k) && !k.includes('..')

/** arXiv 번호가 있는 논문의 PDF를 받아 materials/<키>.pdf로 둔다 */
export async function fetchArxiv(wbRoot: string, key: string, fetchImpl: typeof fetch = fetch, sources: ProjectSources = NO_SOURCES): Promise<MaterialFile> {
  // 키가 파일 이름이 되므로(materials/<키>.pdf) `../x` 같은 키로 폴더 밖에 쓰지 않게 한다
  if (!isSafeKey(key)) throw new WorkbenchError(400, t(`파일 이름으로 쓸 수 없는 키: ${key}`, `Key cannot be used as a file name: ${key}`))
  const entry = listMaterials(wbRoot, sources).bib.find((e) => e.key === key)
  if (!entry) throw new WorkbenchError(404, t(`bib에 없는 키: ${key}`, `Key not in bib: ${key}`))
  if (!entry.eprint) throw new WorkbenchError(400, t(`${key}에는 arXiv 번호(eprint)가 없습니다`, `${key} has no arXiv number (eprint)`))
  if (!/^[\w.\-/]+$/.test(entry.eprint)) throw new WorkbenchError(400, t(`arXiv 번호가 올바르지 않음: ${entry.eprint}`, `Invalid arXiv number: ${entry.eprint}`))
  // 이미 있는 PDF(사람이 주석을 단 것일 수 있음)는 덮지 않는다
  if (fs.existsSync(path.join(materialsDir(wbRoot), `${key}.pdf`))) throw new WorkbenchError(409, t(`materials/${key}.pdf가 이미 있어 받지 않았습니다`, `materials/${key}.pdf already exists, so nothing was downloaded`))
  const res = await fetchImpl(`https://arxiv.org/pdf/${entry.eprint}`, { signal: AbortSignal.timeout(60_000), redirect: 'follow' })
  if (!res.ok) throw new WorkbenchError(502, t(`arXiv에서 받지 못했습니다 (${res.status})`, `Could not download from arXiv (${res.status})`))
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > MAX_DOWNLOAD) throw new WorkbenchError(502, t('PDF가 너무 큽니다', 'The PDF is too large'))
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new WorkbenchError(502, t('arXiv가 PDF가 아닌 응답을 주었습니다', 'arXiv did not return a PDF'))
  const dir = ensureMaterialsDir(wbRoot)
  const name = `${key}.pdf`
  const tmp = path.join(dir, `.${name}.part`)
  fs.writeFileSync(tmp, buf)
  fs.renameSync(tmp, path.join(dir, name))
  const st = fs.statSync(path.join(dir, name))
  return { name, size: st.size, mtime: st.mtimeMs, kind: 'pdf', bibKey: key }
}

/** 맥 앱으로 열기 (발표자료 등 브라우저가 못 그리는 파일). 맥이 아니면 거절 */
/** Finder(윈도우는 파일 탐색기)에서 그 파일을 고른 채로 폴더를 연다 */
export function revealInFinder(file: string): Promise<void> {
  // 탐색기는 잘 열어도 1을 돌려주므로 오류를 보지 않는다
  if (process.platform === 'win32') return new Promise((resolve) => execFile('explorer.exe', [`/select,${path.resolve(file)}`], () => resolve()))
  if (process.platform !== 'darwin') return Promise.reject(new WorkbenchError(501, t('맥에서만 Finder로 볼 수 있습니다', 'Showing in Finder works only on a Mac')))
  return new Promise((resolve, reject) => execFile('open', ['-R', file], (e) => (e ? reject(new WorkbenchError(500, e.message)) : resolve())))
}

/** 윈도우의 폴더 고르기 창 (PowerShell · .NET FolderBrowserDialog). 글과 시작 폴더는 환경 변수로 넘긴다 */
function chooseFolderWindows(prompt: string, start?: string): Promise<string | null> {
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$d = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$d.Description = $env:RW_PICK_PROMPT',
    '$d.ShowNewFolderButton = $true',
    'if ($env:RW_PICK_START) { $d.SelectedPath = $env:RW_PICK_START }',
    '$top = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }',
    'if ($d.ShowDialog($top) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::OutputEncoding = [Text.Encoding]::UTF8; Write-Output $d.SelectedPath }',
  ].join('; ')
  const env = { ...process.env, RW_PICK_PROMPT: prompt, RW_PICK_START: start && fs.existsSync(start) ? start : '' }
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { env, timeout: 10 * 60_000, windowsHide: true }, (e, out, err) => {
    if (e) return reject(new WorkbenchError(500, String(err || e.message).trim()))
    resolve(out.trim() || null)
  }))
}

/** 맥의 Finder 폴더 고르기 창을 띄우고 고른 폴더의 경로를 돌려준다. 취소하면 null (맥) */
export function chooseFolder(prompt: string, start?: string): Promise<string | null> {
  if (process.platform === 'win32') return chooseFolderWindows(prompt, start)
  if (process.platform !== 'darwin') return Promise.reject(new WorkbenchError(501, t('맥에서만 Finder로 고를 수 있습니다. 경로를 적어 주세요.', 'Choosing in Finder works only on a Mac. Type the path.')))
  // 글은 스크립트에 끼워 넣지 않고 인자로 넘긴다
  const script = ['on run argv', 'set p to item 1 of argv', 'if (count of argv) > 1 then', 'return POSIX path of (choose folder with prompt p default location (POSIX file (item 2 of argv)))', 'end if', 'return POSIX path of (choose folder with prompt p)', 'end run']
  const args = [...script.flatMap((l) => ['-e', l]), prompt, ...(start && fs.existsSync(start) ? [start] : [])]
  return new Promise((resolve, reject) => execFile('osascript', args, { timeout: 10 * 60_000 }, (e, out, err) => {
    if (!e) return resolve(out.trim().replace(/(.)\/$/, '$1'))
    // -128: 사용자가 취소
    if (/-128/.test(String(err))) return resolve(null)
    reject(new WorkbenchError(500, String(err || e.message).trim()))
  }))
}

/** 시스템 앱으로 여는 파일 종류: 문서·그림·글·웹 쪽만 (웹 쪽은 브라우저가 연다, 12/22 사용자 결정). 받은(clone) 저장소의 .command·.app·스크립트는 열지(실행하지) 않는다 */
export const OPENABLE = /\.(pdf|key|pages|numbers|pptx?|docx?|xlsx?|png|jpe?g|gif|svg|webp|tiff?|eps|ai|txt|md|csv|tex|bib|html?)$/i

export function openWithSystem(file: string): Promise<void> {
  // 이름이 a.pdf인 링크가 실행 파일을 가리킬 수 있으니, 링크를 따라간 실제 대상의 이름도 본다
  let real = file
  try { real = fs.realpathSync(file) } catch { /* 없는 파일은 아래 open이 알린다 */ }
  if (!OPENABLE.test(file) || !OPENABLE.test(real)) return Promise.reject(new WorkbenchError(415, t(`이 종류의 파일은 앱에서 열지 않습니다: ${path.basename(file)}`, `The app does not open this kind of file: ${path.basename(file)}`)))
  // 윈도우: 탐색기에 넘기면 연결된 앱으로 연다 (잘 열어도 1을 돌려주므로 오류를 보지 않는다)
  if (process.platform === 'win32') return new Promise((resolve) => execFile('explorer.exe', [path.resolve(real)], () => resolve()))
  if (process.platform !== 'darwin') return Promise.reject(new WorkbenchError(501, t('맥에서만 열 수 있습니다', 'Opening works only on a Mac')))
  return new Promise((resolve, reject) => execFile('open', [file], (e) => (e ? reject(new WorkbenchError(500, e.message)) : resolve())))
}
