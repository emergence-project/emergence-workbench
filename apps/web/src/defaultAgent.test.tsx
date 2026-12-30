// 새 대화의 기본 에이전트 (명세 85): 이 브라우저에서 에이전트를 고른 적이 없는 입력란은 설정의 기본 에이전트로 시작한다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { normalizeAgentSettings } from '@rw/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AGENT_PICK_KEY, useChatSettings } from './AgentPick'
import type { AgentKind, NewChatBody } from './api'
import { qk } from './queries'

/** 입력란이 시작하는 값과 새 대화 요청에 실을 값. remembered = 이 브라우저가 기억한 에이전트 */
function start(o: { base?: AgentKind; remembered?: AgentKind; first?: AgentKind; missing?: AgentKind[]; here?: boolean; hereKinds?: AgentKind[] }) {
  const kept = new Map(o.remembered ? [[AGENT_PICK_KEY, JSON.stringify({ agent: o.remembered })]] : [])
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) })
  const client = new QueryClient()
  client.setQueryData(qk.agentSettings, normalizeAgentSettings(o.base ? { agent: o.base } : {}))
  client.setQueryData(qk.agentKinds, (['claude-code', 'codex', 'gemini'] as const).map((id) => ({ id, name: id, installed: !o.missing?.includes(id), login: !o.missing?.includes(id) })))
  if (o.hereKinds) {
    client.setQueryData(qk.chatPlace, { server: { machine: 'mini', this: false }, remote: true, live: true, checked: true, open: false })
    client.setQueryData(qk.agentKindsHere, o.hereKinds.map((id) => ({ id, name: id, installed: true, login: true })))
  }
  let agent = '', body: Omit<NewChatBody, 'rid' | 'text'> = {}
  function Probe() { const [s, , b] = useChatSettings('project', o.here ?? false, o.first); agent = s.agent; body = b; return null }
  renderToStaticMarkup(<QueryClientProvider client={client}><Probe /></QueryClientProvider>)
  return { agent, sent: body.agent }
}
afterEach(() => { vi.unstubAllGlobals() })

describe('입력란이 시작하는 에이전트', () => {
  it('고른 적이 없으면 설정의 기본 에이전트로 시작하고, 새 대화도 그 에이전트로 보낸다', () => {
    expect(start({ base: 'codex' })).toEqual({ agent: 'codex', sent: 'codex' })
    expect(start({ base: 'gemini' })).toEqual({ agent: 'gemini', sent: 'gemini' })
  })
  it('기본 에이전트를 정하지 않았으면 Claude다', () => {
    expect(start({})).toEqual({ agent: 'claude-code', sent: undefined })
  })
  it('이 브라우저에서 고른 것이 설정보다 앞서고, 작업이 정한 에이전트가 그보다 앞선다', () => {
    expect(start({ base: 'codex', remembered: 'claude-code' }).agent).toBe('claude-code')
    expect(start({ base: 'codex', remembered: 'claude-code', first: 'gemini' }).agent).toBe('gemini')
  })
  it('아무도 고르지 않았을 때만 쓸 수 있는 에이전트로 시작하고, 고른 에이전트는 그 컴퓨터에 없어도 바꾸지 않는다 (12/30)', () => {
    expect(start({ missing: ['claude-code'] }).agent).toBe('codex')
    for (const o of [{ base: 'gemini' }, { remembered: 'gemini' }, { first: 'gemini' }] as const) expect(start({ ...o, missing: ['gemini'] })).toEqual({ agent: 'gemini', sent: 'gemini' })
    expect(start({ remembered: 'x-Antigravity' })).toEqual({ agent: 'x-Antigravity', sent: 'x-Antigravity' })
  })
  it('쓸 수 있는 에이전트는 대화가 도는 컴퓨터의 목록에서 고른다 (12/30)', () => {
    const o = { missing: ['claude-code'] as AgentKind[], hereKinds: ['claude-code'] as AgentKind[] }
    expect(start({ ...o, here: true }).agent).toBe('claude-code')
    expect(start({ ...o, here: false }).agent).toBe('codex')
  })
})
