import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, daysIfRight, nextReview } from './studyReview.js'

const right = (on: string) => ({ on, right: true }), wrong = (on: string) => ({ on, right: false })

describe('복습 날짜 (명세 181 PR 4)', () => {
  it('제날에 맞힐 때마다 1 · 3 · 7 · 14 · 30일로 늘고, 그 뒤로는 30일이다', () => {
    const tries: { on: string; right: boolean }[] = [], gaps: number[] = []
    let day = '2026-12-20'
    for (let i = 0; i < 7; i++) { tries.push(right(day)); const next = nextReview(tries)!; gaps.push(daysBetween(day, next)); day = next }
    expect(gaps).toEqual([1, 3, 7, 14, 30, 30, 30])
  })
  it('틀리면 다음 날이고, 간격은 처음부터 다시 는다', () => {
    expect(nextReview([right('2026-12-01'), right('2026-12-02'), wrong('2026-12-05')])).toBe('2026-12-06')
    expect(nextReview([right('2026-12-01'), right('2026-12-02'), wrong('2026-12-05'), right('2026-12-06')])).toBe('2026-12-09')
  })
  it('나올 날보다 일찍 맞힌 것은 날짜를 바꾸지 않는다', () => {
    expect(nextReview([right('2026-12-01'), right('2026-12-01'), right('2026-12-01')])).toBe('2026-12-02')
    expect(nextReview([wrong('2026-12-01'), right('2026-12-01')])).toBe('2026-12-02')
    expect(nextReview([right('2026-12-01'), right('2026-12-02'), wrong('2026-12-03')])).toBe('2026-12-04')
  })
  it('장을 마치며 배운 노트는 처음 기억하면 3일 뒤다', () => {
    expect(nextReview([right('2026-12-31')], true)).toBe('2027-01-03')
    expect(daysIfRight([], '2026-12-31', true)).toBe(3)
    expect(daysIfRight([], '2026-12-31')).toBe(1)
    expect(nextReview([])).toBeUndefined()
  })
  it('해와 윤년을 넘는 날짜', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(daysBetween('2027-01-03', '2026-12-31')).toBe(-3)
  })
})
