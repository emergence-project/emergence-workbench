import fs from 'node:fs'
import path from 'node:path'
import { LIBRARY_RID, topicKey } from '@rw/core'
import type { DocReviewChoice, DocSearchHit, DocTrashed, NoteDoc } from '@rw/core/contract/docs'
import { bodyHits } from './bodyHits.js'
import type { ConceptIndex } from './conceptIndex.js'
import { CONCEPTS_DIR, MEMO_SUFFIX, metaOf, noteFile, patchFrontmatter, readConceptMd, reviewOf, setReview, splitFrontmatter, writeConceptBody } from './conceptNotes.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { listNotes, noteBodies, noteBody, noteLinks, notesLinkingName, writeNoteHead } from './noteList.js'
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
  try { const y = YAML.parse(fs.readFileSync(f, 'utf8')) as unknown; return y && typeof y === 'object' && !Array.isArray(y) ? y as Record<string, unknown> : {} } catch { return {} }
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
      rid, doc, kind: 'concept', file: `${CONCEPTS_DIR}/${doc}.md`, title: c.meta.title, body: c.body, bodyLine: c.bodyLine,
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

export interface DocHeadPatch { title?: string; summary?: string | null; locked?: boolean; review?: DocReviewChoice; aliases?: string[] }

/**
 * 개념노트 이름 바꾸기의 다른 이름 (명세 83): 새 제목은 다른 이름에서 빼고, 옛 제목은 더한다.
 * 그래서 [[옛 제목]] 링크가 같은 노트로 계속 이어진다. 머리말에 title이 없던 노트(옛 제목 = 파일 이름)는 파일 이름이 이미 링크를 받으니 더하지 않는다.
 * 같은지는 링크와 같은 key(topicKey)로 본다.
 */
export function renamedAliases(aliases: string[], oldTitle: string | null, title: string): string[] {
  const key = topicKey(title)
  const out = aliases.filter((a) => topicKey(a) !== key)
  if (oldTitle && topicKey(oldTitle) !== key && !out.some((a) => topicKey(a) === topicKey(oldTitle))) out.push(oldTitle)
  return out
}

/** 머리말 고치기: 보낸 칸만. baseHash는 NoteDoc.headHash */
export function patchDocHead(place: DocPlace, rid: string, doc: string, patch: DocHeadPatch, baseHash: string): NoteDoc {
  if (isLibrary(rid)) {
    let title: string | undefined
    if (patch.title !== undefined) {
      title = patch.title.replace(/\s+/g, ' ').trim()
      if (!title) throw new WorkbenchError(400, t('이름이 비었음', 'The name is empty'))
      if (title.length > 120) throw new WorkbenchError(400, t('이름은 120자까지', 'Names are up to 120 characters'))
    }
    const aliases = patch.aliases?.map((a) => a.replace(/\s+/g, ' ').trim()).filter(Boolean)
    patchFrontmatter(place.lib, doc, baseHash, (d, body) => {
      const js: unknown = d.toJS()
      const fm: Record<string, unknown> = js && typeof js === 'object' && !Array.isArray(js) ? Object.fromEntries(Object.entries(js)) : {}
      const now = metaOf(fm, doc)
      if (title !== undefined && title !== now.title) {
        // 잠긴 노트는 이름도 바꾸지 않는다 (명세 83): 잠금을 풀거나 연필로 고치는 동안 바꾼다.
        // 같은 patch에 locked를 적어 보내면(사람이 잠금을 정한 되돌리기) 그대로 따른다
        if (now.locked && patch.locked === undefined) throw new WorkbenchError(423, t('잠긴 노트는 이름을 바꾸지 않음. 잠금을 먼저 풀어 주세요', 'Locked notes are not renamed. Unlock it first'))
        d.set('title', title)
        if (!aliases) setAliases(d, renamedAliases(now.aliases, typeof fm.title === 'string' && fm.title.trim() ? now.title : null, title))
      } else if (title !== undefined) d.set('title', title)
      if (aliases) setAliases(d, aliases)
      if (patch.summary !== undefined) { const s = (patch.summary ?? '').trim(); if (s) d.set('summary', s); else d.delete('summary') }
      if (patch.locked !== undefined) { if (patch.locked) d.set('locked', true); else d.delete('locked') }
      if (patch.review !== undefined) setReview(d, patch.review, body)
    })
    return readDoc(place, rid, doc)
  }
  if (patch.aliases !== undefined) throw new WorkbenchError(400, t('다른 이름은 개념노트만 가짐', 'Only concept notes have aliases'))
  const wb = place.wbOf(rid)
  const { row } = mdNote(wb, doc)
  const next = writeNoteHead(wb, row.file, {
    ...(patch.title !== undefined && { title: patch.title }),
    ...(patch.summary !== undefined && { description: patch.summary }),
    ...(patch.locked !== undefined && { locked: patch.locked }),
    ...(patch.review !== undefined && { review: patch.review }),
  }, baseHash)
  return readDoc(place, rid, next.file)
}

/** 다른 이름 칸: 빈 목록이면 칸을 지운다 */
function setAliases(d: YAML.Document, aliases: string[]): void {
  if (aliases.length) d.set('aliases', d.createNode(aliases))
  else d.delete('aliases')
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
  return noteLinks(wb, row.file, null).citedBy.length
}

/** 지우기: 15일 보관 뒤 지운다. 개념노트는 본문과 옛 메모 파일을 <라이브러리>/workbench/.trash로 */
export function trashDoc(place: DocPlace, rid: string, doc: string, now = new Date()): DocTrashed {
  if (isLibrary(rid)) {
    const c = readConceptMd(place.lib, doc)
    const main = `${CONCEPTS_DIR}/${doc}.md`
    return trashFiles(place.lib!, place.recordsRoot(rid), [main, `${CONCEPTS_DIR}/${doc}${MEMO_SUFFIX}`], c.meta.title, now)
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
    return { doc: path.basename(file, '.md'), file }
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
    .map((c) => ({ rid: LIBRARY_RID, doc: c.id, kind: 'concept' as const, title: c.title, hits: c.hits }))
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
