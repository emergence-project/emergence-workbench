// 파일 탭에서 저장소의 글 파일을 바로 고친다 (12/27 피드백 18:10). 고칠 수 있는 것은 workbench/research.yaml과 workbench/ 밖의 글 파일이다.
// 앱에 고치는 화면이 있거나 앱이 형식을 맞춰 쓰는 파일(노트 · 원고 · 지침 · workbench/의 나머지)은 여기서 고치지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import type { RepoFile } from '@rw/core/contract/research'
import { hashOf, writeAtomic } from './fsutil.js'
import { isLocked, TOP_GUIDES } from './guideLocks.js'
import { t } from './i18n.js'
import { allManuscripts } from './manuscript.js'
import { MAX_TEXT, repoFileKind, repoRelative } from './repoFiles.js'
import { assertRealInside, ConflictError, WorkbenchError, type Workbench } from './workbench.js'

const RESEARCH = 'workbench/research.yaml'
export const refuse = (status: number, ko: string, en: string): never => { throw new WorkbenchError(status, t(ko, en)) }

/** 앱에서 고칠 수 있는 글이면 그 글: 1MB까지 · UTF-8 · 잠기지 않음. 앱 고치기 대화의 파일(appChatEdit.ts)도 쓴다 */
export function plainText(abs: string): string {
  const buf = fs.readFileSync(abs)
  if (buf.length > MAX_TEXT) refuse(413, '1MB가 넘는 파일은 앱에서 고치지 않습니다', 'Files over 1 MB are not edited in the app')
  const raw = buf.toString('utf8')
  if (raw.includes('\0') || !Buffer.from(raw, 'utf8').equals(buf)) refuse(415, 'UTF-8 글이 아니라 고치지 않습니다', 'Not edited: the file is not UTF-8 text')
  if (isLocked(raw)) refuse(423, '잠긴 파일은 고치지 않습니다 (머리말 locked: true)', 'Locked files are not edited (locked: true in the front matter)')
  return raw
}

/** 고칠 수 있는 글 파일이면 실제 자리와 지금 글. 아니면 까닭과 함께 던진다. 판정은 링크를 따라간 실제 경로로 한다 */
function editable(wb: Workbench, asked: string): { abs: string; file: string; raw: string } {
  const missing = t('저장소에 없는 파일', 'File not in the repository')
  const rel = repoRelative(wb.repo, asked)
  // .native: 대소문자를 가리지 않는 디스크에서 Workbench/처럼 적은 경로도 디스크의 이름으로 본다
  const abs = fs.realpathSync.native(assertRealInside(wb.repo, path.join(wb.repo, rel), missing))
  const file = repoRelative(wb.repo, path.relative(fs.realpathSync.native(wb.repo), abs).split(path.sep).join('/'))
  const kind = repoFileKind(file)
  if (kind !== 'text' && kind !== 'markdown') refuse(415, `글 파일만 고칩니다: ${file}`, `Only text files are edited here: ${file}`)
  if (file.split('/')[0]!.toLowerCase() === 'workbench' && file !== RESEARCH) refuse(403, `앱이 쓰는 파일이라 여기서 고치지 않습니다: ${file}`, `The app writes this file, so it is not edited here: ${file}`)
  if (TOP_GUIDES.includes(file)) refuse(403, `지침 파일은 지침 탭에서 고칩니다: ${file}`, `Edit guidance files in their own tab: ${file}`)
  const raw = plainText(abs)
  // 노트 · 원고는 그 편집기에서 고친다. LaTeX · Markdown일 때만 목록을 읽는다
  if (/\.(tex|md|markdown)$/i.test(file)) {
    const real = (f: string) => { try { return fs.realpathSync.native(path.join(wb.repo, f)) } catch { return '' } }
    if (allManuscripts(wb).some((m) => real(m.main) === abs || m.parts.some((p) => real(p.file) === abs))) refuse(403, `노트 · 원고는 그 편집기에서 고칩니다: ${file}`, `Edit notes and manuscripts in their own editor: ${file}`)
  }
  return { abs, file, raw }
}

/** 파일 탭에서 고칠 수 있으면 화면에 준 글(text)의 해시 (저장할 때 baseHash). 고칠 수 없거나 그 글을 읽은 뒤 파일이 바뀌었으면 undefined */
export function editHash(wb: Workbench, file: string, text: string): string | undefined {
  try { return editable(wb, file).raw === text ? hashOf(text) : undefined } catch { return undefined }
}

/** YAML 파일은 읽히는 글만 저장한다. research.yaml은 맨 위가 칸(맵)이어야 앱이 읽는다 */
function checkYaml(file: string, text: string): void {
  if (!/\.ya?ml$/i.test(file)) return
  const docs = YAML.parseAllDocuments(text)
  const bad = docs.flatMap((d) => d.errors)[0]
  if (bad) {
    const line = bad.linePos?.[0].line, why = bad.message.split('\n')[0]!.replace(/ at line \d+, column \d+:?$/, '')
    refuse(422, `저장하지 않았습니다. YAML 문법이 틀렸습니다${line ? ` (${line}번째 줄)` : ''}: ${why}`, `Not saved: invalid YAML${line ? ` (line ${line})` : ''}: ${why}`)
  }
  if (file === RESEARCH && (docs.length !== 1 || !YAML.isMap(docs[0]!.contents))) refuse(422, '저장하지 않았습니다. research.yaml은 「이름: 값」 줄로 이루어져야 합니다', 'Not saved: research.yaml must be made of "key: value" lines')
}

/** 글을 저장한다. 읽은 뒤 바깥에서 바뀌었으면 쓰지 않는다(409). 파일의 권한(실행 표시)은 그대로 둔다. 커밋하지 않는다 */
export function writeRepoText(wb: Workbench, asked: string, text: string, baseHash: string): RepoFile {
  return savePlain(editable(wb, asked), repoRelative(wb.repo, asked), text, baseHash)
}

/** 고칠 수 있다고 본 파일에 쓴다. shown = 화면에 보인 경로 */
export function savePlain({ abs, file, raw }: { abs: string; file: string; raw: string }, shown: string, text: string, baseHash: string): RepoFile {
  if (hashOf(raw) !== baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 저장하지 않았음. 다시 읽어 주세요', 'Not saved: the file was changed elsewhere. Read it again'), hashOf(raw))
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT) refuse(413, '1MB가 넘는 글은 저장하지 않습니다', 'Text over 1 MB is not saved')
  checkYaml(file, text)
  if (text !== raw) writeAtomic(abs, text, { mode: fs.statSync(abs).mode & 0o777 })
  return { asked: shown, path: shown, status: 'here', kind: repoFileKind(shown), text, truncated: false, hash: hashOf(text) }
}
