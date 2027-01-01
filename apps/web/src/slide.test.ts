// 순서가 바뀔 때 미끄러질 거리 (slide.ts)
import { describe, expect, it } from 'vitest'
import { slides } from './slide'

describe('slides', () => {
  it('자리가 바뀐 것만 옮기고, 가장 멀리 간 것이 맨 위로 지나간다', () => {
    const r = slides(new Map([['a', 0], ['b', 50], ['c', 100], ['gone', 150]]), new Map([['c', 0], ['a', 50], ['b', 100], ['new', 150]]))
    expect([...r.by]).toEqual([['c', 100], ['a', -50], ['b', -50]])
    expect(r.lead).toBe('c')
  })
  it('그대로면 아무것도 옮기지 않는다', () => {
    expect(slides(new Map([['a', 0]]), new Map([['a', 0]]))).toEqual({ by: new Map() })
  })
})
