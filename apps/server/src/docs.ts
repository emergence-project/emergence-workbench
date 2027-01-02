import fs from 'node:fs'
import path from 'node:path'
import { conceptIdOfFile, LIBRARY_RID, topicKey } from '@rw/core'
import type { DocHeadSaved, DocReviewChoice, DocSearchHit, DocTrashed, NoteDoc } from '@rw/core/contract/docs'
import { bodyHits } from './bodyHits.js'
import type { ConceptIndex } from './conceptIndex.js'
import { libraryRel } from './conceptFiles.js'
import { MEMO_SUFFIX, assertNotCopy, conceptTitleOf, isRecord, noteFile, patchFrontmatter, readConceptMd, retitleConcept, reviewOf, setReview, splitFrontmatter, writeConceptBody, type LeanMark } from './conceptNotes.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { changesOf, undoOfWrites } from './fileChanges.js'
import { listNotes, lockedTitleLinks, noteBodies, noteBody, noteLinks, notesLinkingName, writeNoteHead } from './noteList.js'
import { followNote } from './studyLinks.js'
import { collectWrites } from './writeLog.js'
import { listTrash, listTrashIn, restoreFiles, restoreNote, trashFiles, trashNote } from './noteTrash.js'
import type { Registry } from './registry.js'
import { ConflictError, WorkbenchError, assertRealInside, type Workbench } from './workbench.js'
import { t } from './i18n.js'
import YAML from 'yaml'

/**
 * 노트 문서 (명세 70): 마크다운 개념노트와 프로젝트 노트를 한 모양(NoteDoc)으로 읽고 고친다.
 * 두 노트는 놓인 곳만 다르다. 지식 라이브러리(rid = LIBRARY_RID)의 개념노트는 concepts/<id>.md 하나에 머리말을 두고,
 * 프로젝트 노트는 노트 폴더의 본문 파일과 note.yaml에 둔다. 칸 이름(locked · review · checked)은 둘이 같고,
 * 요약은 개념노트 머리말 summary, 프로젝트 노트 note.yaml description이다(옛 칸 그대로, 저장 형식은 바꾸지 않는다).
 * 화면과 에이전트는 이 한 경로로 본문 · 머리말 · 지우기 · Finder를 쓰고, 이력은 /researches/:rid/history?path=file로 본다.
 */
export interface DocPlace {
  /** 지식 라이브러리 폴더 (없으면 개념노트는 404) */
  lib: string | undefined
  wbOf(rid: string): Workbench
  /** 개념노트 휴지통 · 기록이 든 폴더 (<라이브러리>/workbench) */
  recordsRoot(rid: string): string
}

const isLibrary = (rid: string) => rid === LIBRARY_RID

/** 프로젝트 노트는 마크다운만 다룬다 (.tex 노트는 원고 편집기, 명세 70 「하지 않을 것」) */
function mdNote(wb: Workbench, doc: string) {
  const n = noteBody(wb, doc)
  if (n.row.format !== 'md') throw new WorkbenchError(400, t(`마크다운 노트가 아님: ${doc}`, `Not a Markdown note: ${doc}`))
  return n
}

function noteYaml(wb: Workbench, file: string): Record<string, unknown> {
  const f = path.join(wb.repo, path.dirname(file), 'note.yaml')
  if (!fs.existsSync(f)) return {}
  try { const y: unknown = YAML.parse(fs.readFileSync(f, 'utf8')); return isRecord(y) ? y : {} } catch { return {} }
}

const bodyLineOf = (raw: string, body: string) => raw.slice(0, raw.length - body.length).split('\n').length

/** 노트 하나 */
export function readDoc(place: DocPlace, rid: string, doc: string): NoteDoc {
  if (isLibrary(rid)) {
    const c = readConceptMd(place.lib, doc)
    const raw = fs.readFileSync(noteFile(place.lib, doc), 'utf8')
    const { fm } = splitFrontmatter(raw)
    const summary = typeof fm.summary === 'string' && fm.summary.trim() ? fm.summary.trim() : undefined
    return {
      rid, doc, kind: 'concept', file: libraryRel(place.lib!, noteFile(place.lib, doc)), title: c.meta.title, body: c.body, bodyLine: c.bodyLine,
      hash: c.hash, headHash: c.hash, locked: c.meta.locked, review: reviewOf(fm, c.body), ...(summary && { summary }),
    }
  }
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  const abs = assertRealInside(wb.repo, path.join(wb.repo, row.file), t(`노트 파일이 저장소 밖에 있음: ${row.file}`, `The note file is outside the repository: ${row.file}`))
  const raw = fs.readFileSync(abs, 'utf8')
  const { body } = splitFrontmatter(raw)
  const y = noteYaml(wb, row.file)
  return {
    rid, doc: row.file, kind: 'note', file: row.file, title: row.title, body, bodyLine: bodyLineOf(raw, body),
    hash: hashOf(raw), headHash: row.hash, locked: row.locked === true, review: reviewOf(y, body),
    ...(row.description && !row.descriptionAuto && { summary: row.description }),
  }
}

/** 본문만 고친다 (머리말 글자는 그대로). 잠긴 노트는 423, baseHash가 지금 파일과 다르면 409 */
export function writeDocBody(place: DocPlace, rid: string, doc: string, body: string, baseHash: string): NoteDoc {
  if (isLibrary(rid)) { writeConceptBody(place.lib, doc, body, baseHash); return readDoc(place, rid, doc) }
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  assertUnlocked(row)
  const abs = assertRealInside(wb.repo, path.join(wb.repo, row.file), t(`노트 파일이 저장소 밖에 있음: ${row.file}`, `The note file is outside the repository: ${row.file}`))
  const raw = fs.readFileSync(abs, 'utf8')
  if (hashOf(raw) !== baseHash) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 저장하지 않았음. 다시 읽어 주세요', 'Not saved: the file was changed elsewhere. Read it again'), hashOf(raw))
  const { body: old } = splitFrontmatter(raw)
  if (body !== old) writeAtomic(abs, raw.slice(0, raw.length - old.length) + body)
  return readDoc(place, rid, row.file)
}

/** 잠긴 노트는 고치지 않는다 (앱의 본문 저장 · 에이전트 수정이 함께 쓴다) */
export function assertUnlocked(row: { locked?: boolean }): void {
  if (row.locked) throw new WorkbenchError(423, t('잠긴 노트는 고치지 않음. 잠금을 먼저 풀어 주세요', 'Locked notes are not changed. Unlock it first'))
}

/** 프로젝트의 노트 본문 파일이 잠겼는가 (원고 편집기의 저장, manuscript writePart). 노트가 아닌 파일은 false */
export function noteFileLocked(wb: Workbench, file: string): boolean {
  const norm = path.normalize(file).split(path.sep).join('/')
  return listNotes(wb).some((r) => r.file === norm && r.locked === true)
}

export interface DocHeadPatch { title?: string; summary?: string | null; locked?: boolean; review?: DocReviewChoice }

/** 머리말 고치기: 보낸 칸만. baseHash는 NoteDoc.headHash. marks = 프로젝트 노트를 「확인함」으로 적을 때 그 노트가 기댄 글의 해시를 주는 길 (명세 156 C30, leanSource.ts) */
export function patchDocHead(place: DocPlace, rid: string, doc: string, patch: DocHeadPatch, baseHash: string, marks?: (file: string) => LeanMark[]): NoteDoc {
  if (isLibrary(rid)) {
    // 사본의 이름과 「확인함」은 원래 개념노트의 것이다 (명세 175)
    if (patch.title !== undefined || patch.review === 'ok') assertNotCopy(place.lib, doc)
    // 이름 바꾸기는 개념노트 제목 바꾸기와 같다 (명세 58): 옛 제목을 별칭으로 남겨 옛 [[링크]]가 끊기지 않고, 잠긴 노트는 423
    const title = patch.title === undefined ? undefined : conceptTitleOf(patch.title.replace(/\s+/g, ' '))
    if (title !== undefined && title.length > 120) throw new WorkbenchError(400, t('이름은 120자까지', 'Names are up to 120 characters'))
    const was = title === undefined ? '' : readConceptMd(place.lib, doc).meta.title
    patchFrontmatter(place.lib, doc, baseHash, (d, body) => {
      // 본문 첫 줄 「# 옛 제목」도 함께 바꾼다 (명세 83, 개념노트 제목 바꾸기와 같은 길)
      const nextBody = title !== undefined ? retitleConcept(d, doc, title, body) : undefined
      if (patch.summary !== undefined) { const s = (patch.summary ?? '').trim(); if (s) d.set('summary', s); else d.delete('summary') }
      if (patch.locked !== undefined) { if (patch.locked) d.set('locked', true); else d.delete('locked') }
      if (patch.review !== undefined) setReview(d, patch.review, nextBody ?? body)
      return nextBody
    })
    if (title !== undefined) { const at = { kind: 'concept' as const, id: doc }; followNote(place.lib, { from: at, to: at, was, title }) }
    return readDoc(place, rid, doc)
  }
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  const next = writeNoteHead(wb, row.file, {
    ...(patch.title !== undefined && { title: patch.title }),
    ...(patch.summary !== undefined && { description: patch.summary }),
    ...(patch.locked !== undefined && { locked: patch.locked }),
    ...(patch.review !== undefined && { review: patch.review }),
  }, baseHash, patch.review === 'ok' && marks ? () => marks(row.file) : undefined)
  if (patch.title !== undefined) followNote(place.lib, { from: { kind: 'note', rid, file: row.file }, to: { kind: 'note', rid, file: next.file }, was: row.title, title: next.title })
  return readDoc(place, rid, next.file)
}

/** 프로젝트 노트의 제목 바꾸기: 그 제목으로 이은 링크도 함께 고치고(noteTitleLinks.ts), 고친 수와 되돌리기 표를 준다 */
export function renameProjectNote(place: DocPlace, rid: string, doc: string, patch: DocHeadPatch & { title: string }, baseHash: string, marks?: (file: string) => LeanMark[]): DocHeadSaved {
  const { saved, relinked: r } = renameWithLinks(place, rid, doc, patch, baseHash, marks)
  return r ? { ...saved, relinked: { changed: r.changed.length, locked: r.locked, undo: r.undo } } : saved
}

/** 위와 같은 일을 하고, 링크를 고친 노트를 이름과 함께 준다 (에이전트의 note_rename, routes/agentMoves.ts). relinked가 없으면 제목이 그대로거나 되돌릴 수 없는 쓰기다 */
export function renameWithLinks(place: DocPlace, rid: string, doc: string, patch: DocHeadPatch & { title: string }, baseHash: string, marks?: (file: string) => LeanMark[]): { saved: NoteDoc; relinked?: { changed: { rid: string; doc: string; title: string }[]; locked: number; undo: string } } {
  const wb = place.wbOf(rid), { row } = mdNote(wb, doc)
  const locked = lockedTitleLinks(wb, row.file, patch.title).length
  const { result: saved, writes } = collectWrites(() => patchDocHead(place, rid, doc, patch, baseHash, marks)), changes = changesOf(writes)
  if (saved.title === row.title || !changes) return { saved }
  const notes = listNotes(wb).map((r) => ({ file: path.join(wb.repo, r.file), note: { rid, doc: r.file, title: r.file === saved.file ? saved.title : r.title } })), written = new Set(changes.map((c) => c.file))
  const undo = undoOfWrites(changes, { rid, doc }, saved.title, new Map(notes.map((n) => [n.file, n.note.title])))
  return { saved, relinked: { changed: notes.filter((n) => written.has(n.file)).map((n) => n.note), locked, undo } }
}

/** 이 노트를 [[링크]]한 노트 수: 개념노트는 다른 개념노트와 모든 프로젝트 노트, 프로젝트 노트는 그 프로젝트의 노트 (지우기 전에 보인다) */
export function docBacklinks(place: DocPlace, registry: Registry, index: ConceptIndex | null, rid: string, doc: string): number {
  if (isLibrary(rid)) {
    const c = readConceptMd(place.lib, doc)
    let n = index ? index.links(doc).back.length : 0
    for (const r of registry.list()) {
      if (!r.available) continue
      try {
        const wb = place.wbOf(r.id)
        const names = [c.meta.title, ...c.meta.aliases, doc]
        n += Math.max(...names.map((name) => notesLinkingName(wb, topicKey, name)))
      } catch { /* 읽지 못한 프로젝트는 건너뛴다 */ }
    }
    return n
  }
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  return noteLinks(wb, row.file, null, { rid }).citedBy.length
}

/** 지우기: 15일 보관 뒤 지운다. 개념노트는 본문과 옛 메모 파일을 <라이브러리>/workbench/.trash로 */
export function trashDoc(place: DocPlace, rid: string, doc: string, now = new Date()): DocTrashed {
  if (isLibrary(rid)) {
    const c = readConceptMd(place.lib, doc)
    // id가 곧 파일은 아니다: 앱에서 만든 노트의 id는 `concepts/<제목>`이고, 라이브러리의 다른 폴더에도 노트가 있다 (conceptFiles.ts)
    const main = libraryRel(place.lib!, noteFile(place.lib, doc))
    return trashFiles(place.lib!, place.recordsRoot(rid), [main, main.replace(/\.md$/, MEMO_SUFFIX)], c.meta.title, now)
  }
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  if (!row.ms) throw new WorkbenchError(400, t('지울 수 없는 노트', 'This note cannot be deleted'))
  return trashNote(wb, row.ms, now)
}

export function listDocTrash(place: DocPlace, rid: string): DocTrashed[] {
  if (isLibrary(rid)) return listTrashIn(path.join(place.recordsRoot(rid), '.trash'))
  return listTrash(place.wbOf(rid))
}

/** 되살리기: 되살린 노트의 doc(개념노트 id · 노트 본문 파일)와 파일 */
export function restoreDoc(place: DocPlace, rid: string, id: string): { doc: string; file: string } {
  if (isLibrary(rid)) {
    if (!place.lib) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았음', 'No shared library is set'))
    const { path: file } = restoreFiles(place.lib, place.recordsRoot(rid), id)
    return { doc: conceptIdOfFile(file) ?? path.basename(file, '.md'), file }
  }
  const wb = place.wbOf(rid)
  const { path: dir } = restoreNote(wb, id)
  const row = listNotes(wb, true).find((r) => path.dirname(r.file) === dir.split(path.sep).join('/'))
  if (!row) throw new WorkbenchError(500, t('되살린 노트를 다시 읽지 못함', 'Could not read the restored note again'))
  return { doc: row.file, file: row.file }
}

/** Finder에 보일 파일의 절대 경로 (노트가 없으면 404) */
export function docAbsPath(place: DocPlace, rid: string, doc: string): string {
  if (isLibrary(rid)) { readConceptMd(place.lib, doc); return noteFile(place.lib, doc) }
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  return path.join(wb.repo, row.file)
}

/**
 * 두 종류 노트의 본문 찾기: 개념노트는 색인(searchBody), 프로젝트 노트는 프로젝트마다 읽어 둔 본문에서 같은 판정(bodyHits)으로.
 * 개념노트가 먼저, 그다음 프로젝트 차례대로. 모두 limit개까지
 */
export function searchDocs(place: DocPlace, registry: Registry, index: ConceptIndex | null, query: string, limit = 20, per = 3): DocSearchHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const max = Math.max(1, Math.min(limit, 100))
  const out: DocSearchHit[] = (index ? index.searchBody(query, { limit: max, hitsPerNote: per }) : [])
    .map((c): DocSearchHit => ({ rid: LIBRARY_RID, doc: c.id, kind: 'concept', title: c.title, hits: c.hits }))
  for (const r of registry.list()) {
    if (out.length >= max) break
    if (!r.available) continue
    let notes: ReturnType<typeof noteBodies>
    try { notes = noteBodies(place.wbOf(r.id)) } catch { continue }
    for (const n of notes) {
      if (out.length >= max) break
      if (n.row.format !== 'md') continue
      const hits = bodyHits(`${n.row.id} ${n.row.title}`, splitFrontmatter(n.body).body, words, per)
      if (hits) out.push({ rid: r.id, doc: n.row.file, kind: 'note', title: n.row.title, project: r.title, hits })
    }
  }
  return out
}
