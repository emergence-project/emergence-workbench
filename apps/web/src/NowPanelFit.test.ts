import { describe, expect, it } from 'vitest'
import { rowsThatFit } from './OverviewWidgets'

const bottoms = (n: number) => Array.from({ length: n }, (_, i) => 40 * (i + 1))

describe('rows of a list widget that fit its box', () => {
  it('counts them at once, also when hundreds overflow', () => {
    // 한 줄씩 줄이며 다시 그리던 때는 50줄이 넘치면 React가 「Maximum update depth exceeded」로 첫 화면을 멈췄다
    expect(rowsThatFit(bottoms(300), 201)).toBe(5)
    expect(rowsThatFit(bottoms(6), 201)).toBe(5)
  })
  it('keeps every row that fits, and always at least one', () => {
    expect(rowsThatFit(bottoms(5), 201)).toBe(5)
    expect(rowsThatFit(bottoms(9), 10)).toBe(1)
  })
})
