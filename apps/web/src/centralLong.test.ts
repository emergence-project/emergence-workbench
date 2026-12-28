import { describe, expect, it } from 'vitest'
import type { ChatItem } from './api'
import { compactsOf, showLongBand } from './centralLong'

const compact = (at: string): ChatItem => ({ kind: 'compact', at, auto: true, before: 150_000 })

describe('중앙이 길어졌다는 띠', () => {
  it('요약 횟수와 마지막 압축을 센다', () => {
    expect(compactsOf({ items: [{ kind: 'user', at: 'a', text: '말' }, compact('b'), compact('c')] })).toEqual({ count: 2, last: compact('c') })
    expect(compactsOf({ items: [] })).toEqual({ count: 0 })
  })
  it('잘린 앞줄의 압축까지 센다 (12/28 피드백)', () => {
    expect(compactsOf({ items: [compact('c')], cutCompacts: 4 })).toEqual({ count: 5, last: compact('c') })
    expect(compactsOf({ items: [], cutCompacts: 4 })).toEqual({ count: 4 })
    expect(showLongBand({ id: 'c', items: [], cutCompacts: 2 }, [])).toBe(true)
  })
  it('요약 2번 이상이면 보이고(오래된 것만으로는 아님, 12/15), 이 대화에서 닫았으면 숨긴다', () => {
    expect(showLongBand({ id: 'c', items: [] }, [])).toBe(false)
    expect(showLongBand({ id: 'c', items: [compact('a')] }, [])).toBe(false)
    expect(showLongBand({ id: 'c', items: [compact('a'), compact('b')] }, [])).toBe(true)
    expect(showLongBand({ id: 'c', items: [compact('a'), compact('b')] }, ['c'])).toBe(false)
    expect(showLongBand({ id: 'd', items: [compact('a'), compact('b')] }, ['c'])).toBe(true)
  })
})
