import path from 'node:path'
import { blockEmbeds, expandBlockEmbeds, findBlock, newBlockLabel, parseNoteBlocks, setNoteBlock, type PlacedBlock } from '@rw/core'
import type { NoteRow } from '@rw/core/contract/notes'
import type { DocBlock, DocBlockLabelBody } from '@rw/core/contract/docs'
import { assertUnlocked, readDoc, writeDocBody, type DocPlace } from './docs.js'
import { t } from './i18n.js'
import { allManuscripts } from './manuscript.js'
import { noteBodies } from './noteList.js'
import { ConflictError, type Workbench } from './workbench.js'

/**
 * 노트의 블록 (명세 123): 프로젝트의 Markdown 노트에 있는 블록을 모으고, 이름표를 붙이고, PDF에 끼워 넣은 블록을 펼친다.
 * 블록의 정본은 노트의 Markdown이다. 읽고 고치는 글자의 규칙은 core note-blocks.ts 한 곳에 있다.
 */
const blocksOf = (row: NoteRow, body: string): (PlacedBlock & { locked?: true })[] =>
  parseNoteBlocks(body).map((b, n) => ({ ...b, doc: row.file, note: row.title, n, ...(row.locked && { locked: true as const }) }))
/** 고치거나 PDF를 만들기 직전: 캐시 없이 새로 읽는다 */
const freshBlocks = (wb: Workbench): PlacedBlock[] => noteBodies(wb, true).filter(({ row }) => row.format === 'md').flatMap(({ row, body }) => blocksOf(row, body))

export const projectBlocks = (wb: Workbench): DocBlock[] => placedBlocks(wb).map((b) => b.block)

/** 블록과, 그 블록의 마지막 줄 (첫 줄은 block.line). fresh면 노트를 캐시 없이 새로 읽는다 */
export function placedBlocks(wb: Workbench, fresh = false): { block: DocBlock; refs: string[]; last: number }[] {
  const bodies = noteBodies(wb, fresh).filter(({ row }) => row.format === 'md')
  const keys = new Map(allManuscripts(wb).map((m) => [m.main, m.key]))
  return bodies.flatMap(({ row, body }) => blocksOf(row, body).map(({ from, to, refs, label, ...b }) => {
    const key = keys.get(row.file)
    const lineAt = (i: number) => body.slice(0, i).split('\n').length
    return { block: { ...b, ...(label && { label }), line: lineAt(from), ...(key && { key }) }, refs, last: lineAt(to) }
  }))
}

/** 블록(`doc:n`)마다 그것을 참조한 블록과 끼워 넣은 줄의 수 */
export function blockUses(wb: Workbench): Map<string, number> {
  const bodies = noteBodies(wb).filter(({ row }) => row.format === 'md'), all = bodies.flatMap(({ row, body }) => blocksOf(row, body)), out = new Map<string, number>()
  const count = (ref: string, doc: string) => { const b = findBlock(all, ref, doc); if (b) out.set(`${b.doc}:${b.n}`, (out.get(`${b.doc}:${b.n}`) ?? 0) + 1) }
  for (const b of all) for (const ref of new Set(b.refs)) count(ref, b.doc)
  for (const { row, body } of bodies) for (const e of blockEmbeds(body)) count(e.ref, row.file)
  return out
}

/** 화면이 본 블록에 이름표를 붙인다. 이미 있으면 그것을 준다. 잠긴 노트는 423, 그 사이 블록이 바뀌었으면 409 */
export function labelBlock(place: DocPlace, rid: string, seen: DocBlockLabelBody): string {
  const doc = readDoc(place, rid, seen.doc)
  const b = parseNoteBlocks(doc.body)[seen.n]
  if (!b || b.kind !== seen.kind || b.title !== seen.title || b.body !== seen.body) throw new ConflictError(t('그 사이 블록이 바뀌었음. 다시 골라 주세요', 'The block changed meanwhile. Choose it again'), doc.hash)
  if (b.label) return b.label
  assertUnlocked(doc)
  const label = newBlockLabel(new Set(freshBlocks(place.wbOf(rid)).flatMap((x) => x.label ?? [])))
  writeDocBody(place, rid, doc.doc, setNoteBlock(doc.body, b, { label }), doc.hash)
  return label
}

/** 노트를 LaTeX로 바꾸기 전에: 끼워 넣은 줄을 원래 블록의 글로 펼친다. main은 그 노트 파일의 절대 경로 */
export function withBlocks(wb: Workbench, main: string, text: string): string {
  if (!blockEmbeds(text).length) return text
  const all = freshBlocks(wb), doc = path.relative(wb.repo, main).split(path.sep).join('/')
  return expandBlockEmbeds(text, (ref) => findBlock(all, ref, doc), (note) => t(`블록을 찾을 수 없음: ${note}`, `Block not found: ${note}`))
}
