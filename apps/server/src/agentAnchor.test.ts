import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { anchorOf } from './agentAnchor.js'
import { anchorHook } from './agentRunner.js'

const at = '2026-12-01T12:00:00'
const user = (text: string, more: Partial<Extract<ChatItem, { kind: 'user' }>> = {}): ChatItem => ({ kind: 'user', at, text, ...more })

describe('자동 요약 뒤 다시 붙이는 과제 · 결정', () => {
  it('첫 지시가 과제, 그 뒤 지시 · 계획 승인 · 시안 고름 · 거절하며 남긴 말이 결정', () => {
    const items: ChatItem[] = [
      user('고칠 것: 목록 줄을 두 줄로', { relayed: true }),
      { kind: 'text', at, text: '계획을 세웁니다' },
      { kind: 'ask', at, id: 'p', tool: 'ExitPlanMode', summary: '계획', plan: '1. 줄 나누기', answer: 'allow' },
      { kind: 'ask', at, id: 'm', tool: 'mockup_ask', summary: '줄 모양', mockup: { files: ['a.png', 'b.png'], options: ['A안', 'B안'] }, answer: 'allow', choice: 1 },
      { kind: 'ask', at, id: 'd', tool: 'Bash', summary: 'rm x', answer: 'deny', note: 'x는 두세요' },
      { kind: 'ask', at, id: 'o', tool: 'Bash', summary: 'ls', answer: 'allow' },
      user('보고를 써 주세요', { nudge: true }),
      user('앱이 다시 켜졌습니다', { resumed: true }),
      user('자동', { auto: true }),
      user('색은 무채색으로'),
    ]
    const a = anchorOf(items)!
    expect(a).toContain('## Task (first instruction)\n\nCentral (relayed, not the user): 고칠 것: 목록 줄을 두 줄로')
    expect(a).toContain('User approved the plan:\n1. 줄 나누기')
    expect(a).toContain('User chose option 2 (B안) of the mockups "줄 모양"')
    expect(a).toContain('User declined "rm x" and said: x는 두세요')
    expect(a).toContain('- User: 색은 무채색으로')
    for (const no of ['보고를 써', '다시 켜졌', '자동', '"ls"', '계획을 세웁니다']) expect(a).not.toContain(no)
  })
  it('지시가 없으면 붙이지 않고, 길면 첫 지시와 최근 것을 남긴다', () => {
    expect(anchorOf([{ kind: 'text', at, text: 'x' }])).toBeUndefined()
    const many = [user('과제'), ...Array.from({ length: 40 }, (_, i) => user(`지시 ${i} ${'가'.repeat(400)}`))]
    const a = anchorOf(many)!
    expect(a).toContain('과제')
    expect(a).toContain('지시 39')
    expect(a).not.toContain('지시 0 ')
    expect(a).toMatch(/\(\d+ older lines left out\)/)
  })
  it('훅은 요약 뒤 시작(compact)에만 글을 붙인다', async () => {
    const hook = anchorHook(() => 'TASK')
    const base = { session_id: 's', transcript_path: '', cwd: '/' }
    const signal = new AbortController().signal
    expect(await hook({ ...base, hook_event_name: 'SessionStart', source: 'compact' }, undefined, { signal })).toEqual({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'TASK' } })
    expect(await hook({ ...base, hook_event_name: 'SessionStart', source: 'resume' }, undefined, { signal })).toEqual({})
    expect(await anchorHook(() => { throw new Error('x') })({ ...base, hook_event_name: 'SessionStart', source: 'compact' }, undefined, { signal })).toEqual({})
  })
})
