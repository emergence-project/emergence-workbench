import { describe, expect, it } from 'vitest'
import { myTurnCount, turnParts } from './turnCounts'

describe('프로젝트의 내 차례 수: 한 가지는 한 줄에서만 센다 (11/26)', () => {
  it('기록 줄은 흐름 결정을 더하지 않는다: 흐름은 흐름 줄에서만', () => {
    const p = turnParts({ ask: 3, task: 1, flow: 1, edit: 0 })
    expect(p).toEqual({ records: 4, tasks: 1, memo: 3, flow: 1, edit: 0, total: 5 })
  })
  it('줄의 합이 전체(레일의 프로젝트 배지 · 탭 「내 차례」)와 같다', () => {
    const p = turnParts({ ask: 2, task: 3, flow: 4, edit: 5, review: 1 })
    expect(p.records + p.flow + p.edit).toBe(p.total)
    expect(p.total).toBe(15)
  })
  it('내 차례는 물은 기록 + 판단할 지시 + 검토할 문서이고, 기록 줄의 수와 같다 (명세 59)', () => {
    expect(myTurnCount({ ask: 2, task: 1, review: 3 })).toBe(6)
    expect(myTurnCount({ ask: 2, task: 1 })).toBe(3)
    expect(turnParts({ ask: 2, task: 1, flow: 4, edit: 0, review: 3 }).records).toBe(myTurnCount({ ask: 2, task: 1, review: 3 }))
  })
  it('하위 줄 「작업」과 「메모 · 할 일 · 질문」의 합이 접었을 때의 기록 줄이다 (명세 108 C1)', () => {
    const p = turnParts({ ask: 2, task: 3, flow: 4, edit: 5, review: 1 })
    expect([p.tasks, p.memo]).toEqual([3, 3])
    expect(p.tasks + p.memo).toBe(p.records)
  })
})
