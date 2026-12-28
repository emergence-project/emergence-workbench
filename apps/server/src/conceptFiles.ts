import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { conceptIdOfFile, isConceptId, isLegacyConceptId } from '@rw/core'
import { LIBRARY_RECORDS_DIR } from './libraryRecordsDir.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

/**
 * 라이브러리 안 개념노트 파일 찾기 (명세 86 PR 2, 86-2).
 * 옵시디언 볼트를 라이브러리로 열면 하위 폴더 · 한글 · 공백 이름의 노트가 그대로 노트가 된다. id는 `@rw/core` concept-id.ts.
 * 읽는 범위: 라이브러리 안의 모든 `.md`. 빼는 것:
 * - 점으로 시작하는 폴더 · 파일(.git · .obsidian · .workbench), 기호 링크
 * - 맨 위의 운영 문서(rootDocs), concepts/README.md, 어디서든 옛 메모(*.memo.md)
 * - 앱 폴더: 맨 위의 preamble/ · study/ · figures/ · pdfs/, 문헌노트 papers/, 옛 논문 정리 comments/, 옛 기록 폴더 workbench/, concepts/attachments/
 * - 다른 git 저장소(.git이 든 폴더)와 등록한 프로젝트 폴더(skipDirs)
 */
const SKIP_TOP = new Set(['preamble', 'study', 'figures', 'pdfs', 'papers', 'comments', 'workbench'])
/** 라이브러리 맨 위의 늘 운영 문서인 파일. 목록 · 점검 · 감시에서 빼고, id로도 열지 않는다 (INTERFACES.md: 다른 저장소와의 약속) */
export const SKIP_ROOT_FILES: ReadonlySet<string> = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md', 'INTERFACES.md'])
/** 사용자가 운영 문서로 정한 맨 위 글의 목록 (`docs: [이름.md]`). 라이브러리에 두어 모든 컴퓨터가 같다 */
export const DOCS_FILE = 'docs.yaml'
export const docsFile = (lib: string): string => path.join(lib, LIBRARY_RECORDS_DIR, DOCS_FILE)
/** 운영 문서의 이름: 늘 빼는 넷과 사용자가 정한 것. 목록을 읽을 수 없으면 넷만 */
export function rootDocs(lib: string): ReadonlySet<string> {
  let raw: string
  try { raw = fs.readFileSync(docsFile(lib), 'utf8') } catch { return SKIP_ROOT_FILES }
  try {
    const y: unknown = YAML.parse(raw), names: unknown = y && typeof y === 'object' && 'docs' in y ? y.docs : undefined
    return Array.isArray(names) ? new Set([...SKIP_ROOT_FILES, ...names.filter((n) => typeof n === 'string')]) : SKIP_ROOT_FILES
  } catch { return SKIP_ROOT_FILES }
}
export const isRootDoc = (lib: string, name: string): boolean => SKIP_ROOT_FILES.has(name) || rootDocs(lib).has(name)
export const MEMO_SUFFIX = '.memo.md'
/** 너무 깊은 폴더는 보지 않는다(돌고 도는 연결 · 실수로 넣은 큰 폴더) */
export const MAX_DEPTH = 12

export interface ConceptFile {
  id: string
  /** 라이브러리 안 상대 경로 (`/` 구분) */
  rel: string
  file: string
}

const realOrSelf = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }

/**
 * id → 파일. 예전 id(영문 · 숫자 이름)는 `concepts/<id>.md`다. 다만 그 파일이 없고 라이브러리 맨 위에 `<id>.md`가 있으면 그것이다(운영 문서는 아니다).
 * 경로 id는 `<라이브러리>/<id>.md`.
 */
export function conceptFileFor(lib: string, id: string): string {
  if (!isConceptId(id)) throw new WorkbenchError(400, t(`id가 올바르지 않음: ${id}`, `Invalid id: ${id}`))
  if (isLegacyConceptId(id)) {
    const inConcepts = path.join(lib, 'concepts', `${id}.md`)
    const atRoot = path.join(lib, `${id}.md`)
    return !fs.existsSync(inConcepts) && fs.existsSync(atRoot) && !isRootDoc(lib, `${id}.md`) ? atRoot : inConcepts
  }
  const file = path.join(lib, `${id}.md`)
  const rel = path.relative(lib, file)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new WorkbenchError(400, t(`id가 올바르지 않음: ${id}`, `Invalid id: ${id}`))
  // 한글 · 공백 이름의 운영 문서: 맨 위의 경로 id는 그 파일 하나뿐이라 없는 노트로 답한다
  if (!rel.includes(path.sep) && isRootDoc(lib, rel)) throw new WorkbenchError(404, t(`개념노트가 없음: ${id}`, `No such concept note: ${id}`))
  return file
}

/** 파일 → 라이브러리 안 상대 경로 (`/` 구분) */
export const libraryRel = (lib: string, file: string): string => path.relative(lib, file).split(path.sep).join('/')

/**
 * 라이브러리의 개념노트 파일과, 노트처럼 보이지만 읽지 않은 파일(이름이 id가 될 수 없거나, 같은 id의 다른 파일이 있는 것).
 * 이름순(상대 경로). skipDirs: 등록한 프로젝트 폴더처럼 라이브러리 안에 있어도 읽지 않을 폴더 (Registry.researchPaths)
 */
export function scanConceptFiles(lib: string | undefined, skipDirs: readonly string[] = []): { notes: ConceptFile[]; unread: string[] } {
  const notes: ConceptFile[] = []
  const unread: string[] = []
  if (!lib || !fs.existsSync(lib)) return { notes, unread }
  const skip = new Set(skipDirs.map(realOrSelf)), docs = rootDocs(lib)
  const walk = (dir: string, rel: string, depth: number) => {
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (e.name.startsWith('.')) continue
      const r = rel ? `${rel}/${e.name}` : e.name
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (depth >= MAX_DEPTH) continue
        if (!rel && SKIP_TOP.has(e.name)) continue
        if (r === 'concepts/attachments') continue
        if (fs.existsSync(path.join(full, '.git'))) continue
        if (skip.size && skip.has(realOrSelf(full))) continue
        walk(full, r, depth + 1)
        continue
      }
      if (!e.isFile() || !e.name.endsWith('.md')) continue
      if (e.name.endsWith(MEMO_SUFFIX) || (!rel && docs.has(e.name)) || (rel === 'concepts' && e.name === 'README.md')) continue
      const id = conceptIdOfFile(r)
      // 예전 id 꼴인 맨 위 파일은 concepts/에 같은 이름이 없을 때만 (id → 파일이 하나로 정해지게)
      if (!id || conceptFileFor(lib, id) !== full) { unread.push(r); continue }
      notes.push({ id, rel: r, file: full })
    }
  }
  walk(lib, '', 0)
  return { notes, unread }
}
