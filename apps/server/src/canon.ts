/**
 * 노트 하나를 정본으로 옮긴다 (명세 156 PR 3): 고른 주제를 주 주제로 두고 「확인함」을 함께 적는다.
 * 노트 폴더는 주제를 바꿀 때와 같은 길로 옮긴다(noteList.ts writeNoteHead). `task`는 남아 「나온 작업」이 된다.
 * 부르는 쪽이 사용자의 요청인지 먼저 본다 (routes/canon.ts).
 */
import { bodyHash, splitFrontmatter, type LeanMark } from './conceptNotes.js'
import { changesOf, undoOfWrites } from './fileChanges.js'
import type { CanonBodies, CanonMoved } from '@rw/core/contract/canon'
import type { NoteRow } from '@rw/core/contract/notes'
import { t } from './i18n.js'
import { noteBody, writeNoteHead } from './noteList.js'
import { ConflictError, WorkbenchError, type Workbench } from './workbench.js'
import { collectWrites } from './writeLog.js'

/** 정본인가: 주제에 있고 확인함이다. 「확인 뒤 고침」은 다시 옮겨(확인해) ✓를 붙일 수 있다 */
export const isCanon = (row: Pick<NoteRow, 'topics' | 'review'>): boolean => row.topics.length > 0 && row.review === 'ok'
/** 정본으로 옮길 수 없는 까닭. LaTeX 노트에는 「확인함」이 없다 (명세 156 Q14) */
const whyNot = (row: NoteRow): 'canon' | 'latex' | undefined => (row.format !== 'md' ? 'latex' : isCanon(row) ? 'canon' : undefined)

/** 지금 노트와 본문의 해시. 확인할 때(conceptNotes.ts setReview)와 같은 글로 센다 */
export function canonNote(wb: Workbench, file: string): { row: NoteRow; body: string; no?: 'canon' | 'latex' } {
  const { row, body } = noteBody(wb, file), no = whyNot(row)
  return { row, body: bodyHash(splitFrontmatter(body).body), ...(no && { no }) }
}

export function assertCanBeCanon(note: ReturnType<typeof canonNote>): void {
  if (note.no === 'latex') throw new WorkbenchError(400, t('LaTeX 노트에는 「확인함」이 없어 정본으로 옮기지 못합니다', 'A LaTeX note has no "Reviewed" mark, so it cannot become a canonical note'))
  if (note.no === 'canon') throw new WorkbenchError(409, t('이미 정본입니다', 'This note is already canonical'))
}

export const canonBodies = (wb: Workbench, files: readonly string[]): CanonBodies => ({
  notes: files.map((file) => { const { body, no } = canonNote(wb, file); return { file, body, ...(no && { no }) } }),
})

/** from = 옮기기 전의 자리. body = 사용자가 창이나 카드를 열 때 본문의 해시. 그 뒤에 본문이 바뀌었으면 옮기지 않는다: 읽지 않은 글에 ✓가 붙지 않게. marks = 그 노트가 기댄 글의 해시를 주는 길 (leanSource.ts) */
export function toCanon(wb: Workbench, rid: string, asked: { file: string; topic: string; body: string }, marks?: (file: string) => LeanMark[]): { from: string; moved: CanonMoved } {
  const note = canonNote(wb, asked.file), { row } = note
  assertCanBeCanon(note)
  if (note.body !== asked.body) throw new ConflictError(t('그새 본문이 바뀌어 옮기지 않았습니다. 노트를 다시 읽어 주세요', 'Not moved: the text changed meanwhile. Read the note again'), note.body)
  // 「옮기기」와 같은 창에서 누르므로 주제도 같게 바꾼다: 주 주제가 바뀌고 나머지는 남는다 (noteMove.ts groupPlan)
  const topics = [asked.topic, ...row.topics.slice(1).filter((x) => x !== asked.topic)]
  const from = row.file
  // 옮기며 확인하므로 기댄 글의 해시도 함께 적는다 (C30). writeNoteHead가 폴더를 옮기기 전에 잰다
  const { result: next, writes } = collectWrites(() => writeNoteHead(wb, row.file, { topics, review: 'ok' }, row.hash, marks && (() => marks(row.file))))
  return { from, moved: { file: next.file, title: next.title, undo: undoOfWrites(changesOf(writes) ?? [], { rid, doc: from }, next.title) } }
}
