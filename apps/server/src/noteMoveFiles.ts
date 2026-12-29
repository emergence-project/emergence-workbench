import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { conceptFileOf, conceptRecordTarget, LIBRARY_RID, noteRecordTarget } from '@rw/core'
import YAML from 'yaml'
import { commentsFile, parseComments } from './commentsRead.js'
import { bytesOf, type FileChange } from './fileChanges.js'
import { t } from './i18n.js'
import type { WorldNote } from './noteWorld.js'
import { ARCHIVE_DIR } from './recordArchive.js'
import { WorkbenchError } from './workbench.js'

/** 노트 옮기기가 바꿀 파일을 모은다 (쓰지 않는다). 한 파일을 여러 번 고치면 이어서 고친다 */
export class ChangeSet {
  private readonly files = new Map<string, FileChange>()
  private at(file: string): FileChange {
    let c = this.files.get(file)
    if (!c) { const now = bytesOf(file); c = { file, before: now, after: now }; this.files.set(file, c) }
    return c
  }
  put(file: string, after: Buffer | string | null, mode?: number): void {
    const c = this.at(file)
    c.after = typeof after === 'string' ? Buffer.from(after) : after
    if (mode !== undefined) c.mode = mode
  }
  edit(file: string, fn: (raw: string) => string): boolean {
    const c = this.at(file), raw = c.after?.toString('utf8') ?? '', next = fn(raw)
    if (next === raw) return false
    c.after = Buffer.from(next)
    return true
  }
  /** 이 옮기기가 이미 그 자리에 두기로 한 파일 (대소문자만 다른 이름도 같은 자리로 본다) */
  planned(file: string): FileChange | undefined {
    const at = file.toLowerCase()
    return [...this.files.values()].find((c) => c.after !== null && c.file.toLowerCase() === at)
  }
  list(): FileChange[] { return [...this.files.values()].filter((c) => !(c.before === c.after || (c.before && c.after && c.before.equals(c.after)))) }
  /** 계획의 지문: 어느 파일의 무엇이 무엇으로 바뀌는지 */
  digest(more: string): string {
    const h = crypto.createHash('sha256').update(more)
    for (const c of this.list().sort((a, b) => (a.file < b.file ? -1 : 1))) for (const x of [c.file, c.before, c.after]) h.update('\0').update(x === null ? '-' : crypto.createHash('sha256').update(x).digest('hex'))
    return h.digest('hex').slice(0, 32)
  }
}

/** YAML 목록에서 맞는 값을 뺀 글. 뺄 것이 없으면 그대로. 목록이 비면 칸을 지운다 */
export function dropFromList(raw: string, at: string, drop: (value: string) => boolean): string {
  const doc = YAML.parseDocument(raw)
  if (doc.errors.length || !YAML.isMap(doc.contents)) return raw
  return dropIn(doc.contents, at, drop) ? doc.toString({ lineWidth: 0 }) : raw
}
function dropIn(map: YAML.YAMLMap, at: string, drop: (value: string) => boolean): boolean {
  const hit = (v: unknown): boolean => (YAML.isMap(v) ? hit(v.get('id', true)) : YAML.isScalar(v) ? typeof v.value === 'string' && drop(v.value) : typeof v === 'string' && drop(v))
  const node = map.get(at, true)
  if (YAML.isSeq(node)) {
    const left = node.items.filter((x) => !hit(x))
    if (left.length === node.items.length) return false
    node.items = left
    if (!left.length) map.delete(at)
    return true
  }
  if (node === undefined || !hit(node)) return false
  map.delete(at)
  return true
}
/** 공부 계획의 장마다 고른 개념노트에서 뺀 글 */
export function dropFromStudy(raw: string, id: string): string {
  const doc = YAML.parseDocument(raw), chapters = doc.errors.length ? null : doc.get('chapters')
  if (!YAML.isSeq(chapters)) return raw
  const changed = chapters.items.map((c) => YAML.isMap(c) && dropIn(c, 'concepts', (v) => v === id))
  return changed.some(Boolean) ? doc.toString({ lineWidth: 0 }) : raw
}

export const recordTargetOf = (n: Pick<WorldNote, 'rid' | 'type' | 'id' | 'doc'>): string | undefined => (n.rid === LIBRARY_RID ? conceptRecordTarget(n.id) : noteRecordTarget({ type: n.type, id: n.id, file: n.doc }))
const recordFiles = (root: string, target: string) => { const main = commentsFile(root, target); return [main, path.join(path.dirname(main), ARCHIVE_DIR, path.basename(main))] }
/** 그 이름의 기록이 이미 있는가 (지운 노트에 남은 기록과 섞이지 않게) */
export const hasRecords = (root: string, target: string): boolean => recordFiles(root, target).some((f) => fs.existsSync(f))

/** 그 이름에 남은 기록이 하나라도 있는가 (모두 지워 머리만 남은 파일은 세지 않는다) */
export const hasEntries = (root: string, target: string): boolean => recordFiles(root, target).some((f) => { const raw = bytesOf(f)?.toString('utf8'); return raw !== undefined && idsOf(target, raw).length > 0 })

/** 노트에 단 기록(보관한 것도)을 새 노트의 기록으로 옮긴다. 옮기는 기록 수 */
export function moveRecords(set: ChangeSet, from: { root: string; note: WorldNote }, to: { root: string; note: WorldNote }): number {
  const old = recordTargetOf(from.note), next = recordTargetOf(to.note)
  if (!old || !next) return 0
  const source = to.note.rid === LIBRARY_RID ? conceptFileOf(to.note.id) : to.note.doc
  const dest = recordFiles(to.root, next)
  let n = 0
  for (const [i, file] of recordFiles(from.root, old).entries()) {
    const raw = bytesOf(file)?.toString('utf8'), at = dest[i]
    if (raw === undefined || !at) continue
    if (fs.existsSync(at)) throw new WorkbenchError(409, t('받는 곳에 같은 이름의 기록 파일이 남아 있어 옮기지 않습니다', 'Not moved: the destination still has a record file with the same name'))
    const parsed = parseComments(old, raw)
    n += parsed.comments.length + parsed.highlights.length
    set.put(at, withSource(raw, source))
    set.put(file, null)
  }
  return n
}
/** 주제에 단 기록의 이름 (화면 commentStore.ts topicTarget) */
export const topicTarget = (tid: string) => `topic-${tid}`
/** 주제에 단 기록을 받는 주제의 기록으로. 받는 주제에 기록이 이미 있으면 그 뒤에 잇는다. 옮기는 기록 수 */
export function moveTopicRecords(set: ChangeSet, from: { root: string; tid: string }, to: { root: string; tid: string }): number {
  const old = topicTarget(from.tid), next = topicTarget(to.tid), dest = recordFiles(to.root, next)
  const seen = new Set(dest.flatMap((f) => { const raw = bytesOf(f)?.toString('utf8'); return raw === undefined ? [] : idsOf(next, raw) }))
  let n = 0
  for (const [i, file] of recordFiles(from.root, old).entries()) {
    const raw = bytesOf(file)?.toString('utf8'), at = dest[i]
    if (raw === undefined || !at) continue
    const ids = idsOf(old, raw), there = bytesOf(at)?.toString('utf8'), first = raw.search(/^## c-/m)
    if (ids.some((id) => seen.has(id))) throw new WorkbenchError(409, t('두 주제에 번호가 같은 기록이 있어 옮기지 않습니다', 'Not moved: the two topics have records with the same number'))
    n += ids.length
    if (there === undefined) set.put(at, withSource(raw, to.tid))
    else if (first >= 0) set.put(at, `${there.replace(/\n*$/, '')}\n\n${raw.slice(first)}`)
    set.put(file, null)
  }
  return n
}
const idsOf = (target: string, raw: string) => { const p = parseComments(target, raw); return [...p.comments, ...p.highlights].map((c) => c.id) }

/** 머리의 rw-source 줄을 새 노트 파일로. 없으면 제목 줄 아래에 적는다. 기록 글은 그대로 */
function withSource(raw: string, source: string): string {
  const line = `<!-- rw-source: ${source} -->`, first = raw.search(/^## c-/m), head = first < 0 ? raw : raw.slice(0, first), rest = first < 0 ? '' : raw.slice(first)
  if (/^<!-- rw-source: .+ -->$/m.test(head)) return head.replace(/^<!-- rw-source: .+ -->$/m, () => line) + rest
  return /^# .+\n/.test(head) ? head.replace(/^# .+\n/, (h) => `${h}${line}\n`) + rest : `${line}\n${raw}`
}
