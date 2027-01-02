import fs from 'node:fs'
import { projectStamp } from './projectReadCache.js'
import path from 'node:path'
import { titleLinks } from './noteTitleLinks.js'
import { appLinkTarget, linksInOrder, markdownHrefs, nameMap, pathLinkTarget, sameNoteFile, topicKey, type BlockStatus, type NoteLinkTarget, isTaskNote } from '@rw/core'
import YAML from 'yaml'
import { hashOf, writeAtomic } from './fsutil.js'
import { trackedMove } from './writeLog.js'
import { wikiTargets } from './knowledge.js'
import { msKeyOf } from './manuscript.js'
import { readNoteMeta } from './noteMeta.js'
import { isRecord, reviewedAt, reviewLeans, reviewOf, setReview, splitFrontmatter, type LeanMark, type LeanRecord, type ReviewChoice } from './conceptNotes.js'
import { scanTasks, taskExists } from './tasks.js'
import { readTopics, takeDescription, type Topic } from './topics.js'
import { ConflictError, NOTE_DIRS, WorkbenchError, type Workbench } from './workbench.js'
import { t } from './i18n.js'

/**
 * 노트 한 목록 (10/5 "주제와 노트"): 연구노트(workbench/notes/ · topics/<주제>/) · 계산 노트(workbench/calc/)를
 * 같은 모양의 줄로 모은다. 블록 노트(workbench/blocks/)는 2026-10-27에 없앴다. 지운 노트(.trash/)는 들지 않는다. 파일은 옮기지 않고 머리말만 읽고 쓴다.
 *
 * 노트 머리말 (note.yaml):
 *   topics: [coloring, kempe]   # 주제 id, 첫째 = 주 주제. 없으면 "노트들"(주제 없음)
 *   kind: proof                 # 노트 성격 하나 (NOTE_CATEGORIES). 없으면 calc/ 노트는 calc, 나머지는 미분류.
 *                               # none = 미분류로 정함 (calc/ 노트를 미분류로 고르면 적는다: 폴더 값은 처음 값일 뿐, 10/5 결정)
 *   description: |-             # 설명: 여러 줄("- " 목록), 200자까지. 연구노트는 예전 summary:도 설명으로 읽는다
 *     …
 *   star: true                  # 즐겨찾기
 *   task: 2026-12-29-five-color # 나온 작업 (명세 156). 주제가 없으면 작업 노트: 작업의 「노트와 작업물」에만 보인다
 * 주제 폴더 배치(10/13): workbench/topics/<주제>/<노트>/의 노트는 그 폴더의 주제가 주인 주제(첫째)다. note.yaml topics:가 달라도 폴더가 이긴다.
 * 주제 폴더를 쓰는 프로젝트에서 주인 주제를 바꾸면 연구노트 폴더를 그 주제 폴더로(주제가 없으면 notes/로) 옮긴다. 계산 노트(calc/)는 옮기지 않는다.
 */

/** 사용자 확인 고르기 값인가 (none · todo · ok) */
const isReviewChoice = (v: unknown): v is ReviewChoice => v === 'none' || v === 'todo' || v === 'ok'
export { NOTE_CATEGORIES } from '@rw/core/contract/notes'
export type { NoteCategory, NoteRow, TopicStats, NoteLinks } from '@rw/core/contract/notes'
import { NOTE_CATEGORIES, type NoteCategory, type NoteLinks, type NoteRow, type TopicStats } from '@rw/core/contract/notes'
/** 머리말 kind: none — 미분류로 정한 것 (calc/ 노트의 폴더 값을 쓰지 않게) */
const KIND_NONE = 'none'
export const isNoteCategory = (v: unknown): v is NoteCategory => NOTE_CATEGORIES.includes(v as NoteCategory)


/** leans = 확인할 때 적은 기댄 글의 기록 (note.yaml checked.leans · leansAt, 명세 156 C30) */
interface Source { row: NoteRow; body: string; headTopics: string[]; concepts: string[]; leans: LeanRecord }

/** 같은 노트 (file은 목록이 준 경로, 주제 폴더 사이를 옮기기 전의 옛 경로도 받는다) */
const findSource = (all: Source[], file: string) => all.find((s) => s.row.file === file) ?? all.find((s) => sameNoteFile(s.row.file, file))

const STATE_TO_STATUS = { paused: 'blocked', stopped: 'stopped', done: 'solved' } as const

const asList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : []).map((x) => String(x).trim()).filter(Boolean)
const uniq = (xs: string[]) => [...new Set(xs)]

const sourceCache = new WeakMap<Workbench, { stamp: string; sources: Source[] }>()
function cachedNoteSources(wb: Workbench): Source[] {
  const stamp = projectStamp(wb)
  const hit = sourceCache.get(wb)
  if (hit?.stamp === stamp) return hit.sources
  const sources = noteSources(wb)
  sourceCache.set(wb, { stamp, sources })
  return sources
}

type OwnNote = ReturnType<Workbench['ownNotes']>[number]
type Manuscripts = ReturnType<Workbench['readResearch']>['sources']['manuscripts']

/** One note read from disk now (body file and note.yaml). null when it is not a project note or its body cannot be read */
function sourceOf(wb: Workbench, n: OwnNote, manuscripts: Manuscripts): Source | null {
  if (n.kind === 'paper') return null
  const abs = path.join(wb.repo, n.path)
  let body: string
  let mtime: number
  try { body = fs.readFileSync(abs, 'utf8'); mtime = fs.statSync(abs).mtimeMs } catch { return null }
  const yamlFile = path.join(path.dirname(abs), 'note.yaml')
  const yamlText = fs.existsSync(yamlFile) ? fs.readFileSync(yamlFile, 'utf8') : ''
  let y: Record<string, unknown> = {}
  try { y = (YAML.parse(yamlText) ?? {}) as Record<string, unknown> } catch { /* 읽지 못하면 머리말 없이 */ }
  const meta = readNoteMeta(abs, body, undefined, y)
  const i = manuscripts.findIndex((m) => m.path === n.path)
  // 확인은 Markdown 노트에만 있다. 본문은 확인할 때(setReview)와 같게 머리말을 뺀 글로 견준다
  const review = abs.endsWith('.md') ? reviewOf(y, splitFrontmatter(body).body) : 'none'
  const at = reviewedAt(y)
  const kind = isNoteCategory(y.kind) ? y.kind : n.kind === 'calc' && y.kind !== KIND_NONE ? 'calc' : undefined
  return {
    row: {
      id: path.basename(path.dirname(abs)), type: n.kind, file: n.path, ...(i >= 0 && { ms: msKeyOf(manuscripts[i]!, i) }),
      format: abs.endsWith('.md') ? 'md' : 'tex', title: n.name,
      status: meta.state ? STATE_TO_STATUS[meta.state] : 'in-progress', ...(meta.resume && { resume: meta.resume }),
      ...(kind && { kind }), ...(kind && !isNoteCategory(y.kind) && { kindAuto: true as const }),
      ...(meta.summary && { description: meta.summary }), ...(meta.summaryAuto && { descriptionAuto: true as const }),
      topics: [], ...(typeof y.task === 'string' && y.task && { task: y.task, madeAt: madeAt(path.dirname(abs)) || mtime }), star: y.star === true, ...(y.locked === true && { locked: true as const }), ...((review === 'ok' || review === 'changed') && { review, ...(at && { reviewedAt: at }) }), mtime, hash: hashOf(yamlText),
    },
    body, headTopics: uniq([...(n.topic ? [n.topic] : []), ...asList(y.topics)]), concepts: uniq(asList(y.concepts)), leans: reviewLeans(y),
  }
}

/** 노트 폴더가 생긴 때. 본문 파일은 저장할 때마다 새 파일로 바뀌어 폴더로 본다. 알 수 없는 디스크에서는 0 */
const madeAt = (dir: string): number => { try { return fs.statSync(dir).birthtimeMs } catch { return 0 } }

/** 보고 노트마다 링크한 같은 작업의 노트를 나온 순서로 (명세 156 C21). 앱 주소는 이 프로젝트를 여는 이름(rid)을 모르므로 노트 파일로만 견준다 */
function withReads(all: Source[]): NoteRow[] {
  const names = nameMap(all.map((s) => s.row)), files = all.map((s) => s.row.file)
  return all.map(({ row, body }) => {
    if (!row.task || row.kind !== 'summary' || row.format !== 'md') return row
    const mates = new Set(all.filter((s) => s.row.task === row.task && s.row.file !== row.file).map((s) => s.row.file))
    if (!mates.size) return row
    const reads = linksInOrder(body).flatMap((l) => {
      if ('name' in l) return names.get(topicKey(l.name))?.file ?? []
      const to = appLinkTarget(l.href) ?? pathLinkTarget('', row.file, l.href, files)
      return to?.kind === 'note' ? files.find((x) => sameNoteFile(x, to.file)) ?? [] : []
    })
    return { ...row, reads: uniq(reads).filter((x) => mates.has(x)) }
  })
}

function noteSources(wb: Workbench): Source[] {
  const manuscripts = wb.readResearch().sources.manuscripts
  return wb.ownNotes().flatMap((n) => sourceOf(wb, n, manuscripts) ?? [])
}

/** 노트의 주제: note.yaml topics (첫째 = 주 주제). 없는 주제는 뺀다 */
function topicsOf(s: Source, topics: Topic[]): string[] {
  const known = new Set(topics.map((t) => t.id))
  return s.headTopics.filter((id) => known.has(id))
}

/** 주제와 나온 작업을 지금 있는 것만 남긴 줄. 작업 파일이 없어졌으면 task를 뺀다: 남기면 노트가 어느 화면에도 보이지 않는다 */
function rowOf(wb: Workbench, s: Source, topics: Topic[]): NoteRow {
  const { task, ...row } = s.row
  if (task && !taskExists(wb, task)) delete row.madeAt
  return { ...row, topics: topicsOf(s, topics), ...(task && taskExists(wb, task) && { task }) }
}

/** 읽기 전용 조회(목록·개괄·연결)는 프로젝트가 바뀌지 않았으면 지난번 읽은 것을 쓴다. 고치기 직전에는 noteSources로 새로 읽는다 */
function sourcesWithTopics(wb: Workbench, topics = readTopics(wb), fresh = false): Source[] {
  return (fresh ? noteSources(wb) : cachedNoteSources(wb)).map((s) => ({ ...s, row: rowOf(wb, s, topics) }))
}

/** 프로젝트의 노트 전부. 최근 고친 것부터 */
export function listNotes(wb: Workbench, fresh = false): NoteRow[] {
  return withReads(sourcesWithTopics(wb, undefined, fresh)).sort((a, b) => b.mtime - a.mtime || a.title.localeCompare(b.title))
}

/** 노트마다 줄과 본문 파일 글 (노트 문서 · 본문 찾기, 명세 70). fresh면 캐시 없이 새로 읽는다 */
export function noteBodies(wb: Workbench, fresh = false): { row: NoteRow; body: string }[] {
  return sourcesWithTopics(wb, undefined, fresh).map(({ row, body }) => ({ row, body }))
}

/**
 * 노트 하나 (file은 노트 목록의 file, 주제 폴더를 옮기기 전의 옛 경로도 받는다). 없으면 404.
 * Always read from disk now, never from the list cache: the callers judge the lock and the base hash with it (docs.ts).
 * It reads only that note's folder. It used to read every note's body and note.yaml to pick one, twice per save.
 * A path that is not a listed note as written (an old path after a move, another spelling) takes the whole fresh list as before.
 */
export function noteBody(wb: Workbench, file: string): { row: NoteRow; body: string } {
  const own = wb.ownNote(file)
  const one = own && sourceOf(wb, own, wb.readResearch().sources.manuscripts)
  const src = one ? { ...one, row: rowOf(wb, one, readTopics(wb)) } : findSource(sourcesWithTopics(wb, undefined, true), file)
  if (!src) throw new WorkbenchError(404, t(`노트가 아님: ${file}`, `Not a note: ${file}`))
  return { row: src.row, body: src.body }
}

function statsOf(rows: NoteRow[]): TopicStats {
  const byStatus: Record<BlockStatus, number> = { 'in-progress': 0, blocked: 0, stopped: 0, solved: 0 }
  const kinds = new Map<NoteCategory | null, number>()
  for (const r of rows) {
    byStatus[r.status]++
    kinds.set(r.kind ?? null, (kinds.get(r.kind ?? null) ?? 0) + 1)
  }
  const order = (k: NoteCategory | null) => (k === null ? NOTE_CATEGORIES.length : NOTE_CATEGORIES.indexOf(k))
  const updated = rows.reduce((m, r) => Math.max(m, r.mtime), 0)
  return {
    notes: rows.length, byStatus,
    kinds: [...kinds].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count || order(a.kind) - order(b.kind)),
    ...(updated && { updated }),
  }
}

/** 주제 목록과 주제마다 노트 수·성격·최근 시각. loose = 주제가 없는 노트 묶음("노트들") */
export function topicsOverview(wb: Workbench): { topics: (Topic & TopicStats)[]; loose: TopicStats } {
  const topics = readTopics(wb)
  const rows = sourcesWithTopics(wb, topics).map((s) => s.row)
  return {
    topics: topics.map((t) => ({ ...t, ...statsOf(rows.filter((r) => r.topics.includes(t.id))) })),
    loose: statsOf(rows.filter((r) => !r.topics.length && !isTaskNote(r))),
  }
}

export { noteRecordTarget } from '@rw/core'

export interface NoteHeadPatch { title?: unknown; topics?: unknown; task?: unknown; kind?: unknown; description?: unknown; star?: unknown; locked?: unknown; review?: unknown }

/**
 * 「확인함」을 적을 때 기댄 글의 기록을 어떻게 할지 (명세 156 C30 · C31).
 * 함수 = 사용자가 지금 읽고 확인한다: 링크한 글마다 지금의 본문 해시를 새로 적는다 (leanChanges.ts leanMarks).
 * 'keep' = 확인한 날만 옮긴다(에이전트의 제안을 승인): 적어 둔 해시를 그대로 두고, 해시가 없는 글을 견줄 날도 앞의 날로 남긴다.
 * 주지 않으면 적지 않는다: 기댄 글은 확인한 날로 견준다
 */
export type LeanWrite = 'keep' | (() => LeanMark[])

/**
 * 노트 머리말 고치기 (이름·주제·성격·설명·★, note.yaml의 name … 10/5 "노트 이름 고치기"). file = NoteRow.file. baseHash를 주면 그 뒤로 머리말 파일이 바뀌었을 때 409.
 */
export function writeNoteHead(wb: Workbench, file: unknown, patch: NoteHeadPatch, baseHash?: unknown, leans?: LeanWrite): NoteRow {
  if (typeof file !== 'string' || !file) throw new WorkbenchError(400, t('file(노트 본문 파일, 저장소 기준)이 필요함', 'file (the note body file, relative to the repository) is required'))
  if (!patch || typeof patch !== 'object') throw new WorkbenchError(400, t('patch가 필요함', 'patch is required'))
  const topics = readTopics(wb)
  const all = noteSources(wb), src = findSource(all, file)
  if (!src) throw new WorkbenchError(404, t(`노트가 아님: ${file}`, `Not a note: ${file}`))
  if (baseHash !== undefined && baseHash !== null && baseHash !== src.row.hash) {
    throw new ConflictError(t('다른 곳에서 노트가 바뀌어 고치지 않았음', 'The note changed elsewhere, so it was not edited'), src.row.hash)
  }
  for (const k of Object.keys(patch)) if (!['title', 'topics', 'task', 'kind', 'description', 'star', 'locked', 'review'].includes(k)) throw new WorkbenchError(400, t(`고칠 수 없는 키: ${k}`, `Key cannot be edited: ${k}`))

  let nextTopics: string[] | undefined
  if (patch.topics !== undefined) {
    if (patch.topics !== null && !(Array.isArray(patch.topics) && patch.topics.every((x) => typeof x === 'string'))) throw new WorkbenchError(400, t('topics는 주제 id 목록', 'topics must be a list of topic ids'))
    nextTopics = uniq(((patch.topics ?? []) as string[]).map((x) => x.trim()).filter(Boolean))
    for (const id of nextTopics) if (!topics.some((t) => t.id === id)) throw new WorkbenchError(400, t(`없는 주제: ${id}`, `No such topic: ${id}`))
  }
  const task = patch.task
  if (task !== undefined && task !== null && !(typeof task === 'string' && taskExists(wb, task))) throw new WorkbenchError(400, t(`없는 작업: ${String(task)}`, `No such task: ${String(task)}`))
  let kind: NoteCategory | null | undefined
  if (patch.kind !== undefined) {
    if (patch.kind === null || patch.kind === '') kind = null
    else if (isNoteCategory(patch.kind)) kind = patch.kind
    else throw new WorkbenchError(400, t(`kind는 ${NOTE_CATEGORIES.join('·')} 중 하나 (지우려면 null)`, `kind must be one of ${NOTE_CATEGORIES.join('·')} (null to clear)`))
  }
  const description = patch.description === undefined ? undefined : patch.description === null ? '' : takeDescription(patch.description)
  if (patch.star !== undefined && typeof patch.star !== 'boolean') throw new WorkbenchError(400, t('star는 참·거짓이어야 함', 'star must be true or false'))
  const star = patch.star as boolean | undefined
  // 잠금 · 확인 상태는 개념노트 머리말과 같은 칸에 적는다 (명세 70)
  let locked: boolean | undefined
  if (patch.locked !== undefined) {
    if (typeof patch.locked !== 'boolean') throw new WorkbenchError(400, t('locked는 참·거짓이어야 함', 'locked must be true or false'))
    locked = patch.locked
  }
  let review: ReviewChoice | undefined
  if (patch.review !== undefined) {
    if (!isReviewChoice(patch.review)) throw new WorkbenchError(400, t('review는 none · todo · ok 중 하나', 'review must be one of none · todo · ok'))
    review = patch.review
  }
  let title: string | undefined
  if (patch.title !== undefined) {
    if (typeof patch.title !== 'string') throw new WorkbenchError(400, t('title은 글이어야 함', 'title must be text'))
    title = patch.title.replace(/\s+/g, ' ').trim()
    if (!title) throw new WorkbenchError(400, t('이름이 비었음', 'The name is empty'))
    if (title.length > 120) throw new WorkbenchError(400, t('이름은 120자까지', 'Names are up to 120 characters'))
  }

  const repo = wb.repo
  // 기댄 글의 해시는 폴더를 옮기기 전에 잰다: 링크를 옮기기 전의 자리에서 푼다
  const marks = review === 'ok' && leans && leans !== 'keep' ? leans() : undefined
  {
    // 주인 주제가 바뀌면 폴더부터 옮긴다 (같은 이름의 폴더가 있으면 아무것도 고치지 않고 멈춘다)
    if (nextTopics) src.row.file = placeNoteFolder(wb, src.row.file, nextTopics[0])
    const links = title !== undefined && title !== src.row.title ? titleLinks(all, src.row.file, title) : []
    const yamlFile = path.join(repo, path.dirname(src.row.file), 'note.yaml')
    const text = fs.existsSync(yamlFile) ? fs.readFileSync(yamlFile, 'utf8') : ''
    const doc = text ? YAML.parseDocument(text) : new YAML.Document({})
    if (doc.errors.length) throw new WorkbenchError(400, t(`note.yaml을 읽지 못함: ${doc.errors[0]!.message}`, `Could not read note.yaml: ${doc.errors[0]!.message}`))
    if (doc.contents != null && !YAML.isMap(doc.contents)) throw new WorkbenchError(409, t('note.yaml 모양이 달라 고치지 않음', 'note.yaml has an unexpected shape, so it was not edited'))
    if (title !== undefined) doc.set('name', title)
    if (nextTopics) { if (nextTopics.length) doc.set('topics', doc.createNode(nextTopics, { flow: true })); else doc.delete('topics') }
    if (task !== undefined) { if (task === null) doc.delete('task'); else doc.set('task', task) }
    // calc/ 노트는 적지 않으면 계산으로 읽으므로, 미분류는 none으로 적는다
    if (kind !== undefined) { if (kind) doc.set('kind', kind); else if (src.row.type === 'calc') doc.set('kind', KIND_NONE); else doc.delete('kind') }
    if (description !== undefined) {
      // 예전 이름 summary:는 description:으로 바꿔 쓴다 (읽을 때는 둘 다 설명)
      doc.delete('summary')
      if (description) doc.set('description', description); else doc.delete('description')
    }
    if (star !== undefined) { if (star) doc.set('star', true); else doc.delete('star') }
    if (locked !== undefined) { if (locked) doc.set('locked', true); else doc.delete('locked') }
    if (review !== undefined) {
      // 'keep': 해시를 적은 확인이면 그 해시를, 아니면 기댄 글을 견주던 날을 남긴다. 지금 파일에서 읽는다(본문을 쓴 바로 뒤일 수 있다)
      const head: unknown = doc.toJS(), fm = isRecord(head) ? head : {}
      const was = reviewLeans(fm), since = was.since ?? reviewedAt(fm)
      const record: LeanRecord = review !== 'ok' || !leans ? {} : marks ? { marks } : was.marks ? { marks: was.marks } : since ? { since } : {}
      setReview(doc, review, splitFrontmatter(src.body).body, record)
    }
    const out = doc.toString({ lineWidth: 0 })
    if (out !== text) writeAtomic(yamlFile, out)
    // 그 제목으로 이은 링크도 새 제목으로. 잠긴 노트와 그사이 바뀐 노트는 그대로 둔다
    for (const n of links) {
      const abs = path.join(repo, n.file)
      if (!n.locked && fs.readFileSync(abs, 'utf8') === n.raw) writeAtomic(abs, n.next)
    }
  }
  const row = listNotes(wb, true).find((r) => r.file === src.row.file)
  if (!row) throw new WorkbenchError(500, t('고친 노트를 다시 읽지 못함', 'Could not read the edited note again'))
  return row
}

/** 제목을 바꾸기 전에: 링크를 고치지 못할 잠긴 노트의 파일 */
export const lockedTitleLinks = (wb: Workbench, file: string, title: string): string[] => titleLinks(noteSources(wb), file, title.replace(/\s+/g, ' ').trim()).filter((n) => n.locked).map((n) => n.file)

/**
 * 주제 폴더 배치에서 연구노트 폴더를 주인 주제의 폴더(workbench/topics/<주제>/)로, 주제가 없거나 그 주제의 폴더가 없으면 notes/로 옮긴다.
 * 옮긴 뒤 본문 파일의 저장소 기준 경로. 주제 폴더를 쓰지 않는 프로젝트, 계산 노트(calc/), 원고는 그대로 둔다.
 * 기록 대상(note-<폴더>)과 원고 key는 폴더 이름에서 나오므로 그대로다. 비어 버린 주제 폴더(topic.yaml도 없는 것)는 지운다
 */
function placeNoteFolder(wb: Workbench, file: string, owner: string | undefined): string {
  if (!wb.usesTopicFolders()) return file
  const abs = path.join(wb.repo, file)
  const dir = path.dirname(abs)
  const parent = path.dirname(dir)
  const notesDir = path.join(wb.root, NOTE_DIRS.note)
  const inTopic = path.dirname(parent) === wb.topicsDir
  if (parent !== notesDir && !inTopic) return file
  const ownerDir = owner && fs.existsSync(path.join(wb.topicsDir, owner)) ? path.join(wb.topicsDir, owner) : notesDir
  if (ownerDir === parent) return file
  const dest = path.join(ownerDir, path.basename(dir))
  if (fs.existsSync(dest)) throw new WorkbenchError(409, t(`옮길 자리에 같은 이름의 폴더가 있어 고치지 않았음: ${path.relative(wb.repo, dest)}`, `Not changed: a folder with the same name is already at ${path.relative(wb.repo, dest)}`))
  fs.mkdirSync(ownerDir, { recursive: true })
  trackedMove(dir, dest, () => fs.renameSync(dir, dest))
  if (inTopic) { try { if (!fs.readdirSync(parent).length) fs.rmdirSync(parent) } catch { /* 남은 폴더는 그대로 */ } }
  return path.relative(wb.repo, path.join(dest, path.basename(abs))).split(path.sep).join('/')
}

/** 노트 머리말에 적힌 주제 id 모두 (이제 없는 주제도): 새 주제의 id가 옛 노트를 끌어오지 않게 */
export const headTopicIds = (wb: Workbench): string[] => noteSources(wb).flatMap((s) => s.headTopics)

/** 지운 주제를 노트 머리말에서도 뺀다 (같은 id로 새 주제를 만들 때 예전 노트가 저절로 들지 않게) */
export function dropTopicsFromNotes(wb: Workbench, removed: string[]): number {
  if (!removed.length) return 0
  const topics = readTopics(wb)
  let n = 0
  for (const s of noteSources(wb)) {
    if (!s.headTopics.some((t) => removed.includes(t))) continue
    const keep = topicsOf(s, topics).filter((t) => !removed.includes(t))
    try { writeNoteHead(wb, s.row.file, { topics: keep }); n++ } catch { /* 못 고친 노트는 읽을 때 없는 주제로 걸러진다 */ }
  }
  return n
}

/** 링크 비교용 이름: 개념노트와 같은 core topicKey (명세 54) */
export const linkKey = topicKey

type LinkedConcept = NoteLinks['bodyConcepts'][number]
interface ConceptHit { id: string; title: string; checked?: LinkedConcept['checked']; unfinished?: string[] }
export interface ConceptLookup {
  /** [[이름]] → 개념노트 (없으면 null) */
  resolve(name: string): ConceptHit | null
  /** id → 개념노트 줄 (머리말 concepts:, 앱 주소) */
  rows(ids: string[]): ConceptHit[]
}
const conceptOf = ({ id, title, checked, unfinished }: ConceptHit): LinkedConcept => ({ id, title, ...(checked && { checked }), ...(unfinished?.length && { unfinished: true as const }) })
const linkedNote = ({ id, type, file, title, status, mtime }: NoteRow) => ({ id, type, file, title, status, mtime })

/** 노트가 놓인 곳: 앱 주소의 프로젝트 id와, 다른 프로젝트를 여는 법 (없으면 다른 프로젝트의 링크는 뺀다) */
export interface LinkPlace { rid: string; other?(rid: string): Workbench | null }

/** 본문이 가리키는 것을 푸는 법. 이름 표를 한 번만 만들어 여러 노트에 쓴다 */
function linkReader(wb: Workbench, all: Source[], concepts: ConceptLookup | null, place: LinkPlace) {
  const files = all.map((s) => s.row.file)
  const targetsOf = (s: Source): NoteLinkTarget[] => s.row.format !== 'md' ? [] : markdownHrefs(s.body).flatMap((to) => appLinkTarget(to) ?? pathLinkTarget(place.rid, s.row.file, to, files) ?? [])
  // 같은 이름이면 제목이 폴더 이름보다 먼저
  const byKey = new Map<string, NoteRow>()
  for (const key of [(r: NoteRow) => linkKey(r.title), (r: NoteRow) => linkKey(r.id)]) for (const { row } of all) { const k = key(row); if (k && !byKey.has(k)) byKey.set(k, row) }

  const linksOf = (me: Source) => {
    const found = new Map<string, LinkedConcept>()
    const notes = new Map<string, NoteLinks['notes'][number]>()
    const tasks = new Map<string, NoteLinks['tasks'][number]>()
    const missing = new Set<string>()
    const addConcept = (c: ConceptHit) => { if (!found.has(c.id)) found.set(c.id, conceptOf(c)) }
    const addNote = (row: NoteRow) => { if (row.file !== me.row.file) notes.set(row.file, linkedNote(row)) }
    const byName = (name: string, embed: boolean) => {
      const own = byKey.get(linkKey(name))
      if (own) return addNote(own)
      const hit = concepts?.resolve(name)
      if (hit) addConcept(hit)
      else if (!embed) missing.add(name)
    }
    for (const name of wikiTargets(me.body)) byName(name, false)
    // 끼워 넣은 이름은 그림일 수도 있어, 찾지 못해도 없는 노트로 세지 않는다
    for (const name of wikiTargets(me.body, true)) byName(name, true)
    for (const to of targetsOf(me)) {
      if (to.kind === 'concept') { const [hit] = concepts?.rows([to.id]) ?? []; if (hit) addConcept(hit); continue }
      if (to.kind === 'file') continue
      const at = to.rid === place.rid ? wb : place.other?.(to.rid)
      if (!at) continue
      try {
        const project = to.rid === place.rid ? undefined : { rid: to.rid, title: at.readResearch().title }
        if (to.kind === 'note') {
          const row = findSource(project ? cachedNoteSources(at) : all, to.file)?.row
          if (row && project) notes.set(`${to.rid}:${row.file}`, { ...linkedNote(row), project })
          else if (row) addNote(row)
        } else {
          const task = scanTasks(at).tasks.find((x) => x.id === to.task)
          if (task) tasks.set(`${to.rid}:${task.id}`, { id: task.id, title: task.title, ...(project && { project }) })
        }
      } catch { /* 읽지 못한 다른 프로젝트의 링크는 뺀다 */ }
    }
    return { found, notes, tasks, missing, addConcept }
  }
  return { targetsOf, linksOf }
}

/** 「확인함」인 Markdown 노트마다 본문이 가리키는 노트와 개념노트 (머리말 concepts:는 뺀다). 기댄 글이 바뀌었는지는 leanChanges.ts가 본다 */
export function canonLinks(wb: Workbench, concepts: ConceptLookup | null, place: LinkPlace): { row: NoteRow; notes: NoteLinks['notes']; concepts: NoteLinks['bodyConcepts']; leans: LeanRecord }[] {
  const all = sourcesWithTopics(wb)
  const { linksOf } = linkReader(wb, all, concepts, place)
  return all.filter((s) => s.row.review === 'ok').map((s) => { const l = linksOf(s); return { row: s.row, notes: [...l.notes.values()], concepts: [...l.found.values()], leans: s.leans } })
}

/**
 * 노트의 링크 (노트 화면 오른쪽 사이드바, 10/5. 12/28부터 앱 주소 · 상대 경로 · 끼워 넣기도).
 * [[이름]]이 프로젝트 노트(제목 또는 폴더·id)와 같으면 그 노트, 아니면 개념노트(제목 > 다른 이름 > 파일 이름).
 * [이름](주소)는 core note-links.ts의 규칙으로 푼다. 없는 노트 · 작업을 가리키는 주소는 뺀다.
 */
export function noteLinks(wb: Workbench, file: string, concepts: ConceptLookup | null, place: LinkPlace, fresh = false): NoteLinks {
  const all = sourcesWithTopics(wb, undefined, fresh)
  const me = findSource(all, file)
  if (!me) throw new WorkbenchError(404, t(`노트가 아님: ${file}`, `Not a note: ${file}`))
  const { targetsOf, linksOf } = linkReader(wb, all, concepts, place)
  const { found, notes, tasks, missing, addConcept } = linksOf(me)
  const bodyConcepts = [...found.values()]
  const rest = me.concepts.filter((id) => !found.has(id))
  const rows = new Map((concepts?.rows(rest) ?? []).map((r) => [r.id, r]))
  for (const id of rest) addConcept(rows.get(id) ?? { id, title: id })

  const mine = new Set([linkKey(me.row.title), linkKey(me.row.id)].filter(Boolean))
  const points = (s: Source) => [...wikiTargets(s.body), ...wikiTargets(s.body, true)].some((n) => mine.has(linkKey(n)))
    || targetsOf(s).some((to) => to.kind === 'note' && to.rid === place.rid && sameNoteFile(to.file, me.row.file))
  const citedBy = all.filter((s) => s !== me && points(s)).map((s) => linkedNote(s.row)).sort((a, b) => b.mtime - a.mtime)
  return { concepts: [...found.values()], bodyConcepts, notes: [...notes.values()], tasks: [...tasks.values()], missing: [...missing], citedBy }
}

/**
 * 프로젝트가 쓰는 개념노트 (지식 첫 화면 점검, 10/6): 노트 본문 [[링크]] 가운데 프로젝트 노트가 아닌 이름과
 * 노트 머리말 concepts:, 프로젝트 전체가 기대는 research.yaml concepts:(원고 · 메인 노트용). 이름은 개념노트 색인으로 푼다.
 */
/** 노트 머리말 concepts:에 적은 개념노트 id마다 그 노트 (개념노트의 "쓰는 곳") */
export function noteConceptUses(wb: Workbench): { concept: string; file: string; title: string }[] {
  return cachedNoteSources(wb).flatMap((s) => s.concepts.map((concept) => ({ concept, file: s.row.file, title: s.row.title })))
}

export function projectConceptRefs(wb: Workbench): { names: string[]; ids: string[] } {
  const all = cachedNoteSources(wb)
  const noteKeys = new Set(all.flatMap((s) => [linkKey(s.row.title), linkKey(s.row.id)].filter(Boolean)))
  const names = uniq(all.flatMap((s) => wikiTargets(s.body)).filter((n) => !noteKeys.has(linkKey(n))))
  const ids = uniq([...wb.readResearch().concepts, ...all.flatMap((s) => s.concepts)])
  return { names, ids }
}

/** 이 이름을 [[링크]]한 프로젝트 노트 수 (없는 개념노트 화면의 「가리키는 곳」, 11/30). 이름이 프로젝트 노트 자신이면 세지 않는다 */
export function notesLinkingName(wb: Workbench, key: (s: string) => string, name: string): number {
  const want = key(name)
  if (!want) return 0
  const all = cachedNoteSources(wb)
  if (all.some((s) => key(s.row.title) === want || key(s.row.id) === want)) return 0
  return all.filter((s) => wikiTargets(s.body).some((n) => key(n) === want)).length
}
