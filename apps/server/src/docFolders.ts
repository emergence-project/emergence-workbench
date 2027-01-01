// 「규칙과 운영」의 두 자리 (명세 158): 지침 쪽 workbench/rules/와 운영 쪽 workbench/operations/. 글과 한 겹 폴더를 만들고, 이름을 바꾸고, 옮기고, 지운다.
// 글이 든 자리가 고치는 법을 정하므로, 두 자리 사이의 이동은 사용자만 한다(routes/projectDocs.ts). 여기는 파일만 다룬다.
// AGENTS.md · CLAUDE.md · 결정은 다루지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import { writeAtomic } from './fsutil.js'
import { isLocked } from './guideLocks.js'
import { t } from './i18n.js'
import { slugOf } from './noteCopy.js'
import { trashFiles, type TrashedNote } from './noteTrash.js'
import { firstHeading, OPERATIONS_DIR, readDocs, RULE_FILE, RULES_DIR, subFolders } from './projectFolders.js'
import { assertRealInside, WorkbenchError, type Workbench } from './workbench.js'
import { trackedMove } from './writeLog.js'

export type Side = 'rules' | 'operations'
const DIR: Record<Side, string> = { rules: RULES_DIR, operations: OPERATIONS_DIR }
const SIDES: readonly Side[] = ['rules', 'operations']
/** 폴더 = 화면에 보일 이름 그대로. 맨 위의 글이면 null */
export interface FolderDoc { file: string; title: string; folder: string | null }
interface Row extends FolderDoc { side: Side; abs: string; content: string }

const fold = (s: string) => s.normalize('NFC').toLowerCase()
const rootOf = (side: Side) => `workbench/${DIR[side]}`
export const sideOf = (file: string): Side | undefined => SIDES.find((s) => file.startsWith(`${rootOf(s)}/`))

/** 맨 위의 글, 그다음 폴더마다. 더 깊은 폴더는 읽지 않는다 */
export const listSide = (wb: Workbench, side: Side): FolderDoc[] =>
  [null, ...subFolders(wb, DIR[side])].flatMap((folder) => readDocs(wb, folder === null ? DIR[side] : path.join(DIR[side], folder)).map(({ file, title }) => ({ file, title, folder })))

function rowOf(wb: Workbench, file: string): Row {
  const side = sideOf(file), missing = t(`규칙이나 운영 문서가 아님: ${file}`, `Not a rule or an operating document: ${file}`)
  const row = side && listSide(wb, side).find((d) => d.file === file)
  if (!side || !row) throw new WorkbenchError(404, missing)
  const abs = assertRealInside(path.join(fs.realpathSync(wb.root), DIR[side]), path.join(wb.repo, file), missing)
  return { ...row, side, abs, content: fs.readFileSync(abs, 'utf8') }
}
const refuseLocked = (row: Row): void => {
  if (isLocked(row.content)) throw new WorkbenchError(423, t(`잠긴 글이라 그대로 두었습니다: ${row.title}. 잠금을 먼저 풀어 주세요`, `Nothing was changed: ${row.title} is locked. Unlock it first`))
}

/** 폴더 이름. 한 겹만 받는다. 대소문자만 다르거나 한글을 풀어 쓴 이름이면 있는 폴더를 쓴다 */
function folderAt(wb: Workbench, side: Side, want: string | null): string | null {
  if (want === null) return null
  const name = want.normalize('NFC').trim()
  if (!name || name.length > 60 || name.startsWith('.') || /[/\\:\u0000-\u001f]/.test(name)) throw new WorkbenchError(400, t(`폴더 이름으로 쓸 수 없음: ${want}. 글은 ${rootOf(side)}/와 그 한 겹 폴더에만 둡니다`, `Not a folder name: ${want}. Documents stay in ${rootOf(side)}/ or one folder below it: give a plain folder name, not a path`))
  return subFolders(wb, DIR[side]).find((f) => fold(f) === fold(name)) ?? name
}

/** 두 자리를 통틀어 이미 쓰는 파일 이름인가: 어느 폴더로 옮겨도 부딪치지 않게 (without = 옮기는 글 자신) */
const takenBy = (wb: Workbench, name: string, without?: string): string | undefined =>
  SIDES.flatMap((s) => listSide(wb, s)).map((d) => d.file).find((f) => f !== without && fold(path.posix.basename(f)) === fold(name))

/** 링크인 폴더에는 쓰지 않는다 */
function noLink(wb: Workbench, dir: string): void {
  for (let d = dir; d.length >= wb.root.length; d = path.dirname(d)) if (fs.lstatSync(d, { throwIfNoEntry: false })?.isSymbolicLink()) throw new WorkbenchError(403, t('링크인 폴더에는 쓰지 않습니다', 'Not written: the folder is a link'))
}
function placeOf(wb: Workbench, side: Side, folder: string | null, name: string): { file: string; abs: string } {
  const file = [rootOf(side), ...(folder === null ? [] : [folder]), name].join('/'), abs = path.join(wb.repo, file)
  noLink(wb, path.dirname(abs))
  if (fs.lstatSync(abs, { throwIfNoEntry: false })) throw new WorkbenchError(409, t(`같은 이름의 파일이 있습니다: ${file}`, `A file with this name already exists: ${file}`))
  return { file, abs }
}
const dropEmpty = (dir: string): void => { try { fs.rmdirSync(dir) } catch { /* 다른 파일이 남아 있음 */ } }
const cleanTitle = (raw: string): string => {
  const title = raw.replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!title) throw new WorkbenchError(400, t('제목이 필요함', 'A title is required'))
  return title
}

/** 제목 줄만 있는 새 글. name(파일 이름)을 주지 않으면 제목으로 짓는다. newFolder = 없는 폴더를 새로 만들 때만 (있으면 거절). body = 제목 줄 아래의 글 (노트를 옮겨 올 때) */
export function createDoc(wb: Workbench, input: { side: Side; title: string; folder: string | null; name?: string | undefined; newFolder?: boolean | undefined; body?: string | undefined }): FolderDoc {
  const title = cleanTitle(input.title), { side } = input
  if (input.name !== undefined && !RULE_FILE.test(input.name)) throw new WorkbenchError(400, t(`파일 이름은 영문 소문자 · 숫자 · 하이픈과 .md: ${input.name}`, `The file name takes lowercase letters, digits and hyphens, and ends in .md: ${input.name}`))
  const folder = folderAt(wb, side, input.folder)
  if (input.newFolder && folder !== null && subFolders(wb, DIR[side]).includes(folder)) throw sameFolder(folder)
  const slug = slugOf(title), base = slug === 'note' ? 'doc' : slug
  let name = input.name ?? `${base}.md`
  const taken = takenBy(wb, name)
  if (taken && input.name) throw new WorkbenchError(409, t(`같은 이름의 파일이 있습니다: ${taken}`, `A file with this name already exists: ${taken}`))
  for (let n = 2; takenBy(wb, name); n++) name = `${base}-${n}.md`
  const { file, abs } = placeOf(wb, side, folder, name)
  writeAtomic(abs, side === 'rules' ? `---\nstatus: accepted\n---\n\n# ${title}\n` : `# ${title}\n${input.body === undefined ? '' : `\n${input.body}`}`)
  return { file, title, folder }
}

/** 다른 폴더로 옮긴다. 글은 그대로라, 옮긴 것을 한 커밋에 담으면 git이 문단의 쓴 이를 이어 읽는다 */
export function moveDoc(wb: Workbench, file: string, to: { side: Side; folder: string | null }): FolderDoc {
  const row = rowOf(wb, file), folder = folderAt(wb, to.side, to.folder), name = path.posix.basename(file)
  refuseLocked(row)
  if (to.side === row.side && folder === row.folder) throw new WorkbenchError(409, t('이미 이 자리에 있습니다', 'The document is already here'))
  const taken = takenBy(wb, name, file)
  if (taken) throw new WorkbenchError(409, t(`같은 이름의 파일이 있어 옮기지 않았습니다: ${taken}`, `Not moved: a file with this name already exists: ${taken}`))
  const at = placeOf(wb, to.side, folder, name), from = path.join(wb.repo, file)
  fs.mkdirSync(path.dirname(at.abs), { recursive: true })
  trackedMove(from, at.abs, () => fs.renameSync(from, at.abs))
  if (row.folder !== null) dropEmpty(path.dirname(from))
  return { file: at.file, title: row.title, folder }
}

/** 머리말의 title 칸이 차지하는 자리 [start, end). 여러 줄로 적은 값(`>` · `|` · 이어 쓴 줄)도 끝까지다. 머리말을 읽지 못하거나 칸이 없으면 null */
function titleSpan(yaml: string): { start: number; end: number } | null {
  const doc = YAML.parseDocument(yaml)
  const pair = !doc.errors.length && YAML.isMap(doc.contents) ? doc.contents.items.find((x) => YAML.isScalar(x.key) && x.key.value === 'title') : undefined
  const start = YAML.isScalar(pair?.key) ? pair.key.range?.[0] : undefined
  if (!pair || start === undefined) return null
  // 값을 적지 않은 칸은 쌍점까지다
  const end = Math.max(YAML.isNode(pair.value) ? pair.value.range?.[1] ?? 0 : 0, yaml.indexOf(':', start) + 1)
  // 여러 줄 값의 끝은 다음 줄의 처음이다: 줄바꿈은 남긴다
  return { start, end: start + yaml.slice(start, end).trimEnd().length }
}

/** 화면의 제목을 바꾼다. 파일 이름은 그대로다: 그 파일을 가리키는 링크가 살아 있게 */
export function renameDoc(wb: Workbench, file: string, raw: string): FolderDoc {
  const row = rowOf(wb, file), title = cleanTitle(raw), f = frontMatter(row.content)
  refuseLocked(row)
  const body = f ? f.body : row.content, head = row.content.slice(0, row.content.length - body.length)
  const own = f && titleSpan(f.yaml), h1 = own ? null : firstHeading(body), at = own ? head.indexOf(f!.yaml) : 0
  const next = own ? `${head.slice(0, at + own.start)}title: ${JSON.stringify(title)}${head.slice(at + own.end)}${body}`
    : head + (h1 ? `${body.slice(0, h1.start)}# ${title}${body.slice(h1.end)}` : `# ${title}\n\n${body}`)
  if (next !== row.content) writeAtomic(row.abs, next)
  return { file, title, folder: row.folder }
}

/** 노트와 같은 휴지통에 15일 둔다 (noteTrash.ts) */
export function trashDoc(wb: Workbench, file: string): TrashedNote {
  const row = rowOf(wb, file)
  refuseLocked(row)
  const gone = trashFiles(wb.repo, wb.root, [file], row.title)
  if (row.folder !== null) dropEmpty(path.dirname(path.join(wb.repo, file)))
  return gone
}

const sameFolder = (name: string) => new WorkbenchError(409, t(`같은 이름의 폴더가 있습니다: ${name}`, `A folder with this name already exists: ${name}`))

/** 폴더의 글. 글이 아닌 것이 섞였으면 거절한다: 화면에 보이지 않는 파일까지 옮기거나 지우지 않게 */
export function docsIn(wb: Workbench, side: Side, name: string): FolderDoc[] {
  const docs = listSide(wb, side).filter((d) => d.folder === name)
  if (!docs.length) throw new WorkbenchError(404, t(`글이 있는 폴더가 아님: ${name}`, `Not a folder with documents: ${name}`))
  noLink(wb, path.join(wb.root, DIR[side], name))
  const shown = new Set(docs.map((d) => path.posix.basename(d.file)))
  const other = fs.readdirSync(path.join(wb.root, DIR[side], name)).filter((n) => !shown.has(n) && n !== '.DS_Store')
  if (other.length) throw new WorkbenchError(409, t(`글이 아닌 것이 있어 폴더를 그대로 두었습니다: ${other.slice(0, 3).join(', ')}`, `The folder was left as it is: it holds something other than documents: ${other.slice(0, 3).join(', ')}`))
  return docs
}
/** 폴더의 이름을 바꾸거나 다른 쪽으로 옮긴다 */
export function moveFolder(wb: Workbench, side: Side, name: string, to: { side: Side; name: string }): FolderDoc[] {
  const docs = docsIn(wb, side, name), want = to.name.normalize('NFC').trim()
  docs.forEach((d) => refuseLocked(rowOf(wb, d.file)))
  const there = folderAt(wb, to.side, want)!
  if (to.side === side && there === name && want === name) throw new WorkbenchError(409, t('이름이 같습니다', 'The name is the same'))
  // 대소문자만 바꾸는 것은 같은 폴더다
  if (subFolders(wb, DIR[to.side]).includes(there) && !(to.side === side && there === name)) throw sameFolder(there)
  const from = path.join(wb.root, DIR[side], name), dest = path.join(wb.root, DIR[to.side], want)
  noLink(wb, path.dirname(dest))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  trackedMove(from, dest, () => fs.renameSync(from, dest))
  return docs.map((d) => ({ ...d, file: `${rootOf(to.side)}/${want}/${path.posix.basename(d.file)}`, folder: want }))
}

export function trashFolder(wb: Workbench, side: Side, name: string): TrashedNote {
  const docs = docsIn(wb, side, name)
  docs.forEach((d) => refuseLocked(rowOf(wb, d.file)))
  const gone = trashFiles(wb.repo, wb.root, docs.map((d) => d.file), name)
  fs.rmSync(path.join(wb.root, DIR[side], name, '.DS_Store'), { force: true })
  dropEmpty(path.join(wb.root, DIR[side], name))
  return gone
}
