import { conceptFileNameOf, conceptIdOfFile, studyOutput, type ChapterPlace, type StudyAboutKey } from '@rw/core'
import type { StudyDraft, StudyDraftChapter } from '@rw/core/contract/studyCard'
import type { StudyBook, StudyBookRow, StudyChapter, StudyRead, StudyState } from './api'
import { monthDay } from './format'
import { t } from './i18n'

/** 공부의 셈 (명세 181): 주제의 차례 · 상태 · 다음에 할 장 · 목차의 과목 · 읽을 것과 할 일 모으기. 그리는 것은 Study*.tsx */

/** 주제 하나와 마지막으로 공부한 날 */
export interface Topic { b: StudyBookRow; last?: string }
interface Studied { state: StudyState; days: string[] }

export const lastDay = (p: { days: string[] }) => p.days.at(-1)
export const lastOf = (parts: { days: string[] }[]) => parts.map(lastDay).filter((d) => d !== undefined).sort().at(-1)
export const laterOf = (a: string | undefined, b: string | undefined) => (!a || (b && b > a) ? b : a)
const dayNo = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
export const daysAgo = (day: string, now = new Date()): number => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number)
  return Math.round((dayNo(now) - new Date(y, m - 1, d).getTime()) / 864e5)
}
export const dayName = (day: string) => {
  const n = daysAgo(day)
  return n === 0 ? t('오늘', 'Today') : n === 1 ? t('어제', 'Yesterday') : monthDay(day)
}
/** 「시험일 5/16」. 이름이 없으면 「끝낼 날」 */
export const dueName = (due: { date: string; name?: string }) => `${due.name ?? t('끝낼 날', 'Finish by')} ${monthDay(due.date)}`
export const dueLeft = (due: { date: string }, now = new Date()) => {
  const n = -daysAgo(due.date, now)
  return n > 0 ? t(`${n}일 남음`, `${n} days left`) : n === 0 ? t('오늘', 'today') : t(`${-n}일 지남`, `${-n} days ago`)
}

/** 마지막으로 공부한 주제부터 둔다 (공부한 날이 없는 주제는 뒤에 이름 순서로) */
export const topicsOf = (books: StudyBookRow[]): Topic[] =>
  books.map((b): Topic => { const last = laterOf(lastOf(b.parts), b.reviewed); return { b, ...(last && { last }) } })
    .sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '') || a.b.title.localeCompare(b.b.title))

/** 지금 할 장의 차례: 읽는 중인 장 가운데 마지막으로 공부한 것, 없으면 아직 마치지 않은 첫 장. 모두 마쳤으면 -1 */
export function nowIndex(parts: Studied[]): number {
  let at = -1
  parts.forEach((p, i) => { if (p.state === '읽는 중' && (at < 0 || (lastDay(p) ?? '') > (lastDay(parts[at]!) ?? ''))) at = i })
  return at >= 0 ? at : parts.findIndex((p) => p.state !== '끝')
}

/** 이만큼 쉬면 멈춘 주제로 알린다 */
export const STALE_DAYS = 14
export const TOPIC_STATES = ['공부 중', '시작 전', '멈춤', '끝냄'] as const
export type TopicState = (typeof TOPIC_STATES)[number]
/** 상태는 앱이 정한다 (명세 181): 모든 장을 마치면 끝냄, 공부한 적이 없으면 시작 전, 두 주 넘게 쉬면 멈춤 */
export function stateOf(x: Topic, now = new Date()): TopicState {
  const { parts } = x.b
  if (parts.length > 0 && parts.every((p) => p.state === '끝')) return '끝냄'
  if (!x.last) return parts.some((p) => p.state !== '아직') ? '공부 중' : '시작 전'
  return daysAgo(x.last, now) >= STALE_DAYS ? '멈춤' : '공부 중'
}

export const TOPIC_SORTS = ['last', 'name', 'progress'] as const
export type TopicSort = (typeof TOPIC_SORTS)[number]
const done = (x: Topic) => (x.b.chapters ? x.b.done / x.b.chapters : -1)
/** 목록: 이름과 설명에서 찾고, 상태로 거르고, 정렬한다. topics는 최근에 공부한 차례 */
export function pickTopics(topics: Topic[], o: { q: string; state: TopicState | null; sort: TopicSort }): Topic[] {
  const q = o.q.trim().toLowerCase()
  const hit = topics.filter((x) => (!o.state || stateOf(x) === o.state) && (!q || `${x.b.title} ${x.b.summary ?? ''}`.toLowerCase().includes(q)))
  return o.sort === 'name' ? hit.sort((a, b) => a.b.title.localeCompare(b.b.title)) : o.sort === 'progress' ? hit.sort((a, b) => done(b) - done(a)) : hit
}

/** 목차의 과목 하나와 그 장들. at은 파일에서의 차례 */
export interface Group<T = StudyChapter> { name?: string; chapters: { c: T; at: number; /** 과목 안에서 몇 번째 */ no: number }[] }
/** 같은 과목의 장을 모은다. 과목을 적은 장이 하나도 없으면 묶음 하나 */
export function groupsOf<T extends { group?: string }>(chapters: T[]): Group<T>[] {
  const by = new Map<string, Group<T>>()
  chapters.forEach((c, at) => {
    const key = c.group ?? '', g = by.get(key) ?? { ...(c.group && { name: c.group }), chapters: [] }
    g.chapters.push({ c, at, no: g.chapters.length + 1 })
    by.set(key, g)
  })
  return [...by.values()]
}
/** 이름이 이미 차례로 시작하면(「3주. …」, 「1. …」) 번호를 더하지 않는다 */
export const chapterName = (title: string, no: number) => (/^\d+\s*(?:[.)]|주|장|회|강|과)/.test(title) ? title : `${no}. ${title}`)
/** 장을 가리키는 짧은 말: 「5장」, 과목이 둘 이상이면 「1과목 5장」 */
export function chapterTag(groups: Group[], at: number): string {
  const gi = groups.findIndex((g) => g.chapters.some((x) => x.at === at)), x = groups[gi]?.chapters.find((y) => y.at === at)
  return x ? placeTag({ no: x.no, ...(groups.length > 1 && { part: gi + 1 }) }) : ''
}
export const placeTag = ({ no, part }: ChapterPlace) => (part ? t(`${part}과목 ${no}장`, `Part ${part}, ch. ${no}`) : t(`${no}장`, `Ch. ${no}`))

/** 장에 이을 수 있는 노트: 지식의 목록에 없는 이 주제의 공부 노트도 (명세 175) */
export interface NoteName { id: string; title: string; studying?: true }
export function withOwn(b: StudyBook, listed: NoteName[]): NoteName[] {
  const own = [...b.chapters.flatMap((c) => c.concepts.filter((n) => n.studying)), ...(b.loose ?? [])]
  return [...listed, ...new Map(own.map(({ id, title }) => [id, { id, title, studying: true as const }])).values()]
}
export const polishSay = (n: number | undefined) => (n ? t(`다듬는 중 ${n}`, `${n} being polished`) : '')

/** 다시 나올 날: 「내일」 「3일 뒤」 */
export const comeBack = (n: number) => (n <= 0 ? t('오늘', 'today') : n === 1 ? t('내일', 'tomorrow') : t(`${n}일 뒤`, `in ${n} days`))
/** 마지막으로 공부한 때: 「어제」 「3일 전」 「2주 전」 */
export function studiedAgo(day: string, now = new Date()): string {
  const n = daysAgo(day, now)
  return n < 2 ? dayName(day) : n < 14 ? t(`${n}일 전`, `${n} days ago`) : n < 60 ? t(`${Math.floor(n / 7)}주 전`, `${Math.floor(n / 7)} weeks ago`) : t(`${Math.floor(n / 30)}달 전`, `${Math.floor(n / 30)} months ago`)
}
/** 문제들의 결과: 푼 것이 없으면 「풀지 않음」, 아니면 마지막 결과로 「맞음 4/5」 */
export const scoreOf = (l: { right?: boolean }[]) => (l.some((p) => p.right !== undefined) ? t(`맞음 ${l.filter((p) => p.right).length}/${l.length}`, `${l.filter((p) => p.right).length}/${l.length} right`) : t('풀지 않음', 'Not tried'))

/** 읽을 것 · 할 일 하나와 그것이 적힌 곳. chapter가 null이면 딸린 장이 없는 항목 */
export interface Item<T> { x: T; chapter: number | null; index: number }
/** 주제의 읽을 것 · 할 일 전부: 지금 장, 그 뒤의 장, 딸린 장이 없는 것, 앞의 장 순서. 남은 것이 먼저다. 장에 이은 작업물은 장의 「작업물」에 보이므로 뺀다 (명세 181 PR 3) */
export function itemsOf<K extends 'read' | 'do'>(b: StudyBook, list: K): Item<StudyBook[K][number]>[] {
  const now = Math.max(0, nowIndex(b.chapters))
  const of = (chapter: number): Item<StudyBook[K][number]>[] => b.chapters[chapter]![list].map((x, index) => ({ x, chapter, index })).filter((i) => !('url' in i.x) || !studyOutput(i.x.url))
  const at = b.chapters.map((_, i) => i)
  const all = [...at.filter((i) => i >= now).flatMap(of), ...b[list].map((x, index) => ({ x, chapter: null, index })), ...at.filter((i) => i < now).flatMap(of)]
  return [...all.filter((i) => !i.x.done), ...all.filter((i) => i.x.done)]
}
export const readName = (r: StudyRead) => r.key ?? r.text ?? ''

/** 「다음에 할 것」의 까닭: 그 장에 남은 것 */
export function whyOf(c: StudyChapter): string {
  const left = [[t('읽을 것', 'reading'), c.read.filter((x) => !x.done && !studyOutput(x.url)).length], [t('쓸 노트', 'notes to write'), c.concepts.filter((x) => x.missing).length], [t('할 일', 'to-dos'), c.do.filter((x) => !x.done).length]] as const
  const said = left.filter(([, n]) => n > 0).map(([k, n]) => t(`${k} ${n}개`, `${k} ${n}`)).join(', ')
  if (said) return t(`${said}가 남았습니다.`, `Left: ${said}.`)
  return c.goals.length ? t('이 장의 학습 목표부터 봅니다.', 'Start with the learning goals.') : t('이 장의 학습 목표부터 적습니다.', 'Start by writing the learning goals.')
}

/** 직접 적은 목차: 한 줄에 장 하나, #으로 시작하면 그 아래 장들의 과목 */
export function parseOutline(text: string): { title: string; group?: string }[] {
  let group = ''
  return text.split('\n').flatMap((l) => {
    const line = l.trim()
    if (line.startsWith('#')) { group = line.replace(/^#+/, '').trim(); return [] }
    return line ? [{ title: line, ...(group && { group }) }] : []
  })
}

/** 장 하나를 저장할 모양으로. was는 고치기 전의 차례라 공부한 날이 이어진다 */
export const readBody = (r: StudyRead) => ({ ...(r.key && { key: r.key }), ...(r.at && { at: r.at }), ...(r.text && { text: r.text }), ...(r.url && { url: r.url }), done: r.done })
export const chapterBody = (c: StudyChapter, was: number) => ({ title: c.title, ...(c.group && { group: c.group }), state: c.state, goals: c.goals, read: c.read.map(readBody), concepts: c.concepts.map((n) => ({ id: n.id, done: n.done })), do: c.do, was })
export type ChapterBody = Omit<ReturnType<typeof chapterBody>, 'was'> & { was?: number }

/** 새로 쓸 노트의 id: 그 이름으로 노트를 만들면 생기는 id와 같다 (서버 libraryNotes.ts newConceptMdId). 쓸 수 없는 이름이면 빈 글 */
export const conceptId = (title: string) => conceptIdOfFile(`concepts/${conceptFileNameOf(title)}.md`) ?? ''
export const shortNames = (authors: string[]) => (authors.length > 2 ? `${authors[0]} ${t('외', 'et al.')}` : authors.join('–'))

/** 에이전트의 안을 넣은 목차의 한 줄 (명세 181 PR 2). mark가 없으면 지금과 같다. was = 이름이 바뀌었을 때의 지금 이름 */
export interface PlanRow { title: string; group?: string; goals: string[]; state: StudyState; days: string[]; mark?: 'new' | 'edit' | 'move'; was?: string }
export interface Plan { rows: PlanRow[]; gone: StudyChapter[] }

/** 차례가 그대로인 것 가운데 가장 많은 것: 나머지만 「옮김」으로 보인다 */
function kept(was: number[]): Set<number> {
  const best: number[][] = []
  was.forEach((x, i) => { const before = best.slice(0, i).filter((b) => b.at(-1)! < x).reduce<number[]>((a, b) => (b.length > a.length ? b : a), []); best.push([...before, x]) })
  return new Set(best.reduce<number[]>((a, b) => (b.length > a.length ? b : a), []))
}
/** 안의 장들을 지금 목차에 넣어 본다. 안에 장이 없으면 지금 목차 그대로다 */
export function planOf(now: StudyChapter[], chapters: StudyDraftChapter[] | undefined): Plan {
  if (!chapters) return { rows: now.map((c) => ({ title: c.title, ...(c.group && { group: c.group }), goals: c.goals, state: c.state, days: c.days })), gone: [] }
  const used = chapters.flatMap((c) => (c.was ? [c.was] : [])), still = kept(used)
  return {
    gone: now.filter((_, i) => !used.includes(i + 1)),
    rows: chapters.map((d): PlanRow => {
      const c = d.was ? now[d.was - 1] : undefined
      const title = d.title ?? c?.title ?? '', group = d.group ?? c?.group, goals = d.goals ?? c?.goals ?? []
      const base = { title, ...(group && { group }), goals, state: c?.state ?? '아직' as const, days: c?.days ?? [] }
      if (!c) return { ...base, mark: 'new' }
      const edit = title !== c.title || (group ?? '') !== (c.group ?? '') || JSON.stringify(goals) !== JSON.stringify(c.goals)
      return { ...base, ...(edit ? { mark: 'edit' as const } : !still.has(d.was!) && { mark: 'move' as const }), ...(title !== c.title && { was: c.title }) }
    }),
  }
}
// ---------- 여러 줄인 항목 (코드 블록 · $$ 수식 · 표) ----------

const FENCE = /^\s*(`{3,}|~{3,})/, TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
/** at에서 시작하는 덩어리의 다음 줄 번호. 덩어리가 아니면 at 그대로. 닫지 않은 것은 끝까지다 */
function blockEnd(lines: string[], at: number): number {
  const line = lines[at]!, after = (close: (l: string) => boolean) => { const k = lines.findIndex((l, i) => i > at && close(l)); return k < 0 ? lines.length : k + 1 }
  const fence = FENCE.exec(line)?.[1]
  if (fence) return after((l) => { const c = /^\s*(`{3,}|~{3,})\s*$/.exec(l)?.[1]; return !!c && c[0] === fence[0] && c.length >= fence.length })
  if (/^\s*\$\$/.test(line)) return line.trim().slice(2).includes('$$') ? at + 1 : after((l) => l.includes('$$'))
  if (line.includes('|') && lines[at + 1]?.includes('|') && TABLE_RULE.test(lines[at + 1]!)) { const k = lines.findIndex((l, i) => i > at + 1 && !l.includes('|')); return k < 0 ? lines.length : k }
  return at
}
/** 한 줄에 항목 하나인 글을 항목으로. 코드 블록 · $$ 수식 · 표는 나누지 않고 바로 윗줄의 항목에 잇는다. 빈 줄을 두면 따로 선 항목이다 */
export function splitItems(text: string): string[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n'), out: string[] = []
  let apart = true
  for (let i = 0; i < lines.length;) {
    const end = blockEnd(lines, i)
    if (end > i) {
      const block = lines.slice(i, end).join('\n').trim()
      if (apart) out.push(block); else out.push(`${out.pop()}\n${block}`)
      apart = false
      i = end
      continue
    }
    const line = lines[i++]!.replace(/^\s*[-•]\s+/, '').trim()
    if (line) out.push(line)
    apart = !line
  }
  return out
}
/** splitItems의 반대: 덩어리로 시작하는 항목 앞에는 빈 줄을 둔다 */
export const joinItems = (items: readonly string[]): string => items.map((x, i) => (i > 0 && blockEnd(x.split('\n'), 0) > 0 ? `\n${x}` : x)).join('\n')
/** 아직 닫지 않은 코드 블록이나 $$ 수식 안인가: 여기서 Enter는 줄을 바꾼다 */
export function inBlock(before: string): boolean {
  // 덩어리 뒤에 표시 줄을 하나 붙여 본다: 닫지 않은 덩어리만 그 줄까지 삼킨다. 표는 줄마다 끝날 수 있어 세지 않는다
  const lines = [...before.split('\n'), '']
  for (let i = 0; i < lines.length - 1;) {
    const end = blockEnd(lines, i)
    if (end === lines.length) return true
    i = Math.max(end, i + 1)
  }
  return false
}

/** 하단 띠의 한 줄:「목차에 장 1개를 더하는 제안입니다」 */
export function planSays(p: Plan, d: StudyDraft): string {
  const n = (m: PlanRow['mark']) => p.rows.filter((r) => r.mark === m).length
  const parts = [[n('new'), t('추가', 'added')], [p.gone.length, t('제거', 'removed')], [n('edit'), t('수정', 'edited')], [n('move'), t('이동', 'moved')]].filter(([k]) => k)
  if (!parts.length) return d.refs?.length && !d.about ? t('참고 자료를 더하는 제안입니다', 'This proposal adds references') : t('주제 설명을 바꾸는 제안입니다', 'This proposal changes the description')
  if (parts.length === 1 && n('new')) return t(`목차에 장 ${n('new')}개를 더하는 제안입니다`, `This proposal adds ${n('new')} chapter${n('new') === 1 ? '' : 's'}`)
  return t(`목차를 바꾸는 제안입니다: ${parts.map(([k, w]) => `${w} ${k}`).join(' · ')}`, `This proposal changes the outline: ${parts.map(([k, w]) => `${k} ${w}`).join(' · ')}`)
}

/** 주제 설명의 칸 이름과 안내 */
export const ABOUT: Record<StudyAboutKey, [name: string, hint: string]> = {
  goal: [t('목표', 'Goal'), t('이 주제를 마치면 할 수 있는 것', 'What you can do once this is finished')],
  scope: [t('범위', 'Scope'), t('공부할 범위', 'What to study')],
  out: [t('제외 범위', 'Out of scope'), t('빼 둘 범위', 'What to leave out')],
  why: [t('계기', 'Why it started'), t('이 주제를 시작한 까닭', 'What made you start')],
  level: [t('현재 수준', 'Current level'), t('이미 아는 것과 약한 것', 'What you know and where you are weak')],
  how: [t('공부 방법', 'How to study'), t('읽는 순서, 하루의 양, 쓰는 자료', 'Reading order, daily amount, materials')],
  agent: [t('에이전트 지침', 'Agent instructions'), t('도와줄 방법과 하지 말 것', 'How to help, and what not to do')],
}
/** 문제를 틀렸을 때 대화에 남는 한 줄 (StudySolveTalk.tsx). 대화는 이 줄을 말풍선 없이 가운데에 그린다 (AgentChatItems.tsx) */
export const wrongLine = (answer: string): string => { const x = answer.replace(/\s+/g, ' ').trim(), short = x.length > 80 ? `${x.slice(0, 79)}…` : x; return t(`「${short}」 · 틀림`, `"${short}" · Wrong`) }
/** 앱이 문제 화면에서 보낸 결과 줄인가: 글의 꼴과, 붙은 것이 그 문제인지를 함께 본다 */
export const isWrongLine = (it: { text: string; attach?: { ref: string }[] }): boolean => /^(「.+」 · 틀림|".+" · Wrong)$/.test(it.text) && !!it.attach?.some((a) => /^study\/.+\.problems\.yaml#/.test(a.ref))
