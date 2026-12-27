/**
 * 사람 목록과 노트 저자의 한도 (12/27 피드백). normalizePeople · normalizeAuthors는 한도를 넘는 값을 말없이 자르므로,
 * 사용자가 적은 것을 저장하기 전에 여기서 먼저 보고, 넘는 것이 있으면 저장하지 않고 까닭을 보인다.
 * 이미 저장된 목록을 읽을 때는 쓰지 않는다: 파일을 손으로 고쳐 한도를 넘어도 앱은 열려야 한다.
 */
import { tr } from './i18n.js'
import type { Author } from './latex-setup.js'
import type { Person } from './people.js'

export const PEOPLE_LIMITS = { list: 100, line: 200, aliases: 10, tags: 10, affiliations: 5, emails: 5, excluded: 500 } as const
export const AUTHOR_LIMITS = { list: 30, line: 400, affiliations: 10, emails: 5 } as const

type Label = readonly [ko: string, en: string]

/** 저장할 때와 같게: 공백을 줄이고 빈 것은 세지 않는다 */
const tidy = (s = '') => s.replace(/\s+/g, ' ').trim()
const filled = (list: string[] = []) => list.map(tidy).filter(Boolean)

const longLine = (max: number, values: [Label, string | undefined][]): string | null => {
  for (const [[ko, en], v] of values) {
    const n = tidy(v).length
    if (n > max) return tr(`${ko}: ${max}자까지 저장할 수 있습니다 (지금 ${n}자)`, `${en}: up to ${max} characters can be saved (now ${n})`)
  }
  return null
}
const tooMany = ([ko, en]: Label, n: number, max: number): string | null =>
  n > max ? tr(`${ko}: ${max}개까지 저장할 수 있습니다 (지금 ${n}개)`, `${en}: up to ${max} can be saved (now ${n})`) : null

const NAME: Label = ['이름', 'Name'], EMAIL: Label = ['이메일', 'Email'], AFFILIATION: Label = ['소속', 'Affiliation']
const ALIAS: Label = ['참고 문헌에 다르게 적힌 이름', 'Other spellings in references'], FIELD: Label = ['주 연구 분야', 'Main research field']

/** 이메일은 첫째(email)와 나머지(emails)를 따로 저장하지만, 화면에서는 한 칸이라 합쳐서 센다 */
const mailsOver = (p: { email?: string; emails?: string[] }, max: number): string | null => {
  const email = tidy(p.email)
  return email ? tooMany(EMAIL, new Set([email, ...filled(p.emails)]).size, max + 1) : null
}

/** 네트워킹에 더한 사람 목록에서 한도를 넘어 잃을 첫 값의 까닭. 없으면 null */
export function peopleOverLimit(people: Person[]): string | null {
  const L = PEOPLE_LIMITS
  for (const p of people) {
    const over = longLine(L.line, [
      [NAME, p.name], [['한 줄 메모', 'One-line memo'], p.note], [['홈페이지', 'Homepage'], p.homepage], [EMAIL, p.email],
      ...(p.emails ?? []).map((v): [Label, string] => [EMAIL, v]), ...(p.affiliations ?? []).map((v): [Label, string] => [AFFILIATION, v]),
      ...(p.aliases ?? []).map((v): [Label, string] => [ALIAS, v]), ...(p.tags ?? []).map((v): [Label, string] => [FIELD, v]),
    ])
      ?? tooMany(ALIAS, filled(p.aliases).length, L.aliases)
      ?? tooMany(FIELD, new Set(filled(p.tags)).size, L.tags)
      ?? tooMany(AFFILIATION, filled(p.affiliations).length, L.affiliations)
      ?? mailsOver(p, L.emails)
      ?? tooMany(['제외한 논문', 'Excluded papers'], new Set(filled(p.excluded)).size, L.excluded)
    if (over) return over
  }
  return people.length > L.list
    ? tr(`네트워킹에는 ${L.list}명까지 저장할 수 있습니다 (지금 ${people.length}명)`, `Networking can save up to ${L.list} people (now ${people.length})`) : null
}

/** 노트 저자 목록에서 한도를 넘어 잃을 첫 값의 까닭. 없으면 null */
export function authorsOverLimit(authors: Author[]): string | null {
  const L = AUTHOR_LIMITS
  for (const a of authors) {
    const over = longLine(L.line, [
      [NAME, a.name], [EMAIL, a.email], ...(a.emails ?? []).map((v): [Label, string] => [EMAIL, v]), ...a.affiliations.map((v): [Label, string] => [AFFILIATION, v]),
    ])
      ?? tooMany(AFFILIATION, filled(a.affiliations).length, L.affiliations)
      ?? mailsOver(a, L.emails)
    if (over) return over
  }
  return authors.length > L.list
    ? tr(`노트 저자는 ${L.list}명까지 저장할 수 있습니다 (지금 ${authors.length}명)`, `Up to ${L.list} note authors can be saved (now ${authors.length})`) : null
}
