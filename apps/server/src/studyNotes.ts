import fs from 'node:fs'
import path from 'node:path'
import { chapterPlace, conceptBaseName, LIBRARY_RID, topicKey } from '@rw/core'
import type { DocMovePlaces, DocMoveTo } from '@rw/core/contract/docs'
import type { StudyKeepNote, StudyNoteAskBody, StudyNoteAsked } from '@rw/core/contract/studyCard'
import type { ConceptIndex } from './conceptIndex.js'
import { nameOwner } from './conceptNames.js'
import { bodyHash, conceptMdExists, createConceptMd, noteFile, originalOf, patchFrontmatter, readConceptMd, setReview, splitFrontmatter, type ConceptMd } from './conceptNotes.js'
import { assertUnlocked } from './docs.js'
import { changedMeanwhile } from './fileChanges.js'
import { hashOf } from './fsutil.js'
import { t } from './i18n.js'
import { newConceptMdId } from './libraryNotes.js'
import { addStudyConcept, openStudy, renameStudyConcept, studyPlans, tickStudyConcept } from './study.js'
import { createStudyCopy, originalPlace } from './studyCopy.js'
import { planTitle, spellingOf } from './studyTitle.js'
import { readSubjects, validateSubjects } from './subjects.js'
import { ConflictError, WorkbenchError } from './workbench.js'

/**
 * 공부 노트 (명세 175): 공부하며 다듬는 개념노트. 파일은 concepts/에 그대로 있고 머리말 study_note(공부의 id)만 다르다.
 * 지식의 목록 · 지도 · 점검에는 나오지 않고(conceptIndex.ts KNOWN), 사용자가 「옮기기…」로 분류를 고르면 확인한 개념노트가 된다.
 */

/** 이 노트를 장에 적은 주제와 그 장 (주제마다 처음 나온 장 하나). 보관한 주제는 뺀다: at(지금 다듬는 주제)만 남긴다 */
export function studiesWith(lib: string, id: string, at?: string): NonNullable<DocMovePlaces['study']> {
  return studyPlans(lib).filter((b) => !b.archived || b.id === at).flatMap((b) => {
    const place = chapterPlace(b.chapters, b.chapters.findIndex((c) => c.concepts.includes(id)))
    return place ? [{ id: b.id, title: b.title, ...place }] : []
  })
}

/** 옛 LaTeX 노트 */
const hasTex = (lib: string, id: string) => fs.existsSync(path.join(lib, 'concepts', `${conceptBaseName(id)}.tex`))

/** 장에 적어 두고 아직 만들지 않은 노트 가운데 이 제목인 것. 에이전트가 만들어도(concept_new) 공부 노트로 시작한다. only = 이 주제에서만 찾는다 */
export function plannedStudyNote(lib: string, title: string, only?: string): { study: string; concept: string } | null {
  const want = topicKey(title)
  for (const b of studyPlans(lib)) if (only ? b.id === only : !b.archived) for (const c of b.chapters) {
    const concept = c.concepts.find((x) => (topicKey(planTitle(x)) === want || topicKey(x) === want) && !conceptMdExists(lib, x) && !hasTex(lib, x))
    if (concept) return { study: b.id, concept }
  }
  return null
}

/** 공부 노트 파일을 만든다. 개념 · 장 · 작업물 가운데 무엇을 정리할지 사용자가 정하므로 개념노트의 틀 없이 빈 노트로 시작한다 (2027-01-01 사용자 결정). 새 노트의 id는 제목에서 나오므로, 옛 영문 id(kempe-chain)로 적힌 장은 새 노트를 가리키게 고친다 */
export function startStudyNote(lib: string, at: { study: string; concept: string }, id: string, title: string): { id: string } {
  const made = createConceptMd(lib, id, { title, fm: { study_note: at.study }, body: '' })
  if (made.id !== at.concept) renameStudyConcept(lib, at.study, at.concept, made.id)
  return made
}

/** 장에 적어 둔 노트를 공부 노트로 만든다. 같은 이름의 노트가 이미 있으면 만들지 않고 장에 그 노트를 잇는다: 개념 하나에 노트 하나 */
export function createStudyNote(lib: string | undefined, index: ConceptIndex | null, study: string, concept: string): { id: string; existed?: true } {
  const { b, root } = openStudy(lib, study)
  if (!b.chapters.some((c) => c.concepts.some((x) => x.id === concept))) throw new ConflictError(t('그새 파일이 바뀌었습니다. 다시 읽고 만들어 주세요', 'The file changed meanwhile. Read it again and create'), '')
  if (conceptMdExists(root, concept)) return { id: concept, existed: true }
  // 지워진 개념노트의 사본이 남아 있으면 그것을 장에 잇는다: 고치던 글 옆에 같은 이름의 빈 노트를 만들지 않는다
  const copy = index?.studyNotes(study).find((r) => conceptMdExists(root, r.id) && readConceptMd(root, r.id).meta.studyOf?.id === concept)
  if (copy) {
    renameStudyConcept(root, study, concept, copy.id)
    return { id: copy.id }
  }
  const title = planTitle(concept, spellingOf(b.chapters)), same = index && nameOwner(index, title)
  if (same) {
    renameStudyConcept(root, study, concept, same.id)
    return { id: same.id, existed: true }
  }
  // 옛 LaTeX 노트가 있으면 그것을 연다: 옆에 같은 이름의 노트를 또 만들지 않는다
  if (hasTex(root, concept)) return { id: conceptBaseName(concept), existed: true }
  return startStudyNote(root, { study, concept }, newConceptMdId(root, title), title)
}

/**
 * 사용자가 지식에 넣자고 한 개념의 노트를 공부 안에 마련한다 (명세 175 PR 4). 지식에는 아무것도 쓰지 않는다: 넣는 것은 사용자가 그 노트에서 한다.
 * 이 주제의 공부 노트가 있으면 그것을, 지식에 개념노트가 있으면 그 사본을, 없으면 새 공부 노트를 쓴다. 장의 목록에 없으면 chapter(1부터)에 더한다.
 */
export function readyNote(lib: string | undefined, index: ConceptIndex | null, { topic, chapter, title }: Omit<StudyNoteAskBody, 'why'>): Omit<StudyNoteAsked, 'card'> & Pick<StudyKeepNote, 'of'> {
  const { b, root } = openStudy(lib, topic), same = index && nameOwner(index, title)
  const listed = (id: string) => b.chapters.some((c) => c.concepts.some((x) => x.id === id))
  const place = (id: string) => {
    if (listed(id)) return
    if (chapter === undefined) throw new WorkbenchError(400, t('이 개념을 적은 장이 없습니다. chapter에 장의 번호를 적어 주세요', 'No chapter of this topic lists that concept. Give chapter: its number from study_chapter'))
    if (!b.chapters[chapter - 1]) throw new WorkbenchError(404, t(`장이 ${b.chapters.length}개입니다`, `There is no chapter ${chapter}: the topic has ${b.chapters.length}`))
    addStudyConcept(root, topic, chapter - 1, id)
  }
  const out = (id: string, made: StudyNoteAsked['made']) => {
    const note = readConceptMd(root, id), own = originalOf(root, note)
    return { id, hash: note.hash, title: note.meta.title, made, ...(own && { of: { id: own.id, hash: bodyHash(own.body) } }) }
  }
  if (same) {
    const { meta } = readConceptMd(root, same.id)
    if (meta.studyNote && meta.studyNote !== topic) throw new WorkbenchError(409, t(`「${meta.title}」은 다른 주제(${meta.studyNote})의 공부 노트입니다`, `"${meta.title}" is a study note of another topic (${meta.studyNote})`))
    // 장의 목록에 없는 공부 노트도 주제 화면에 보인다 (study.ts loose)
    if (meta.studyNote) return out(same.id, 'note')
    assertUnlocked({ locked: meta.locked })
    place(same.id)
    return out(createStudyCopy(root, index, topic, same.id).id, 'copy')
  }
  // 장에 적어 두고 아직 쓰지 않은 이름이면 그 자리에 쓴다
  const id = newConceptMdId(root, title), concept = plannedStudyNote(root, title, topic)?.concept ?? id
  if (hasTex(root, concept)) throw new WorkbenchError(409, t('같은 이름의 옛 LaTeX 노트가 있습니다. 사용자가 먼저 Markdown으로 옮겨야 합니다', 'An old LaTeX note has this name. The user must move it to Markdown first'))
  place(concept)
  return out(startStudyNote(root, { study: topic, concept }, id, title).id, 'new')
}

/**
 * 지식에 넣으려던 노트가 지금 어디에 있는가. 사본은 반영하면 없어지므로 원래 노트의 글이 바뀌었는지 본다.
 * - study: 아직 공부 노트다. 라이브러리나 파일, 머리말을 읽지 못해 모를 때도 이것이라 줄은 기다리는 그대로다.
 * - kept: 사용자가 넣었다. 넣으면 늘 「확인함」이 적히므로(studyPlan · 사본의 반영) 그것이 있을 때만이다. 그 뒤에 글을 고쳤어도 넣은 것이다.
 * - gone: 지웠거나 다른 곳으로 옮겼거나, 확인 없이 공부 노트가 아니게 됐다(주제를 지움, 넣은 뒤 확인함을 취소함).
 */
export function keepState(lib: string | undefined, { id, of }: StudyKeepNote): 'study' | 'kept' | 'gone' {
  try {
    if (!lib || !fs.existsSync(lib)) return 'study'
    const at = conceptMdExists(lib, id) ? id : of?.id
    if (!at || !conceptMdExists(lib, at)) return 'gone'
    const { meta, checked, body } = readConceptMd(lib, at)
    if (meta.studyNote || !Object.keys(splitFrontmatter(fs.readFileSync(noteFile(lib, at), 'utf8')).fm).length) return 'study'
    return at === id ? (checked === 'none' ? 'gone' : 'kept') : checked === 'ok' && bodyHash(body) !== of!.hash ? 'kept' : 'gone'
  } catch { return 'study' }
}

/**
 * 지식에 넣은 것을 되돌려 그 노트가 다시 공부 노트인가. 읽어서 확인한 것만이다: 모르면 닫은 줄은 닫힌 그대로다.
 * 사본은 바탕이 된 글까지 같아야 한다. 반영한 뒤 사용자가 새로 만든 사본은 이름이 같아도 바탕이 반영한 글이다
 */
export function backInStudy(lib: string | undefined, { id, of }: StudyKeepNote): boolean {
  try {
    const { studyNote, studyOf } = readConceptMd(lib, id).meta
    return !!studyNote && studyOf?.id === of?.id && studyOf?.hash === of?.hash
  } catch { return false }
}

/** 옮기는 창에 더할 것: 지금 다듬는 공부, 돌아갈 수 있는 공부, 창을 연 때의 본문 */
export function studyPlaces(lib: string, id: string, note: ConceptMd): Partial<DocMovePlaces> & { here?: DocMoveTo } {
  const at = note.meta.studyNote, own = originalOf(lib, note)
  // 사본의 장은 원래 개념노트를 적은 장이다 (명세 175). 원래 노트를 지웠다 되살린 사이에는 장이 사본을 가리킨다
  if (own) return { ...(at && { here: { rid: LIBRARY_RID, group: null, study: at }, study: [own.id, id].flatMap((x) => studiesWith(lib, x, at)).filter((s) => s.id === at).slice(0, 1) }), polishing: { body: bodyHash(note.body), subject: null }, original: originalPlace(own) }
  if (!at &&(note.checked !== 'none' || note.meta.locked)) return {}
  const study = studiesWith(lib, id, at)
  if (!at) return study.length ? { study } : {}
  if (!study.some((s) => s.id === at)) study.unshift({ id: at, title: studyPlans(lib).find((b) => b.id === at)?.title ?? at, no: 0 })
  return { here: { rid: LIBRARY_RID, group: null, study: at }, study, polishing: { body: bodyHash(note.body), subject: subjectOf(note) } }
}
const subjectOf = (note: ConceptMd) => note.meta.subjects.find((s): s is string => typeof s === 'string') ?? null

/**
 * 공부 노트와 개념노트 사이의 옮기기. 파일의 자리와 id가 그대로라 링크도 그대로다.
 * - 공부 → 분류: study_note를 빼고 분류와 「확인함」을 적고, 그 공부의 장에서 이 노트의 체크를 켠다.
 * - 분류 → 공부: 확인하지 않은 노트만. study_note를 적는다.
 * run의 seen = 창을 연 때 본문의 해시: 읽지 않은 글에 확인함이 붙지 않게 다르면 아무것도 하지 않는다
 */
export function studyPlan(lib: string, id: string, note: ConceptMd, to: DocMoveTo): { plan: string; run(seen?: string): { doc: string; title: string } } {
  const { meta, hash } = note, done = { doc: id, title: meta.title }
  assertUnlocked({ locked: meta.locked })
  if (to.study) {
    const study = to.study
    if (to.group !== null || to.task) throw new WorkbenchError(400, t('공부와 분류를 함께 고를 수 없습니다', 'Pick a study or a subject, not both'))
    if (meta.studyNote === study) throw new WorkbenchError(409, t('이미 이 자리에 있습니다', 'The note is already here'))
    if (note.checked !== 'none') throw new WorkbenchError(409, t('확인한 개념노트는 공부 노트로 돌리지 않습니다', 'A reviewed concept note does not go back to a study note'))
    if (!studiesWith(lib, id).some((s) => s.id === study)) throw new WorkbenchError(409, t('이 노트를 장에 적은 공부가 아닙니다', 'No chapter of this study lists the note'))
    return { plan: `${hash}:study:${study}`, run: () => { patchFrontmatter(lib, id, hash, (doc, body) => { doc.set('study_note', study); setReview(doc, 'none', body) }); return done } }
  }
  const from = meta.studyNote ?? '', old = meta.subjects.filter((x): x is string => typeof x === 'string'), tree = readSubjects(lib).enabled
  const subjects = to.group === null ? [] : validateSubjects(lib, to.group === old[0] ? old : [to.group, ...old.slice(1).filter((x) => x !== to.group)])
  // 장의 체크도 켜야 하므로, 주제의 파일을 고칠 수 없으면 옮기기 전에 거절한다
  const topic = from ? openStudy(lib, from).text : ''
  return { plan: `${hash}:${from}:${topic && hashOf(topic)}:${to.group ?? ''}`, run: (seen) => {
    if (seen !== bodyHash(note.body)) throw changedMeanwhile()
    patchFrontmatter(lib, id, hash, (doc, body) => { if (tree) doc.set('subjects', doc.createNode(subjects)); setReview(doc, 'ok', body) })
    if (from) tickStudyConcept(lib, from, id)
    return done
  } }
}

/** 공부 노트를 옮기는 것과 공부 노트로 돌리는 것은 사용자만 한다: 옮기면 「확인함」이 붙는다 */
export function assertStudyMoveByUser(lib: string | undefined, rid: string, doc: string, to: DocMoveTo): void {
  const meta = rid === LIBRARY_RID && conceptMdExists(lib, doc) ? readConceptMd(lib, doc).meta : undefined
  if (to.study || to.onto || meta?.studyNote || meta?.studyOf) {
    throw new WorkbenchError(403, t('공부 노트는 사용자만 「옮기기…」에서 옮깁니다. 에이전트 도구로는 하지 못합니다', 'Only the user moves a study note, with "Move…". An agent tool cannot'))
  }
}
