import { describe, expect, it } from 'vitest'
import { moveTikzPoint, tikzPoints } from './tikz-points.js'

const SRC = ['% \\coordinate (old) at (9,9);', '\\coordinate (cutA) at (0,2.0);', '\\coordinate[label=above:$x$] ( 글 B ) at ( -1.45 , .5 ) ;', '\\coordinate (r) at (30:2);',
  '\\coordinate (cm) at (1cm,2);', '\\coordinate (calc) at ($(cutA)+(1,1)$);', '\\coordinate (v) at (\\rin,0);', '\\coordinate (d) at (1,1); \\coordinate (d) at (2,2);'].join('\r\n')

describe('tikz의 끌 수 있는 자리', () => {
  it('이름과 숫자로 적은 것만: 주석 · 극좌표 · 단위 · 계산 · 변수 · 겹친 이름은 뺀다', () => {
    expect(tikzPoints(SRC).map((p) => [p.name, p.x, p.y])).toEqual([['cutA', 0, 2], ['글 B', -1.45, 0.5]])
  })
  it('옮기면 숫자 둘만 바뀐다', () => {
    expect(moveTikzPoint(SRC, 'cutA', 0.3333, 1.999)).toBe(SRC.replace('(0,2.0)', '(0.33,2.0)'))
    expect(moveTikzPoint(SRC, '글 B', -1.45, -0.001)).toBe(SRC.replace('-1.45 , .5', '-1.45 , 0'))
    expect(moveTikzPoint(SRC, 'r', 1, 1)).toBe(SRC)
    expect(moveTikzPoint(SRC, 'cutA', NaN, 1)).toBe(SRC)
  })
})
