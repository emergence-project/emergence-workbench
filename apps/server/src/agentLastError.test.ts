import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { rowOf } from './agentChatsBase.js'
import type { Stored } from './agentChatsStored.js'
import { needsLogin } from './agentLastError.js'

const at = '2026-12-26T00:00:00Z'
const stored = (error: string, o: Partial<Stored> = {}) => ({
  id: 'a', rid: 'p', title: 'a', agent: 'claude-code', scope: { kind: 'project' }, write: 'none', state: 'error', mode: 'auto', model: 'default', effort: 'medium',
  claims: [], changed: [], todos: [], created: at, updated: at,
  items: [{ kind: 'user', id: 'u', at, text: '해 줘' }, { kind: 'error', at, text: error }] as ChatItem[], ...o,
}) as unknown as Stored

describe('사용자가 직접 풀어야 하는 오류 (할 일 104)', () => {
  it('로그인이 풀린 오류만 줄에 fix를 붙인다. 한도 · 비정상 종료 · 보관한 대화 · 넘긴 대화는 아니다', () => {
    expect(rowOf(stored('Not logged in · Please run /login')).fix).toBe('login')
    expect(rowOf(stored('Not logged in · Please run /login', { archived: true })).fix).toBeUndefined()
    expect(rowOf(stored('Not logged in · Please run /login', { state: 'stopped' })).fix).toBeUndefined()
    for (const e of ["You've hit your session limit · resets 3pm", 'Your credit balance is too low to access the Anthropic API', '에이전트가 끝났습니다 (1)', 'API Error: 500 x']) expect(rowOf(stored(e)).fix, e).toBeUndefined()
  })
  it('Claude 밖의 에이전트가 로그인을 요구하는 오류도 안다', () => {
    for (const e of ['이 컴퓨터에 Codex가 아직 없습니다. 설정 › 에이전트 › 계정의 Codex 「이 컴퓨터」 줄에서 ChatGPT로 연결해 주세요', 'Gemini was not found on this computer. Install it and sign in once: npm i', 'Authentication required', 'auth_required']) expect(needsLogin(e), e).toBe(true)
    expect(needsLogin('Codex 연결부를 받지 못했습니다. 인터넷 연결을 확인하고 다시 보내 주세요')).toBe(false)
  })
})
