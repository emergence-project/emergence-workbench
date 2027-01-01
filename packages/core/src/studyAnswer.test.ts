import { describe, expect, it } from 'vitest'
import { inOrder, isRightAnswer, kindOfStudy, mixed, numbersOf } from './studyAnswer.js'

describe('공부 문제의 답 (명세 181)', () => {
  const choices = ['a', 'b', 'c']
  it('적힌 칸으로 템플릿을 가른다', () => {
    expect([{ answer: 'x' }, { choices, answer: '2' }, { choices, answer: '1,3' }, { kind: 'ox' as const, answer: 'O' }, { kind: 'order' as const, choices, answer: '1,2,3' }].map(kindOfStudy)).toEqual(['own', 'pick', 'many', 'ox', 'order'])
    expect([numbersOf('1, 3'), numbersOf('b'), numbersOf('1,')]).toEqual([[1, 3], [], []])
  })
  it('빈칸은 띄어쓰기와 대소문자를 가리지 않고, 짧은 답은 채점하지 않는다', () => {
    const blank = { kind: 'blank' as const, answer: 'GROUP BY' }
    expect(['group  by', 'GroupBy', 'ORDER BY'].map((x) => isRightAnswer(blank, x))).toEqual([true, true, false])
    expect(isRightAnswer({ answer: 'x' }, 'x')).toBe(false)
    expect(['1,3', '1'].map((x) => isRightAnswer({ choices, answer: '1,3' }, x))).toEqual([true, false])
  })
  it('섞은 차례는 늘 같고, 모든 줄이 한 번씩 있고, 맞는 차례가 아니다', () => {
    for (let n = 2; n <= 8; n++) for (const seed of ['p1', 'p2', 'p17', 'p40']) {
      const m = mixed(seed, n)
      expect(m).toEqual(mixed(seed, n))
      expect([...m].sort((a, b) => a - b).join(',')).toBe(inOrder(n))
      expect(m.join(',')).not.toBe(inOrder(n))
    }
  })
})
