// 라이브러리 대화가 카드로 제안하는 라이브러리의 글 셋 (명세 171, core library-guides.ts): 첫 분류 만들기, README.md의 concepts 절, 새 노트의 틀.
// 사용자가 카드에서 승인할 때만 쓴다. 이미 있는 분류는 카드로 바꾸지 않는다: 사용자가 라이브러리 화면에서 고친다
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { CONCEPT_TEMPLATE_FILE, frontMatter, libraryGuideOf, SUBJECTS_FILE, subjectsYaml } from '@rw/core'
import type { GuideNow } from './agentGuideCard.js'
import { conceptSection } from './agentRules.js'
import { scanConceptFiles } from './conceptFiles.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { isLocked } from './guideLocks.js'
import { t } from './i18n.js'
import { listLibraryNotes } from './libraryNotes.js'
import { libraryBibEntries } from './papers.js'
import { parseSubjects } from './subjects.js'
import { assertRealInside, ConflictError, WorkbenchError } from './workbench.js'

/** 분류 파일, 개념노트, 논문이 모두 없는 라이브러리인가: 주 대화가 인터뷰로 시작할 조건 */
export function isBareLibrary(lib: string | undefined, skipDirs: readonly string[] = []): boolean {
  if (!lib || !fs.existsSync(lib) || fs.existsSync(path.join(lib, SUBJECTS_FILE))) return false
  return !scanConceptFiles(lib, skipDirs).notes.length && !libraryBibEntries(lib).length && !listLibraryNotes(lib, []).length
}

/** 그 글의 실제 자리와 지금 글(없으면 null). 라이브러리 밖을 가리키는 링크는 열지 않는다 */
function at(lib: string | undefined, file: string): { abs: string; raw: string | null } {
  if (!lib || !fs.existsSync(lib)) throw new WorkbenchError(404, t('라이브러리 폴더가 없습니다.', 'There is no library folder.'))
  if (!libraryGuideOf(file)) throw new WorkbenchError(404, t(`라이브러리의 지침이 아님: ${file}`, `Not library guidance: ${file}`))
  const abs = path.join(lib, file), outside = t('라이브러리 밖을 가리키는 파일이라 열지 않았습니다', 'Not opened: the file points outside the library')
  // lstat: 끊긴 링크도 있는 것으로 본다
  if (!fs.lstatSync(abs, { throwIfNoEntry: false })) {
    const dir = path.dirname(abs)
    if (dir !== lib && fs.existsSync(dir)) assertRealInside(lib, dir, outside)
    return { abs, raw: null }
  }
  const real = assertRealInside(lib, abs, outside)
  return { abs: real, raw: fs.readFileSync(real, 'utf8') }
}

/** 카드가 읽는 글. README.md는 concepts 절만이다 (절이 없으면 앱에 든 틀의 절) */
export function readLibraryGuide(lib: string | undefined, file: string): GuideNow {
  const { raw } = at(lib, file), hash = hashOf(raw ?? ''), locked = raw !== null && isLocked(raw)
  if (file === SUBJECTS_FILE) {
    if (raw !== null) throw new ConflictError(t('분류가 이미 있습니다. 분류는 사용자가 라이브러리 화면에서 더하고 고칩니다', 'The library already has subjects. The user adds and renames subjects on the library screen; tell the user what to change'), '')
    return { body: '', hash, locked, fresh: 'library' }
  }
  if (file === CONCEPT_TEMPLATE_FILE) return raw?.trim() ? { body: raw, hash, locked } : { body: '', hash, locked, fresh: 'library' }
  return { body: `${conceptSection(lib)?.text ?? ''}\n`, hash, locked }
}

/** 첫 분류는 앱이 쓰는 꼴로 고쳐 담는다: 카드가 이름만 보이고 이름만 고치게. 읽히지 않으면 까닭을 던진다 */
export function shapeLibraryEdits(file: string, edits: { old: string; new: string }[]): { old: string; new: string }[] {
  if (file !== SUBJECTS_FILE) return edits
  const text = edits.map((e) => e.new).join('\n'), [error] = YAML.parseDocument(text).errors
  if (error) throw new WorkbenchError(422, t(`분류를 읽지 못했습니다: ${error.message}`, `The subjects could not be read: ${error.message}`))
  const items = parseSubjects(text)
  if (!items.length) throw new WorkbenchError(400, t('분류가 하나도 없습니다', 'There is no subject'))
  // 상위 분류 바로 아래에 그 하위 분류가 오게: 카드에서 단계가 읽힌다
  const under = (parent: string | null): typeof items => items.filter((s) => s.parent === parent).flatMap((s) => [s, ...under(s.id)])
  return [{ old: '', new: subjectsYaml(under(null)) }]
}

/** 승인하면 넣을 수 있는 글인가 */
export function assertLibraryGuide(file: string, body: string): void {
  if (file === SUBJECTS_FILE) { parseSubjects(body); return }
  if (frontMatter(body)) throw new WorkbenchError(400, t('머리말(---)은 적지 않습니다', 'Do not write front matter (---)'))
  const heads = body.match(/^##?[ \t].*$/gm) ?? []
  if (file === CONCEPT_TEMPLATE_FILE) {
    if (heads.some((h) => /^#[ \t]/.test(h))) throw new WorkbenchError(400, t('제목 줄(# …)은 앱이 노트마다 씁니다. 틀에는 절(## …)만 적어 주세요', 'The app writes the title line (# …) of each note. Give only sections (## …)'))
    if (!heads.length) throw new WorkbenchError(400, t('틀에 절(## …)이 하나는 있어야 합니다', 'The template needs at least one section (## …)'))
  } else if (heads.length !== 1 || !/^##\s+concepts\//.test(body.trimStart())) {
    throw new WorkbenchError(400, t('README.md에서는 「## concepts/」 절 하나만 고칩니다. 그 제목 줄은 그대로 두고 다른 절을 더하지 마세요', 'Only the "## concepts/" section of README.md can change. Keep its heading line and add no other section'))
  }
}

/** 사용자가 승인한 글을 쓴다. 카드를 연 뒤 파일이 바뀌었으면 ConflictError */
export function writeLibraryGuide(lib: string | undefined, file: string, body: string, baseHash: string): void {
  const now = readLibraryGuide(lib, file)
  if (now.hash !== baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 저장하지 않았음. 다시 읽어 주세요', 'Not saved: the file was changed elsewhere. Read it again'), now.hash)
  assertLibraryGuide(file, body)
  const { abs, raw } = at(lib, file)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  writeAtomic(abs, file === 'README.md' ? withSection(raw, body.trim()) : `${body.trimEnd()}\n`)
}

/** README의 concepts 절만 바꾼 글. 절이 없으면 끝에 더한다. 줄바꿈(CRLF)은 지킨다 */
function withSection(raw: string | null, section: string): string {
  if (raw === null || !raw.trim()) return `# ${t('라이브러리', 'Library')}\n\n${section}\n`
  const eol = raw.includes('\r\n') ? '\r\n' : '\n', lines = raw.split(/\r?\n/)
  const start = lines.findIndex((l) => /^##\s+concepts\//.test(l))
  if (start < 0) return `${raw.trimEnd()}${eol}${eol}${section.split('\n').join(eol)}${eol}`
  const end = lines.findIndex((l, i) => i > start && /^##\s/.test(l))
  return [...lines.slice(0, start), ...section.split('\n'), ...(end < 0 ? [''] : ['', ...lines.slice(end)])].join(eol)
}
