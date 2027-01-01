import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import type { DocMovePlaces, DocMovePlan, DocMoveTo } from '@rw/core/contract/docs'
import type { ConceptIndex } from './conceptIndex.js'
import { bodyHash, noteFile, onlyBack, originalOf,patchFrontmatter, readConceptMd, setReview, splitFrontmatter, swapTitleLine, type ConceptMd } from './conceptNotes.js'
import { assertUnlocked } from './docs.js'
import { changedMeanwhile } from './fileChanges.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { git, gitBuffer, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { newConceptMdId } from './libraryNotes.js'
import { trashFiles } from './noteTrash.js'
import { openStudy, renameStudyConcept, tickStudyConcept } from './study.js'
import { readSubjects } from './subjects.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { trackedMove } from './writeLog.js'

/**
 * 개념노트의 사본 (명세 175 PR 2): 공부하다 개념노트를 고칠 때는 공부 노트로 만든 사본에 쓰고, 「옮기기…」에서 바뀌는 글을 본 뒤 반영한다.
 * 사본도 공부 노트다. 머리말 study_of에 원래 개념노트의 id와 사본의 바탕이 된 본문의 해시를 적는다.
 * 그사이 개념노트가 바뀌었으면(해시가 다름) 반영하지 않는다: 사용자가 바뀐 글을 보고 사본을 고친 뒤 「바뀐 글을 확인했음」으로 바탕을 지금 글로 옮긴다.
 */

/** 장에 적힌 개념노트의 사본을 공부 노트로 만든다. 이 공부에 그 사본이 이미 있으면 그것을 연다 */
export function createStudyCopy(lib: string | undefined, index: ConceptIndex | null, study: string, concept: string): { id: string; existed?: true } {
  const { b, root } = openStudy(lib, study)
  if (!b.chapters.some((c) => c.concepts.some((x) => x.id === concept))) throw new ConflictError(t('그새 파일이 바뀌었습니다. 다시 읽고 만들어 주세요', 'The file changed meanwhile. Read it again and create'), '')
  const had = index?.studyNotes(study).find((r) => r.studyOf === concept)
  if (had) return { id: had.id, existed: true }
  const { meta, body } = readConceptMd(root, concept)
  if (meta.studyNote || meta.studyOf) throw new WorkbenchError(409, t('이미 공부 노트입니다', 'This is already a study note'))
  assertUnlocked({ locked: meta.locked })
  // 제목은 개념노트와 같고 파일 이름만 다르다: [[이름]]은 늘 개념노트를 가리킨다 (색인은 사본의 이름을 싣지 않는다)
  const id = newConceptMdId(root, `${meta.title} (study copy)`), file = noteFile(root, id)
  const head = { title: meta.title, study_note: study, study_of: { id: concept, hash: bodyHash(body) }, ...(readSubjects(root).enabled && { subjects: [] }) }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  writeAtomic(file, `---\n${YAML.stringify(head, { lineWidth: 0 })}---\n${body}`)
  return { id }
}

/** 창에서 바뀐 글을 본 뒤: 사본의 바탕을 지금 개념노트의 글로. 본 뒤에 또 바뀌었으면 적지 않는다 */
export function seeOriginal(lib: string | undefined, id: string, hash: string): void {
  const note = readConceptMd(lib, id), own = originalOf(lib, note)
  if (!own) throw new WorkbenchError(409, t('원래 개념노트가 없습니다', 'The original concept note is gone'))
  if (bodyHash(own.body) !== hash) throw changedMeanwhile()
  patchFrontmatter(lib, id, note.hash, (doc) => { doc.set('study_of', doc.createNode({ id: own.id, hash })) })
}

/** 옮기는 창의 맨 위에 둘 원래 개념노트 */
export function originalPlace(own: ConceptMd): NonNullable<DocMovePlaces['original']> {
  return { doc: own.id, title: own.meta.title, group: own.meta.subjects.find((s): s is string => typeof s === 'string') ?? null }
}

type Shown = Pick<DocMovePlan, 'refuse' | 'text' | 'changed'>
export interface CopyPlan { plan: string; shown: Shown; run(seen?: string): { doc: string; title: string } }

/**
 * 사본을 원래 개념노트에 반영하는 계획: 본문을 바꾸고 「확인함」을 오늘로 적고, 장의 체크를 켜고, 사본을 휴지통에 둔다.
 * records = 라이브러리의 기록 폴더(그 안의 .trash가 휴지통). run의 seen = 창을 연 때 사본 본문의 해시
 */
export function copyPlan(lib: string, records: string, note: ConceptMd, own: ConceptMd, to: DocMoveTo): CopyPlan {
  if (to.onto !== own.id || to.group !== null || to.task || to.study) throw onlyBack()
  assertUnlocked({ locked: note.meta.locked })
  assertUnlocked({ locked: own.meta.locked })
  // 개념노트의 제목이 그사이 바뀌었으면 사본의 첫 줄 「# 옛 제목」도 지금 제목으로
  const before = own.body, after = swapTitleLine(note.body, note.meta.title, own.meta.title) ?? note.body, now = bodyHash(before)
  if (note.meta.studyOf?.hash !== now) {
    return { plan: '', run: () => { throw changedMeanwhile() },
      shown: { refuse: t('사본을 만든 뒤 개념노트가 바뀌어 반영하지 않습니다. 필요한 글을 사본에 옮긴 뒤 「바뀐 글을 확인했음」을 누르세요', 'Not applied: the concept note changed after the copy was made. Bring what you need into the copy, then press "I have read the changes"'), changed: { hash: now, now: before, mine: after } } }
  }
  // 장의 체크도 켜야 하므로, 주제의 파일을 고칠 수 없으면 반영하기 전에 거절한다
  const study = note.meta.studyNote, opened = study ? openStudy(lib, study) : null, topic = opened?.text ?? ''
  return { plan: `${note.hash}:onto:${own.hash}:${topic && hashOf(topic)}`, shown: { text: { before, after } }, run: (seen) => {
    if (seen !== bodyHash(note.body)) throw changedMeanwhile()
    patchFrontmatter(lib, own.id, own.hash, (doc) => { setReview(doc, 'ok', after); return after })
    // 원래 노트를 지웠다 되살린 사이에 장이 사본을 가리키게 되었으면, 다시 개념노트를 가리키게 한다
    if (study && opened?.b.chapters.some((c) => c.concepts.some((x) => x.id === note.id))) renameStudyConcept(lib, study, note.id, own.id)
    if (study) tickStudyConcept(lib, study, own.id)
    trashFiles(lib, records, [note.file], note.meta.title, new Date(), (from, dest) => trackedMove(from, dest, () => fs.renameSync(from, dest)))
    return { doc: own.id, title: own.meta.title }
  } }
}

const VERSIONS = 60
/** 사본의 바탕이 된 개념노트의 글을 git 기록에서 찾는다. 커밋한 적이 없거나 git이 아니면 undefined: 창은 지금 글과 사본을 견준다 */
export async function withBase(lib: string | undefined, id: string, plan: DocMovePlan): Promise<DocMovePlan> {
  const note = plan.changed && lib ? readConceptMd(lib, id) : null, own = note && originalOf(lib, note), want = note?.meta.studyOf?.hash
  if (!lib || !plan.changed || !own || !want) return plan
  try {
    const commits = (await git(lib, ['log', `-n${VERSIONS}`, '--format=%H', '--', own.file], { timeout: GIT_TIMEOUT.read })).split('\n').filter(Boolean)
    for (const c of commits) {
      const raw = await gitBuffer(lib, ['show', `${c}:./${own.file}`], { timeout: GIT_TIMEOUT.read }).then((b) => b.toString('utf8'), () => null)
      const was = raw === null ? null : splitFrontmatter(raw).body
      if (was !== null && bodyHash(was) === want) return { ...plan, changed: { ...plan.changed, was } }
    }
  } catch { /* git이 아닌 라이브러리 */ }
  return plan
}
