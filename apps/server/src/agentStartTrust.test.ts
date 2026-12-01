// 새 대화의 시작 권한 (12/1 「설정 값이 모든 종류 대화의 기본, 직접 고른 것만 예외」): 대화 종류 × 직접 고름 · 설정 · 기본
import { describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@rw/core'
import type { NewChatBody } from '@rw/core/contract/agentChats'
import { startTrust } from './agentStartTrust.js'

const ask: AgentSettings = { ...DEFAULT_AGENT_SETTINGS, per: { ...DEFAULT_AGENT_SETTINGS.per, 'claude-code': { trust: 'ask', role: 'write' } } }
const runs: AgentSettings = { ...DEFAULT_AGENT_SETTINGS, per: { ...DEFAULT_AGENT_SETTINGS.per, 'claude-code': { trust: 'edit', role: 'write', auto: { read: true, run: true, web: false } } } }
const readOnly: AgentSettings = { ...DEFAULT_AGENT_SETTINGS, per: { ...DEFAULT_AGENT_SETTINGS.per, 'claude-code': { trust: 'read', role: 'write' } } }
const plan: AgentSettings = { ...DEFAULT_AGENT_SETTINGS, per: { ...DEFAULT_AGENT_SETTINGS.per, 'claude-code': { trust: 'plan', role: 'write' } } }

/** 만드는 쪽이 보내는 몸 (agentCentral.ts · agentFeedbackTick.ts · agentChats.ts의 기록 대화와 같은 모양) */
const kinds: Record<string, NewChatBody> = {
  '하위 (앱)': { rid: '_app', text: 'x' },
  '하위 (프로젝트)': { rid: 'p', text: 'x', scope: { kind: 'project' }, write: 'notes' },
  '피드백': { rid: '_app', text: 'x', model: 'opus' },
  '기록 지시': { rid: 'p', text: 'x', write: 'notes' },
}

describe('시작 권한', () => {
  it('설정의 처음 값은 Claude 자동, 설정을 받지 않는 곳은 고치기 자동 수락', () => {
    for (const [k, b] of Object.entries(kinds)) expect(startTrust(b, DEFAULT_AGENT_SETTINGS), k).toMatchObject({ write: 'notes', mode: 'auto' })
    expect(startTrust({ rid: 'p', text: 'x' })).toEqual({ mode: 'edit' })
  })
  it('설정 값이 하위 · 피드백 · 기록 지시의 시작 권한이 된다', () => {
    for (const [k, b] of Object.entries(kinds)) expect(startTrust(b, ask), k).toEqual({ write: 'notes', mode: 'ask' })
    for (const [k, b] of Object.entries(kinds)) expect(startTrust(b, runs), k).toEqual({ write: 'notes', mode: 'edit', auto: { read: true, run: true, web: false } })
    for (const [k, b] of Object.entries(kinds)) expect(startTrust(b, readOnly), k).toEqual({ write: 'read', mode: 'edit' })
  })
  it('직접 고른 것(입력란 새 대화 · 중앙)은 설정과 상관없이 그대로', () => {
    expect(startTrust({ rid: 'p', text: 'x', write: 'notes', mode: 'plan' }, ask)).toEqual({ write: 'notes', mode: 'plan' })
    expect(startTrust({ rid: '_central', text: 'x', write: 'read', mode: 'edit' }, runs)).toEqual({ write: 'read', mode: 'edit' })
    expect(startTrust({ rid: 'p', text: 'x', mode: 'ask', auto: { read: true, run: false, web: false } }, runs)).toEqual({ mode: 'ask', auto: { read: true, run: false, web: false } })
  })
  it('기록 질문(읽기만)은 넓히지 않는다: 자동 허용을 넣지 않고 계획은 고치기 자동 수락으로', () => {
    const q: NewChatBody = { rid: 'p', text: 'x', write: 'read' }
    expect(startTrust(q, runs)).toEqual({ write: 'read', mode: 'edit' })
    expect(startTrust(q, ask)).toEqual({ write: 'read', mode: 'ask' })
    expect(startTrust(q, plan)).toEqual({ write: 'read', mode: 'edit' })
  })
  it('에이전트마다 그 에이전트의 값 (Codex 기본은 묻기)', () => {
    expect(startTrust({ rid: 'p', text: 'x', agent: 'codex' }, DEFAULT_AGENT_SETTINGS)).toMatchObject({ mode: 'ask' })
  })
})
