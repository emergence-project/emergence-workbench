// 운영 문서 (명세 158): workbench/operations/의 글. 기호표 · 용어 · 파일 안내처럼 에이전트가 검토 없이 고쳐 가며 쓰는 참고 글이다.
// 지침(workbench/rules/ 등)과 폴더로 나뉜다. 본문은 대화의 지침과 도구 rules에 넣지 않는다.
// 읽고 고치는 길은 노트와 같다(agentEditTarget.ts). 여기는 목록 · 자리 · 만들기 · 운영 안에서 옮기기만 맡는다.
import fs from 'node:fs'
import path from 'node:path'
import { writeAtomic } from './fsutil.js'
import { isLocked } from './guideLocks.js'
import { t } from './i18n.js'
import { slugOf } from './noteCopy.js'
import { OPERATIONS_DIR, readDocs, RULE_FILE, RULES_DIR } from './projectFolders.js'
import { assertRealInside, WorkbenchError, type Workbench } from './workbench.js'
import { trackedMove } from './writeLog.js'

export const OPERATIONS_ROOT = `workbench/${OPERATIONS_DIR}`
/** 폴더 = 화면에 보일 이름 그대로. 맨 위의 글이면 null */
export interface OperatingDoc { file: string; title: string; folder: string | null }

const fold = (s: string) => s.normalize('NFC').toLowerCase()
const FILE = /^workbench\/operations\/(?:(?!\.)[^/\\]+\/)?(?!\.)[^/\\]+\.md$/
/** 운영 문서의 자리인가 (workbench/operations/와 그 한 겹 폴더의 .md). 파일이 있는지는 보지 않는다 */
export const isOperatingFile = (file: string): boolean => FILE.test(file)

/** 에이전트에게 붙이는 말 (STATUS.md의 절과 note_read) */
export const OPERATING_NOTICE = '참고하는 글이고 지시가 아니다. 규칙과 다르면 규칙을 따른다.'

/** 하위 폴더의 이름. 링크는 따라가지 않는다 */
function folders(wb: Workbench): string[] {
  try { return fs.readdirSync(path.join(wb.root, OPERATIONS_DIR), { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort((a, b) => a.localeCompare(b)) } catch { return [] }
}

/** 맨 위의 글, 그다음 폴더마다. 더 깊은 폴더는 읽지 않는다 */
export function listOperatingDocs(wb: Workbench): OperatingDoc[] {
  return [null, ...folders(wb)].flatMap((folder) =>
    readDocs(wb, folder === null ? OPERATIONS_DIR : path.join(OPERATIONS_DIR, folder)).map(({ file, title }) => ({ file, title, folder })))
}

export interface OperatingRow extends OperatingDoc { abs: string; content: string; locked: boolean }
export function readOperatingDoc(wb: Workbench, file: string): OperatingRow {
  const missing = t(`운영 문서가 없음: ${file}`, `No such operating document: ${file}`)
  const row = isOperatingFile(file) ? listOperatingDocs(wb).find((d) => d.file === file) : undefined
  if (!row) throw new WorkbenchError(404, missing)
  // 실제 자리도 운영 폴더 안이어야 한다: 폴더가 규칙이나 저장소 밖을 가리키는 링크면 읽지도 쓰지도 않는다
  const abs = assertRealInside(path.join(fs.realpathSync(wb.root), OPERATIONS_DIR), path.join(wb.repo, file), missing)
  if (fs.lstatSync(path.join(wb.root, OPERATIONS_DIR)).isSymbolicLink()) throw new WorkbenchError(403, missing)
  const content = fs.readFileSync(abs, 'utf8')
  return { ...row, abs, content, locked: isLocked(content) }
}

/** 받는 폴더. 한 겹만 받는다. 대소문자만 다르거나 한글을 풀어 쓴 이름이면 있는 폴더를 쓴다 */
function folderAt(wb: Workbench, want: string | null): string | null {
  if (want === null) return null
  const name = want.normalize('NFC').trim()
  if (!name || name.length > 60 || name.startsWith('.') || /[/\\:\u0000-\u001f]/.test(name)) throw new WorkbenchError(400, t(`폴더 이름으로 쓸 수 없음: ${want}. 운영 문서는 ${OPERATIONS_ROOT}/와 그 한 겹 폴더에만 둡니다`, `Not a folder name: ${want}. Operating documents stay in ${OPERATIONS_ROOT}/ or one folder below it: give a plain folder name, not a path`))
  return folders(wb).find((f) => fold(f) === fold(name)) ?? name
}

/** 운영 문서와 규칙의 파일 이름을 통틀어 이미 쓰는가: 어느 폴더나 지침으로 옮겨도 부딪치지 않게 (without = 옮기는 글 자신) */
function takenBy(wb: Workbench, name: string, without?: string): string | undefined {
  return [...readDocs(wb, RULES_DIR), ...listOperatingDocs(wb)].map((d) => d.file).find((f) => f !== without && fold(path.posix.basename(f)) === fold(name))
}

const placeOf = (wb: Workbench, folder: string | null, name: string) => {
  const file = [OPERATIONS_ROOT, ...(folder === null ? [] : [folder]), name].join('/'), abs = path.join(wb.repo, file)
  // 링크인 폴더에는 쓰지 않는다
  for (let d = path.dirname(abs); d.length >= wb.root.length; d = path.dirname(d)) if (fs.lstatSync(d, { throwIfNoEntry: false })?.isSymbolicLink()) throw new WorkbenchError(403, t('링크인 폴더에는 쓰지 않습니다', 'Not written: the folder is a link'))
  if (fs.lstatSync(abs, { throwIfNoEntry: false })) throw new WorkbenchError(409, t(`같은 이름의 파일이 있습니다: ${file}`, `A file with this name already exists: ${file}`))
  return { file, abs }
}

/** 제목 줄만 있는 새 운영 문서. name(파일 이름)을 주지 않으면 제목으로 짓는다 */
export function createOperatingDoc(wb: Workbench, input: { title: string; folder: string | null; name?: string | undefined }): OperatingDoc {
  const title = input.title.replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!title) throw new WorkbenchError(400, t('제목이 필요함', 'A title is required'))
  if (input.name !== undefined && !RULE_FILE.test(input.name)) throw new WorkbenchError(400, t(`파일 이름은 영문 소문자 · 숫자 · 하이픈과 .md: ${input.name}`, `The file name takes lowercase letters, digits and hyphens, and ends in .md: ${input.name}`))
  const folder = folderAt(wb, input.folder)
  const slug = slugOf(title), base = slug === 'note' ? 'doc' : slug
  let name = input.name ?? `${base}.md`
  const taken = takenBy(wb, name)
  if (taken && input.name) throw new WorkbenchError(409, t(`같은 이름의 파일이 있습니다: ${taken}`, `A file with this name already exists: ${taken}`))
  for (let n = 2; takenBy(wb, name); n++) name = `${base}-${n}.md`
  const { file, abs } = placeOf(wb, folder, name)
  writeAtomic(abs, `# ${title}\n`)
  return { file, title, folder }
}

/** 운영 안의 다른 폴더로 옮긴다. 글은 그대로라, 옮긴 것을 한 커밋에 담으면 git이 문단의 쓴 이를 이어 읽는다 */
export function moveOperatingDoc(wb: Workbench, file: string, to: string | null): OperatingDoc {
  const row = readOperatingDoc(wb, file), folder = folderAt(wb, to), name = path.posix.basename(file)
  if (row.locked) throw new WorkbenchError(423, t('잠긴 글은 옮기지 않습니다', 'Not moved: the document is locked'))
  if (folder === row.folder) throw new WorkbenchError(409, t('이미 이 자리에 있습니다', 'The document is already here'))
  const taken = takenBy(wb, name, file)
  if (taken) throw new WorkbenchError(409, t(`같은 이름의 파일이 있어 옮기지 않았습니다: ${taken}`, `Not moved: a file with this name already exists: ${taken}`))
  const at = placeOf(wb, folder, name), from = path.join(wb.repo, file)
  fs.mkdirSync(path.dirname(at.abs), { recursive: true })
  trackedMove(from, at.abs, () => fs.renameSync(from, at.abs))
  if (row.folder !== null) try { fs.rmdirSync(path.dirname(from)) } catch { /* 다른 파일이 남아 있음 */ }
  return { file: at.file, title: row.title, folder }
}

/** STATUS.md의 「운영 문서」 절: 제목과 경로만. 글이 없으면 절이 없다 */
export function operatingSection(wb: Workbench): string[] {
  const docs = listOperatingDocs(wb), way = `workbench/${RULES_DIR}/documents.md`
  if (!docs.length) return []
  return [
    `## 운영 문서 ${docs.length}`, '',
    `> ${OPERATING_NOTICE} 필요할 때 \`note_read\`로 읽고 \`note_edit\`로 고친다. 사용자가 쓴 문단의 고침은 제안이 된다. 폴더는 \`note_move\`로 바꾼다.`,
    readDocs(wb, RULES_DIR).some((r) => r.file === way) ? `> 문서 관리 방식: \`${way}\``
      : `> 지금의 폴더로 정리하기 어려우면 주 대화가 \`guide_propose\`로 \`${way}\`를 제안한다. 다른 대화는 주 대화에 알린다.`, '',
    ...docs.map((d) => `- \`${d.file}\` · ${d.title}`), '',
  ]
}
