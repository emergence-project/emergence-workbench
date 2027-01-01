/**
 * 공부 주제의 문제와 복습 (명세 181 PR 4): 라이브러리 study/<id>.problems.yaml 하나. 형식은 docs/repo-format.md §10.6.
 * 답을 자주 적으므로 주제 파일과 나눈다. 읽은 값을 그대로 고쳐 다시 적으므로, 앱이 모르는 칸과 읽지 못한 줄이 남는다 (C15).
 * 복습할 노트는 파일에 옮겨 적지 않고 끝낸 장의 노트에서 찾는다. 파일에는 떠올려 본 결과만 적는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { addDays, daysIfRight, inOrder, localDate, nextReview, numbersOf, STUDY_BLANK, type StudyTry } from '@rw/core'
import { SCREEN_CHOICES_MAX } from '@rw/core/contract/screenCard'
import type { StudyBook } from '@rw/core/contract/study'
import { StudyProblemKind } from '@rw/core/contract/studyProblems'
import type { AddStudyProblemsBody, SaveStudyProblemBody, StudyDueItem, StudyProblem, StudyProblemIn, StudyProblems, StudySet, StudyTryBody } from '@rw/core/contract/studyProblems'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type Raw = Record<string, unknown>
/** 문제가 딸린 장을 찾는 데 쓰는 칸 */
export interface ChapterName { title: string; group?: string }

const isRaw = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : [])
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((x) => str(x) ?? []) : [])
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const triesOf = (r: Raw | undefined): StudyTry[] => rows(r?.tries).flatMap((x) => (isDay(x.on) && typeof x.right === 'boolean' ? [{ on: x.on, right: x.right }] : [])).sort((a, b) => a.on.localeCompare(b.on))
const byOf = (v: unknown): StudySet['by'] => (v === '에이전트' ? '에이전트' : '사용자')

export const problemsFile = (lib: string, id: string) => path.join(lib, 'study', `${id}.problems.yaml`)

/** 파일의 값. 읽지 못하는 파일은 broken */
function load(lib: string, id: string): { data: Raw; broken: boolean } {
  const file = problemsFile(lib, id)
  if (!fs.existsSync(file)) return { data: {}, broken: false }
  const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'))
  if (doc.errors.length) return { data: {}, broken: true }
  const v: unknown = doc.toJS()
  return { data: isRaw(v) ? v : {}, broken: v !== null && !isRaw(v) }
}
function edit<T>(lib: string, id: string, f: (d: { sets: unknown[]; problems: unknown[]; notes: unknown[] }) => T): T {
  const { data, broken } = load(lib, id)
  const list = (k: string) => (data[k] === undefined || data[k] === null ? [] : data[k])
  const sets = list('sets'), problems = list('problems'), notes = list('notes')
  if (broken || !Array.isArray(sets) || !Array.isArray(problems) || !Array.isArray(notes)) throw new WorkbenchError(409, t('문제 파일의 형식이 잘못되어 고칠 수 없습니다', 'The problem file has a format error and cannot be edited'))
  const out = f({ sets, problems, notes })
  const { sets: _s, problems: _p, notes: _n, ...rest } = data
  fs.mkdirSync(path.join(lib, 'study'), { recursive: true })
  writeAtomic(problemsFile(lib, id), YAML.stringify({ ...(sets.length && { sets }), ...(problems.length && { problems }), ...(notes.length && { notes }), ...rest }, { lineWidth: 0 }))
  return out
}

const chapterAt = (r: Raw, chapters: readonly ChapterName[]): number => {
  const title = str(r.chapter), group = str(r.group)
  return title === undefined ? -1 : chapters.findIndex((c) => c.title === title && (group === undefined || c.group === group))
}
/** 장은 이름으로 적는다. 같은 이름의 장이 둘 이상일 때만 과목도 적는다 */
function putChapter(r: Raw, chapters: readonly ChapterName[], at: number | undefined): void {
  const c = at === undefined ? undefined : chapters[at]
  delete r.chapter; delete r.group
  if (!c) return
  r.chapter = c.title
  if (c.group && chapters.filter((x) => x.title === c.title).length > 1) r.group = c.group
}

function problemOf(r: Raw, chapters: readonly ChapterName[]): StudyProblem | null {
  const id = str(r.id), q = str(r.q), choices = strs(r.choices), known = StudyProblemKind.safeParse(r.kind), kind = known.data
  // 순서는 선택지의 차례가 정답이고, 맞는 것이 여럿이면 번호의 목록으로 적혀 있다
  const answer = kind === 'order' ? (choices.length > 1 ? inOrder(choices.length) : undefined) : Array.isArray(r.answer) ? strs(r.answer).join(',') || undefined : str(r.answer)
  // 이 앱이 모르는 템플릿은 다른 문제로 잘못 보이지 않게 뺀다. 파일에는 그대로 남는다
  if (!id || !q || !answer || (r.kind !== undefined && !known.success)) return null
  const tries = triesOf(r), last = tries.at(-1), at = chapterAt(r, chapters), next = isDay(r.next) ? r.next : nextReview(tries)
  return { id, set: str(r.set) ?? '', ...(kind && { kind }), q, ...(str(r.material) && { material: str(r.material) }), answer, ...(at >= 0 && { chapter: at }), ...(choices.length > 0 && { choices }), ...(str(r.why) && { why: str(r.why) }), sources: strs(r.sources),
    wrong: tries.filter((x) => !x.right).length, ...(last && { right: last.right, on: last.on, ...(next && { next }) }) }
}

/** 화면이 볼 것: 묶음 · 문제 · 오늘 복습할 것 (오래 기다린 것부터) */
export function readProblems(lib: string, book: StudyBook, today = localDate()): StudyProblems {
  const { data, broken } = load(lib, book.id)
  if (broken) throw new WorkbenchError(409, t('문제 파일의 형식이 잘못되어 읽을 수 없습니다', 'The problem file has a format error and cannot be read'))
  const raw = rows(data.problems)
  const problems = raw.flatMap((r) => problemOf(r, book.chapters) ?? []).filter((p, i, l) => l.findIndex((x) => x.id === p.id) === i)
  const sets = rows(data.sets).flatMap((s): StudySet[] => { const id = str(s.id); return id ? [{ id, title: str(s.title) ?? id, by: byOf(s.by) }] : [] })
  // 묶음을 적지 않은 문제도 보이게 한다
  const lost = problems.some((p) => !sets.some((s) => s.id === p.set))
  if (lost) { sets.push({ id: '', title: t('묶음 없음', 'No set'), by: '사용자' }); for (const p of problems) if (!sets.some((s) => s.id === p.set)) p.set = '' }

  const due: (StudyDueItem & { next: string })[] = []
  for (const p of problems) {
    if (p.next && p.next <= today) due.push({ kind: 'problem', id: p.id, title: p.q, ...(p.chapter !== undefined && { chapter: p.chapter }), ...(p.on && { last: p.on }), missed: p.right === false, hit: daysIfRight(triesOf(raw.find((r) => str(r.id) === p.id)), today), next: p.next })
  }
  const kept = new Map(rows(data.notes).map((r) => [str(r.id), r])), seen = new Set<string>()
  book.chapters.forEach((c, chapter) => {
    if (c.state !== '끝') return
    for (const n of c.concepts) {
      if (n.missing || n.empty || seen.has(n.id)) continue
      seen.add(n.id)
      const r = kept.get(n.id), tries = triesOf(r), studied = c.days.at(-1), last = tries.at(-1)?.on ?? studied
      const next = (isDay(r?.next) ? r.next : nextReview(tries, true)) ?? (studied ? addDays(studied, 1) : today)
      if (next <= today) due.push({ kind: 'note', id: n.id, title: n.title, chapter, ...(last && { last }), missed: tries.at(-1)?.right === false, hit: daysIfRight(tries, today, true), ...(c.goals[0] && { cue: c.goals[0] }), next })
    }
  })
  return { sets: sets.filter((s) => problems.some((p) => p.set === s.id)), problems, review: due.sort((a, b) => a.next.localeCompare(b.next)).map(({ next: _, ...x }) => x) }
}

/** 마지막으로 문제를 풀거나 노트를 떠올린 날 */
export function lastTry(lib: string, id: string): string | undefined {
  const { data } = load(lib, id)
  return [...rows(data.problems), ...rows(data.notes)].flatMap((r) => triesOf(r).at(-1)?.on ?? []).sort().at(-1)
}

function wrongOf(p: StudyProblemIn, chapters: readonly ChapterName[]): string[] {
  const n = p.choices?.length ?? 0, out: string[] = []
  if (p.kind === 'order') {
    if (n < 3) out.push('an order problem needs 3 to 8 choices, written in the right order')
    if (p.answer !== undefined) out.push('an order problem has no answer: write the choices in the right order')
  } else if (p.kind === 'ox') {
    if (p.choices) out.push('an O/X problem has no choices')
    if (p.answer !== 'O' && p.answer !== 'X') out.push('the answer of an O/X problem is "O" (true) or "X" (false)')
  } else if (p.kind === 'blank') {
    if (p.choices) out.push('a blank problem has no choices')
    if (!p.answer) out.push('answer is missing')
    if ((p.material?.match(STUDY_BLANK) ?? []).length !== 1) out.push('a blank problem has exactly one blank, written ___ in material')
  } else if (!p.answer) out.push('answer is missing')
  else if (p.choices) {
    const right = numbersOf(p.answer)
    if (n > SCREEN_CHOICES_MAX) out.push(`at most ${SCREEN_CHOICES_MAX} choices`)
    if (!right.length || right.some((x) => x > n) || new Set(right).size < right.length) out.push(`with choices, answer is the number of the right choice (1 to ${n}), or several such as "1,3"`)
  }
  if (new Set(p.choices).size < n) out.push('two choices are the same')
  if (p.chapter !== undefined && !chapters[p.chapter]) out.push(`there is no chapter ${p.chapter + 1} (${chapters.length} chapters)`)
  return out
}
function check(ps: StudyProblemIn[], chapters: readonly ChapterName[]): void {
  const wrong = ps.flatMap((p, i) => wrongOf(p, chapters).map((w) => `${ps.length > 1 ? `problem ${i + 1}: ` : ''}${w}`))
  if (wrong.length) throw new WorkbenchError(400, t(`문제를 저장하지 않았습니다. ${wrong.join(' / ')}`, `Nothing was saved. ${wrong.join(' / ')}`))
}
/** 문제의 칸을 적는다. 다른 칸(푼 기록 · 모르는 칸)은 건드리지 않는다 */
function fill(r: Raw, set: string, p: StudyProblemIn, chapters: readonly ChapterName[]): void {
  r.set = set
  putChapter(r, chapters, p.chapter)
  if (p.kind) r.kind = p.kind; else delete r.kind
  r.q = p.q
  if (p.material) r.material = p.material; else delete r.material
  if (p.choices) r.choices = p.choices; else delete r.choices
  const right = p.choices && p.answer ? numbersOf(p.answer).sort((a, b) => a - b) : []
  if (p.kind === 'order') delete r.answer; else r.answer = right.length > 1 ? right : right[0] ?? p.answer
  if (p.why) r.why = p.why; else delete r.why
  if (p.sources?.length) r.sources = p.sources; else delete r.sources
}
const freshId = (list: unknown[], letter: string): string => `${letter}${Math.max(0, ...rows(list).map((r) => Number(new RegExp(`^${letter}(\\d+)$`).exec(str(r.id) ?? '')?.[1] ?? 0))) + 1}`
function setFor(sets: unknown[], want: AddStudyProblemsBody['set'], by: StudySet['by']): Raw {
  const have = rows(sets).find((s) => ('id' in want ? str(s.id) === want.id : str(s.title) === want.title && byOf(s.by) === by))
  if (have) return have
  if ('id' in want) throw new WorkbenchError(404, t('없는 묶음입니다', 'No such set'))
  const made: Raw = { id: freshId(sets, 's'), title: want.title, by }
  sets.push(made)
  return made
}
/** 문제가 하나도 없는 묶음은 남기지 않는다 */
function dropEmpty(sets: unknown[], problems: unknown[]): void {
  const used = new Set(rows(problems).map((p) => str(p.set)))
  sets.splice(0, sets.length, ...sets.filter((s) => !isRaw(s) || used.has(str(s.id))))
}
const find = (problems: unknown[], id: string): Raw => {
  const r = rows(problems).find((x) => str(x.id) === id)
  if (!r) throw new WorkbenchError(404, t('없는 문제입니다', 'No such problem'))
  return r
}

export function addProblems(lib: string, book: StudyBook, b: AddStudyProblemsBody, by: StudySet['by']): { set: StudySet; added: number } {
  check(b.problems, book.chapters)
  return edit(lib, book.id, ({ sets, problems }) => {
    const set = setFor(sets, b.set, by), id = str(set.id)!
    for (const p of b.problems) { const r: Raw = { id: freshId(problems, 'p') }; fill(r, id, p, book.chapters); problems.push(r) }
    return { set: { id, title: str(set.title) ?? id, by: byOf(set.by) }, added: b.problems.length }
  })
}
export function saveProblem(lib: string, book: StudyBook, id: string, b: SaveStudyProblemBody): void {
  check([b.problem], book.chapters)
  edit(lib, book.id, ({ sets, problems }) => { const r = find(problems, id); fill(r, str(setFor(sets, b.set, '사용자').id)!, b.problem, book.chapters); dropEmpty(sets, problems) })
}
export function removeProblem(lib: string, book: StudyBook, id: string): void {
  edit(lib, book.id, ({ sets, problems }) => { problems.splice(problems.indexOf(find(problems, id)), 1); dropEmpty(sets, problems) })
}
export function renameSet(lib: string, book: StudyBook, id: string, title: string): void {
  edit(lib, book.id, ({ sets }) => { setFor(sets, { id }, '사용자').title = title })
}
/** 묶음과 그 문제를 푼 기록까지 지운다 */
export function removeSet(lib: string, book: StudyBook, id: string): void {
  edit(lib, book.id, ({ sets, problems }) => { setFor(sets, { id }, '사용자'); problems.splice(0, problems.length, ...problems.filter((p) => !isRaw(p) || str(p.set) !== id)); dropEmpty(sets, problems) })
}

/** 결과 하나를 적고 다시 나올 날을 정한다 */
export function addTry(lib: string, book: StudyBook, b: StudyTryBody, today = localDate()): string {
  const note = b.kind === 'note'
  if (note && !book.chapters.some((c) => c.concepts.some((n) => n.id === b.id))) throw new WorkbenchError(404, t('이 주제에 없는 노트입니다', 'This note is not in the topic'))
  return edit(lib, book.id, ({ problems, notes }) => {
    let r = note ? rows(notes).find((x) => str(x.id) === b.id) : find(problems, b.id)
    if (!r) { r = { id: b.id }; notes.push(r) }
    const was: unknown[] = Array.isArray(r.tries) ? r.tries : [], last = was.at(-1)
    r.tries = [...(b.fix && isRaw(last) && last.on === today ? was.slice(0, -1) : was), { on: today, right: b.right }]
    const next = nextReview(triesOf(r), note) ?? today
    r.next = next
    return next
  })
}

/** 목차를 고친 뒤 문제가 제 장을 따라가게 한다. was[i] = 고친 목차의 i째 장이 전에 몇째였나 */
export function followChapters(lib: string, id: string, before: readonly ChapterName[], after: readonly ChapterName[], was: readonly (number | undefined)[]): void {
  const { data, broken } = load(lib, id)
  if (broken) return
  const moved = rows(data.problems).some((r) => { const i = chapterAt(r, before); return i >= 0 && was.includes(i) && chapterAt(r, after) !== was.indexOf(i) })
  if (moved) edit(lib, id, ({ problems }) => { for (const r of rows(problems)) { const i = chapterAt(r, before), j = i < 0 ? -1 : was.indexOf(i); if (j >= 0) putChapter(r, after, j) } })
}
