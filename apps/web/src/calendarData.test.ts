import { describe, expect, it } from 'vitest'
import { gcalDay, monthDays } from './calendarData'
import type { GoogleEvent } from './api'

const ev = (id: string, date: string, endDate: string): GoogleEvent => ({ id, calendar: '기본', title: id, date, endDate })

describe('한 일 달력의 구글 일정', () => {
  it('여러 날 일정은 시작한 날에만 다 보이고 나머지 날은 이어 보인다', () => {
    const list = [ev('학회', '2026-10-26', '2026-10-28')]
    expect(gcalDay(list, '2026-10-26', '2026-10-25')).toEqual([{ e: list[0], cont: false }])
    expect(gcalDay(list, '2026-10-27', '2026-10-25')).toEqual([{ e: list[0], cont: true }])
    expect(gcalDay(list, '2026-10-29', '2026-10-25')).toEqual([])
  })
  it('이 주보다 먼저 시작한 일정은 이 주 첫날에 다 보인다', () => {
    const list = [ev('출장', '2026-10-30', '2026-11-03')]
    expect(gcalDay(list, '2026-11-01', '2026-11-01')[0]!.cont).toBe(false)
    expect(gcalDay(list, '2026-11-02', '2026-11-01')[0]!.cont).toBe(true)
  })
})

describe('한 달 달력의 날', () => {
  it('달이 걸친 주를 일요일부터 모두 담는다 (네 주 · 다섯 주 · 여섯 주)', () => {
    const dec = monthDays(2026, 11)
    expect([dec.length, dec[0], dec.at(-1)]).toEqual([35, '2026-11-29', '2027-01-02'])
    const feb = monthDays(2026, 1)
    expect([feb.length, feb[0], feb.at(-1)]).toEqual([28, '2026-02-01', '2026-02-28'])
    expect(monthDays(2026, 7)).toHaveLength(42)
  })
})
