import fs from 'node:fs'
import path from 'node:path'
import { blockEmbeds, blocksBehind, conceptBaseName, expandBlockEmbeds, findBlock, newBlockLabel, parseNoteBlocks, setNoteBlock, type PlacedBlock } from '@rw/core'
import type { DocBlock, DocBlockLabelBody } from '@rw/core/contract/docs'
import { metaOf, splitFrontmatter } from './conceptNotes.js'
import { scanConceptFiles } from './conceptFiles.js'
import { assertUnlocked, readDoc, writeDocBody, type DocPlace } from './docs.js'
import { t } from './i18n.js'
import { allManuscripts } from './manuscript.js'
import { noteBodies } from './noteList.js'
import { fileCache } from './readCache.js'
import { ConflictError, type Workbench } from './workbench.js'

/**
 * 노트의 블록 (명세 123): 프로젝트의 Markdown 노트에 있는 블록을 모으고, 이름표를 붙이고, PDF에 끼워 넣은 블록을 펼친다.
 * 블록의 정본은 노트의 Markdown이다. 읽고 고치는 글자의 규칙은 core note-blocks.ts 한 곳에 있다.
 * 라이브러리(registry.library())를 주면 개념노트의 블록을 같은 꼴로 준다. 그때 doc은 파일이 아니라 개념노트의 id다 (docs.ts와 같다).
 */
export interface Body { doc: string; title: string; body: string; /** 저장소 기준 파일 */ file: string; /** 본문 앞에 있는 머리말의 줄 수 */ above: number; locked?: boolean | undefined; /** 개념노트의 사본 (명세 175): 같은 이름표의 블록이 원래 노트에 있다 */ copy?: true }
const conceptBody = (text: string, id: string) => { const { fm, body } = splitFrontmatter(text), meta = metaOf(fm, conceptBaseName(id)); return { title: meta.title, locked: meta.locked, ...(meta.studyOf && { copy: true as const }), body, above: text.slice(0, text.length - body.length).split('\n').length - 1 } }
const cachedText = fileCache((text) => text)
function bodiesOf(wb: Workbench, fresh = false): Body[] {
  const { concepts } = wb.more
  if (!concepts) return noteBodies(wb, fresh).filter(({ row }) => row.format === 'md').map(({ row, body }) => ({ doc: row.file, title: row.title, body, file: row.file, above: 0, locked: row.locked }))
  const all = scanConceptFiles(concepts.lib, concepts.skipDirs()).notes.flatMap((n): Body[] => {
    try { return [{ doc: n.id, file: n.rel, ...conceptBody(fresh ? fs.readFileSync(n.file, 'utf8') : cachedText(n.file), n.id) }] } catch { return [] }
  })
  // 사본은 맨 뒤에: 이름으로 가리킨 블록은 늘 원래 개념노트의 것이다
  return [...all.filter((b) => !b.copy), ...all.filter((b) => b.copy)]
}
const blocksOf = ({ doc, title, body, locked }: Body): (PlacedBlock & { locked?: true })[] =>
  parseNoteBlocks(body).map((b, n) => ({ ...b, doc, note: title, n, ...(locked && { locked: true as const }) }))
/** 고치거나 PDF를 만들기 직전: 캐시 없이 새로 읽는다 */
const freshBlocks = (wb: Workbench): PlacedBlock[] => bodiesOf(wb, true).flatMap(blocksOf)

/** One reading of the notes with their parsed blocks (blocks[i] belongs to bodies[i]). One request passes it to blockUses, placedBlocks and sharedUses, so the notes are read and parsed once */
export interface NoteRead { bodies: readonly Body[]; blocks: readonly (readonly (PlacedBlock & { locked?: true })[])[] }
/** 사본의 블록은 세지 않는다 (copies를 주면 함께: 사본을 연 화면이 제 블록을 찾게) */
export function readNotes(wb: Workbench, fresh = false, copies = false): NoteRead { const bodies = bodiesOf(wb, fresh).filter((b) => copies || !b.copy); return { bodies, blocks: bodies.map(blocksOf) } }

/** Character offset -> line number (from 1). Collects the line breaks once, at the first lookup, then searches them */
export function lineFinder(body: string): (i: number) => number {
  let breaks: number[] | undefined
  return (i) => {
    if (!breaks) { breaks = []; for (let at = body.indexOf('\n'); at !== -1; at = body.indexOf('\n', at + 1)) breaks.push(at) }
    let lo = 0, hi = breaks.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (breaks[mid]! < i) lo = mid + 1; else hi = mid }
    return lo + 1
  }
}

export const projectBlocks = (wb: Workbench): DocBlock[] => placedBlocks(wb, false, readNotes(wb, false, true)).map((b) => b.block)

export interface Placed { block: DocBlock; refs: string[]; last: number; /** 저장소 기준 파일과, 그 파일에서 본문 앞의 줄 수 */ file: string; above: number }
/** 블록과, 그 블록의 마지막 줄 (첫 줄은 block.line). fresh면 노트를 캐시 없이 새로 읽는다 */
export function placedBlocks(wb: Workbench, fresh = false, read: NoteRead = readNotes(wb, fresh)): Placed[] {
  const keys = new Map(wb.more.concepts ? [] : allManuscripts(wb).map((m) => [m.main, m.key]))
  return read.bodies.flatMap((at, i) => {
    const key = keys.get(at.file), lineAt = lineFinder(at.body)
    return read.blocks[i]!.map(({ from, to, refs, label, ...b }) => ({ block: { ...b, ...(label && { label }), line: lineAt(from), ...(key && { key }) }, refs, last: lineAt(to), file: at.file, above: at.above }))
  })
}

type Linked = Pick<DocBlock, 'doc' | 'note' | 'label' | 'kind' | 'body' | 'title'> & { refs: string[] }
const linked = (wb: Workbench, fresh: boolean): Linked[] => placedBlocks(wb, fresh).map(({ block, refs }) => ({ ...block, refs }))
/** 프로젝트의 블록이 기대는 블록 (core blocksBehind). 여기 없으면 라이브러리에서 찾는다: 라이브러리는 그때만 읽는다 */
export function blockReader(wb: Workbench, fresh = false) {
  let own: Linked[] | undefined, both: Linked[] | undefined
  const here = () => (own ??= linked(wb, fresh)), all = () => { const shared = wb.more.shared?.(); return (both ??= [...here(), ...(shared ? linked(shared, fresh) : [])]) }
  return {
    find: (label: string) => here().find((b) => b.label === label) ?? all().find((b) => b.label === label),
    behind: (b: Linked) => { const found = blocksBehind(here(), b); return found.every((x) => x.block) ? found : blocksBehind(all(), b) },
  }
}

/** 블록(`doc:n`)마다 그것을 참조한 블록과 끼워 넣은 줄의 수 */
export function blockUses(wb: Workbench, read: NoteRead = readNotes(wb)): Map<string, number> {
  const bodies = read.bodies, all = read.blocks.flat(), out = new Map<string, number>()
  const count = (ref: string, doc: string) => { const b = findBlock(all, ref, doc); if (b) out.set(`${b.doc}:${b.n}`, (out.get(`${b.doc}:${b.n}`) ?? 0) + 1) }
  for (const b of all) for (const ref of new Set(b.refs)) count(ref, b.doc)
  for (const { doc, body } of bodies) for (const e of blockEmbeds(body)) count(e.ref, doc)
  return out
}
/**
 * 라이브러리의 블록(`doc:n`)마다 그것을 참조하거나 끼워 넣은 프로젝트의 노트. 자기 노트에서 찾은 것은 세지 않는다.
 * all = the library's blocks. It is called only when a reference is not one of the project's own blocks, and at most once. A caller that asks for several projects passes one list for all of them
 */
export function sharedUses(shared: Workbench, wb: Workbench, all: () => readonly PlacedBlock[] = () => readNotes(shared).blocks.flat()): Map<string, { doc: string; note: string }[]> {
  const mine = readNotes(wb), refs = mine.bodies.flatMap((at, i) => [...mine.blocks[i]!.flatMap((b) => b.refs), ...blockEmbeds(at.body).map((e) => e.ref)].map((ref) => ({ ref, at })))
  const out = new Map<string, { doc: string; note: string }[]>()
  if (!refs.length) return out
  const own = mine.blocks.flat()
  let far: readonly PlacedBlock[] | undefined
  for (const { ref, at } of refs) {
    const b = findBlock(own, ref, at.doc) ? null : findBlock((far ??= all()), ref, at.doc)
    if (b) out.set(`${b.doc}:${b.n}`, [...(out.get(`${b.doc}:${b.n}`) ?? []), { doc: at.doc, note: at.title }])
  }
  return out
}

/** 이름표를 참조하거나 끼워 넣은 노트 (not은 빼고) */
export function labelUsers(wb: Workbench, labels: ReadonlySet<string>, not?: string): { label: string; doc: string; note: string }[] {
  return bodiesOf(wb).filter((at) => at.doc !== not).flatMap((at) => {
    const refs = [...blocksOf(at).flatMap((b) => b.refs), ...blockEmbeds(at.body).map((e) => e.ref)]
    return [...new Set(refs.map((r) => r.slice(-5)))].filter((l) => labels.has(l)).map((label) => ({ label, doc: at.doc, note: at.title }))
  })
}

/** 화면이 본 블록에 이름표를 붙인다. 이미 있으면 그것을 준다. 잠긴 노트는 423, 그 사이 블록이 바뀌었으면 409 */
export function labelBlock(place: DocPlace, rid: string, seen: DocBlockLabelBody): string {
  const doc = readDoc(place, rid, seen.doc)
  const b = parseNoteBlocks(doc.body)[seen.n]
  if (!b || b.kind !== seen.kind || b.title !== seen.title || b.body !== seen.body) throw new ConflictError(t('그 사이 블록이 바뀌었음. 다시 골라 주세요', 'The block changed meanwhile. Choose it again'), doc.hash)
  if (b.label) return b.label
  assertUnlocked(doc)
  const wb = place.wbOf(rid), label = newBlockLabel(new Set([wb, wb.more.shared?.()].flatMap((w) => (w ? freshBlocks(w) : [])).flatMap((x) => x.label ?? [])))
  writeDocBody(place, rid, doc.doc, setNoteBlock(doc.body, b, { label }), doc.hash)
  return label
}

/** 노트를 LaTeX로 바꾸기 전에: 끼워 넣은 줄을 원래 블록의 글로 펼친다. main은 그 노트 파일의 절대 경로 */
export function withBlocks(wb: Workbench, main: string, text: string): string {
  if (!blockEmbeds(text).length) return text
  const all = freshBlocks(wb), doc = path.relative(wb.repo, main).split(path.sep).join('/'), shared = wb.more.shared?.()
  let more: PlacedBlock[] | undefined
  return expandBlockEmbeds(text, (ref) => findBlock(all, ref, doc) ?? (shared ? findBlock((more ??= freshBlocks(shared)), ref, doc) : null), (note) => t(`블록을 찾을 수 없음: ${note}`, `Block not found: ${note}`))
}
