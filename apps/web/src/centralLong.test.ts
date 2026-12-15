import { describe, expect, it } from 'vitest'
import type { ChatItem } from './api'
import { compactsOf, LONG_MS, showLongBand } from './centralLong'

const compact = (at: string): ChatItem => ({ kind: 'compact', at, auto: true, before: 150_000 })
const now = Date.parse('2026-11-30T12:00:00Z')
const fresh = new Date(now - 60_000).toISOString()

describe('중앙이 길어졌다는 띠', () => {
  it('요약 횟수와 마지막 시각을 센다', () => {
    expect(compactsOf([{ kind: 'user', at: 'a', text: '말' }, compact('b'), compact('c')])).toEqual({ count: 2, last: 'c' })
    expect(compactsOf([])).toEqual({ count: 0 })
  })
  it('요약 2번 이상이거나 하루가 지나면 보이고, 이 대화에서 닫았으면 숨긴다', () => {
    expect(showLongBand({ id: 'c', created: fresh, items: [compact('a')] }, [], now)).toBe(false)
    expect(showLongBand({ id: 'c', created: fresh, items: [compact('a'), compact('b')] }, [], now)).toBe(true)
    expect(showLongBand({ id: 'c', created: new Date(now - LONG_MS - 1).toISOString(), items: [] }, [], now)).toBe(true)
    expect(showLongBand({ id: 'c', created: new Date(now - LONG_MS - 1).toISOString(), items: [] }, ['c'], now)).toBe(false)
    expect(showLongBand({ id: 'd', created: fresh, items: [compact('a'), compact('b')] }, ['c'], now)).toBe(true)
    // 주 대화는 요약 횟수만: 하루가 넘어도 요약이 적으면 띠 없음
    expect(showLongBand({ id: 'm', main: true, created: new Date(now - LONG_MS - 1).toISOString(), items: [compact('a')] }, [], now)).toBe(false)
    expect(showLongBand({ id: 'm', main: true, created: fresh, items: [compact('a'), compact('b')] }, [], now)).toBe(true)
  })
})
