import { describe, expect, it } from 'vitest'
import type { StudyBookRow, StudyState } from './api'
import { nowOf, topicsOf } from './Study'

const part = (title: string, state: StudyState, ...days: string[]) => ({ title, state, days, notes: 0, todo: [], missing: [] })
const book = (id: string, parts: ReturnType<typeof part>[], subject?: string): StudyBookRow =>
  ({ id, title: id.toUpperCase(), kind: '책', ...(subject && { subject }), chapters: parts.length, done: parts.filter((p) => p.state === '끝').length, parts })

describe('공부 현황의 주제 (12/29)', () => {
  const books = [
    book('a', [part('A1', '아직')]),
    book('b', [part('B1', '끝', '2026-12-01'), part('B2', '아직')], 'Graphs'),
    book('c', [part('C1', '읽는 중', '2026-12-10'), part('C2', '읽는 중', '2026-12-20')], 'Graphs'),
    book('d', [part('D1', '끝', '2026-12-28')]),
  ]
  it('주제가 같은 책은 한 주제이고, 주제가 없는 책은 책 하나가 주제다. 마지막으로 공부한 주제부터 둔다', () => {
    expect(topicsOf(books).map((x) => [x.name, x.books.map((b) => b.id), x.last])).toEqual([['D', ['d'], '2026-12-28'], ['Graphs', ['b', 'c'], '2026-12-20'], ['A', ['a'], undefined]])
  })
  it('책의 이름이 다른 책의 주제와 같아도 섞지 않는다', () => {
    expect(topicsOf([book('x', [part('1', '아직')], 'Y'), book('y', [part('2', '아직')])])).toHaveLength(2)
  })
  it('지금 할 장은 마지막으로 공부한 읽는 중의 장이고, 없으면 아직인 첫 장, 모두 끝냈으면 없다', () => {
    const [d, g, a] = topicsOf(books)
    expect([nowOf(d!)?.p.title, nowOf(g!)?.p.title, nowOf(a!)?.p.title]).toEqual([undefined, 'C2', 'A1'])
  })
})
