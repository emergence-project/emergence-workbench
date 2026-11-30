// 대화의 추정 비용 (11/30): 차례 끝 cost는 누적값이라 늘어난 만큼만 더한다
import { describe, expect, it } from 'vitest'
import { costOf } from './agentTokens'

describe('costOf', () => {
  it('누적값은 늘어난 만큼, 줄면(새로 연 · /clear) 새 값 전체를 더한다', () => {
    expect(costOf([])).toBe(0)
    expect(costOf([{ cost: 0.5 }, { cost: 1.25 }, {}, { cost: 2 }])).toBe(2)
    expect(costOf([{ cost: 0.5 }, { cost: 1.25 }, { cost: 0.1 }])).toBeCloseTo(1.35)
  })
})
