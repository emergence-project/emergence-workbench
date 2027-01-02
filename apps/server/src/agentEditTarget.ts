// 에이전트 고침의 대상(개념노트 · 프로젝트 노트)을 한 꼴로 읽고 쓴다. 무엇을 바로 쓰고 무엇을 제안으로 둘지는 agentEdits.ts가 정한다
import fs from 'node:fs'
import path from 'node:path'
import type { EditTarget } from '@rw/core/contract/agentEdits'
import { changedFields, infoText, parseInfo, splitInfo, type ConceptInfo } from '@rw/core/contract/conceptInfo'
import { isTaskNote, sameNoteFile } from '@rw/core'
import { cleanInfo } from './agentEditsInfo.js'
import { infoOf, noteFile, patchFrontmatter, readConceptMd, setReview, writeConceptWithInfo } from './conceptNotes.js'
import { assertUnlocked } from './docs.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { taskPath } from './tasks.js'
import { guideNotNote } from './guideLocks.js'
import { t } from './i18n.js'
import { listNotes, writeNoteHead, type NoteRow } from './noteList.js'
import { isOperatingFile, readOperatingDoc } from './operatingDocs.js'
import { readTaskText, writeTaskText } from './taskText.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'

export interface TargetState {
  title: string
  /** 비교하는 글 (개념노트는 정보 조각과 본문, 노트는 파일 전체) */
  text: string
  /** 파일 hash (다른 쓰기와 같은 baseHash) */
  hash: string
  /** 에이전트의 고침이 모두 제안이 되는 노트: 사용자가 확인한 노트(확인 뒤 고침도, 명세 156)와 해결한 프로젝트 노트 */
  confirmed: boolean
  /** 지금 글이 사용자가 확인한 글 그대로다 (✓) */
  checked: boolean
  locked: boolean
  /** 작업 노트 (명세 156 Q2), 공부 노트 (명세 175)와 운영 문서 (명세 158 Q2): 에이전트가 쓴 문단의 고침을 수정 검토에 올리지 않는다. confirmed · locked가 먼저다 */
  task?: boolean
}

export interface TargetIo {
  lib: string | undefined
  wbOf(rid: string): Workbench
  /** 요청 하나 안에서 읽은 노트 목록 (decide · decideBundle이 둔다, withRows). 노트 파일을 쓰면 그 프로젝트의 것을 비운다 */
  rows?: Map<string, NoteRow[]>
}

/**
 * fresh = false면 노트 목록을 캐시(noteList.ts, 파일의 변경 도장으로 확인)에서 읽는다: 읽기만 하는 목록에 쓴다. 본문은 늘 파일에서 읽는다.
 * 캐시의 줄로 읽지 못하면(방금 생기거나 옮긴 노트) 새로 읽는다. 쓰기 직전 확인은 늘 새로 읽는다.
 * 잠긴 노트는 423. locked = true면 읽어서 제안을 만들 수 있게 준다 (쓰기는 writeTarget이 막는다)
 */
export function readTarget(io: TargetIo, t0: EditTarget, fresh = true, locked = false): TargetState {
  if (t0.kind === 'concept') {
    const c = readConceptMd(io.lib, t0.id)
    // 잠금 판정은 두 노트가 하나 (명세 70 3번)
    if (!locked) assertUnlocked({ locked: c.meta.locked })
    return { locked: c.meta.locked === true, title: c.meta.title || t0.id, text: `${infoText(infoOf(c.meta))}\n\n${c.body}`, hash: c.hash, confirmed: c.checked !== 'none', checked: c.checked === 'ok', ...(c.meta.studyNote && { task: true }) }
  }
  if (t0.kind === 'task') return { ...readTaskText(io.wbOf(t0.rid), t0.id), confirmed: true, checked: false, locked: false }
  if (!fresh) { try { return readNote(io, t0, false, locked) } catch { /* 아래에서 새로 읽는다 */ } }
  return readNote(io, t0, true, locked)
}

function readNote(io: TargetIo, t0: Extract<EditTarget, { kind: 'note' }>, fresh: boolean, locked: boolean): TargetState {
  if (isOperatingFile(t0.file)) {
    // 운영 문서에는 상태와 확인이 없다
    const doc = readOperatingDoc(io.wbOf(t0.rid), t0.file)
    if (!locked) assertUnlocked(doc)
    return { title: doc.title, text: doc.content, hash: hashOf(doc.content), confirmed: false, checked: false, locked: doc.locked, task: true }
  }
  const row = noteRow(io, t0, fresh)
  if (!locked) assertUnlocked(row)
  const wb = io.wbOf(t0.rid)
  const { content, hash } = readNoteFile(wb, row.file)
  return { title: row.title || row.file, text: content, hash, confirmed: row.status === 'solved' || !!row.review, checked: row.review === 'ok', locked: row.locked === true, ...(isTaskNote(row) && { task: true }) }
}

// 연구노트 · 계산 노트 본문 파일 (file은 노트 목록이 준 저장소 기준 경로)
const noteAbs = (wb: Workbench, file: string) => path.join(wb.repo, file)
function readNoteFile(wb: Workbench, file: string): { content: string; hash: string } {
  const content = fs.readFileSync(noteAbs(wb, file), 'utf8')
  return { content, hash: hashOf(content) }
}

/** 고칠 파일의 절대 경로 (에이전트 저장 커밋) */
export function targetFile(io: TargetIo, t0: EditTarget): string {
  return t0.kind === 'concept' ? noteFile(io.lib, t0.id) : t0.kind === 'task' ? taskPath(io.wbOf(t0.rid), t0.id) : noteAbs(io.wbOf(t0.rid), fileOf(io, t0).file)
}

/** 고칠 파일: 운영 문서는 노트 목록에 없으므로 제 폴더에서 찾는다 */
const fileOf = (io: TargetIo, t0: Extract<EditTarget, { kind: 'note' }>): { file: string; locked?: boolean | undefined } =>
  (isOperatingFile(t0.file) ? readOperatingDoc(io.wbOf(t0.rid), t0.file) : noteRow(io, t0))

export function noteRow(io: TargetIo, t0: Extract<EditTarget, { kind: 'note' }>, fresh = true) {
  let rows = fresh ? io.rows?.get(t0.rid) : listNotes(io.wbOf(t0.rid))
  if (!rows) { rows = listNotes(io.wbOf(t0.rid), true); io.rows?.set(t0.rid, rows) }
  // 주인 주제를 바꿔 옮겨 간 노트의 옛 경로도 같은 노트
  const row = rows.find((r) => r.file === t0.file) ?? rows.find((r) => sameNoteFile(r.file, t0.file))
  if (!row) throw new WorkbenchError(404, `${t(`노트가 아님: ${t0.file} (원고 · 노트가 아닌 파일은 고치지 않음)`, `Not a note: ${t0.file} (manuscripts and other files are not changed)`)}${guideNotNote(t0.file)}`)
  return row
}

/**
 * 밖으로 내보내는 대상: 기록에는 고친 때의 경로가 남으므로, 그 뒤 주제 폴더로 옮긴 노트는 지금 경로로 준다. key는 그대로다 (canonicalNoteFile).
 * 그 자리에 파일이 있거나 지금 경로를 찾지 못하면 받은 그대로. 막 옮겨 캐시의 줄도 옛 경로면 새로 읽는다
 */
export function nowAt<T extends EditTarget>(io: TargetIo, t0: T): T {
  if (t0.kind !== 'note') return t0
  try {
    const wb = io.wbOf(t0.rid), here = (file: string) => fs.existsSync(noteAbs(wb, file))
    if (here(t0.file)) return t0
    const cached = listNotes(wb).find((r) => sameNoteFile(r.file, t0.file))?.file
    return { ...t0, file: cached && here(cached) ? cached : noteRow(io, t0).file }
  } catch { return t0 }
}

/** 쓰고 새 hash를 돌려준다. baseHash가 지금 파일과 다르면 409 */
export function writeTarget(io: TargetIo, t0: EditTarget, text: string, baseHash: string): string {
  if (t0.kind === 'concept') {
    const { head, body } = splitInfo(text)
    const info = parseInfo(head)
    // 검토에서 직접 고친 글이 정보의 꼴이 아니면 쓰지 않는다
    if (!info) throw new WorkbenchError(400, t('정보의 꼴이 깨져 쓰지 않았습니다', 'Not written: the info block is malformed'))
    // 바뀐 칸만 다듬는다: 그대로인 칸은 파일의 값 그대로 넘겨, 사용자가 적은 긴 값 · 여러 줄 값 · 되풀이 값이 있어도 본문 쓰기가 막히거나 머리말이 다시 쓰이지 않는다
    const now = infoOf(readConceptMd(io.lib, t0.id).meta)
    const changed: Partial<ConceptInfo> = {}
    for (const f of changedFields(now, info)) changed[f] = info[f]
    return writeConceptWithInfo(io.lib, t0.id, { ...now, ...cleanInfo(changed, now) }, body, baseHash).hash
  }
  if (t0.kind === 'task') return writeTaskText(io.wbOf(t0.rid), t0.id, text, baseHash)
  const row = fileOf(io, t0)
  assertUnlocked(row)
  const wb = io.wbOf(t0.rid)
  const conflict = (current: string) => new ConflictError(t('다른 곳에서 파일이 바뀌어 쓰지 않았음. 다시 읽어 주세요', 'Not written: the file was changed elsewhere. Read it again'), current)
  const current = readNoteFile(wb, row.file).hash
  if (current !== baseHash) throw conflict(current)
  writeAtomic(noteAbs(wb, row.file), text)
  io.rows?.delete(t0.rid)
  return hashOf(text)
}

/**
 * 에이전트의 제안을 승인한 뒤 ✓를 남긴다 (명세 156 Q10): 사용자가 읽고 승인한 글이므로 지금 본문을 오늘 확인한 것으로 적는다. 새 hash를 돌려준다.
 * 기댄 글의 기록은 그대로 둔다 (C31): 사용자가 읽은 것은 이 노트의 바뀐 문장이지 링크한 글이 아니다. 「기댄 글이 바뀜」은 노트를 다시 확인해야 사라진다
 */
export function keepChecked(io: TargetIo, t0: EditTarget, hash: string): string {
  if (t0.kind === 'task') return hash
  if (t0.kind === 'concept') return patchFrontmatter(io.lib, t0.id, hash, (doc, body) => setReview(doc, 'ok', body)).hash
  writeNoteHead(io.wbOf(t0.rid), noteRow(io, t0).file, { review: 'ok' }, undefined, 'keep')
  io.rows?.delete(t0.rid)
  return hash
}
