import { describe, expect, it } from 'vitest'
import { moveTikzPoint } from '@rw/core'
import { dragTo, handlesOf } from './tikzDrawing'

const SRC = '\\coordinate (a) at (1,2);\n\\draw (a) circle (1);'
const at = (unit: [number, number, number, number]) => [{ name: 'a', left: 0.5, top: 0.5, unit }]

describe('tikz 끌기', () => {
  it('끈 만큼 숫자가 바뀌고, 다시 그리기 전에도 손잡이가 놓은 자리에 있다', () => {
    // 돌리고 늘린 그림: x 축이 비스듬하다
    for (const unit of [[0.1, 0, 0, -0.2], [0.08, -0.05, -0.03, -0.09]] as [number, number, number, number][]) {
      const [h] = handlesOf(at(unit), SRC, SRC)
      const to = dragTo(h!, 0.1, -0.1), next = moveTikzPoint(SRC, 'a', to.x, to.y)
      const [after] = handlesOf(at(unit), SRC, next)
      expect(after!.left).toBeCloseTo(0.6, 2)
      expect(after!.top).toBeCloseTo(0.4, 2)
      expect(next.replace(/at \([^)]*\)/, '')).toBe(SRC.replace(/at \([^)]*\)/, ''))
    }
    expect(dragTo(handlesOf(at([0.1, 0, 0, -0.2]), SRC, SRC)[0]!, 0.1, -0.1)).toEqual({ x: 2, y: 2.5 })
  })
  it('글에서 이름을 지우거나 계산으로 바꾸면 손잡이가 사라진다', () => {
    expect(handlesOf(at([0.1, 0, 0, -0.2]), SRC, SRC.replace('(1,2)', '(30:2)'))).toEqual([])
  })
})
