// references.bib 읽기의 따옴표 값과, 검색 창에 붙여 넣은 arXiv · DOI 주소
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { parseBib } from './materials.js'
import { searchPapers } from './search.js'

const lib = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-bibsearch-'))
afterAll(() => fs.rmSync(lib, { recursive: true, force: true }))

describe('BibTeX의 따옴표 값', () => {
  it('중괄호 안의 따옴표({\\"o})는 값의 끝이 아니다', () => {
    const [a, b] = parseBib('@article{one,\n author = "Ex{\\"o}mple, Ada",\n year = "2020",\n doi = "10.0000/one",\n}\n@article{two, title = "Two", year = 2021}\n')
    expect(a).toMatchObject({ key: 'one', author: 'Ex\\"omple, Ada', year: '2020', doi: '10.0000/one' })
    expect(b).toMatchObject({ key: 'two', title: 'Two', year: '2021' })
  })
  it('중괄호의 짝이 맞지 않으면 첫 따옴표에서 끝낸다: 뒤의 논문까지 삼키지 않는다', () => {
    expect(parseBib('@article{one, title = "A {b", year = "2020"}\n@article{two, title = "Two"}\n').map((e) => [e.key, e.title, e.year])).toEqual([['one', 'A b', '2020'], ['two', 'Two', undefined]])
  })
})

describe('붙여 넣은 논문 번호로 찾기', () => {
  fs.writeFileSync(path.join(lib, 'references.bib'), '@article{new2018, title = {New Kind}, year = {2018}, eprint = {0000.05022}, doi = {10.0000/ABC.1}}\n@article{old2005, title = {Old Kind}, year = {2005}, eprint = {cond-mat/0000438}}\n')
  const ids = (q: string) => searchPapers([], lib, q, 10).items.map((x) => x.id)
  it.each(['0000.05022', 'arXiv:0000.05022', 'arXiv 0000.05022v3', 'https://arxiv.org/abs/0000.05022v1', 'arxiv.org/pdf/0000.05022.pdf', '10.0000/abc.1', 'doi:10.0000/abc.1', 'https://doi.org/10.0000/ABC.1', 'kind https://arxiv.org/abs/0000.05022'])('%s', (q) => { expect(ids(q)).toEqual(['new2018']) })
  it.each(['cond-mat/0000438', 'arXiv:cond-mat/0000438', 'arXiv cond-mat/0000438', 'https://arxiv.org/abs/cond-mat/0000438v2'])('%s', (q) => { expect(ids(q)).toEqual(['old2005']) })
  it('번호가 아닌 낱말은 그대로 찾는다', () => {
    expect(ids('kind')).toEqual(['new2018', 'old2005'])
    expect(ids('arxiv')).toEqual([])
  })
})
