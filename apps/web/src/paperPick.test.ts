import { describe, expect, it } from 'vitest'
import type { PaperRow } from './api'
import { hasWords, matchPaper } from './paperPick'

const paper: PaperRow = {
  key: 'new2018', subjects: [], subjectsHash: '', type: 'article', kind: 'paper', title: 'Über Graphs', authors: ['Schrödinger', 'Example'], year: '2018', venue: 'Journal of Samples',
  eprint: '0000.05022', doi: '10.0000/ABC.1', projects: [], autoProjects: [], pdf: { where: 'none' }, comments: 0, waiting: 0, answered: 0, added: 0,
}

describe('논문 화면의 찾기는 전역 검색과 같은 논문을 찾는다', () => {
  it.each(['schrodinger', 'Schrödinger', 'SCHRÖDINGER 2018', 'Schrödinger'.normalize('NFD'), 'uber graphs', 'journal samples', 'new2018', ''])('글: %s', (q) => { expect(matchPaper(paper, q)).toBe(true) })
  it.each(['10.0000/abc.1', 'doi:10.0000/abc.1', 'https://doi.org/10.0000/ABC.1', '0000.05022', 'arXiv:0000.05022', 'https://arxiv.org/abs/0000.05022v1', 'uber https://arxiv.org/pdf/0000.05022.pdf'])('번호: %s', (q) => { expect(matchPaper(paper, q)).toBe(true) })
  it.each(['schrodinger 2019', '10.0000/xyz', 'arXiv:0000.05023'])('맞지 않음: %s', (q) => { expect(matchPaper(paper, q)).toBe(false) })
  it.each(['RuCl3', 'alpha-RuCl3', 'RuCl$_3$', 'spin'])('수식이 든 제목: %s', (q) => { expect(matchPaper({ ...paper, title: '$\\alpha$-RuCl$_3$ and spin liquids' }, q)).toBe(true) })
  it('분류 · 프로젝트 이름도 악센트를 가리지 않고, 한글은 그대로 맞는다', () => {
    expect(hasWords('Erdős problems', 'erdos')).toBe(true)
    expect(hasWords('평면 그래프', '그래프')).toBe(true)
    expect(hasWords('평면 그래프', '격자')).toBe(false)
  })
})
