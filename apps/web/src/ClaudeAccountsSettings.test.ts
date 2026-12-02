// 계정 줄의 한도 (12/2 피드백 「5시간 막대가 왜 없나」): Claude가 5시간 값을 주지 않은 계정은 그 자리에 흐린 한 줄을 둔다
import { describe, expect, it } from 'vitest'
import { fiveMissing } from './ClaudeAccountsSettings'

const week = { used: 62, resetsAt: '2026-10-24T00:00:00.000Z' }
const five = { used: 34 }

describe('fiveMissing', () => {
  it('이번 주 값만 있는 Claude 계정이면 5시간 자리를 알린다', () => {
    expect(fiveMissing({ week, at: '2026-10-21T10:00:00.000Z' })).toBe(true)
    expect(fiveMissing({ week, at: '2026-10-21T10:00:00.000Z' }, 'claude')).toBe(true)
  })
  it('5시간 값이 있거나 한도를 아직 모르면 알리지 않는다 (모르면 「한도: 아직 모름」 한 줄)', () => {
    expect(fiveMissing({ five, week, at: '2026-10-21T10:00:00.000Z' })).toBe(false)
    expect(fiveMissing(undefined)).toBe(false)
    expect(fiveMissing({ five, at: '2026-10-21T10:00:00.000Z' })).toBe(false)
  })
  it('Codex 계정은 알리지 않는다 (Claude가 주는 값의 이야기)', () => {
    expect(fiveMissing({ week, at: '2026-10-21T10:00:00.000Z' }, 'codex')).toBe(false)
  })
})
