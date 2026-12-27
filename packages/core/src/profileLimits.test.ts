import { describe, expect, it } from 'vitest'
import { normalizeAuthors, type Author } from './latex-setup.js'
import { normalizePeople, type Person } from './people.js'
import { AUTHOR_LIMITS as A, authorsOverLimit, PEOPLE_LIMITS as P, peopleOverLimit } from './profileLimits.js'

const many = (n: number, of = (i: number) => `v${i}`) => Array.from({ length: n }, (_, i) => of(i))

describe('사람과 노트 저자의 한도', () => {
  const full: Person = {
    name: 'n'.repeat(P.line), note: 'm'.repeat(P.line), aliases: many(P.aliases), tags: many(P.tags), affiliations: many(P.affiliations),
    email: 'a@b.c', emails: many(P.emails), homepage: `https://${'h'.repeat(P.line - 8)}`, excluded: many(P.excluded),
  }

  it('한도까지는 받고, 저장할 때 아무것도 잘리지 않는다', () => {
    expect(peopleOverLimit([full])).toBeNull()
    expect(normalizePeople([full])).toEqual([full])
    expect(peopleOverLimit(many(P.list).map((name) => ({ name })))).toBeNull()
    const author: Author = { name: 'A', email: 'a@b.c', emails: many(A.emails), affiliations: many(A.affiliations, (i) => `${i}`.padEnd(A.line, 'x')) }
    expect(authorsOverLimit([author])).toBeNull()
    expect(normalizeAuthors([author])).toEqual([author])
  })

  it('한 칸이라도 넘으면 어느 칸인지 말한다', () => {
    const over: [Partial<Person>, string][] = [
      [{ name: 'n'.repeat(P.line + 1) }, '이름'], [{ note: 'm'.repeat(P.line + 1) }, '한 줄 메모'], [{ homepage: `https://${'h'.repeat(P.line)}` }, '홈페이지'],
      [{ aliases: many(P.aliases + 1) }, '참고 문헌에 다르게 적힌 이름'], [{ tags: many(P.tags + 1) }, '주 연구 분야'], [{ affiliations: many(P.affiliations + 1) }, '소속'],
      [{ emails: many(P.emails + 1) }, '이메일'], [{ excluded: many(P.excluded + 1) }, '제외한 논문'],
    ]
    for (const [change, label] of over) expect(peopleOverLimit([{ ...full, ...change }])).toMatch(new RegExp(`^${label}: `))
    expect(peopleOverLimit(many(P.list + 1).map((name) => ({ name })))).toContain('100명까지')
    expect(authorsOverLimit(many(A.list + 1).map((name) => ({ name, affiliations: [] })))).toContain('30명까지')
    expect(authorsOverLimit([{ name: 'A', affiliations: ['x'.repeat(A.line + 1)] }])).toMatch(/^소속: /)
  })

  it('저장할 때 줄어드는 공백 · 빈 값 · 같은 값은 세지 않는다', () => {
    expect(peopleOverLimit([{ name: 'A', note: `a${' '.repeat(300)}b`, affiliations: [...many(P.affiliations), ' '], tags: many(20, () => 'same') }])).toBeNull()
  })
})
