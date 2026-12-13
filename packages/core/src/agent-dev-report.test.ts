import { describe, expect, it } from 'vitest'
import { normalizeAgentSettings } from './agent-settings.js'

// 12/12 설정 › 관리자 · 개발자: 개발 기간 보고 규칙은 처음에 켜져 있고, 끈 때만 'off'가 적힌다
describe('개발 기간 보고 규칙 (devReport)', () => {
  it('처음은 켬: 칸이 없다', () => {
    expect(normalizeAgentSettings({}).devReport).toBeUndefined()
    expect(normalizeAgentSettings({ devReport: 'maybe' }).devReport).toBeUndefined()
  })
  it("끄면 'off'가 남고, 다른 칸을 바꿔도 그대로다", () => {
    const off = normalizeAgentSettings({ devReport: 'off' })
    expect(off.devReport).toBe('off')
    expect(normalizeAgentSettings({ review: 'edits' }, off).devReport).toBe('off')
    expect(normalizeAgentSettings({ devReport: 'nope' }, off).devReport).toBe('off')
  })
  it("'on'을 보내면 적힌 'off'를 지운다", () => {
    const off = normalizeAgentSettings({ devReport: 'off' })
    const on = normalizeAgentSettings({ devReport: 'on' }, off)
    expect(on.devReport).toBeUndefined()
    expect('devReport' in on).toBe(false)
  })
})
