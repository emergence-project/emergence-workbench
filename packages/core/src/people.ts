import { PEOPLE_LIMITS } from './profileLimits.js'

/**
 * 네트워킹의 사람 (10/4 피드백 "사이드 바에 사람들을 두자 … 사람마다 개별 페이지").
 * 저자와 소속(authors)에 있는 사람은 저절로 들어오고, 관심 있는 연구자를 따로 더할 수 있다 (앱 설정 config.yaml의 people:).
 * 사람 페이지의 논문은 우선 노트 참고 문헌(bib)에서 그 사람이 저자인 항목만 모은다. arXiv 새 논문은 나중에.
 */
export interface Person {
  name: string
  /** bib에 다르게 적힌 이름 (예: "A. E. Example") */
  aliases?: string[]
  /** 한 줄 메모 (예: 소속, 관심 주제) */
  note?: string
  /** 연구 분야 이름표 (예: "그래프 이론", "조합론"). 네트워킹 첫 화면에서 분야별로 묶는다 (10/4 14:46 피드백) */
  tags?: string[]
  /** 즐겨찾기: 네트워킹 첫 화면에서 맨 앞에 둔다 (10/4 16:19 피드백) */
  star?: boolean
  /**
   * 소속 (첫째가 주소속, 나머지는 보조 소속), 이메일, 홈페이지 (10/4 18:55 "사람 프로필: 소속·이메일").
   * 저자와 소속(authors)에 있는 사람은 소속·이메일을 그쪽에서 읽으므로 여기에 두지 않는다.
   */
  affiliations?: string[]
  email?: string
  /** 그 밖의 이메일 (10/4 20:53) */
  emails?: string[]
  homepage?: string
  /** Semantic Scholar 저자 ID (10/19 사람 페이지): 있으면 새 논문을 이 ID로 찾는다(동명이인이 섞이지 않음), 없으면 arXiv 이름 검색 */
  s2?: string
  /** 이 사람 논문이 아니라고 뺀 참고 문헌의 논문 (paperKeys의 값 하나). 이름만으로는 동명이인의 논문이 섞인다 (12/27 피드백) */
  excluded?: string[]
}

const { list: MAX_PEOPLE, line: MAX_LINE, excluded: MAX_EXCLUDED } = PEOPLE_LIMITS

const oneLine = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE) : '')

export function normalizePeople(raw: unknown): Person[] {
  if (!Array.isArray(raw)) return []
  const out: Person[] = []
  for (const r of raw.slice(0, MAX_PEOPLE)) {
    if (!r || typeof r !== 'object') continue
    const p = r as Record<string, unknown>
    const name = oneLine(p.name)
    if (!name || out.some((x) => personId(x.name) === personId(name))) continue
    const aliases = Array.isArray(p.aliases) ? p.aliases.map(oneLine).filter(Boolean).slice(0, PEOPLE_LIMITS.aliases) : []
    const note = oneLine(p.note)
    const tags = Array.isArray(p.tags) ? [...new Set(p.tags.map(oneLine).filter(Boolean))].slice(0, PEOPLE_LIMITS.tags) : []
    const affiliations = Array.isArray(p.affiliations) ? p.affiliations.map(oneLine).filter(Boolean).slice(0, PEOPLE_LIMITS.affiliations) : []
    const email = oneLine(p.email)
    const emails = Array.isArray(p.emails) ? [...new Set(p.emails.map(oneLine).filter((e) => e && e !== email))].slice(0, PEOPLE_LIMITS.emails) : []
    const homepage = /^https?:\/\//i.test(oneLine(p.homepage)) ? oneLine(p.homepage) : ''
    const s2 = /^\d{1,15}$/.test(oneLine(p.s2)) ? oneLine(p.s2) : ''
    const excluded = Array.isArray(p.excluded) ? [...new Set(p.excluded.map(oneLine).filter(Boolean))].slice(-MAX_EXCLUDED) : []
    out.push({
      name, ...(aliases.length && { aliases }), ...(note && { note }), ...(tags.length && { tags }), ...(p.star === true && { star: true }),
      ...(affiliations.length && { affiliations }), ...(email && { email }), ...(email && emails.length && { emails }), ...(homepage && { homepage }), ...(s2 && { s2 }), ...(excluded.length && { excluded }),
    })
  }
  return out
}

/** 논문 하나를 가리키는 값들 (arXiv 번호 · DOI · 제목). 첫째를 적어 두고, 하나라도 같으면 같은 논문으로 본다: 나중에 bib에 DOI가 더해져도 이어진다 */
export function paperKeys(p: { eprint?: string; doi?: string; title?: string; key?: string }): string[] {
  const norm = (s = '') => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const keys = ([['arxiv', p.eprint], ['doi', p.doi], ['title', p.title]] as const).map(([k, v]) => [k, norm(v)] as const).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`.slice(0, MAX_LINE))
  return keys.length ? keys : [`key:${p.key ?? ''}`]
}

/** 같은 사람일 근거 (프로필 합치기 창이 먼저 보이는 차례). 한글 이름과 영문 이름은 이름으로 알 수 없다 */
type Same = Pick<Person, 'name' | 'aliases' | 'email' | 'emails' | 's2'>
export function sameReason(a: Same, b: Same): 'email' | 's2' | 'name' | null {
  const mails = (p: Same) => [p.email, ...(p.emails ?? [])].filter((m): m is string => !!m).map((m) => m.toLowerCase())
  if (mails(a).some((m) => mails(b).includes(m))) return 'email'
  if (a.s2 && a.s2 === b.s2) return 's2'
  const keys = (p: Same) => [p.name, ...(p.aliases ?? [])].map(nameKey).filter((k) => k.family && k.initial).map((k) => `${k.family}|${k.initial}`)
  return keys(a).some((k) => keys(b).includes(k)) ? 'name' : null
}

type AuthorLike = { name: string; email?: string; emails?: string[]; corresponding?: boolean; affiliations: string[] }
export type MergeResult = { authors: AuthorLike[]; people: Person[]; lost: boolean }

/**
 * 한 사람의 프로필 둘을 하나로 (12/27 피드백: 한글 이름과 영문 이름으로 같은 사람이 둘). 앞(a)의 값이 먼저다.
 * 둘 중 하나라도 저자면 저자로 남고, 목록에서는 앞에 있던 자리를 지킨다(첫 저자가 "나"로 읽힌다).
 * 하나만 둘 수 있는 홈페이지 · Semantic Scholar ID가 서로 다르면 뒤의 것을 메모에 적는다. 개수 제한에 걸려 잃는 것이 있으면 lost.
 */
export function mergePeople(authors: AuthorLike[], people: Person[], a: string, b: string, name: string, excluded: string[] = []): MergeResult {
  const at = <T extends { name: string }>(list: T[], id: string) => list.find((x) => personId(x.name) === id)
  const [a1, a2, p1, p2] = [at(authors, a), at(authors, b), at(people, a), at(people, b)]
  const uniq = (list: (string | undefined)[], key = (s: string) => s.toLowerCase()) => {
    const seen = new Set<string>()
    return list.filter((s): s is string => !!s && !seen.has(key(s)) && !!seen.add(key(s)))
  }
  // 저자인 사람의 소속 · 이메일은 저자 쪽이 정본이다
  const [one, two] = [a1 ?? p1, a2 ?? p2]
  const affiliations = uniq([...(one?.affiliations ?? []), ...(two?.affiliations ?? [])])
  const [email, ...emails] = uniq([one?.email, ...(one?.emails ?? []), two?.email, ...(two?.emails ?? [])])
  const contact = { ...(email && { email }), ...(emails.length && { emails }) }
  const isAuthor = !!(a1 ?? a2)
  const spare = [p1?.homepage && p2?.homepage && p1.homepage !== p2.homepage && p2.homepage, p1?.s2 && p2?.s2 && p1.s2 !== p2.s2 && `Semantic Scholar ${p2.s2}`]
  const note = uniq([p1?.note, p2?.note, ...spare.map((s) => s || undefined)]).join(' · ')
  const aliases = uniq([one?.name, two?.name, ...(p1?.aliases ?? []), ...(p2?.aliases ?? [])], personId).filter((n) => personId(n) !== personId(name))
  const tags = uniq([...(p1?.tags ?? []), ...(p2?.tags ?? [])])
  const homepage = p1?.homepage ?? p2?.homepage, s2 = p1?.s2 ?? p2?.s2
  const person: Person = {
    name, ...(aliases.length && { aliases }), ...(note && { note }), ...(tags.length && { tags }), ...((p1?.star || p2?.star) && { star: true }),
    ...(!isAuthor && { ...(affiliations.length && { affiliations }), ...contact }), ...(homepage && { homepage }), ...(s2 && { s2 }), ...(excluded.length && { excluded }),
  }
  const author: AuthorLike = { name, ...contact, ...((a1?.corresponding || a2?.corresponding) && { corresponding: true }), affiliations }
  const put = <T extends { name: string }>(list: T[], item: T): T[] => {
    const first = list.findIndex((x) => [a, b].includes(personId(x.name)))
    const rest = list.filter((x) => ![a, b].includes(personId(x.name)))
    return first < 0 ? [...rest, item] : [...rest.slice(0, first), item, ...rest.slice(first)]
  }
  const [kept] = normalizePeople([person])
  const nextPeople = put(people, person)
  const lost = JSON.stringify(kept) !== JSON.stringify(person) || (isAuthor && (affiliations.length > 10 || emails.length > 5)) || nextPeople.length > MAX_PEOPLE
  return { authors: isAuthor ? put(authors, author) : authors, people: nextPeople, lost }
}

/** 악센트와 LaTeX 꾸밈({\"o}, \'e …)을 뺀 소문자 */
function plain(s: string): string {
  return s
    .replace(/\\[a-zA-Z]+\s*/g, '').replace(/\\./g, '').replace(/[{}]/g, '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim()
}

/**
 * 주소와 사진 파일 이름에 쓰는 사람 id: "Ada E. Example" → "ada-e-example". 한글은 그대로 둔다(plain이 낱자로 풀어 놓으므로 다시 모은다).
 * 그 밖의 글자(한자 · 가나 · 키릴 …)는 글자 번호로 적는다("李雷" → "u674eu96f7"): 빼면 그런 이름이 모두 같은 id가 되어 둘째 사람을 더할 수 없다.
 */
export function personId(name: string): string {
  return plain(name).normalize('NFC')
    .replace(/[\p{L}\p{M}\p{N}]/gu, (c) => (/[a-z0-9가-힣]|\p{Script=Latin}/u.test(c) ? c : `u${c.codePointAt(0)!.toString(16)}`))
    .replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-|-$/g, '') || 'person'
}

/** 12/26 전에 쓰던 id. 그 이름으로 저장한 사진을 찾는 데만 쓴다 (서버 moveOldIds) */
export const oldPersonId = (name: string): string => plain(name).replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-|-$/g, '') || 'person'

/** 이름 하나를 성과 이름 첫 글자로: "Example, Ada E." · "Ada E. Example" → { family: "example", initial: "a" } */
export function nameKey(name: string): { family: string; initial: string } {
  const n = plain(name)
  if (n.includes(',')) {
    const [family, given = ''] = n.split(',', 2)
    return { family: family!.trim(), initial: given.trim().charAt(0) }
  }
  const parts = n.split(/\s+/).filter(Boolean)
  const family = parts.pop() ?? ''
  return { family, initial: (parts[0] ?? '').charAt(0) }
}

/** bib의 author 줄을 사람마다 나눈다 ("A and B and others") */
export function splitBibAuthors(author: string | undefined): string[] {
  if (!author) return []
  return author.split(/\s+and\s+/i).map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== 'others')
}

/** 이 사람이 bib author 줄의 저자 중 하나인가 (성이 같고, 이름 첫 글자가 있으면 그것도 같다) */
export function isAuthorOf(person: Person, author: string | undefined): boolean {
  const keys = [person.name, ...(person.aliases ?? [])].map(nameKey).filter((k) => k.family)
  return splitBibAuthors(author).some((a) => {
    const b = nameKey(a)
    return keys.some((k) => k.family === b.family && (!k.initial || !b.initial || k.initial === b.initial))
  })
}

const ORG = /universit|institut|college|school|academy|laborator|\blab\b|cent(er|re)|foundation|research|대학|연구소|연구원/i
const UNIT = /^(department|dept\.?|division|faculty|graduate school|school of|group|학과|학부)/i

/**
 * 소속 한 줄에서 기관 이름만: "Department of Mathematics, Example Institute of Science and Technology, Example City 00000, Exland"
 * → "Example Institute of Science and Technology". 기관 같은 조각이 없으면 첫 조각.
 */
export function orgOf(affiliation: string): string {
  const parts = affiliation.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return parts.find((s) => ORG.test(s) && !UNIT.test(s)) ?? parts.find((s) => ORG.test(s)) ?? parts[0] ?? ''
}

export interface PersonSuggestion {
  /** "이름 성" 꼴로 */
  name: string
  /** 이 사람이 저자인 논문 수 (같은 논문은 한 번) */
  count: number
  /** 참고 문헌에 다르게 적힌 이름 (더할 때 "다른 이름"으로 넣는다) */
  aliases?: string[]
}

const ACCENT: Record<string, string> = { "'": '\u0301', '"': '\u0308', '`': '\u0300', '^': '\u0302', '~': '\u0303' }

/** "Example, Ada E." → "Ada E. Example". bib 중괄호는 빼고 \\'e 같은 악센트는 é로 */
export function displayName(bibName: string): string {
  const n = bibName
    .replace(/\\(['"`^~])\{?([A-Za-z])\}?/g, (_m, a: string, c: string) => (c + ACCENT[a]).normalize('NFC'))
    .replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
  if (!n.includes(',')) return n
  const [family, given = ''] = n.split(',', 2)
  return `${given.trim()} ${family!.trim()}`.trim()
}

/**
 * 논문 저자 줄들에서 자주 나오는 사람 (10/4 16:56): 이미 있는 사람(known)은 빼고, min편 이상인 사람을 많은 순으로 limit명.
 * 같은 사람인지는 isAuthorOf와 같은 기준(성 + 이름 첫 글자)으로 본다.
 */
export function suggestPeople(authors: (string | undefined)[], known: Person[], min = 2, limit = 6): PersonSuggestion[] {
  const tally = new Map<string, { names: Map<string, number>; count: number }>()
  for (const line of authors) {
    const seen = new Set<string>()
    for (const a of splitBibAuthors(line)) {
      const k = nameKey(a.replace(/[{}]/g, ''))
      if (!k.family || !k.initial) continue
      const id = `${k.family}|${k.initial}`
      if (seen.has(id)) continue
      seen.add(id)
      const t = tally.get(id) ?? { names: new Map(), count: 0 }
      t.count++
      const shown = displayName(a)
      t.names.set(shown, (t.names.get(shown) ?? 0) + 1)
      tally.set(id, t)
    }
  }
  return [...tally.values()]
    .filter((t) => t.count >= min)
    .map((t) => {
      const [name, ...others] = [...t.names.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([n]) => n)
      return { name: name!, count: t.count, ...(others.length && { aliases: others.slice(0, 5) }) }
    })
    .filter((s) => !known.some((p) => isAuthorOf(p, s.name)))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit)
}
