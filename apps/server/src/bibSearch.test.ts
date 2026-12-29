// references.bib 읽기의 따옴표 값과, 검색 창에 붙여 넣은 arXiv · DOI 주소
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { isAuthorOf } from '@rw/core'
import { detex } from './bibText.js'
import { parseBib } from './materials.js'
import { searchPapers } from './search.js'

const lib = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-bibsearch-'))
afterAll(() => fs.rmSync(lib, { recursive: true, force: true }))

describe('BibTeX의 따옴표 값', () => {
  it('중괄호 안의 따옴표({\\"o})는 값의 끝이 아니다', () => {
    const [a, b] = parseBib('@article{one,\n author = "Ex{\\"o}mple, Ada",\n year = "2020",\n doi = "10.0000/one",\n}\n@article{two, title = "Two", year = 2021}\n')
    expect(a).toMatchObject({ key: 'one', author: 'Exömple, Ada', year: '2020', doi: '10.0000/one' })
    expect(b).toMatchObject({ key: 'two', title: 'Two', year: '2021' })
  })
  it('중괄호의 짝이 맞지 않으면 첫 따옴표에서 끝낸다: 뒤의 논문까지 삼키지 않는다', () => {
    expect(parseBib('@article{one, title = "A {b", year = "2020"}\n@article{two, title = "Two"}\n').map((e) => [e.key, e.title, e.year])).toEqual([['one', 'A b', '2020'], ['two', 'Two', undefined]])
  })
})

// 12/27 피드백: 중괄호를 먼저 지우면 {\o}mple이 \omple이 되어 이름이 통째로 사라졌다
describe('제목과 저자의 LaTeX 명령', () => {
  const texLib = path.join(lib, 'tex')
  fs.mkdirSync(texLib)
  fs.writeFileSync(path.join(texLib, 'references.bib'), '@article{somple2020, author = {S{\\o}mple, Ada and M{\\o}ck, Bea}, title = {$\\alpha$-RuCl$_3$ and \\emph{spin} liquids}, year = 2020}\n')
  it.each(['Sømple', 'Møck', 'spin', 'liquids', 'alpha', 'RuCl3', 'RuCl$_3$'])('「%s」로 찾는다', (q) => {
    expect(searchPapers([], texLib, q, 10).items).toMatchObject([{ id: 'somple2020', title: '$\\alpha$-RuCl$_3$ and spin liquids', authors: ['Sømple', 'Møck'] }])
  })
  it.each([
    ['{\\O}re, {\\L}ukasz \\o re stra{\\ss}e', 'Øre, Łukasz øre straße'],
    ["\\'{\\i} {\\'\\i} \\'e \\'{e} {\\'{E}}", 'í í é é É'],
    ['\\v{S} \\v s \\H{o} \\u{g} \\k{a} \\r{u} \\.{z} \\={a} \\c{c}', 'Š s\u030c ő ğ ą ů ż ā ç'.normalize('NFC')],
    ['{\\it spin} \\textbf{ice}, A.~E. Q\\&A', 'spin ice, A. E. Q&A'],
    ['{SU(2)} $\\mathbf{k}\\cdot\\mathbf{p}$ {T}heory', 'SU(2) $\\mathbf{k}\\cdot\\mathbf{p}$ Theory'],
    ['{\\ensuremath{\\alpha}}-phase', '$\\alpha$-phase'],
    ['Costs \\$5 and \\$6', 'Costs \\$5 and \\$6'],
  ])('%s', (tex, text) => {
    expect(detex(tex)).toBe(text)
    expect(detex(text)).toBe(text) // 이미 바꾼 값을 다시 바꿔도 그대로
  })
  it('사람 페이지가 그 저자의 논문으로 알아본다', () => {
    const [e] = parseBib(fs.readFileSync(path.join(texLib, 'references.bib'), 'utf8'))
    expect(isAuthorOf({ name: 'Ada Sømple' }, e!.author)).toBe(true)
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
