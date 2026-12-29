import { describe, expect, it } from 'vitest'
import type { PaperRow } from './api'
import { matchesSubject } from './api/subjects'
import { fieldChips, groupPapers } from './paperGroups'

const row = (key: string, ...subjects: string[]): PaperRow => ({ key, subjects, subjectsHash: 'h', type: 'article', kind: 'paper', title: key, authors: [], projects: [], autoProjects: [], pdf: { where: 'none' }, comments: 0, waiting: 0, answered: 0, added: 0 })
const fields = [
  { id: 'math', name: '수학', parent: null }, { id: 'math/graph', name: '그래프', parent: 'math' }, { id: 'math/algebra', name: '대수', parent: 'math' },
  { id: 'cs', name: '전산', parent: null }, { id: 'empty', name: '빈 분야', parent: null },
]
const papers = [row('a', 'cs'), row('b', 'math/graph', 'cs'), row('c', 'math/graph', 'math/algebra'), row('d', 'math'), row('e')]
const brief = (within?: string, rows = papers) => groupPapers(rows, fields, within, '없음')?.map((g) => [g.id, g.rows.map((p) => p.key).join('')])

describe('논문 카드의 분야별 묶음 (명세 153)', () => {
  it('전체 목록은 가장 위 분야로 많은 것부터, 분류 없는 논문은 맨 끝', () => {
    expect(brief()).toEqual([['math', 'bcd'], ['cs', 'ab'], ['', 'e']])
  })
  it('한 분야는 하위 분야로, 바로 붙은 논문은 그 분야 이름으로 맨 앞에', () => {
    expect(brief('math', papers.filter((p) => matchesSubject(p.subjects, 'math')))).toEqual([['math', 'd'], ['math/graph', 'bc'], ['math/algebra', 'c']])
  })
  it('하위 분야가 없으면 묶지 않고, 거르고 남은 것이 없는 묶음은 숨긴다', () => {
    expect(brief('cs')).toBeUndefined()
    expect(groupPapers(papers, fields, 'cs', '없음')).toBeNull()
    expect(brief(undefined, [papers[0]!])).toEqual([['cs', 'a']])
  })
  it('묶음 안은 받은 차례(고른 정렬)를 지킨다', () => {
    expect(brief(undefined, [...papers].reverse())?.[0]).toEqual(['math', 'dcb'])
  })
  it('거르지 않았을 때 묶음의 수 = 칩의 수 = 사이드바의 수(matchesSubject)', () => {
    const chips = fieldChips(papers, fields, undefined, '없음')
    expect(chips.map((c) => [c.id, c.n])).toEqual(groupPapers(papers, fields, undefined, '없음')!.map((g) => [g.id, g.rows.length]))
    for (const c of chips) expect(c.n).toBe(papers.filter((p) => matchesSubject(p.subjects, c.id)).length)
    expect(fieldChips(papers, fields, 'math', '없음').map((c) => [c.id, c.n])).toEqual([['math/graph', 2], ['math/algebra', 1]])
  })
  it('분류 없는 논문에 분류를 붙이면 그 분야로 옮겨 간다', () => {
    expect(brief(undefined, [...papers.slice(0, 4), row('e', 'cs')])).toEqual([['math', 'bcd'], ['cs', 'abe']])
  })
})
