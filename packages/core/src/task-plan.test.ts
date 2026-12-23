import { describe, expect, it } from 'vitest'
import { joinPlan, planFields, planHasEnd, planParts } from './task-plan.js'

const name = (k: string) => ({ goal: '목표', end: '끝낼 조건', plan: '계획' })[k]!

describe('1절 나누기와 잇기', () => {
  it('소제목마다 나누고, 고치지 않으면 같은 글로 잇는다', () => {
    const plan = '> 인용한 기록\n\n### 목표\n\n지수를 구한다\n\n### 끝낼 조건\n\n- 표\n- 오차\n\n### 하지 말 것\n\n외삽'
    expect(planParts(plan).map((p) => [p.head, p.kind])).toEqual([['', undefined], ['목표', 'goal'], ['끝낼 조건', 'end'], ['하지 말 것', undefined]])
    expect(joinPlan(planParts(plan))).toBe(plan)
  })
  it('코드 울타리 안의 ###는 소제목이 아니다', () => {
    const plan = '### 계획\n\n```\n### 목표\n```\n끝'
    expect(planParts(plan)).toEqual([{ head: '계획', kind: 'plan', text: '```\n### 목표\n```\n끝' }])
  })
  it('없는 칸은 제자리에 빈 칸으로 더하고, 비워 두면 적지 않는다', () => {
    expect(planFields('### Goal\n\nx\n\n### Avoid\n\ny', name).map((p) => p.head)).toEqual(['Goal', '끝낼 조건', '계획', 'Avoid'])
    expect(planFields('', name).map((p) => p.head)).toEqual(['목표', '끝낼 조건', '계획'])
    expect(planFields('그냥 적은 글', name).map((p) => p.head)).toEqual(['', '끝낼 조건', '계획'])
    expect(joinPlan(planFields('### Goal\n\nx', name))).toBe('### Goal\n\nx')
  })
  it('끝낼 조건이 비었으면 없는 것이다', () => {
    expect(planHasEnd('### 목표\n\nx\n\n### 끝낼 조건\n')).toBe(false)
    expect(planHasEnd('### End condition\n\n- a')).toBe(true)
  })
})
