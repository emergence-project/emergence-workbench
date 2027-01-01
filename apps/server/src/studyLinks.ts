import fs from 'node:fs'
import path from 'node:path'
import { appAddressOf, sameNoteFile, studyNote, type StudyNoteTarget } from '@rw/core'
import YAML from 'yaml'
import { writeAtomic } from './fsutil.js'
import { studyDir, studyIds } from './studyIds.js'

/**
 * 공부의 「읽을 것」에 더한 노트 (명세 175 PR 3): 이름과 앱 주소로 적혀 있어, 노트를 옮기거나 제목을 바꾸면 함께 고친다.
 * 파일의 다른 글자와 앱이 모르는 칸은 그대로 둔다.
 */
export interface NoteMoved { from: StudyNoteTarget; to: StudyNoteTarget; /** 바꾸기 전과 뒤의 제목 */ was: string; title: string }

export const sameStudyNote = (a: StudyNoteTarget, b: StudyNoteTarget): boolean =>
  a.kind === 'concept' ? b.kind === 'concept' && a.id === b.id : b.kind === 'note' && a.rid === b.rid && sameNoteFile(a.file, b.file)

/** 공부 파일의 글에서 그 노트의 주소와 이름을 고친 글. 고칠 것이 없거나 YAML로 읽지 못하면 그대로. 사람이 달리 적은 이름은 두고 주소만 고친다 */
export function relinkStudy(raw: string, moves: readonly NoteMoved[]): string {
  const doc = YAML.parseDocument(raw)
  if (doc.errors.length || !YAML.isMap(doc.contents)) return raw
  let changed = false
  const fix = (list: unknown) => {
    if (!YAML.isSeq(list)) return
    for (const r of list.items) {
      const url = YAML.isMap(r) ? r.get('url') : undefined, at = typeof url === 'string' ? studyNote(url) : null
      const move = at && moves.find((m) => sameStudyNote(m.from, at))
      if (!move || !YAML.isMap(r)) continue
      const next = appAddressOf(move.to)
      if (!sameStudyNote(move.to, at) || (at.kind === 'note' && move.to.kind === 'note' && at.file !== move.to.file)) { r.set('url', next); changed = true }
      if (r.get('text') === move.was && move.title !== move.was) { r.set('text', move.title); changed = true }
    }
  }
  fix(doc.get('read'))
  const chapters = doc.get('chapters')
  if (YAML.isSeq(chapters)) for (const c of chapters.items) if (YAML.isMap(c)) fix(c.get('read'))
  return changed ? doc.toString({ lineWidth: 0 }) : raw
}

/** 공부 주제의 파일들 */
export const studyFiles = (lib: string | undefined): string[] => (lib ? [...studyIds(lib)].map((id) => path.join(studyDir(lib), `${id}.yaml`)) : [])

/** 모든 공부 파일에서 고쳐 쓴다 */
export function followNote(lib: string | undefined, move: NoteMoved): void {
  for (const file of studyFiles(lib)) {
    const raw = fs.readFileSync(file, 'utf8'), next = relinkStudy(raw, [move])
    if (next !== raw) writeAtomic(file, next)
  }
}
