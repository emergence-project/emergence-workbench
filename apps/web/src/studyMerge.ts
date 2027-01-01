/**
 * 공부 주제를 병합 편집기에서 (명세 181): 주제 하나를 읽을 수 있는 글로 적고, 병합한 글을 다시 주제로 읽는다.
 * 한 줄에 칸 하나(「상태: 끝」)라 칸마다 따로 합쳐진다. 창이 여럿이어도(이름과 날짜 · 목차 · 설명) 주제 하나는 파일 하나다.
 * 내가 고친 칸은 연 때의 값을 기준으로 견주고, 고치지 않은 칸은 저장본을 그대로 따른다
 */
import { LIBRARY_RID, STUDY_ABOUT, STUDY_KINDS, STUDY_STATES } from '@rw/core'
import type { SaveStudyBookBody } from '@rw/core/contract/study'
import { studyApi, type StudyBook } from './api'
import { ConflictError } from './api/http'
import { t } from './i18n'
import { forgetKept, keptEntry, keptScopes, keptTimes } from './keptEdit'
import { mergeFields, mergeRows } from './mergeEdit'
import { savedBy, type MergeCheck, type MergeFile, type PartAt } from './mergeFile'
import type { Part } from './mergeText'
import { studyChanged } from './studyData'
import { aboutText, draftsOf, planRow, topicFields, type OutlineDraft, type PlanRow, type ReadDraft } from './studyDraft'
import { ABOUT, joinItems, parseOutline, splitItems } from './studyModel'

type Save = Omit<SaveStudyBookBody, 'baseHash'>
type TopicText = Required<Pick<Save, 'title' | 'summary' | 'refs' | 'read' | 'do'>> & { kind: NonNullable<Save['kind']>; date: string; dueName: string; about: Record<string, string>; chapters: PlanRow[] }

const F = {
  kind: t('종류', 'Kind'), summary: t('한 줄 설명', 'Description'), date: t('끝낼 날', 'Finish by'), dueName: t('그날의 이름', 'Name of that day'),
  ref: t('참고 자료', 'Reference'), read: t('읽을 것', 'Reading'), todo: t('할 일', 'To do'),
  group: t('과목', 'Part'), state: t('상태', 'State'), goal: t('학습 목표', 'Goal'), concept: t('노트', 'Note'),
}
const LISTS = [F.ref, F.read, F.todo, F.goal, F.concept]
/** 줄 안의 칸 사이. 값 안의 |는 \|로 적는다 */
const SEP = ' | '
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ⏎ ')
const unesc = (s: string) => s.replace(/\\\|/g, '|').replace(/ ⏎ /g, '\n').trim()
const box = (done?: boolean) => (done ? '[x]' : '[ ]')
const readLine = (r: ReadDraft) => [`${F.read}: ${box(r.done)} ${r.key ? `@${r.key}` : esc(r.text ?? '')}`, r.at && esc(r.at), r.url && `<${esc(r.url)}>`].filter(Boolean).join(SEP)
const line = (name: string, value: string) => `${name}:${value ? ` ${esc(value)}` : ''}`

const aboutNames = STUDY_ABOUT.map((k) => [k, ABOUT[k][0]] as const)
/** 첫 부분: 이름과 주제 전체의 것 */
const topLines = (b: TopicText): string[] => [
  `# ${esc(b.title)}`, line(F.kind, b.kind), line(F.summary, b.summary), line(F.date, b.date), line(F.dueName, b.dueName),
  ...aboutNames.flatMap(([k, name]) => splitItems(b.about[k] ?? '').map((x) => line(name, x))),
  ...b.refs.map((r) => [`${F.ref}: ${r.key ? `@${r.key}` : esc(r.text ?? '')}`, r.use && esc(r.use), r.url && `<${esc(r.url)}>`].filter(Boolean).join(SEP)),
  ...b.read.map(readLine), ...b.do.map((d) => (typeof d === 'string' ? `${F.todo}: ${box()} ${esc(d)}` : `${F.todo}: ${box(d.done)} ${esc(d.text)}`)), '',
]
const chapterLines = (c: PlanRow): string[] => [
  `## ${esc(c.title)}`, line(F.group, c.group), line(F.state, c.state), ...c.goals.filter((g) => g.trim()).map((g) => line(F.goal, g)),
  ...c.read.map(readLine), ...c.concepts.map((n) => `${F.concept}: ${box(n.done)} ${esc(n.id)}`), ...c.todo.filter((d) => d.text.trim()).map((d) => `${F.todo}: ${box(d.done)} ${esc(d.text)}`), '',
]
/** 첫 부분의 이름은 장의 이름과 겹치지 않는다 */
const TOP = '\u0000top'
const partsOf = (b: TopicText, was?: (i: number) => number | undefined): Part[] => [
  { name: TOP, lines: topLines(b), ...(was && { was: 0 }) },
  ...b.chapters.map((c, i): Part => { const at = was?.(i); return { name: c.title, lines: chapterLines(c), ...(at !== undefined && { was: at + 1 }) } }),
]

const textOf = (b: StudyBook): TopicText => {
  const f = topicFields(b)
  return {
    ...f, kind: b.kind, about: aboutText(b),
    refs: b.refs.map(({ key, text, url, use }) => ({ ...(key && { key }), ...(!key && text && { text }), ...(url && { url }), ...(use && { use }) })),
    read: b.read.map((r) => ({ ...(r.key && { key: r.key }), ...(r.at && { at: r.at }), ...(!r.key && r.text && { text: r.text }), ...(r.url && { url: r.url }), done: r.done })),
    do: b.do.map((d) => ({ text: d.text, done: d.done })), chapters: draftsOf(b).map(planRow),
  }
}

interface Parsed { value: TopicText; /** 장마다 제목 줄 */ heads: number[]; bad?: MergeCheck['bad'] }
export function parseTopic(lines: string[]): Parsed {
  const value: TopicText = { title: '', kind: '책', summary: '', date: '', dueName: '', about: {}, refs: [], read: [], do: [], chapters: [] }, heads: number[] = []
  let bad: MergeCheck['bad'], named = false, c: PlanRow | undefined
  const no = (at: number, say: string) => { bad ??= { line: at, say } }
  const seen = new Set<string>()
  lines.forEach((raw, at) => {
    const s = raw.trim()
    if (!s) return
    const head = /^(##?)(?:\s+(.*))?$/.exec(s)
    if (head) {
      const title = unesc(head[2] ?? '')
      if (!title) no(at, t('제목이 비어 있습니다', 'The title is empty'))
      seen.clear()
      if (head[1] === '#') { if (named) no(at, t('주제 이름이 두 번 나옵니다. 장의 제목은 ##로 시작합니다', 'The topic name appears twice. Chapter titles start with ##')); if (c) no(at, t('주제 이름은 맨 위에 둡니다', 'The topic name goes first')); named = true; value.title = title } else { c = { title, group: '', state: '아직', goals: [], read: [], concepts: [], todo: [] }; value.chapters.push(c); heads.push(at) }
      return
    }
    const cut = s.indexOf(':'), name = s.slice(0, cut).trim(), rest = s.slice(cut + 1).trim()
    const about = c ? undefined : aboutNames.find(([, x]) => x === name)?.[0]
    const known = c ? [F.group, F.state, F.goal, F.read, F.concept, F.todo] : [F.kind, F.summary, F.date, F.dueName, F.ref, F.read, F.todo]
    if (cut < 0 || (!known.includes(name) && !about)) { no(at, cut < 0 ? t('「이름: 값」 꼴이 아닙니다', 'This is not a "name: value" line') : t(`여기에 쓸 수 없는 칸입니다: ${name}`, `This field does not belong here: ${name}`)); return }
    if (!LISTS.includes(name) && !about) { if (seen.has(name)) no(at, t(`「${name}」이 두 번 나옵니다`, `"${name}" appears twice`)); seen.add(name) }
    if (!rest) { if (c && name === F.state) no(at, t('상태가 비어 있습니다', 'The state is empty')); return }
    if (about) { value.about[about] = joinItems([...splitItems(value.about[about] ?? ''), unesc(rest)]); return }
    const check = /^\[( |x|X)?\]\s*(.*)$/.exec(rest), done = !!check?.[1]?.trim(), body = (check?.[2] ?? rest).split(SEP), [first = '', ...more] = body
    const url = more.find((x) => /^<.*>$/.test(x.trim())), other = more.filter((x) => x !== url), key = /^@(\S+)$/.exec(first.trim())?.[1]
    const item = { ...(key ? { key } : { text: unesc(first) }), ...(url && { url: unesc(url.trim().slice(1, -1)) }) }
    switch (name) {
      case F.kind: { const k = STUDY_KINDS.find((x) => x === rest); if (k) value.kind = k; else no(at, t(`종류는 ${STUDY_KINDS.join(' · ')} 가운데 하나입니다`, `Kind is one of ${STUDY_KINDS.join(', ')}`)); break }
      case F.summary: value.summary = unesc(rest); break
      case F.date: if (/^\d{4}-\d{2}-\d{2}$/.test(rest)) value.date = rest; else no(at, t('날짜는 2027-01-31처럼 적습니다', 'Write dates like 2027-01-31')); break
      case F.dueName: value.dueName = unesc(rest); break
      case F.ref: value.refs.push({ ...item, ...(other[0] && { use: unesc(other[0]) }) }); break
      case F.read: (c ?? value).read.push({ ...item, ...(other[0] && { at: unesc(other[0]) }), done }); break
      case F.todo: { const d = { text: unesc(body.join(SEP)), done }; if (c) c.todo.push(d); else value.do.push(d); break }
      case F.group: c!.group = unesc(rest); break
      case F.state: { const st = STUDY_STATES.find((x) => x === rest); if (st) c!.state = st; else no(at, t(`상태는 ${STUDY_STATES.join(' · ')} 가운데 하나입니다`, `State is one of ${STUDY_STATES.join(', ')}`)); break }
      case F.goal: c!.goals.push(unesc(rest)); break
      case F.concept: c!.concepts.push({ id: unesc(body.join(SEP)), done }); break
    }
  })
  if (!named) no(0, t('맨 위에 「# 주제 이름」이 있어야 합니다', 'The first line must be "# topic name"'))
  if (value.dueName && !value.date) no(lines.findIndex((x) => x.startsWith(`${F.dueName}:`)), t('끝낼 날 없이 그날의 이름만 있습니다', 'There is a name for the day but no date'))
  return { value, heads, ...(bad && { bad }) }
}

/**
 * 결과의 장마다 저장본의 몇 번째 장인가: 공부한 날과 앱이 모르는 칸을 이어받을 곳이다.
 * 제목이 같은 것부터, 그다음 같은 자리에서 제목만 바뀐 것. 둘 다 아니면 새 장이다 (짐작해 잇지 않는다)
 */
export function chaptersWas(titles: string[], heads: number[], now: string[], partAt: PartAt): (number | undefined)[] {
  const at = heads.map((h) => { const p = partAt(h); return p === undefined || p === 0 ? undefined : p - 1 }), used = new Set<number>(), out = titles.map((): number | undefined => undefined)
  const take = (i: number, k: number | undefined) => { if (k === undefined || used.has(k) || out[i] !== undefined) return; used.add(k); out[i] = k }
  titles.forEach((x, i) => { if (at[i] !== undefined && now[at[i]!] === x) take(i, at[i]) })
  titles.forEach((x, i) => { if (out[i] === undefined) { const k = now.findIndex((y, j) => y === x && !used.has(j)); take(i, k < 0 ? undefined : k) } })
  titles.forEach((_, i) => take(i, at[i]))
  return out
}

const topicScope = (id: string) => `study-topic:${id}`, outlineScope = (id: string) => `study-outline:${id}`, aboutScope = (id: string) => `study-about:${id}`
const FIELDS = ['title', 'summary', 'date', 'dueName'] as const

/** 이 주제에 남은 내 초안을 지금 저장본 위에 얹어, 연 때의 글과 내 글을 만든다 */
function overlay(now: StudyBook): { base: TopicText; mine: TopicText; was(i: number): number | undefined; draft: string } | null {
  const text = textOf(now), base = { ...text }, mine = { ...text }, tag: unknown[] = []
  for (const k of FIELDS) { const d = keptEntry<string>(topicScope(now.id), k); if (d) { base[k] = d.base; mine[k] = d.value.trim(); tag.push(k, d) } }
  if (!mine.date) mine.dueName = ''
  const about = keptEntry<Record<string, string>>(aboutScope(now.id), 'about')
  if (about) { base.about = about.base; mine.about = about.value; tag.push('about', about) }
  const rows = keptEntry<OutlineDraft[]>(outlineScope(now.id), 'rows'), fresh = keptEntry<string>(outlineScope(now.id), 'text')
  let was = (i: number): number | undefined => i
  if (rows?.base.length) {
    base.chapters = rows.base.map(planRow); mine.chapters = rows.value.filter((r) => r.title.trim()).map(planRow)
    const at = rows.value.filter((r) => r.title.trim()).map((r) => r.was)
    was = (i) => at[i]; tag.push('rows', rows.base.map(planRow), mine.chapters, at)
  } else if (fresh?.value.trim()) {
    base.chapters = []; mine.chapters = parseOutline(fresh.value).map((c) => planRow({ ...c, group: c.group ?? '' }))
    was = () => undefined; tag.push('text', fresh)
  }
  return tag.length ? { base, mine, was, draft: JSON.stringify(tag) } : null
}

/** 초안과 저장본이 같은 칸을 다르게 고쳤나 (병합 편집기를 열어야 하나). 겹치지 않으면 창의 저장이 저절로 합친다 */
function clashes(now: StudyBook): boolean {
  const o = overlay(now)
  if (!o) return false
  const text = textOf(now), pick = ({ title, summary, date, dueName }: TopicText) => ({ title, summary, date, dueName })
  return mergeFields(pick(o.base), pick(o.mine), pick(text)).clash.length > 0 || mergeFields(o.base.about, o.mine.about, text.about).clash.length > 0
    || mergeRows(o.base.chapters, o.mine.chapters.map((row, i) => { const was = o.was(i); return { ...(was !== undefined && { was }), row } }), text.chapters, (r) => r.title).clash.length > 0
}

const fieldOf = (s: string) => (/^##?\s/.test(s) ? '#' : s.slice(0, s.indexOf(':') + 1))
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function studyMergeFile(id: string, title: string): MergeFile {
  let last: StudyBook | null = null
  return {
    key: `study:${id}`, title, chip: { kind: 'study' }, path: `study/${id}.yaml`, talk: { rid: LIBRARY_RID },
    rule: { sameField: (a, b) => !!a.trim() && fieldOf(a) === fieldOf(b) },
    // 한 번만 적는 칸(상태 · 이름 …)은 둘 중 하나다. 목록의 줄과 통째로 더한 장은 둘 다 넣을 수 있다
    both: (c) => [...c.now, ...c.mine].every((x) => LISTS.some((n) => x.startsWith(`${n}:`)) || aboutNames.some(([, n]) => x.startsWith(`${n}:`))) || (!c.base.length && [c.now, c.mine].every((x) => x[0]?.startsWith('## '))),
    head: (x) => /^##?\s/.test(x),
    async read() {
      const now = await studyApi.get(id)
      last = now
      const o = overlay(now)
      return o && { hash: now.hash, draft: o.draft, sides: { base: partsOf(o.base), now: partsOf(textOf(now)), mine: partsOf(o.mine, o.was) } }
    },
    about: async () => ({ saved: savedBy(await studyApi.saved(id)), mine: keptTimes([topicScope(id), outlineScope(id), aboutScope(id)]) }),
    check(lines, partAt) {
      const p = parseTopic(lines)
      if (p.bad) return { bad: p.bad }
      const now = last?.chapters.map((c) => c.title) ?? [], was = chaptersWas(p.value.chapters.map((c) => c.title), p.heads, now, partAt)
      const fresh = was.filter((x) => x === undefined).length, gone = now.length - (was.length - fresh), named = was.filter((k, i) => k !== undefined && now[k] !== p.value.chapters[i]!.title).length
      const note = [named && t(`장 이름 변경 ${named}`, `${named} chapter${named > 1 ? 's' : ''} renamed`), fresh && t(`새 장 ${fresh}`, `${fresh} new chapter${fresh > 1 ? 's' : ''}`), gone && t(`삭제되는 장 ${gone}`, `${gone} chapter${gone > 1 ? 's' : ''} removed`)].filter(Boolean).join(' · ')
      return note ? { note } : {}
    },
    async save(lines, partAt, hash) {
      const now = await studyApi.get(id)
      if (now.hash !== hash) return false
      const { value: v, heads, bad } = parseTopic(lines), was = textOf(now)
      if (bad) throw new Error(bad.say)
      const at = chaptersWas(v.chapters.map((c) => c.title), heads, now.chapters.map((c) => c.title), partAt)
      const sameAbout = (k: (typeof STUDY_ABOUT)[number]) => same(splitItems(v.about[k] ?? ''), splitItems(was.about[k] ?? ''))
      const patch: Save = {
        ...(v.title !== was.title && { title: v.title }), ...(v.kind !== was.kind && { kind: v.kind }), ...(v.summary !== was.summary && { summary: v.summary }),
        ...((v.date !== was.date || v.dueName !== was.dueName) && { due: v.date ? { date: v.date, ...(v.dueName && { name: v.dueName }) } : null }),
        ...(!aboutNames.every(([k]) => sameAbout(k)) && { about: Object.fromEntries(aboutNames.map(([k]) => [k, sameAbout(k) ? now.about[k] ?? [] : splitItems(v.about[k] ?? '')])) }),
        ...(!same(v.refs.map((r) => [r.key, r.text, r.url, r.use]), was.refs.map((r) => [r.key, r.text, r.url, r.use])) && { refs: v.refs }),
        ...(!same(v.read.map(readLine), was.read.map(readLine)) && { read: v.read }), ...(!same(v.do, was.do) && { do: v.do }),
        ...((!same(v.chapters.map(chapterLines), was.chapters.map(chapterLines)) || at.some((k, i) => k !== i)) && {
          chapters: v.chapters.map((c, i) => ({ ...(at[i] !== undefined && { was: at[i] }), title: c.title, ...(c.group && { group: c.group }), state: c.state, goals: c.goals, read: c.read.map(({ label: _, ...r }) => r), concepts: c.concepts, do: c.todo })),
        }),
      }
      if (Object.keys(patch).length) {
        try { await studyApi.save(id, { ...patch, baseHash: hash }) } catch (e) { if (e instanceof ConflictError) return false; throw e }
      }
      for (const scope of [topicScope(id), outlineScope(id), aboutScope(id)]) forgetKept(scope)
      studyChanged()
      return true
    },
  }
}

/** 이 주제와, 초안이 남아 저장본과 충돌한 다른 주제들. 지웠거나 읽지 못한 주제는 뺀다 (초안은 남는다) */
export async function studyMergeFiles(book: { id: string; title: string }): Promise<MergeFile[]> {
  const ids = new Set(['study-topic:', 'study-outline:', 'study-about:'].flatMap((p) => keptScopes(p).map((s) => s.slice(p.length))))
  ids.delete(book.id); ids.delete('')
  const others = await Promise.all([...ids].filter((x) => !x.startsWith('_')).map((id) => studyApi.get(id).then((b) => (clashes(b) ? studyMergeFile(b.id, b.title) : null), () => null)))
  return [studyMergeFile(book.id, book.title), ...others.filter((f) => f !== null)]
}
