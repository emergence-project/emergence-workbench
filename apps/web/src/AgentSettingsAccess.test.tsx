// 명세 195 PR 1: 이 앱을 부르는 에이전트 줄의 「연결」과 접속 받기 스위치
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { AgentSettings } from './AgentSettings'
import { setupApi, type SetupView } from './api'
import { qk } from './queries'

vi.mock('./agentSeen', async (orig) => ({ ...(await orig<typeof import('./agentSeen')>()), useSeen: () => ({}) }))

type Row = SetupView['agents'][number]
const row = (key: Row['key'], name: string, o: Partial<Row> = {}): Row => ({ key, name, installed: true, registered: false, at: null, command: 'x', blocked: false, ...o })

it('등록했거나 부른 줄과 「그 밖의 에이전트」에 스위치, 등록 전이면 「연결」, 없는 에이전트는 둘 다 없다', () => {
  const client = new QueryClient()
  client.setQueryData(qk.agentSettings, DEFAULT_AGENT_SETTINGS)
  // 이 쪽이 읽는 것은 agents · otherAgents · outsideChats뿐이다
  client.setQueryData<Pick<SetupView, 'agents' | 'otherAgents' | 'outsideChats'>>(qk.setup, {
    agents: [row('claude-code', 'Claude Code', { registered: true }), row('codex', 'Codex', { registered: true, blocked: true }), row('antigravity', 'Antigravity'), row('grok', 'Grok', { installed: false })],
    otherAgents: { at: null, blocked: false }, outsideChats: false,
  })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}><AgentSettings sub="tools" onSaved={() => undefined} /></QueryClientProvider>)
  const switches = [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map(([b]) => [/aria-label="([^"]*)"/.exec(b)?.[1], /aria-checked="([^"]*)"/.exec(b)?.[1]])
  expect(switches.filter(([l]) => /접속 받기/.test(l ?? ''))).toEqual([['Claude Code 접속 받기', 'true'], ['Codex 접속 받기', 'false'], ['그 밖의 에이전트 접속 받기', 'true']])
  expect(switches).toContainEqual(['대화 읽기', 'false'])
  expect(html).toContain('막음. 이 앱의 도구를 쓰지 못합니다.')
  expect(html.match(/>연결</g)).toHaveLength(1)
  expect(html).toContain('x.ai/cli/install.sh')
})

it('스위치는 그 에이전트 하나의 접속만 바꾼다', async () => {
  const sent = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } }))
  await setupApi.setAgentAccess('grok', false)
  expect(sent.mock.calls[0]?.[0]).toBe('/api/setup/agents/grok/access')
  expect(sent.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT', body: '{"allowed":false}' })
  sent.mockRestore()
})
