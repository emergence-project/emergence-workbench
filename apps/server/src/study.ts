import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import type { ConceptRow } from '@rw/core/contract/concepts'
import { StudyDue as DueSchema, StudyKind as KindSchema, StudyState as StateSchema, type NewStudyBookBody, type SaveStudyBookBody, type StudyAbout, type StudyBook, type StudyBookRow, type StudyCheckBody, type StudyDue, type StudyKind, type StudyRead, type StudyRef, type StudyState, type StudyStateBody } from '@rw/core/contract/study'
import type { StudyBase, StudyDraft, StudyDraftRef, StudySaid } from '@rw/core/contract/studyCard'
import { isConceptId, localDate, STUDY_ABOUT, STUDY_MAIN_REF, STUDY_TEXT_MAX, studyNote } from '@rw/core'
import { EMPTY_NOTE } from './conceptNotes.js'
import { parseBib, type BibEntry } from './materials.js'
import { hashOf, writeAtomic } from './fsutil.js'
import { listTrashIn, restoreFiles, trashFiles, type TrashedNote } from './noteTrash.js'
import { followChapters, lastTry, problemsFile } from './studyProblems.js'
import { STUDY_ID as ID, studyDir as dir, studyIds } from './studyIds.js'
import { planTitle, spellingOf } from './studyTitle.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

/**
 * 공부: 주제 하나가 라이브러리 study/<id>.yaml 하나 (11/10 사용자 결정 "공부는 지식 라이브러리에", 안 A · 명세 181).
 * 장(회차)마다 상태(아직 · 읽는 중 · 끝), 학습 목표, 체크리스트 셋(읽을 것 · 개념노트 · 할 일)을 적는다(11/11 "회차별 계획").
 * 정리는 개념노트에 쌓이고, 이 파일은 계획과 진도만 가진다. 형식은 docs/repo-format.md §10.6.
 * 앱이 모르는 칸은 extra에 담아 두었다가 그대로 다시 적는다 (명세 181 C15).
 */

const BIB_KEY = /^[A-Za-z0-9][A-Za-z0-9_:.+-]{0,120}$/

/** 주제의 파일 (없을 수도 있다) */
export const studyFile = (lib: string, id: string) => {
  if (!ID.test(id)) throw new WorkbenchError(400, t('공부 id는 영문 소문자 · 숫자 · 하이픈입니다', 'Study IDs use lowercase letters, digits and hyphens'))
  return path.join(dir(lib), `${id}.yaml`)
}
const noTopic = () => new WorkbenchError(404, t('없는 주제입니다', 'No such topic'))
const needLib = (lib: string | undefined): string => {
  if (!lib) throw new WorkbenchError(409, t('지식 라이브러리가 없습니다', 'There is no knowledge library'))
  return lib
}

/** 앱이 모르는 칸. 없으면 이 칸도 없다 */
interface Extra { extra?: Record<string, unknown> }
interface RawRead extends Extra { key?: string; at?: string; text?: string; url?: string; done: boolean }
interface RawConcept extends Extra { id: string; done: boolean }
interface RawTodo extends Extra { text: string; done: boolean }
interface RawRef extends Extra { key?: string; text?: string; url?: string; use?: string }
interface RawChapter extends Extra { title: string; group?: string; state: StudyState; days: string[]; goals: string[]; read: RawRead[]; concepts: RawConcept[]; do: RawTodo[] }
interface RawBook extends Extra { title: string; kind: StudyKind; summary?: string; due?: StudyDue; from?: string; about: StudyAbout; aboutExtra?: Record<string, unknown>; source?: string; refs: RawRef[]; read: RawRead[]; do: RawTodo[]; chapters: RawChapter[]; archived?: true }

const kindOf = (v: unknown): StudyKind => KindSchema.safeParse(v).data ?? '책'
const stateOf = (v: unknown): StudyState => StateSchema.safeParse(v).data ?? '아직'

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined)

/** 아는 칸을 뺀 나머지 */
const rest = (o: Record<string, unknown>, known: readonly string[]): Record<string, unknown> | undefined => {
  const left = Object.entries(o).filter(([k]) => !known.includes(k))
  return left.length ? Object.fromEntries(left) : undefined
}
const withRest = (o: Record<string, unknown>, known: readonly string[]): Extra => { const extra = rest(o, known); return extra ? { extra } : {} }

/** 읽을 것: {key, at} 또는 {text, url}. 글자 하나면 bib 키 모양일 때 키, 아니면 글로 본다 */
function readOf(v: unknown): RawRead | null {
  if (typeof v === 'string') return BIB_KEY.test(v.trim()) ? { key: v.trim(), done: false } : v.trim() ? { text: v.trim(), done: false } : null
  const r = rec(v)
  const key = str(r.key); const text = str(r.text)
  if (!(key && BIB_KEY.test(key)) && !text) return null
  return { ...(key && BIB_KEY.test(key) && { key }), ...(str(r.at) && { at: str(r.at) }), ...(text && { text }), ...(str(r.url) && { url: str(r.url) }), done: r.done === true, ...withRest(r, ['key', 'at', 'text', 'url', 'done']) }
}
function conceptOf(v: unknown): RawConcept | null {
  const r = typeof v === 'string' ? { id: v } : rec(v)
  return typeof r.id === 'string' && isConceptId(r.id) ? { id: r.id, done: 'done' in r && r.done === true, ...withRest(r, ['id', 'done']) } : null
}
function todoOf(v: unknown): RawTodo | null {
  const r = typeof v === 'string' ? { text: v } : rec(v)
  const text = str(r.text)
  return text ? { text, done: 'done' in r && r.done === true, ...withRest(r, ['text', 'done']) } : null
}
/** 참고 자료: {key, use} 또는 {text, url, use}. 글자 하나면 읽을 것과 같은 법으로 본다 */
function refOf(v: unknown): RawRef | null {
  if (typeof v === 'string') return BIB_KEY.test(v.trim()) ? { key: v.trim() } : v.trim() ? { text: v.trim() } : null
  const r = rec(v)
  const key = str(r.key); const text = str(r.text); const url = str(r.url); const use = str(r.use)
  if (!(key && BIB_KEY.test(key)) && !text && !url) return null
  return { ...(key && BIB_KEY.test(key) && { key }), ...(text && { text }), ...(url && { url }), ...(use && { use }), ...withRest(r, ['key', 'text', 'url', 'use']) }
}
/** 끝낼 날: {date, name} 또는 날짜 하나 */
function dueOf(v: unknown): StudyDue | undefined {
  const r = typeof v === 'string' ? { date: v } : rec(v)
  const name = 'name' in r ? str(r.name) : undefined
  return DueSchema.safeParse({ date: r.date, ...(name && { name }) }).data
}
const linesOf = (v: unknown): string[] => (Array.isArray(v) ? some(v.map((x) => str(x) ?? null)) : some([str(v) ?? null]))
const aboutOf = (v: unknown): StudyAbout => {
  const r = rec(v)
  return Object.fromEntries(STUDY_ABOUT.flatMap((k) => { const l = linesOf(r[k]); return l.length ? [[k, l]] : [] }))
}
/** 공부한 날: 날짜 꼴만, 겹치지 않게 오래된 것부터 (YAML은 따옴표 없는 날짜도 글자로 준다) */
const daysOf = (v: unknown): string[] => [...new Set(arr(v).map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort()
/** 장마다 남기는 공부한 날의 수 */
const KEEP_DAYS = 60
const studiedToday = (c: RawChapter): void => { c.days = daysOf([...c.days, localDate()]).slice(-KEEP_DAYS) }
const some = <T>(xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null)

/** 사람이 고친 파일도 읽는다: 모르는 값은 기본값으로, 장이 글자 하나면 제목으로 본다 */
export function parseStudy(text: string, id: string): RawBook {
  let data: unknown
  try { data = YAML.parse(text) } catch { data = null }
  const o = rec(data)
  const chapters = arr(o.chapters).map((c): RawChapter => {
    if (typeof c === 'string') return { title: c, state: '아직', days: [], goals: [], read: [], concepts: [], do: [] }
    const r = rec(c)
    return { title: String(r.title ?? ''), ...(str(r.group) && { group: str(r.group) }), state: stateOf(r.state), days: daysOf(r.days), goals: some(arr(r.goals).map((g) => str(g) ?? null)),
      read: some(arr(r.read).map(readOf)), concepts: some(arr(r.concepts).map(conceptOf)), do: some(arr(r.do).map(todoOf)), ...withRest(r, ['title', 'group', 'state', 'days', 'goals', 'read', 'concepts', 'do']) }
  })
  const due = dueOf(o.due); const aboutExtra = rest(rec(o.about), STUDY_ABOUT)
  return { title: typeof o.title === 'string' && o.title.trim() ? o.title : id, kind: kindOf(o.kind), ...(str(o.summary) && { summary: str(o.summary) }),
    ...(due && { due }), ...(str(o.from) && { from: str(o.from) }), about: aboutOf(o.about), ...(aboutExtra && { aboutExtra }),
    ...(typeof o.source === 'string' && o.source && { source: o.source }), refs: some(arr(o.refs).map(refOf)), read: some(arr(o.read).map(readOf)), do: some(arr(o.do).map(todoOf)), chapters, ...(o.archived === true && { archived: true as const }),
    ...withRest(o, ['title', 'kind', 'summary', ...(due ? ['due'] : []), 'from', 'about', 'source', 'refs', 'read', 'do', 'chapters', 'archived']) }
}

/** 화면에 보일 짧은 문헌 이름: 첫 저자 성(둘이면 둘, 셋 넘으면 외) + 연도 */
export function bibLabel(e: Pick<BibEntry, 'author' | 'editor' | 'year' | 'title'>): string {
  const names = (e.author ?? e.editor ?? '').split(/\s+and\s+/).map((a) => (a.includes(',') ? a.split(',')[0]! : a.trim().split(/\s+/).pop() ?? '').replace(/[{}\\'"`^~]/g, '').trim()).filter(Boolean)
  const others = names.at(-1)?.toLowerCase() === 'others'
  const ns = others ? names.slice(0, -1) : names
  const who = ns.length === 0 ? (e.title ?? '') : ns.length > 2 || others ? `${ns[0]} ${t('외', 'et al.')}` : ns.join('–')
  return [who, e.year].filter(Boolean).join(' ')
}

/** 이 공부의 사본: 원래 개념노트의 id → 사본의 id (명세 175) */
const copiesIn = (notes: ConceptRow[]) => new Map(notes.flatMap((r) => (r.studyOf ? [[r.studyOf, r.id]] : [])))
const reviewed = (lib: string, id: string) => { const last = lastTry(lib, id); return last ? { reviewed: last } : {} }
export function listStudy(lib: string | undefined, rows?: (ids: string[]) => ConceptRow[], notesOf: (id: string) => ConceptRow[] = () => []): { enabled: boolean; books: StudyBookRow[] } {
  if (!lib) return { enabled: false, books: [] }
  const d = dir(lib)
  const files = fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.yaml') && ID.test(f.slice(0, -5))) : []
  const raw = files.map((f) => { const id = f.slice(0, -5); return { id, b: parseStudy(fs.readFileSync(path.join(d, f), 'utf8'), id) } })
  // 색인을 주지 않으면(책 id만 볼 때) 없는 노트를 세지 않는다
  const have = rows && new Map(rows([...new Set(raw.flatMap(({ b }) => b.chapters.flatMap((c) => c.concepts.map((x) => x.id))))]).map((r) => [r.id, r]))
  // 다듬는 중: 공부 노트와, 사본에서 고치는 중인 개념노트
  const polishing = (id: string, b: RawBook) => { const copied = copiesIn(notesOf(id)); return new Set(b.chapters.flatMap((c) => c.concepts.map((x) => x.id)).filter((x) => have?.get(x)?.studyNote || copied.has(x))).size }
  const books = raw.map(({ id, b }): StudyBookRow => ({ id, title: b.title, kind: b.kind, ...(b.summary && { summary: b.summary }), ...(b.due && { due: b.due }),
    chapters: b.chapters.length, done: b.chapters.filter((c) => c.state === '끝').length,
    parts: b.chapters.map((c) => ({ title: c.title, state: c.state, days: c.days, ...(c.goals[0] && { goal: c.goals[0] }), notes: c.concepts.length,
      todo: c.do.filter((x) => !x.done).map((x) => x.text), missing: have ? c.concepts.filter((x) => !have.has(x.id)).map((x) => ({ id: x.id, title: planTitle(x.id, spellingOf(b.chapters)) })) : [] })), todo: b.do.filter((x) => !x.done).map((x) => x.text), ...(polishing(id, b) && { polishing: polishing(id, b) }), ...(b.archived && { archived: b.archived }), ...reviewed(lib, id) }))
  return { enabled: true, books: books.sort((a, b) => a.title.localeCompare(b.title)) }
}

/** 주제마다 장의 과목과 적힌 노트 (명세 175). 색인 없이 파일만 읽는다 */
export interface StudyPlan { id: string; title: string; archived: boolean; chapters: { group?: string; concepts: string[] }[] }
export function studyPlans(lib: string): StudyPlan[] {
  return [...studyIds(lib)].map((id): StudyPlan => {
    const b = parseStudy(fs.readFileSync(studyFile(lib, id), 'utf8'), id)
    return { id, title: b.title, archived: !!b.archived, chapters: b.chapters.map((c) => ({ ...(c.group && { group: c.group }), concepts: c.concepts.map((x) => x.id) })) }
  }).sort((a, b) => a.title.localeCompare(b.title))
}
/** 장에 적힌 노트의 id를 바꾼다: 새 노트의 id가 적어 둔 것과 다르거나, 같은 이름의 노트가 이미 있을 때. 체크와 모르는 칸은 남는다 */
export function renameStudyConcept(lib: string | undefined, id: string, from: string, to: string): void {
  const { file, b } = openStudy(lib, id)
  for (const c of b.chapters) c.concepts = c.concepts.some((x) => x.id === to) ? c.concepts.filter((x) => x.id !== from) : c.concepts.map((x) => (x.id === from ? { ...x, id: to } : x))
  writeAtomic(file, dump(b))
}
/** 장(0부터)의 노트 목록 끝에 적는다 (명세 175 PR 4) */
export function addStudyConcept(lib: string | undefined, id: string, chapter: number, concept: string): void {
  const { file, b } = openStudy(lib, id)
  b.chapters[chapter]!.concepts.push({ id: concept, done: false })
  writeAtomic(file, dump(b))
}
/** 이 노트를 적은 장마다 체크를 켠다 (공부 노트를 개념노트로 옮겼을 때). 새로 켠 장에는 공부한 날도 적는다 */
export function tickStudyConcept(lib: string | undefined, id: string, concept: string): void {
  const { file, b } = openStudy(lib, id)
  for (const c of b.chapters) for (const x of c.concepts) if (x.id === concept && !x.done) { x.done = true; studiedToday(c) }
  writeAtomic(file, dump(b))
}
/** hasNote = 「읽을 것」에 더한 프로젝트의 노트가 있는지. 읽지 못한 프로젝트의 것은 없는 것으로 본다 */
export function readStudy(lib: string | undefined, id: string, rows: (ids: string[]) => ConceptRow[], polishing: (id: string) => ConceptRow[] = () => [], hasNote: (rid: string, file: string) => boolean = () => true): StudyBook {
  const file = studyFile(needLib(lib), id)
  if (!fs.existsSync(file)) throw noTopic()
  const text = fs.readFileSync(file, 'utf8')
  const b = parseStudy(text, id)
  const all = [...new Set(b.chapters.flatMap((c) => c.concepts.map((x) => x.id)))]
  const linked = [...b.read, ...b.chapters.flatMap((c) => c.read)].flatMap((r) => { const at = studyNote(r.url); return at?.kind === 'concept' ? [at.id] : [] })
  const found = new Map(rows([...new Set([...all, ...linked])]).map((r) => [r.id, r]))
  const gone = (url: string | undefined) => { const at = studyNote(url); return !!at && (at.kind === 'concept' ? !found.has(at.id) : !hasNote(at.rid, at.file)) }
  // 장의 목록에서 뺀 공부 노트: 지식에도 없으므로 여기서 보이지 않으면 찾을 길이 없다
  const mine = polishing(id), copies = copiesIn(mine)
  // 사본은 원래 개념노트의 카드에 보인다. 카드에 보이지 않는 사본은 모두 여기에: 목록에서 뺐거나, 원래 노트가 없거나(카드는 「아직 없음」), 사본이 또 있을 때
  const onCard = new Set(all.flatMap((x) => (found.has(x) ? copies.get(x) ?? [] : [])))
  const loose = mine.filter((r) => !all.includes(r.id) && !onCard.has(r.id)).map((r) => ({ id: r.id, title: r.title }))
  const bibFile = path.join(needLib(lib), 'references.bib')
  // 옛 파일의 출처는 맨 앞의 주교재로 보인다. 사람이 참고 자료를 고칠 때 refs로 옮겨 적는다
  const refs = b.source && !b.refs.some((r) => r.key === b.source) ? [{ key: b.source, use: STUDY_MAIN_REF }, ...b.refs] : b.refs
  const bib = [...refs, ...b.read, ...b.chapters.flatMap((c) => c.read)].some((r) => r.key) && fs.existsSync(bibFile) ? new Map(parseBib(fs.readFileSync(bibFile, 'utf8')).map((e) => [e.key, e])) : new Map<string, BibEntry>()
  const named = (r: { key?: string; text?: string; url?: string }) => {
    const e = r.key ? bib.get(r.key) : undefined
    return { label: e ? bibLabel(e) : r.key ?? r.text ?? r.url ?? '', ...(e?.title && { title: e.title }), missing: !!r.key && !e }
  }
  const readRow = ({ extra: _, ...r }: RawRead): StudyRead => { const n = named(r); return { ...r, ...n, missing: n.missing || gone(r.url) } }
  const refRow = ({ extra: _, ...r }: RawRef): StudyRef => ({ ...r, ...named(r) })
  const todoRow = ({ text: words, done }: RawTodo) => ({ text: words, done })
  const spelling = spellingOf(b.chapters)
  return {
    id, title: b.title, kind: b.kind, ...(b.summary && { summary: b.summary }), ...(b.due && { due: b.due }), ...(b.from && { from: b.from }), about: b.about,
    refs: refs.map(refRow), read: b.read.map(readRow), do: b.do.map(todoRow), ...(b.archived && { archived: b.archived }), hash: hashOf(text),
    chapters: b.chapters.map(({ extra: _, ...c }) => ({ ...c, read: c.read.map(readRow), do: c.do.map(todoRow), concepts: c.concepts.map(({ id: cid, done }) => {
      const r = found.get(cid), copy = copies.get(cid)
      return { id: cid, title: r?.title ?? planTitle(cid, spelling), checked: r?.checked ?? 'none', missing: !r, done, ...(r?.unfinished.includes(EMPTY_NOTE) && { empty: true as const }), ...(r?.studyNote && { studying: true as const }), ...(r && copy && { copy }) }
    }) })),
    ...(loose.length && { loose }),
  }
}

type ReadIn = { key?: string; at?: string; text?: string; url?: string; done?: boolean }
type TodoIn = string | { text: string; done?: boolean }
type ChapterIn = { title: string; group?: string; state: StudyState; goals?: string[]; read?: ReadIn[]; concepts: (string | { id: string; done?: boolean })[]; do?: TodoIn[]; was?: number }

const badKey = (key: string) => new WorkbenchError(400, t(`bib 키가 아닙니다: ${key}`, `Not a bib key: ${key}`))
const noEmpty = (xs: string[]) => xs.map((x) => x.trim().slice(0, STUDY_TEXT_MAX)).filter(Boolean)
const cleanAbout = (a: StudyAbout): StudyAbout => Object.fromEntries(STUDY_ABOUT.flatMap((k) => { const l = noEmpty(a[k] ?? []); return l.length ? [[k, l]] : [] }))
function cleanReads(xs: ReadIn[]): RawRead[] {
  return some(xs.map((r) => { if (r.key !== undefined && !BIB_KEY.test(r.key.trim())) throw badKey(r.key); return readOf(r) }))
}
const cleanTodos = (xs: TodoIn[]): RawTodo[] => some(xs.map(todoOf)).map((d) => ({ ...d, text: d.text.slice(0, STUDY_TEXT_MAX) }))
function cleanTitle(v: string): string {
  const title = v.trim()
  if (!title || title.length > 200) throw new WorkbenchError(400, t('제목을 200자 이내로 적어 주세요', 'Write a title of up to 200 characters'))
  return title
}
/** 보낸 장마다 고칠 장(was)도 함께 돌려준다 */
function cleanChapters(xs: ChapterIn[]): { c: RawChapter; was?: number }[] {
  if (xs.length > 500) throw new WorkbenchError(400, t('장은 500개까지입니다', 'Up to 500 chapters'))
  return xs.map(({ was, ...c }) => {
    const concepts = c.concepts.map((x) => (typeof x === 'string' ? { id: x, done: false } : { id: x.id, done: x.done === true }))
    const bad = concepts.find((x) => !isConceptId(x.id))
    if (bad) throw new WorkbenchError(400, t(`개념노트 id가 아닙니다: ${bad.id}`, `Not a concept note ID: ${bad.id}`))
    const seen = new Set<string>()
    const group = c.group?.trim().slice(0, 80)
    return { c: { title: c.title.trim().slice(0, 300), ...(group && { group }), state: c.state, days: [],
      goals: (c.goals ?? []).map((g) => g.trim().slice(0, STUDY_TEXT_MAX)).filter(Boolean),
      read: cleanReads(c.read ?? []),
      concepts: concepts.filter((x) => !seen.has(x.id) && !!seen.add(x.id)),
      do: cleanTodos(c.do ?? []) }, ...(was !== undefined && { was }) }
  }).filter(({ c }) => c.title || c.concepts.length || c.read.length || c.do.length || c.goals.length)
}

/** 기본값(아직 · 빈 목록 · done: false)은 적지 않는다. 체크하지 않은 개념노트 · 할 일은 글자 하나로. 앱이 모르는 칸은 뒤에 그대로 */
const dumpRead = (r: RawRead) => ({ ...(r.key && { key: r.key }), ...(r.at && { at: r.at }), ...(r.text && { text: r.text }), ...(r.url && { url: r.url }), ...(r.done && { done: true }), ...r.extra })
const dumpTodo = (d: RawTodo) => (d.done || d.extra ? { text: d.text, ...(d.done && { done: true }), ...d.extra } : d.text)
const dump = (b: RawBook) => YAML.stringify({ title: b.title, kind: b.kind, ...(b.summary && { summary: b.summary }), ...(b.due && { due: b.due }), ...(b.archived && { archived: true }), ...(b.from && { from: b.from }),
  ...((Object.keys(b.about).length || b.aboutExtra) && { about: { ...b.about, ...b.aboutExtra } }), ...(b.source && { source: b.source }),
  ...(b.refs.length && { refs: b.refs.map((r) => ({ ...(r.key && { key: r.key }), ...(r.text && { text: r.text }), ...(r.url && { url: r.url }), ...(r.use && { use: r.use }), ...r.extra })) }),
  ...(b.read.length && { read: b.read.map(dumpRead) }), ...(b.do.length && { do: b.do.map(dumpTodo) }),
  chapters: b.chapters.map((c) => ({ title: c.title, ...(c.group && { group: c.group }), ...(c.state !== '아직' && { state: c.state }), ...(c.days.length && { days: c.days }),
    ...(c.goals.length && { goals: c.goals }),
    ...(c.read.length && { read: c.read.map(dumpRead) }),
    ...(c.concepts.length && { concepts: c.concepts.map((x) => (x.done || x.extra ? { id: x.id, ...(x.done && { done: true }), ...x.extra } : x.id)) }),
    ...(c.do.length && { do: c.do.map(dumpTodo) }), ...c.extra })), ...b.extra }, { lineWidth: 0 })

/** 제목에서 id를 만든다 (영문이 없으면 topic · topic-2 …) */
export function studySlug(title: string, taken: Set<string>): string {
  const base = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'topic'
  let id = base; let n = 1
  while (taken.has(id)) id = `${base}-${++n}`
  return id
}

/** more = 에이전트의 초안에만 있는 칸 (명세 181 PR 2) */
export function createStudy(lib: string | undefined, input: NewStudyBookBody, more: { about?: StudyAbout; refs?: StudyDraftRef[]; from?: string; goals?: string[][] } = {}): { id: string } {
  const root = needLib(lib)
  const summary = input.summary?.trim().slice(0, 300)
  const book: RawBook = { title: cleanTitle(input.title), kind: input.kind ?? '책', ...(summary && { summary }), ...(input.due && { due: dueOf(input.due) }), ...(more.from && { from: more.from }), about: cleanAbout(more.about ?? {}), refs: some((more.refs ?? []).map(refOf)), read: [], do: [],
    chapters: cleanChapters(input.chapters.map((c, i) => ({ ...(typeof c === 'string' ? { title: c } : c), state: '아직', concepts: [], goals: more.goals?.[i] ?? [] }))).map((x) => x.c).filter((c) => c.title) }
  // 'list'는 목록 화면의 주소라 주제의 id로 쓰지 않는다
  const taken = new Set(['list', ...listStudy(root).books.map((b) => b.id)])
  let id = studySlug(book.title, taken)
  // 주제 파일만 지우고 남은 문제 파일이나 작업물 폴더를 새 주제가 이어받지 않게
  while (fs.existsSync(problemsFile(root, id)) || fs.existsSync(path.join(dir(root), id))) id = studySlug(book.title, taken.add(id))
  fs.mkdirSync(dir(root), { recursive: true })
  writeAtomic(studyFile(root, id), dump(book))
  return { id }
}

const ticks = (c: RawChapter) => [...c.read, ...c.concepts, ...c.do].filter((x) => x.done).length
/** 목록을 고쳐도 같은 항목의 모르는 칸은 남긴다. 같은 항목은 이름(키 · id · 글)으로 안다 */
function keepExtra<T extends Extra>(before: T[], after: T[], name: (x: T) => string | undefined): T[] {
  const left = before.filter((x) => x.extra)
  return after.map((x) => {
    const i = left.findIndex((o) => name(o) === name(x))
    return i < 0 ? x : { ...x, extra: left.splice(i, 1)[0]!.extra }
  })
}
const itemName = (x: { key?: string; text?: string; url?: string }) => x.key ?? x.text ?? x.url

/**
 * 고치기 창은 공부한 날과 모르는 칸을 보내지 않는다. 앞 파일의 같은 장(was, 없으면 제목이 같은 것, 제목만 고쳤으면 같은 차례의 것)에서 이어받고,
 * 상태를 읽는 중 · 끝으로 바꾸었거나 체크가 늘었으면 오늘을 더한다
 */
function carryOver(before: RawChapter[], after: { c: RawChapter; was?: number }[]): RawChapter[] {
  const left = [...before]
  const take = (c?: RawChapter) => { const i = c ? left.indexOf(c) : -1; return i < 0 ? undefined : left.splice(i, 1)[0] }
  const known = after.map(({ was }) => (was === undefined ? undefined : take(before[was])))
  const told = after.some((x) => x.was !== undefined)
  const same = after.map(({ c }, i) => known[i] ?? (told ? undefined : take(left.find((x) => x.title === c.title))))
  return after.map(({ c }, i) => {
    const old = same[i] ?? (told ? undefined : take(before[i]))
    if (!old) return c
    const next: RawChapter = { ...c, days: old.days, read: keepExtra(old.read, c.read, itemName), concepts: keepExtra(old.concepts, c.concepts, (x) => x.id), do: keepExtra(old.do, c.do, itemName), ...(old.extra && { extra: old.extra }) }
    if ((c.state !== old.state && c.state !== '아직') || ticks(c) > ticks(old)) studiedToday(next)
    return next
  })
}

/** 고치려고 연다: 없는 주제와 형식이 깨진 파일은 거절한다 */
export const openStudy = (lib: string | undefined, id: string) => {
  const root = needLib(lib), file = studyFile(root, id)
  if (!fs.existsSync(file)) throw noTopic()
  const text = fs.readFileSync(file, 'utf8')
  // 읽지 못한 파일을 빈 주제로 덮어쓰지 않는다
  if (YAML.parseDocument(text).errors.length) throw new WorkbenchError(409, t('파일의 형식이 잘못되어 고칠 수 없습니다', 'The file has a format error and cannot be edited'))
  return { root, file, text, b: parseStudy(text, id) }
}

/** 읽지 못한 날짜는 모르는 칸(extra)으로 남아 있다. 새 날짜를 적으면 그것을 버려야 새 값이 보인다 */
function setDue(b: RawBook, due: StudyDue | undefined): void {
  b.due = due
  if (b.extra && 'due' in b.extra) b.extra = rest(b.extra, ['due'])
}

/** 보낸 칸만 고친다 (명세 181 C3). 나머지 칸과 앱이 모르는 칸은 그대로다 */
export function saveStudy(lib: string | undefined, id: string, input: SaveStudyBookBody): void {
  const { file, text, b } = openStudy(lib, id)
  const now = hashOf(text)
  if (now !== input.baseHash) throw new ConflictError(t('그새 파일이 바뀌었습니다. 다시 읽고 고쳐 주세요', 'The file changed meanwhile. Read it again and edit'), now)
  if (input.title !== undefined) b.title = cleanTitle(input.title)
  if (input.kind) b.kind = input.kind
  if (input.summary !== undefined) b.summary = input.summary.trim().slice(0, 300) || undefined
  if (input.due !== undefined) setDue(b, input.due ? dueOf(input.due) : undefined)
  if (input.about) b.about = cleanAbout(input.about)
  if (input.refs) {
    for (const r of input.refs) if (r.key !== undefined && !BIB_KEY.test(r.key.trim())) throw badKey(r.key)
    b.refs = keepExtra(b.refs, some(input.refs.map(refOf)), itemName)
    b.source = undefined
  }
  if (input.read) b.read = keepExtra(b.read, cleanReads(input.read), itemName)
  if (input.do) b.do = keepExtra(b.do, cleanTodos(input.do), itemName)
  const before = b.chapters, sent = input.chapters && cleanChapters(input.chapters)
  if (sent) b.chapters = carryOver(before, sent)
  writeAtomic(file, dump(b))
  if (sent) followChapters(needLib(lib), id, before, b.chapters, sent.map((x) => x.was))
}

/** 체크 하나: 파일을 새로 읽어 그 칸만 바꾼다(다른 칸은 그대로라 baseHash 없이). 그새 그 줄이 바뀌었으면 409 */
export function checkStudy(lib: string | undefined, id: string, input: StudyCheckBody): void {
  const { file, text, b } = openStudy(lib, id)
  const ch = input.chapter === null ? undefined : b.chapters[input.chapter]
  const list = input.chapter === null ? (input.list === 'concepts' ? undefined : b[input.list]) : ch?.[input.list]
  const it = list?.[input.index]
  const name = !it ? undefined : 'id' in it ? it.id : 'key' in it && it.key ? it.key : it.text
  if (!it || name !== input.item) throw new ConflictError(t('그새 파일이 바뀌었습니다. 다시 읽고 체크해 주세요', 'The file changed meanwhile. Read it again and check'), hashOf(text))
  it.done = input.done
  if (input.done && ch) studiedToday(ch)
  writeAtomic(file, dump(b))
}

/** 장 하나의 상태. 체크처럼 파일을 새로 읽어 그 칸만 바꾼다 */
export function setStudyState(lib: string | undefined, id: string, input: StudyStateBody): void {
  const { file, text, b } = openStudy(lib, id)
  const ch = b.chapters[input.chapter]
  if (!ch || ch.title !== input.title) throw new ConflictError(t('그새 목차가 바뀌었습니다. 다시 읽고 바꿔 주세요', 'The outline changed meanwhile. Read it again and change'), hashOf(text))
  if (ch.state === input.state) return
  ch.state = input.state
  if (input.state !== '아직') studiedToday(ch)
  writeAtomic(file, dump(b))
}

/** 작업물을 둘 장 (0부터). title은 화면에 보이던 장의 제목으로, 그새 장이 바뀌었으면 409 */
export interface StudySpot { chapter: number; title?: string }
function spotOf(lib: string | undefined, id: string, at: StudySpot) {
  const opened = openStudy(lib, id), ch = opened.b.chapters[at.chapter]
  if (!ch || (at.title !== undefined && ch.title !== at.title)) throw new ConflictError(t('그새 목차가 바뀌었습니다. 다시 읽고 골라 주세요', 'The outline changed meanwhile. Read it again and pick'), hashOf(opened.text))
  return { ...opened, ch }
}
/** 파일을 쓰기 전에: 그 장이 있는지 */
export const checkSpot = (lib: string | undefined, id: string, at: StudySpot): void => { spotOf(lib, id, at) }
/** 장에 작업물의 이름과 주소를 더한다 (2027-01-01). 이미 있으면 그대로다. 만든 것이라 체크한 것으로 적는다: 읽을 것에 남은 수로 세지 않는다 */
export function linkOutput(lib: string | undefined, id: string, at: StudySpot, o: { text: string; url: string }): void {
  const { file, b, ch } = spotOf(lib, id, at)
  if (ch.read.some((r) => r.url === o.url)) return
  ch.read.push({ ...o, done: true })
  studiedToday(ch)
  writeAtomic(file, dump(b))
}

/** 보관하거나 꺼낸다 (12/31). 상태처럼 파일을 새로 읽어 그 칸만 바꾼다 */
export function archiveStudy(lib: string | undefined, id: string, archived: boolean): void {
  const { file, b } = openStudy(lib, id)
  if (!!b.archived === archived) return
  if (archived) b.archived = true
  else delete b.archived
  writeAtomic(file, dump(b))
}

/** 삭제: 노트와 같은 휴지통(<라이브러리>/workbench/.trash)에 15일 둔다 (12/31). 형식이 깨진 파일도 지울 수 있다. 개념노트는 건드리지 않는다 */
export function trashStudy(lib: string | undefined, records: string, id: string): TrashedNote {
  const file = studyFile(needLib(lib), id)
  if (!fs.existsSync(file)) throw noTopic()
  return trashFiles(needLib(lib), records, [`study/${id}.yaml`, `study/${id}.problems.yaml`], parseStudy(fs.readFileSync(file, 'utf8'), id).title)
}
const isTopic = (x: TrashedNote) => /^study\/[^/]+\.yaml$/.test(x.from)
/** 휴지통에는 개념노트도 있다: 공부 주제만 고른다 */
export const listStudyTrash = (records: string): TrashedNote[] => listTrashIn(path.join(records, '.trash')).filter(isTopic)
/** 되살린 주제의 id. 그새 같은 id의 주제가 생겼으면 뒤에 -2 … */
export function restoreStudy(lib: string | undefined, records: string, trash: string): { id: string } {
  const root = needLib(lib)
  if (!listStudyTrash(records).some((x) => x.id === trash)) throw new WorkbenchError(404, t('지운 주제 목록에 없습니다', 'Not in the list of deleted topics'))
  return { id: path.basename(restoreFiles(root, records, trash).path, '.yaml') }
}

/** 에이전트의 안이 기준으로 삼는 지금 목차 (명세 181 PR 2) */
export function studyBase(lib: string | undefined, id: string): { title: string; base: StudyBase[]; said: StudySaid } {
  const { b } = openStudy(lib, id)
  return { title: b.title, said: { title: b.title, ...(b.summary && { summary: b.summary }), ...(b.due && { due: b.due }), about: b.about }, base: b.chapters.map(({ title, group }) => ({ title, ...(group && { group }) })) }
}

/**
 * 「적용」: 에이전트의 안을 있는 주제에 넣는다. 있던 장은 파일의 장을 그대로 옮기고 제목 · 과목 · 목표만 바꾼다: 상태 · 공부한 날 · 노트 · 체크 · 모르는 칸이 남는다 (C10).
 * 안을 낸 뒤 목차가 바뀌었으면 번호가 다른 장을 가리킬 수 있어 409
 */
export function applyStudy(lib: string | undefined, id: string, d: StudyDraft, base: readonly StudyBase[], said?: StudySaid): void {
  const { file, text, b } = openStudy(lib, id)
  // 안을 낸 뒤 사용자가 고친 칸은 덮지 않는다
  const moved = said && ((d.title !== undefined && b.title !== said.title) || (d.summary !== undefined && (b.summary ?? '') !== (said.summary ?? '')) || (d.due !== undefined && JSON.stringify(b.due) !== JSON.stringify(said.due))
    || STUDY_ABOUT.some((k) => d.about?.[k] !== undefined && JSON.stringify(b.about[k] ?? []) !== JSON.stringify(said.about?.[k] ?? [])))
  if (moved) throw new ConflictError(t('그새 주제의 이름이나 설명이 바뀌어 적용하지 않았습니다. 대화에서 다시 제안해 달라고 해 주세요', 'The name or description changed meanwhile, so nothing was applied. Ask for a new proposal in the conversation'), hashOf(text))
  if (d.chapters) {
    const same = base.length === b.chapters.length && base.every((x, i) => x.title === b.chapters[i]!.title && x.group === b.chapters[i]!.group)
    if (!same) throw new ConflictError(t('그새 목차가 바뀌어 적용하지 않았습니다. 대화에서 다시 제안해 달라고 해 주세요', 'The outline changed meanwhile, so nothing was applied. Ask for a new proposal in the conversation'), hashOf(text))
    const before = b.chapters
    b.chapters = d.chapters.map(({ was, title, group, goals }): RawChapter => {
      const old = was === undefined ? undefined : before[was - 1]
      const c: RawChapter = old ? { ...old } : { title: '', state: '아직', days: [], goals: [], read: [], concepts: [], do: [] }
      if (title) c.title = title
      if (group !== undefined) { if (group) c.group = group; else delete c.group }
      if (goals) c.goals = goals
      return c
    })
  }
  if (d.title) b.title = cleanTitle(d.title)
  if (d.summary !== undefined) b.summary = d.summary || undefined
  if (d.due) setDue(b, d.due)
  if (d.about) b.about = cleanAbout({ ...b.about, ...d.about })
  const have = new Set([b.source, ...b.refs.map(itemName)])
  b.refs.push(...some((d.refs ?? []).map(refOf)).filter((r) => !have.has(itemName(r))))
  writeAtomic(file, dump(b))
  if (d.chapters) followChapters(needLib(lib), id, base, b.chapters, d.chapters.map((c) => (c.was === undefined ? undefined : c.was - 1)))
}
