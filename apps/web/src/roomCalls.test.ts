import { mentionsOf } from '@rw/core'
import { describe, expect, it } from 'vitest'
import type { AgentKind } from './api'
import { joinCalls, splitCalls, typedCall } from './roomCalls'

const ROOM = ['claude-code', 'codex', 'gemini', 'x-Qwen'] satisfies AgentKind[]

describe('names called in the central input become chips', () => {
  it('reads the names at the start of the text', () => {
    expect(splitCalls('@codex 검토해 줘', ROOM)).toEqual({ calls: ['codex'], body: '검토해 줘' })
    expect(splitCalls('@Codex @모두 @Qwen 봐 줘', ROOM)).toEqual({ calls: ['codex', 'all', 'x-Qwen'], body: '봐 줘' })
    expect(splitCalls('@Codex ', ROOM)).toEqual({ calls: ['codex'], body: '' })
  })

  it('leaves names with a particle, unknown names and agents outside the room as text', () => {
    for (const text of ['@Codex가 말한 것', '@property 는 뭐야', 'a@codex.io 로', '그건 @Codex 답', '/토론 맞나 @Codex']) expect(splitCalls(text, ROOM)).toEqual({ calls: [], body: text })
    expect(splitCalls('@Gemini 봐 줘', ['claude-code', 'codex'])).toEqual({ calls: [], body: '@Gemini 봐 줘' })
  })

  it('keeps the draft and the sent text in the same form, so the same agents are called', () => {
    for (const [calls, body] of [[['codex'], '검토해 줘'], [['codex', 'gemini'], '• 첫째\n• 둘째'], [['all'], ''], [['x-Qwen'], '1. 하나']] as const) {
      const text = joinCalls(calls, body)
      expect(mentionsOf(text, ROOM)).toEqual(calls)
      expect(splitCalls(text, ROOM)).toEqual({ calls, body })
    }
    expect(joinCalls(['codex'], '• 첫째')).toBe('@Codex\n• 첫째')
    expect(joinCalls([], '그냥')).toBe('그냥')
  })

  it('puts the names after a command, which is read only at the start', () => {
    expect(joinCalls(['codex', 'gemini'], '/토론 맞나')).toBe('/토론 맞나 @Codex @Gemini')
  })

  it('takes the name out when it is typed to the end with a space', () => {
    expect(typedCall('@codex ', 7, ROOM)).toEqual({ call: 'codex', body: '', at: 0 })
    expect(typedCall('이것을 @모두 봐', 8, ROOM)).toEqual({ call: 'all', body: '이것을 봐', at: 4 })
    for (const [text, at] of [['@codex', 6], ['@codex가 ', 8], ['@property ', 10], ['@codex 봐', 8], ['/토론 @codex ', 11]] as const) expect(typedCall(text, at, ROOM)).toBeNull()
  })
})
