// 작업물 탭의 형식별 보기 (명세 122): 표의 정렬 · 줄 찾기와 댓글 자리, 글에서 찾기
import { describe, expect, it } from 'vitest'
import { arrangeRows } from './outputTable'
import { findAll, pieceAt } from './outputText'
import { cellsWhere, parseKept, shownCells } from './viewSpots'

const rows = [['이름', '값'], ['b', '10'], ['a', '9'], ['c', ''], ['A2', '\u22121,000']]

describe('표의 정렬 · 줄 찾기', () => {
  it('수는 수로 견주고, 빈칸은 어느 방향이든 맨 뒤, 머리 행은 맨 앞', () => {
    expect(arrangeRows(rows, { sort: { c: 1, desc: false } })).toEqual([0, 4, 2, 1, 3])
    expect(arrangeRows(rows, { sort: { c: 1, desc: true } })).toEqual([0, 1, 2, 4, 3])
    expect(arrangeRows(rows, { sort: { c: 0, desc: false } })).toEqual([0, 2, 4, 1, 3])
  })
  it('찾는 글이 든 줄만, 대소문자 없이. 못 찾으면 머리 행만', () => {
    expect(arrangeRows(rows, { q: ' a ' })).toEqual([0, 2, 4])
    expect(arrangeRows(rows, { q: 'zz' })).toEqual([0])
    expect(arrangeRows([], { q: 'a' })).toEqual([])
  })
  it('정렬한 표에 단 댓글은 파일의 줄 번호로 간다', () => {
    const order = arrangeRows(rows, { sort: { c: 1, desc: false } }), seen = order.map((r) => rows[r]!)
    expect(cellsWhere(seen, { r0: 1, r1: 1, c0: 1, c1: 1 }, order)).toBe('table row 4 (이름 = "A2"), column "값": "\u22121,000"')
    expect(cellsWhere(seen, { r0: 1, r1: 2, c0: 0, c1: 0 }, order)).toBe('table rows 4, 2, column "이름": A2 / a')
  })
  it('댓글 상자는 정렬을 바꿔도 그 줄을 따라가고, 걸러진 줄에는 없다', () => {
    const cells = { r0: 1, r1: 2, c0: 0, c1: 1, at: [4, 2] }
    expect(shownCells(cells, undefined)).toEqual([{ r0: 2, r1: 2, c0: 0, c1: 1 }, { r0: 4, r1: 4, c0: 0, c1: 1 }])
    expect(shownCells({ r0: 1, r1: 2, c0: 0, c1: 0 }, [0, 4, 2, 1, 3])).toEqual([{ r0: 2, r1: 3, c0: 0, c1: 0 }])
    expect(shownCells(cells, [0, 1])).toEqual([])
    const column = { r0: 0, r1: 0, c0: 1, c1: 1 }
    expect(shownCells(column, [0, 1])).toEqual([column])
    expect(parseKept({ k: [{ n: 1, note: 'x', spot: { where: 'w', cells } }] })?.k?.[0]?.spot?.cells).toEqual(cells)
  })
})

describe('글에서 찾기', () => {
  it('대소문자 없이, 기호는 글자 그대로, 줄바꿈은 빈칸과 같게', () => {
    expect(findAll('Ab ab AB', 'ab')).toEqual([[0, 2], [3, 5], [6, 8]])
    expect(findAll('f(x) = f[x]', 'f(x)')).toEqual([[0, 4]])
    expect(findAll('네 색\n정리', '색 정리')).toEqual([[2, 6]])
    expect(findAll('abc', '  ')).toEqual([])
    expect(findAll('aaaa', 'a', 2)).toHaveLength(2)
  })
  it('이어 붙인 글의 자리로 조각을 찾는다', () => {
    expect([0, 3, 4, 9, 10, 99].map((at) => pieceAt([0, 4, 10], at))).toEqual([0, 0, 1, 1, 2, 2])
  })
})
