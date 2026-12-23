// 보는 것에 단 댓글(명세 122): 고른 곳의 위치 글, 여럿을 한 번에 보내는 말, 이 브라우저에 남긴 것 읽기
import { describe, expect, it } from 'vitest'
import { cellsWhere, commentMessage, markSpot, nextN, parseKept, pdfAreaSpot, pdfTextSpot, textWhere } from './viewSpots'
import { stepZoom } from './viewZoom'

const rows = [['n', 'value', 'note'], ['1', '0.5', 'a'], ['2', '0.7', 'b'], ['3', '0.9', 'c']]
const file = { ref: 'workbench/outputs/x/a.csv', name: 'a.csv', v: 2 }

describe('고른 곳의 위치 글', () => {
  it('칸 하나는 줄 번호 · 첫 칸 · 열 이름 · 값을 적는다', () => {
    expect(cellsWhere(rows, { r0: 2, r1: 2, c0: 1, c1: 1 })).toBe('table row 2 (n = "2"), column "value": "0.7"')
  })
  it('여러 칸은 범위와 값, 머리 행에서 고르면 열 전체다', () => {
    expect(cellsWhere(rows, { r0: 1, r1: 2, c0: 1, c1: 2 })).toBe('table rows 1-2, columns "value" to "note": 0.5 | a / 0.7 | b')
    expect(cellsWhere(rows, { r0: 0, r1: 0, c0: 1, c1: 1 })).toBe('table column "value"')
    expect(cellsWhere(rows, { r0: 0, r1: 3, c0: 0, c1: 1 })).toBe('table columns "n" to "value"')
  })
  it('이름 없는 열은 몇째 열인지 적고, 긴 값은 자른다', () => {
    expect(cellsWhere([['', 'b'], ['1', '2']], { r0: 1, r1: 1, c0: 0, c1: 0 })).toBe('table row 1, column 1: "1"')
    expect(cellsWhere([['a'], ['x'.repeat(5000)]], { r0: 1, r1: 1, c0: 0, c1: 0 }).length).toBeLessThan(1300)
  })
  it('고른 글은 그대로 옮기고, 원본에서 한 곳뿐이면 줄 번호를 적는다', () => {
    const src = '# 제목\n\n첫 문장이다.\n둘째 문장이다.\n같은 말\n같은 말'
    expect(textWhere(src, '둘째  문장이다.')).toBe('selected text near line 4: "둘째 문장이다."')
    expect(textWhere(src, '같은 말')).toBe('selected text: "같은 말"')
    expect(textWhere(src, '없는 말')).toBe('selected text: "없는 말"')
  })
})

describe('PDF에 단 댓글', () => {
  const page = { page: 3, widthPt: 600, heightPt: 800 }
  it('고른 글은 쪽 번호와 함께, 영역은 쪽의 비율과 그 안의 글로 적는다', () => {
    expect(pdfTextSpot(3, [[1, 2, 3, 4]], '첫  줄\n둘째')).toEqual({ where: 'p. 3, selected text: "첫 줄 둘째"', pdf: { page: 3, rects: [[1, 2, 3, 4]], text: true } })
    const a = pdfAreaSpot(page, { x: 0.1, y: 0.5, w: 0.5, h: 0.25 }, 'Figure 1')
    expect(a.where).toBe('p. 3, box x 10-60%, y 50-75% from the top left of the page, text inside: "Figure 1"')
    expect(a.pdf).toEqual({ page: 3, rects: [[60, 400, 300, 200]] })
    expect(pdfAreaSpot(page, { x: 0.5, y: 0.5, w: 0, h: 0 }, '').where).toBe('p. 3, point at x 50%, y 50% from the top left of the page')
  })
  it('라이브러리 논문은 고른 글로 보내 위치가 빠지지 않는다. 전체에 대한 말은 논문만 붙인다', () => {
    const paper = { ref: 'kim2020', name: 'A paper', paper: true as const }
    expect(commentMessage(paper, [{ n: 1, note: '왜?', spot: pdfTextSpot(3, [[1, 2, 3, 4]], 'claim') }]).attach).toEqual([{ kind: 'selection', ref: 'library paper kim2020', label: 'A paper ①', text: 'p. 3, selected text: "claim"' }])
    expect(commentMessage(paper, [{ n: 1, note: '요약' }]).attach).toEqual([{ kind: 'paper', ref: 'kim2020', label: 'A paper' }])
  })
  it('남겨 둔 자리를 다시 읽고, 틀린 사각형은 버린다', () => {
    const c = (rects: unknown) => parseKept({ k: [{ n: 1, note: 'a', spot: { where: 'w', pdf: { page: 2, rects } } }] })!.k![0]!.spot
    expect(c([[1, 2, 3, 4], [1, 'x']])).toEqual({ where: 'w', pdf: { page: 2, rects: [[1, 2, 3, 4]] } })
    expect(c('x')).toEqual({ where: 'w' })
  })
})

describe('댓글을 보내는 말', () => {
  it('하나면 말 그대로, 위치는 첨부에 판과 함께', () => {
    const m = commentMessage(file, [{ n: 1, note: '여기 고쳐', spot: markSpot({ x: 0.1, y: 0.2, w: 0.3, h: 0.1 }) }])
    expect(m.text).toBe('여기 고쳐')
    expect(m.attach).toEqual([{ kind: 'file', ref: file.ref, label: 'a.csv ①', text: 'box x 10-40%, y 20-30% from the top left (version 2)' }])
  })
  it('둘을 모으면 두 위치와 말이 번호로 이어져 한 번에 간다', () => {
    const m = commentMessage(file, [
      { n: 1, note: '왼쪽으로', spot: markSpot({ x: 0.5, y: 0.5, w: 0, h: 0 }, { w: 100, h: 200 }) },
      { n: 3, note: '값 확인', spot: { where: cellsWhere(rows, { r0: 1, r1: 1, c0: 1, c1: 1 }) } },
    ])
    expect(m.text).toBe('① 왼쪽으로\n③ 값 확인')
    expect(m.attach.map((a) => a.label)).toEqual(['a.csv ①', 'a.csv ③'])
    expect(m.attach[0]!.text).toContain('px 50, 100 of 100x200')
    expect(m.attach[1]!.text).toContain('column "value": "0.5"')
  })
  it('곳을 고르지 않은 말은 파일만 붙인다. 위치 있는 것과 섞여도 파일은 한 번만', () => {
    expect(commentMessage(file, [{ n: 1, note: '전체를 짧게' }]).attach).toEqual([{ kind: 'file', ref: file.ref, label: 'a.csv', text: 'version 2' }])
    const m = commentMessage(file, [{ n: 1, note: 'a' }, { n: 2, note: 'b' }])
    expect(m.attach).toHaveLength(1)
  })
  it('번호는 남은 것의 가장 큰 번호 다음', () => {
    expect(nextN([])).toBe(1)
    expect(nextN([{ n: 1, note: 'a' }, { n: 4, note: 'b' }])).toBe(5)
  })
})

describe('이 브라우저에 남긴 댓글', () => {
  it('꼴이 맞는 것만 읽는다', () => {
    const good = { n: 1, note: 'a', spot: { where: 'w', mark: { x: 0, y: 0, w: 1, h: 1 }, cells: { r0: 1, r1: 1, c0: 0, c1: 0 } } }
    expect(parseKept({ k: [good, { n: 'x' }, { n: 2, note: 'b', spot: { where: 'w', mark: { x: 'no' } } }], bad: 3 })).toEqual({ k: [good, { n: 2, note: 'b', spot: { where: 'w' } }] })
    expect(parseKept('x')).toBeUndefined()
  })
})

it('확대 단계는 끝에서 멈춘다', () => {
  expect([stepZoom(1, 1), stepZoom(1, -1), stepZoom(3, 1), stepZoom(0.5, -1), stepZoom(1.1, 1)]).toEqual([1.25, 0.8, 3, 0.5, 1.25])
})
