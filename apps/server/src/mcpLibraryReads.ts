// 에이전트용 입구(mcp.ts)의 라이브러리 읽기 도구 (12/20 피드백 둘): library_check(라이브러리 상태를 한 번에) · study_chapter(공부 계획의 한 장).
// 앱 서버 API만 부르고 파일을 직접 읽지 않는다. 모두 읽기 도구다. 세는 법은 지식 점검(conceptBrief.ts · conceptGaps.ts)과 공부(study.ts)의 것 그대로다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { ConceptBrief } from '@rw/core/contract/concepts'
import { studyBrief, studyItemText, studyNote, studyOfPlace, studyOutput } from '@rw/core'
import { StudyBook, StudyBooks, type StudyBookRow, type StudyConcept, type StudyRead } from '@rw/core/contract/study'
import { StudyProblems, type StudyProblem } from '@rw/core/contract/studyProblems'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: boolean; readonly openWorldHint: false }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const fail = (s: string): Text => ({ ...text(s), isError: true })
const UNEXPECTED = 'The app answered in an unexpected shape.'

/** library_check의 갈래와 그 뜻 한 줄 */
const LISTS = {
  empty: 'only a title or template',
  no_source: 'no sources: and no [@key]; empty notes not counted',
  broken_links: 'notes with a [[link]] or related: name that no note has',
  no_incoming: 'no other concept note links here; project notes not counted',
  file_names: '.md files the app cannot read as a note because of the name',
  unknown_subjects: 'subjects in notes but not in subjects.yaml',
  non_english_titles: 'only a notice: do not rename a note unless the user asks',
} as const
const LIST_NAMES = ['empty', 'no_source', 'broken_links', 'no_incoming', 'file_names', 'unknown_subjects', 'non_english_titles'] as const
type ListName = (typeof LIST_NAMES)[number]
/** 갈래마다 보이는 줄 수. 나머지는 수만 적고 list로 전부 받는다 */
const SHOWN = 10
/** 점검하지 않은 까닭 */
const NOT_CHECKED: Partial<Record<ListName, string>> = {
  unknown_subjects: 'the library has no subjects.yaml',
  non_english_titles: 'the library README does not set English for titles',
}
/** 한 줄에 늘어놓는 이름 수 (끊긴 링크 이름 · 분류마다 노트). list로 받을 때는 전부 */
const PER_LINE = 5

export function libraryCheckText(b: ConceptBrief, only?: ListName): string {
  const d = b.detail
  if (!d) return UNEXPECTED
  const names = (xs: string[]) => (only || xs.length <= PER_LINE ? xs.join(', ') : `${xs.slice(0, PER_LINE).join(', ')} (+${xs.length - PER_LINE} more)`)
  /** 갈래마다 줄 (null = 대 볼 것이 없어 점검하지 않음) */
  const lines: Record<ListName, string[] | null> = {
    empty: b.stats.empty.ids,
    no_source: b.stats.noSource.ids,
    broken_links: d.brokenLinks.map((n) => `${n.id}: ${names(n.names.map((x) => `[[${x}]]`))}`),
    no_incoming: d.noIncoming.ids,
    file_names: b.check.unreadFiles,
    unknown_subjects: d.unknownSubjects && d.unknownSubjects.map((s) => `${s.subject}: ${names(s.ids)}`),
    non_english_titles: b.check.nonEnglishTitles && b.check.nonEnglishTitles.ids,
  }
  const count = (k: ListName) => { const l = lines[k]; return l ? `${k}: ${l.length} (${LISTS[k]})` : `${k}: not checked (${NOT_CHECKED[k]})` }
  if (only) return [count(only), ...(lines[only] ?? [])].join('\n')
  return [
    `Knowledge library: ${b.total} concept notes.`,
    ...LIST_NAMES.map((k) => `- ${count(k)}`),
    ...LIST_NAMES.flatMap((k) => {
      const l = lines[k] ?? []
      return l.length ? ['', `## ${k} (${l.length})`, ...l.slice(0, SHOWN), ...(l.length > SHOWN ? [`(${l.length - SHOWN} more: call library_check with list: "${k}")`] : [])] : []
    }),
  ].join('\n')
}

/** 주제 설명 · 참고 자료 · 딸린 장이 없는 읽을 것과 할 일 (명세 181). 적은 것이 없으면 빈 글 */
export function studyTopicText(b: StudyBook): string {
  const part = (head: string, l: string[]) => (l.length ? [[`## ${head}`, ...l].join('\n')] : [])
  return [
    ...(studyBrief(b) ? [studyBrief(b)] : []),
    ...part(`References (${b.refs.length})`, b.refs.map((r) => `- ${r.label}${r.key ? ` (${r.missing ? 'not in references.bib' : `${r.key}${r.title ? `: ${r.title}` : ''}`})` : ''}${r.url && r.url !== r.label ? ` ${r.url}` : ''}${r.use ? ` · ${r.use}` : ''}`)),
    ...part(`Read (${doneOf(b.read)})`, b.read.map(readLine)),
    ...part(`Do (${doneOf(b.do)})`, b.do.map((d) => `${box(d.done)} ${studyItemText(d.text)}`)),
  ].join('\n\n')
}

const planLine = (p: StudyBookRow) => `- ${p.id}: ${p.title} (${p.done}/${p.chapters} chapters done${p.archived ? ', archived by the user' : ''})`
const chapterLine = (b: StudyBook, i: number) => `${i + 1}. ${b.chapters[i]?.group ? `${b.chapters[i]?.group} / ` : ''}${b.chapters[i]?.title} (${b.chapters[i]?.state})`
const box = (done: boolean) => (done ? '- [x]' : '- [ ]')
const doneOf = (l: { done: boolean }[]) => `${l.filter((x) => x.done).length}/${l.length} done`

/** 라이브러리 찾기에서 공부 노트에 붙는 말 (명세 175) */
export const STUDY_NOTE_STATE = 'study note, not reviewed'

/** 노트 상태: 공부 노트(공부에서 다듬는 중, 명세 175)가 아니면 넷: 없음 → 빈 틀 → 확인함 → 그 밖은 초안 (확인 뒤 바뀐 것도 초안이고 그렇다고 적는다) */
const noteState = (c: StudyConcept) => (c.missing ? 'missing' : c.studying ? 'study note' : c.empty ? 'empty' : c.checked === 'ok' ? 'checked' : 'draft')

function readLine(r: StudyRead): string {
  const at = r.at ? `, ${r.at}` : ''
  if (r.key) return `${box(r.done)} ${r.label}${at} (${r.missing ? 'not in references.bib' : `${r.key}${r.title ? `: ${r.title}` : ''}`})${r.text ? ` ${r.text}` : ''}${r.url ? ` ${r.url}` : ''}`
  const note = studyNote(r.url)
  if (note) return `${box(r.done)} ${r.label}${at} (${note.kind === 'concept' ? `concept note ${note.id}` : `note of project ${note.rid}, file ${note.file}`}${r.missing ? ', not found' : ''}) ${r.url}`
  return `${box(r.done)} ${r.label}${at}${r.url ? ` ${r.url}` : ''}`
}

/** 문제의 글과 결과만. 정답은 싣지 않는다: 대화에 옮겨 적지 않게 (명세 181 PR 4) */
const problemLine = (p: StudyProblem) => `- ${p.q.replace(/\s+/g, ' ').slice(0, 200)} (${p.right === undefined ? 'not tried' : `last time ${p.right ? 'right' : 'wrong'}${p.wrong ? `, wrong ${p.wrong} time(s)` : ''}`})`

export function studyChapterText(b: StudyBook, i: number, problems: readonly StudyProblem[] = []): string {
  const c = b.chapters[i]
  if (!c) return UNEXPECTED
  const read = c.read.filter((r) => !studyOutput(r.url)), made = c.read.flatMap((r) => { const o = studyOutput(r.url); const own = o && studyOfPlace(o.rid); return o ? [`- ${r.label} (${own ? `owned by study topic ${own}: study/${own}/outputs/${o.id}/ in the library, project ${o.rid} in output_list` : `project ${o.rid}`}, output ${o.id})`] : [] })
  const states = c.concepts.map(noteState)
  const n = (s: string) => states.filter((x) => x === s).length
  const part = (head: string, l: string[]) => (l.length ? ['', `## ${head}`, ...l] : [])
  return [
    `# ${b.title} (${b.id}) · chapter ${i + 1} of ${b.chapters.length}: ${c.title}`,
    `state: ${c.state}`,
    ...part(`Goals (${c.goals.length})`, c.goals.map((g) => `- ${studyItemText(g)}`)),
    ...part(`Read (${doneOf(read)})`, read.map(readLine)),
    ...part(`Do (${doneOf(c.do)})`, c.do.map((d) => `${box(d.done)} ${studyItemText(d.text)}`)),
    ...part(`Outputs made for this chapter (${made.length})`, made),
    ...part(`Notes (${c.concepts.length}: missing ${n('missing')} · study note ${n('study note')} · empty ${n('empty')} · draft ${n('draft')} · checked ${n('checked')})`,
      c.concepts.map((x, j) => `${box(x.done)} ${x.id}: ${states[j]}${states[j] === 'draft' && x.checked === 'changed' ? ' (changed after the user checked it)' : ''}${x.copy ? `, being revised in the study note ${x.copy}` : ''}`)),
    ...part(`Problems for this chapter (${problems.length})`, problems.map(problemLine)),
  ].join('\n')
}

export function registerLibraryReads(server: McpServer, o: { get: (url: string) => Promise<Reply>; ro: Hints }): void {
  const { get, ro } = o
  server.registerTool('library_check', {
    title: 'Check library',
    description: `The state of the knowledge library in one call, instead of a script: counts first, then the note ids of each kind (first ${SHOWN}, with the number left out). Kinds: ${LIST_NAMES.map((k) => `${k} (${LISTS[k]})`).join('; ')}. Links count by title, alias or file name. Pass list for one whole list.`,
    inputSchema: { list: z.enum(LIST_NAMES).optional().describe('Return only this list, complete') },
    annotations: ro,
  }, async ({ list }) => {
    const r = await get('/api/concepts/brief?recent=1&detail=1')
    if (!r.ok) return r.error
    const p = ConceptBrief.safeParse(r.body)
    return p.success && p.data.detail ? text(libraryCheckText(p.data, list)) : fail(UNEXPECTED)
  })

  server.registerTool('study_chapter', {
    title: 'Read study chapter',
    description: 'One chapter of a study topic (an exam, a course, a book or one concept in the library, study/<id>.yaml): its goals, what to read (references, web pages, and concept notes or project notes with their id or file), what to do, and the state of each concept note it points to: missing (no such note), empty (only a title or template), draft (not checked by the user, or changed since), checked, and the problems with how the user did. [x] is what the user ticked in the plan. Without chapter: the topic description the user wrote (goal, scope, level, how to help), its references, its own readings and to-dos, and its chapters. Without plan: the topics.',
    inputSchema: {
      plan: z.string().optional().describe('Topic id or its title'),
      chapter: z.union([z.number().int(), z.string()]).optional().describe('Position in the plan from 1, or words of the chapter title'),
    },
    annotations: ro,
  }, async ({ plan, chapter }) => {
    const l = await get('/api/library/study')
    if (!l.ok) return l.error
    const all = StudyBooks.safeParse(l.body)
    if (!all.success) return fail(UNEXPECTED)
    if (!all.data.enabled) return fail('There is no knowledge library.')
    const plans = all.data.books
    const list = plans.length ? plans.map(planLine).join('\n') : '(none)'
    if (!plan?.trim()) return text(`${plans.length} study plan(s). Pass plan to see its chapters.\n${list}`)
    const name = plan.trim().toLowerCase()
    const hit = plans.find((p) => p.id === name) ?? plans.find((p) => p.title.toLowerCase() === name)
    if (!hit) return fail(`No study plan "${plan}". Plans:\n${list}`)

    const r = await get(`/api/library/study/${encodeURIComponent(hit.id)}`)
    if (!r.ok) return r.error
    const p = StudyBook.safeParse(r.body)
    if (!p.success) return fail(UNEXPECTED)
    const b = p.data
    const head = `${b.title} (${b.id}): ${b.chapters.length} chapters.`
    const chapters = (at: number[]) => at.map((i) => chapterLine(b, i)).join('\n')
    const every = b.chapters.map((_, i) => i)
    const want = String(chapter ?? '').trim().toLowerCase()
    if (!want) { const about = studyTopicText(b); return text(`${about ? `${about}\n\n` : ''}${head} Pass chapter to read one.\n${chapters(every)}`) }
    const found = /^-?\d+$/.test(want) ? every.filter((i) => i + 1 === Number(want)) : every.filter((i) => b.chapters[i]?.title.toLowerCase().includes(want))
    const [first] = found
    if (first === undefined) return fail(`No chapter "${chapter}". ${head}\n${chapters(every)}`)
    if (found.length > 1) return fail(`${found.length} chapters of ${b.id} match "${chapter}". Pass one number:\n${chapters(found)}`)
    const q = await get(`/api/library/study/${encodeURIComponent(hit.id)}/problems`), solved = q.ok ? StudyProblems.safeParse(q.body) : undefined
    return text(studyChapterText(b, first, solved?.data?.problems.filter((x) => x.chapter === first)))
  })
}
