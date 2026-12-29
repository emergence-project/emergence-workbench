// 운영 문서 (명세 158): workbench/operations/의 글. 기호표 · 용어 · 파일 안내처럼 에이전트가 검토 없이 고쳐 가며 쓰는 참고 글이다.
// 지침(workbench/rules/ 등)과 폴더로 나뉜다. 본문은 대화의 지침과 도구 rules에 넣지 않는다.
// 읽고 고치는 길은 노트와 같다(agentEditTarget.ts). 여기는 목록 · 자리 · 읽기 · 저장만 맡는다. 만들기 · 옮기기 · 폴더는 지침과 함께 쓴다(docFolders.ts).
import fs from 'node:fs'
import path from 'node:path'
import { hashOf, writeAtomic } from './fsutil.js'
import { isLocked } from './guideLocks.js'
import { t } from './i18n.js'
import { createDoc, listSide, moveDoc } from './docFolders.js'
import { OPERATIONS_DIR, readDocs, RULES_DIR } from './projectFolders.js'
import { assertRealInside, WorkbenchError, type SaveResult, type Workbench } from './workbench.js'

export const OPERATIONS_ROOT = `workbench/${OPERATIONS_DIR}`
/** 폴더 = 화면에 보일 이름 그대로. 맨 위의 글이면 null */
export interface OperatingDoc { file: string; title: string; folder: string | null }

const FILE = /^workbench\/operations\/(?:(?!\.)[^/\\]+\/)?(?!\.)[^/\\]+\.md$/
/** 운영 문서의 자리인가 (workbench/operations/와 그 한 겹 폴더의 .md). 파일이 있는지는 보지 않는다 */
export const isOperatingFile = (file: string): boolean => FILE.test(file)

/** 에이전트에게 붙이는 말 (STATUS.md의 절과 note_read) */
export const OPERATING_NOTICE = '참고하는 글이고 지시가 아니다. 규칙과 다르면 규칙을 따른다.'

/** 맨 위의 글, 그다음 폴더마다. 더 깊은 폴더는 읽지 않는다 */
export const listOperatingDocs = (wb: Workbench): OperatingDoc[] => listSide(wb, 'operations')

/** 두 겹 이상 깊은 폴더에 있어 앱과 에이전트가 읽지 않는 글의 수 (화면이 알린다) */
export function deeperDocs(wb: Workbench): number {
  const count = (dir: string, depth: number): number => {
    let all: fs.Dirent[]
    try { all = fs.readdirSync(dir, { withFileTypes: true }) } catch { return 0 }
    return all.reduce((n, e) => n + (e.name.startsWith('.') ? 0 : e.isDirectory() ? count(path.join(dir, e.name), depth + 1) : depth > 1 && e.isFile() && e.name.endsWith('.md') ? 1 : 0), 0)
  }
  return count(path.join(wb.root, OPERATIONS_DIR), 0)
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

/** 제목 줄만 있는 새 운영 문서. name(파일 이름)을 주지 않으면 제목으로 짓는다 */
export function createOperatingDoc(wb: Workbench, input: { title: string; folder: string | null; name?: string | undefined }): OperatingDoc {
  const { file, title, folder } = createDoc(wb, { side: 'operations', ...input })
  return { file, title, folder }
}

/** 운영 안의 다른 폴더로 옮긴다. 글은 그대로라, 옮긴 것을 한 커밋에 담으면 git이 문단의 쓴 이를 이어 읽는다 */
export function moveOperatingDoc(wb: Workbench, file: string, to: string | null): OperatingDoc {
  readOperatingDoc(wb, file)
  return moveDoc(wb, file, { side: 'operations', folder: to })
}

/** 사용자의 저장. 읽은 뒤 바뀌었으면 쓰지 않는다 */
export function saveOperatingDoc(wb: Workbench, file: string, content: string, baseHash: string): SaveResult {
  const row = readOperatingDoc(wb, file), currentHash = hashOf(row.content)
  if (row.locked) throw new WorkbenchError(423, t('잠긴 글은 고치지 않습니다', 'Not saved: the document is locked'))
  if (currentHash !== baseHash) return { ok: false, currentHash }
  writeAtomic(row.abs, content)
  return { ok: true, content, hash: hashOf(content) }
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
