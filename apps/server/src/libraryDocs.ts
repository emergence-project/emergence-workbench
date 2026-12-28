// 라이브러리 맨 위의 운영 문서 (설정 › 라이브러리 관리 · 앱 문서): 목록 · 읽기 · 저장, 그리고 다른 문서를 운영 문서로 정하기
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import type { LibraryDoc, LibraryDocs, LibraryDocText } from '@rw/core/contract/library'
import { docsFile, isRootDoc, MEMO_SUFFIX, rootDocs, SKIP_ROOT_FILES } from './conceptFiles.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { plainText, savePlain } from './repoEdit.js'
import { assertRealInside, WorkbenchError } from './workbench.js'

const missing = () => t('라이브러리에 없는 문서', 'No such document in the library')

function libOf(lib: string | undefined): string {
  if (!lib || !fs.existsSync(lib)) throw new WorkbenchError(404, t('라이브러리 폴더가 없습니다.', 'There is no library folder.'))
  return lib
}

/** 문서의 첫 제목(# …). 앞부분만 읽는다 */
function headingOf(file: string): string | undefined {
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const buf = Buffer.alloc(4096)
      return /^#[ \t]+(.+?)[ \t]*$/m.exec(buf.toString('utf8', 0, fs.readSync(fd, buf, 0, buf.length, 0)))?.[1]
    } finally { fs.closeSync(fd) }
  } catch { return undefined }
}

/** 운영 문서(docs)와, 운영 문서로 정할 수 있는 맨 위의 다른 글(others). 앱이 늘 빼는 넷은 fixed */
export function listLibraryDocs(lib: string | undefined): LibraryDocs {
  if (!lib || !fs.existsSync(lib)) return { docs: [], others: [] }
  const chosen = rootDocs(lib), order = [...SKIP_ROOT_FILES]
  const at = (f: string) => (order.includes(f) ? order.indexOf(f) : order.length)
  const files = fs.readdirSync(lib).filter((f) => f.endsWith('.md') && !f.startsWith('.') && !f.endsWith(MEMO_SUFFIX) && fs.statSync(path.join(lib, f), { throwIfNoEntry: false })?.isFile())
    .sort((a, b) => at(a) - at(b) || a.localeCompare(b))
  const row = (file: string): LibraryDoc => {
    const title = headingOf(path.join(lib, file))
    return { file, ...(title && { title }), ...(SKIP_ROOT_FILES.has(file) && { fixed: true as const }) }
  }
  return { docs: files.filter((f) => chosen.has(f)).map(row), others: files.filter((f) => !chosen.has(f)).map(row) }
}

/** 운영 문서의 실제 자리. 링크면 따라가되 라이브러리 밖은 열지 않는다. 개념노트는 여기서 열지 않는다 */
function docAt(lib: string | undefined, file: string): string {
  const root = libOf(lib)
  if (!isRootDoc(root, file) || !fs.existsSync(path.join(root, file))) throw new WorkbenchError(404, missing())
  return fs.realpathSync.native(assertRealInside(root, path.join(root, file), missing()))
}

export function readLibraryDoc(lib: string | undefined, file: string): LibraryDocText {
  const text = plainText(docAt(lib, file))
  return { text, hash: hashOf(text) }
}

/** 읽은 뒤 바깥에서 바뀌었으면 쓰지 않는다(409). 커밋하지 않는다 */
export function saveLibraryDoc(lib: string | undefined, file: string, text: string, baseHash: string): { hash: string } {
  const abs = docAt(lib, file)
  savePlain({ abs, file, raw: plainText(abs) }, file, text, baseHash)
  return { hash: hashOf(text) }
}

/** 맨 위의 글 하나를 운영 문서로 정하거나(on) 다시 개념노트로 돌린다. 글은 그대로이고 목록 파일만 바뀐다. 모르는 칸은 남긴다 */
export function setLibraryDoc(lib: string | undefined, file: string, on: boolean): LibraryDocs {
  const root = libOf(lib), now = listLibraryDocs(root)
  if (SKIP_ROOT_FILES.has(file)) throw new WorkbenchError(400, t(`늘 운영 문서인 파일입니다: ${file}`, `Always an operating document: ${file}`))
  const chosen = now.docs.some((d) => d.file === file)
  if (!chosen && !now.others.some((d) => d.file === file)) throw new WorkbenchError(404, missing())
  if (chosen === on) return now
  const at = docsFile(root), raw = fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : ''
  const doc = YAML.parseDocument(raw), old: unknown = doc.toJS()
  const names: unknown = old && typeof old === 'object' && 'docs' in old ? old.docs : undefined
  // 읽을 수 없는 목록을 새 목록으로 덮어쓰지 않는다
  if (doc.errors.length || (old !== null && (typeof old !== 'object' || Array.isArray(old))) || (names !== undefined && names !== null && !Array.isArray(names)))
    throw new WorkbenchError(409, t('운영 문서 목록(.workbench/docs.yaml)을 읽을 수 없어 고치지 않았습니다', 'Not changed: the list of operating documents (.workbench/docs.yaml) cannot be read'))
  const list = Array.isArray(names) ? names.filter((f) => f !== file) : []
  doc.set('docs', on ? [...list, file] : list)
  writeAtomic(at, doc.toString())
  return listLibraryDocs(root)
}
