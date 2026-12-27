import fs from 'node:fs'
import path from 'node:path'
import { isAuthorOf, nameKey, oldPersonId, type Person } from '@rw/core'
import type { NewPaper, S2Author } from '@rw/core/contract/network'
import { paperFetch } from './paperAdd.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'

/**
 * 사람 페이지의 새 논문 (10/19 결정 "사람 페이지", 시안 2026-10-19-pdf-records-people 4절).
 * Semantic Scholar 저자 ID가 있으면 그 ID로(동명이인이 섞이지 않음), 없으면 arXiv에서 이름 · 다른 이름으로 최근 90일 논문을 찾는다.
 * 결과는 앱 설정 폴더의 people-papers.json에 사람마다 두고 하루에 한 번만 다시 찾는다. 본 논문 · 제외한 논문도 거기에 둔다.
 */

export const NEW_PAPER_DAYS = 90
export const NEW_PAPER_EVERY_MS = 24 * 60 * 60_000

type Found = Omit<NewPaper, 'fresh' | 'inLibrary'>
interface Entry { at: number; source: 's2' | 'arxiv'; key: string; papers: Found[]; seen: string[]; hidden: string[]; error?: string }
type Cache = Record<string, Entry>

/** 실패하면 하루가 아니라 한 시간 뒤에 다시 찾는다 */
const RETRY_AFTER_MS = 60 * 60_000
/** Semantic Scholar는 키 없이 쓰면 모두가 같은 몫을 나눠 써서 429(요청이 많음)가 잦다: 조금씩 기다렸다 두 번 더 */
let s2Wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export function useS2Wait(f: (ms: number) => Promise<unknown>): void { s2Wait = f }
async function s2Fetch(url: string): Promise<Response> {
  for (const ms of [1500, 4000]) {
    const res = await paperFetch(url)
    if (res.status !== 429) return res
    await s2Wait(ms)
  }
  return paperFetch(url)
}
const s2Error = (status: number, what: 'fetch' | 'search') => new Error(status === 429
  ? t('Semantic Scholar에 요청이 많아 지금은 받지 못했습니다. 잠시 뒤 다시 해 보세요', 'Semantic Scholar is busy right now. Try again in a moment')
  : what === 'fetch' ? t(`Semantic Scholar에서 받지 못했습니다 (${status})`, `Could not fetch from Semantic Scholar (${status})`) : t(`Semantic Scholar에서 찾지 못했습니다 (${status})`, `Could not search Semantic Scholar (${status})`))

const fileOf = (configDir: string) => path.join(configDir, 'people-papers.json')
export function readPeoplePapers(configDir: string): Cache {
  try { return JSON.parse(fs.readFileSync(fileOf(configDir), 'utf8')) as Cache } catch { return {} }
}
function writePeoplePapers(configDir: string, cache: Cache): void {
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(fileOf(configDir), JSON.stringify(cache, null, 1))
}

/** 무엇으로 찾는지: 바뀌면(ID를 고르거나 이름을 고치면) 하루를 기다리지 않고 다시 찾는다 */
const searchKey = (p: Person) => (p.s2 ? `s2:${p.s2}` : `arxiv:${[p.name, ...(p.aliases ?? [])].join('|')}`)
const since = (days: number, now: number) => new Date(now - days * 24 * 60 * 60_000).toISOString().slice(0, 10)
const xmlText = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

async function fromS2(id: string, now: number): Promise<Found[]> {
  // 저자의 논문은 최근 것부터 온다. 많이 쓴 사람도 최근 90일은 앞 100편 안에 든다
  const res = await s2Fetch(`https://api.semanticscholar.org/graph/v1/author/${encodeURIComponent(id)}/papers?fields=title,externalIds,publicationDate,year,authors,url&limit=100`)
  if (!res.ok) throw s2Error(res.status, 'fetch')
  const body = await res.json() as { data?: { paperId: string; title?: string; publicationDate?: string | null; externalIds?: { ArXiv?: string; DOI?: string } | null; authors?: { name: string }[]; url?: string }[] }
  const from = since(NEW_PAPER_DAYS, now)
  return (body.data ?? []).filter((p) => p.title && p.publicationDate && p.publicationDate >= from).map((p) => ({
    id: p.externalIds?.ArXiv ? `arxiv:${p.externalIds.ArXiv}` : `s2:${p.paperId}`,
    title: p.title!, date: p.publicationDate!, authors: (p.authors ?? []).map((a) => a.name),
    ...(p.externalIds?.ArXiv && { arxiv: p.externalIds.ArXiv }), ...(p.externalIds?.DOI && { doi: p.externalIds.DOI }),
    url: p.externalIds?.ArXiv ? `https://arxiv.org/abs/${p.externalIds.ArXiv}` : p.url ?? `https://www.semanticscholar.org/paper/${p.paperId}`,
  }))
}

async function fromArxiv(person: Person, now: number): Promise<Found[]> {
  // arXiv 저자 검색은 "성_이름첫글자" 꼴. 이름 · 다른 이름마다 OR로 묶고, 받은 뒤 같은 사람 기준(isAuthorOf)으로 한 번 더 거른다
  // 한글처럼 로마자가 아닌 성은 arXiv가 찾지 못한다: 빈 "au:"를 보내면 다른 이름까지 통째로 400으로 거절된다 (12/27)
  const keys = [...new Set([person.name, ...(person.aliases ?? [])].map(nameKey).map((k) => ({ ...k, family: k.family.replace(/[^a-z-]/g, '').replace(/-/g, '_') })).filter((k) => /[a-z]/.test(k.family))
    .map((k) => `au:${k.family}${/[a-z]/.test(k.initial) ? `_${k.initial}` : ''}`))]
  if (!keys.length) return []
  const q = keys.join(' OR ')
  const res = await paperFetch(`https://export.arxiv.org/api/query?search_query=${encodeURIComponent(q)}&sortBy=submittedDate&sortOrder=descending&max_results=40`)
  if (!res.ok) throw new Error(t(`arXiv에서 찾지 못했습니다 (${res.status})`, `Could not search arXiv (${res.status})`))
  const from = since(NEW_PAPER_DAYS, now)
  const out: Found[] = []
  for (const m of (await res.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = m[1]!
    const arxiv = /<id>\s*https?:\/\/arxiv\.org\/abs\/([^<\s]+?)(?:v\d+)?\s*<\/id>/.exec(entry)?.[1]
    const title = /<title[^>]*>([\s\S]*?)<\/title>/.exec(entry)?.[1]
    const date = /<published>(\d{4}-\d{2}-\d{2})/.exec(entry)?.[1]
    if (!arxiv || !title || !date || date < from) continue
    const authors = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((a) => xmlText(a[1]!))
    if (!isAuthorOf(person, authors.join(' and '))) continue
    const doi = /<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/.exec(entry)?.[1]
    out.push({ id: `arxiv:${arxiv}`, title: xmlText(title), date, authors, arxiv, ...(doi && { doi: xmlText(doi) }), url: `https://arxiv.org/abs/${arxiv}` })
  }
  return out
}

/** 이 사람의 새 논문을 (하루가 지났거나 찾는 법이 바뀌었으면) 다시 찾아 저장한다. 실패해도 지난 결과는 남긴다 */
export async function refreshPersonPapers(configDir: string, id: string, person: Person, { force = false, now = Date.now() } = {}): Promise<Entry> {
  const cache = readPeoplePapers(configDir)
  const old = cache[id]
  const key = searchKey(person)
  if (old && old.key === key && !force && now - old.at < NEW_PAPER_EVERY_MS) return old
  const source = person.s2 ? 's2' : 'arxiv'
  let next: Entry
  try {
    const papers = (person.s2 ? await fromS2(person.s2, now) : await fromArxiv(person, now)).sort((a, b) => b.date.localeCompare(a.date))
    // 처음 찾을 때 나온 논문은 "새것"으로 띄우지 않는다 (이미 아는 논문일 테니 본 것으로)
    const seen = old && old.key === key ? old.seen : papers.map((p) => p.id)
    next = { at: now, source, key, papers, seen, hidden: old?.hidden ?? [] }
  } catch (e) {
    next = { ...(old ?? { papers: [], seen: [], hidden: [] }), at: now - NEW_PAPER_EVERY_MS + RETRY_AFTER_MS, source, key, error: (e as Error).message }
  }
  const latest = readPeoplePapers(configDir)
  // 찾는 동안 누른 "본 것으로" · 제외 · 복원을 잃지 않게 지금 파일의 것을 합친다
  const current = latest[id]
  if (current) next = { ...next, hidden: current.hidden }
  if (current && current.key === key) next = { ...next, seen: [...new Set([...next.seen, ...current.seen])] }
  latest[id] = next
  writePeoplePapers(configDir, latest)
  return next
}

/** 본 것으로 · 제외 · 복원 */
export function markPapers(configDir: string, id: string, change: { seen?: true; hide?: string; show?: string }): void {
  const cache = readPeoplePapers(configDir)
  const e = cache[id]
  if (!e) return
  if (change.seen) e.seen = [...new Set([...e.seen, ...e.papers.map((p) => p.id)])]
  if (change.hide && !e.hidden.includes(change.hide)) e.hidden.push(change.hide)
  if (change.show) e.hidden = e.hidden.filter((x) => x !== change.show)
  writePeoplePapers(configDir, cache)
}

/** 보지 않은 새 논문 수 (숨긴 것 빼고) */
export const freshCount = (e: Entry | undefined): number => (e ? e.papers.filter((p) => !e.seen.includes(p.id) && !e.hidden.includes(p.id)).length : 0)

/** Semantic Scholar 저자 찾기 (사람 고치기 창) */
export async function searchS2Authors(query: string): Promise<S2Author[]> {
  const res = await s2Fetch(`https://api.semanticscholar.org/graph/v1/author/search?query=${encodeURIComponent(query)}&fields=name,affiliations,paperCount,papers.title&limit=8`)
  if (!res.ok) throw s2Error(res.status, 'search')
  const body = await res.json() as { data?: { authorId: string; name: string; affiliations?: string[]; paperCount?: number; papers?: { title?: string }[] }[] }
  return (body.data ?? []).map((a) => ({ id: a.authorId, name: a.name, affiliations: a.affiliations ?? [], paperCount: a.paperCount ?? 0, ...(a.papers?.[0]?.title && { sample: a.papers[0].title }) }))
}

/** 사람 사진: 앱 설정 폴더 people/<id>.jpg (화면이 작게 줄여 보낸다) */
export const photoFile = (configDir: string, id: string) => path.join(configDir, 'people', `${id.replace(/[^a-z0-9가-힣-]/g, '')}.jpg`)
/**
 * 이름을 고쳐 id가 바뀐 사람의 사진 · 새 논문 기록을 옮긴다.
 * 새 id에 남아 있던 것은 네트워킹에서 뺀 사람의 것이다(같은 이름의 사람이 있으면 저장을 거절한다): 옛 id와 맞바꿔, 남의 사진이 보이지도 지워지지도 않게 한다
 */
export function movePerson(configDir: string, from: string, to: string): void {
  const [a, b] = [photoFile(configDir, from), photoFile(configDir, to)]
  if (a === b) return
  // 옮길 것이 없어도 새 id에 남은 것은 비켜 놓는다: 그대로 두면 뺀 사람의 사진이 이 사람에게 보인다
  const aside = `${b}.old`, had = fs.existsSync(b)
  if (had) fs.renameSync(b, aside)
  if (fs.existsSync(a)) fs.renameSync(a, b)
  if (had) fs.renameSync(aside, a)
  const cache = readPeoplePapers(configDir), mine = cache[from], old = cache[to]
  if (!mine && !old) return
  if (mine) cache[to] = mine
  else delete cache[to]
  if (old) cache[from] = old
  else delete cache[from]
  writePeoplePapers(configDir, cache)
}
/**
 * 프로필을 합쳐 없어진 id(gone)의 사진 · 새 논문 기록을 남는 id(kept)에 모은다 (12/27). 사진은 남는 쪽에 없을 때만 옮긴다.
 * 한쪽에서 제외했어도 다른 쪽에 보이던 새 논문은 이 사람의 것이라 다시 보인다
 */
export function mergePersonFiles(configDir: string, gone: string, kept: string): void {
  const [from, to] = [photoFile(configDir, gone), photoFile(configDir, kept)]
  if (from !== to && fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to)
  const cache = readPeoplePapers(configDir), g = cache[gone], k = cache[kept]
  if (!g) return
  if (k) {
    const shown = new Set([g, k].flatMap((e) => e.papers.filter((p) => !e.hidden.includes(p.id)).map((p) => p.id)))
    const papers = [...new Map([...g.papers, ...k.papers].map((p) => [p.id, p])).values()].sort((a, b) => b.date.localeCompare(a.date))
    cache[kept] = { ...k, papers, seen: [...new Set([...k.seen, ...g.seen])], hidden: [...new Set([...k.hidden, ...g.hidden])].filter((id) => !shown.has(id)) }
  } else cache[kept] = g
  delete cache[gone]
  writePeoplePapers(configDir, cache)
}
/**
 * 12/26 전의 id로 저장한 사진 · 새 논문을 지금 id로 옮긴다. 옛 id를 쓰는 사람이 하나일 때만 옮긴다: 둘이면 누구의 것인지 모른다.
 * 이 컴퓨터에서 한 번만 하고 표시를 남긴다: 켤 때마다 하면 뺀 사람의 사진이 나중에 더한 사람에게 붙는다 ("A"를 빼고 "李 A"를 더한 뒤 다시 켤 때)
 */
export function moveOldIds(configDir: string, people: { id: string; name: string }[]): void {
  const done = path.join(configDir, 'people', '.ids-moved')
  if (fs.existsSync(done)) return
  const ids = new Set(people.map((p) => p.id)), cache = readPeoplePapers(configDir)
  for (const p of people) {
    const old = oldPersonId(p.name)
    if (old === p.id || ids.has(old) || people.some((x) => x !== p && oldPersonId(x.name) === old)) continue
    if (photoStamp(configDir, p.id) === undefined && !cache[p.id] && (photoStamp(configDir, old) !== undefined || cache[old])) movePerson(configDir, old, p.id)
  }
  fs.mkdirSync(path.dirname(done), { recursive: true })
  fs.writeFileSync(done, '')
}
export function photoStamp(configDir: string, id: string): number | undefined {
  try { return Math.round(fs.statSync(photoFile(configDir, id)).mtimeMs) } catch { return undefined }
}
