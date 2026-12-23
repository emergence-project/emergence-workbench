// 질문 카드의 보내기 · 건너뛰기 차례 (피드백 12/23 17:00)
import { describe, expect, it } from 'vitest'
import { afterQuestion, SKIP_GAP, skipGate } from './questionSteps'

describe('이어 누른 건너뛰기', () => {
  it('빨리 이어 누른 것은 몇 번이든 한 번으로 보고, 쉬었다 누르면 다시 받는다', () => {
    const gate = skipGate()
    expect(gate(1000)).toBe(true)
    expect(gate(1200)).toBe(false)
    expect(gate(1200 + SKIP_GAP - 1)).toBe(false)
    expect(gate(1200 + SKIP_GAP - 1 + SKIP_GAP)).toBe(true)
  })
})

const qs = ['가', '나', '다']
const from = (v: Record<string, string>) => (q: string) => v[q] ?? ''

describe('질문을 마친 뒤', () => {
  it('답하지 않은 다음 질문으로 넘어가고, 뒤에 없으면 앞의 남은 질문으로 간다', () => {
    expect(afterQuestion(qs, 0, from({ 가: '직접 쓴 답' }), [])).toEqual({ go: 1 })
    expect(afterQuestion(qs, 0, from({ 가: '1', 나: '2' }), [])).toEqual({ go: 2 })
    expect(afterQuestion(qs, 2, from({ 다: '3', 나: '2' }), [])).toEqual({ go: 0 })
  })
  it('남은 질문이 없으면 답한 것만 보내고, 건너뛴 질문은 뺀다', () => {
    expect(afterQuestion(qs, 2, from({ 가: '1', 나: '2', 다: '3' }), [])).toEqual({ send: { 가: '1', 나: '2', 다: '3' } })
    expect(afterQuestion(qs, 2, from({ 가: '1', 다: '3' }), ['나'])).toEqual({ send: { 가: '1', 다: '3' } })
    expect(afterQuestion(qs, 2, from({ 가: '1', 나: '2', 다: '고르다 만 답' }), ['다'])).toEqual({ send: { 가: '1', 나: '2' } })
  })
  it('모두 건너뛰면 닫는다', () => {
    expect(afterQuestion(qs, 2, from({}), qs)).toEqual({ close: true })
    expect(afterQuestion(['가'], 0, from({}), ['가'])).toEqual({ close: true })
  })
})
