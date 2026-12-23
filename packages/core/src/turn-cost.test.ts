// 대화의 추정 비용 (11/30): 차례 끝 cost는 누적값이라 늘어난 만큼만 더한다
import { describe, expect, it } from 'vitest'
import { costOf } from './turn-cost.js'

describe('costOf', () => {
  it('누적값은 늘어난 만큼, 줄면(새로 연 · /clear) 새 값 전체를 더한다', () => {
    expect(costOf([])).toBe(0)
    expect(costOf([{ cost: 0.5 }, { cost: 1.25 }, {}, { cost: 2 }])).toBe(2)
    expect(costOf([{ cost: 0.5 }, { cost: 1.25 }, { cost: 0.1 }])).toBeCloseTo(1.35)
  })
  it('서버가 센 차례 몫(spent)이 있으면 그것을 더한다: 되돌려 가른 세션도 맞게', () => {
    expect(costOf([{ cost: 1, spent: 1 }, { cost: 3, spent: 2 }, { cost: 3.2, spent: 0.2 }])).toBeCloseTo(3.2)
    // 옛 기록(spent 없음) 뒤에 새 기록
    expect(costOf([{ cost: 1 }, { cost: 2 }, { cost: 2.5, spent: 0.5 }])).toBeCloseTo(2.5)
  })
})
