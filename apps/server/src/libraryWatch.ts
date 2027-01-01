import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import fs from 'node:fs'
import { LIBRARY_RECORDS_DIR, OLD_LIBRARY_RECORDS_DIR } from './libraryRecordsDir.js'
import { DOCS_FILE, docsFile, MAX_DEPTH, SKIP_ROOT_FILES } from './conceptFiles.js'

/**
 * 공용 라이브러리를 앱 밖에서 바꿨을 때의 알림.
 * 에이전트가 개념노트를 고치거나 Finder로 그림을 넣어도 열린 화면이 다시 읽게 한다.
 * concepts: 개념노트·참고문헌·분류 (개념노트 화면과 지식 화면이 읽는다). 개념노트는 볼트 어디에나 있으므로(명세 86 PR 2) 앱 폴더 밖의 .md는 모두 concepts다.
 * figures: 그림, papers: 논문 목록,
 * records: 개념노트 기록 (.workbench/comments/, 10/18 "지식 라이브러리도 같은 장치로", 12/12 점 폴더).
 * tasks: 개념노트의 블록을 검증한 작업 (.workbench/tasks/, 명세 123).
 * 옛 자리 workbench/comments/도 본다: 다른 컴퓨터의 옛 앱이 쓴 기록이 오면 다시 읽으며 .workbench/로 옮긴다.
 */
export type LibraryPart = 'concepts' | 'figures' | 'papers' | 'records' | 'tasks' | 'study'
/** 논문의 기록 파일(comments/paper-<키>.md, 지금 자리와 옛 자리)인가 */
export const isPaperRecord = (file: string): boolean => /^\.?workbench\/comments\/paper-/.test(file)

/** 라이브러리 안의 어떤 자료인지. 알림 대상이 아니면 null (숨김 파일, .git, 서식 등) */
export function libraryPart(lib: string, file: string): LibraryPart | null {
  const rel = path.relative(lib, file).split(path.sep)
  if (!rel[0] || rel[0] === '..') return null
  // 운영 문서의 목록이 바뀌면 개념노트의 목록도 바뀐다
  if (path.relative(docsFile(lib), file) === '') return 'concepts'
  if (isRecordsTop(rel[0])) return rel.slice(1).some((p) => p.startsWith('.')) ? null : rel[1] === 'comments' ? 'records' : rel[1] === 'tasks' ? 'tasks' : null
  if (rel.some((p) => p.startsWith('.'))) return null
  const [top] = rel
  if (rel.length === 1) {
    if (top === 'references.bib' || top === 'subjects.yaml') return 'concepts'
    if (top === 'papers.yaml') return 'papers'
    return top.endsWith('.md') && !SKIP_ROOT_FILES.has(top) ? 'concepts' : null
  }
  if (top === 'concepts') return 'concepts'
  if (top === 'figures') return 'figures'
  if (top === 'papers' || top === 'comments') return 'papers'
  // 공부 주제: 에이전트나 다른 창이 고치면 열린 공부 화면이 다시 읽는다 (명세 181)
  // 주제가 가진 작업물(study/<주제>/outputs/)도 그 화면이 보인다 (2027-01-01)
  if (top === 'study') return (rel.length === 2 && file.endsWith('.yaml')) || (rel.length > 3 && rel[2] === 'outputs') ? 'study' : null
  if (UNWATCHED_TOP.has(top)) return null
  return file.endsWith('.md') ? 'concepts' : null
}

/** 알리지 않는 앱 폴더: 서식 · PDF는 다른 길로 읽는다 */
const UNWATCHED_TOP = new Set(['preamble', 'pdfs'])

/** 기록 폴더(지금 자리 .workbench, 옛 자리 workbench) */
const isRecordsTop = (top: string) => top === LIBRARY_RECORDS_DIR || top === OLD_LIBRARY_RECORDS_DIR

/** 감시할 폴더 안인지 (아래로 내려가야 하는 폴더도 참) */
function watched(lib: string, file: string): boolean {
  const rel = path.relative(lib, file)
  if (rel === '') return true
  const [top] = rel.split(path.sep)
  if (!top) return false
  if (isRecordsTop(top)) return !rel.split(path.sep)[1] || ['comments', 'tasks', DOCS_FILE].includes(rel.split(path.sep)[1]!)
  if (top.startsWith('.') || UNWATCHED_TOP.has(top)) return false
  if (rel.split(path.sep).some((p) => p.startsWith('.') || p === 'node_modules')) return false
  // 라이브러리 안의 다른 git 저장소(프로젝트)는 노트로 읽지 않으므로 보지 않는다 (conceptFiles.ts scanConceptFiles)
  try { if (fs.existsSync(path.join(file, '.git'))) return false } catch { /* 지워지는 중 */ }
  return true
}

/**
 * 라이브러리 폴더 하나를 본다. 처음에 없던 figures/ 같은 폴더가 생겨도 잡도록 라이브러리 뿌리를 보고 이름으로 거른다.
 * 쓰기가 끝날 때까지 잠깐 기다린다 (큰 PDF를 복사할 때 반쯤 쓴 파일로 알리지 않게).
 */
export function watchLibrary(lib: string, emit: (part: LibraryPart, file: string) => void): FSWatcher {
  const watcher = chokidar.watch(lib, {
    ignoreInitial: true,
    depth: MAX_DEPTH,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
    ignored: (file) => !watched(lib, file),
  })
  watcher.on('all', (event, file) => {
    if (event !== 'add' && event !== 'change' && event !== 'unlink' && event !== 'addDir' && event !== 'unlinkDir') return
    const part = libraryPart(lib, file)
    if (part) emit(part, path.relative(lib, file).split(path.sep).join('/'))
  })
  // 처리하지 않은 감시 오류는 서버 전체를 죽인다 (안정성 검토 #18)
  watcher.on('error', (err) => console.warn(`[watch] library ${lib}: ${String(err)}`))
  return watcher
}
