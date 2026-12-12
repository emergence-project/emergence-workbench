// 새 대화의 기본 에이전트 (12/12, 명세 85): 이 컴퓨터의 설정 값
import { describe, expect, it } from 'vitest'
import { normalizeAgentSettings } from './agent-settings.js'

describe('새 대화의 기본 에이전트', () => {
  it('세 에이전트 가운데 하나만 남기고, 없으면 칸이 없다', () => {
    expect(normalizeAgentSettings({}).agent).toBeUndefined()
    expect(normalizeAgentSettings({ agent: 'gemini' }).agent).toBe('gemini')
    expect(normalizeAgentSettings({ agent: 'cursor' }).agent).toBeUndefined()
  })
  it('바꿀 때 보내지 않으면 지금 값을 둔다', () => {
    const now = normalizeAgentSettings({ agent: 'codex' })
    expect(normalizeAgentSettings({ review: 'edits' }, now).agent).toBe('codex')
    expect(normalizeAgentSettings({ agent: 'nope' }, now).agent).toBe('codex')
    expect(normalizeAgentSettings({ agent: 'claude-code' }, now).agent).toBe('claude-code')
  })
})
