// 명세 138 C9: 없앤 설정 항목(종류마다 고르던 시작 권한 · Claude 시작 권한 줄 · 권한 단계 표)이 있던 옛 주소가 그 항목을 이어받은 자리로 열린다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings } from '@rw/core'
import { AgentSettings } from './AgentSettings'
import { qk } from './queries'
import { parseRoute, type AgentSub, type Route } from './router'

// 본 기록(agentSeen.ts)은 브라우저에서만 읽는 값이라, 글로 그리는 시험에서는 고정 값으로 둔다
vi.mock('./agentSeen', async (orig) => ({ ...(await orig<typeof import('./agentSeen')>()), useSeen: () => ({}) }))

/** 주소를 읽어 그 쪽을 그린다 (설정 값은 읽어 둔 것으로) */
const open = (hash: string, s = DEFAULT_AGENT_SETTINGS) => {
  const route: Route = parseRoute(hash)
  if (route.page !== 'settings' || route.part !== 'agents') throw new Error(`not an agent settings address: ${hash}`)
  const sub: AgentSub = route.sub ?? 'accounts'
  const client = new QueryClient()
  client.setQueryData(qk.agentSettings, s)
  return { sub, html: renderToStaticMarkup(<QueryClientProvider client={client}><AgentSettings sub={sub} onSaved={() => undefined} /></QueryClientProvider>) }
}

describe('없앤 항목의 옛 주소 (명세 138 C9)', () => {
  it('종류마다 고르던 시작 권한의 주소는 대화 기본 설정의 「새 대화의 권한」으로 열린다', () => {
    const { sub, html } = open('#/settings/agents/conversation')
    expect(sub).toBe('conversation')
    expect(html).toContain('data-ui="새 대화의 권한"')
    // 없앤 칸은 표에 없다
    expect(html).not.toContain('시작 권한 고르기')
  })
  it('옛 값이 좁은 설정으로 열면 그 주소에 「묻지 않게 바꾸기」가 있다', () => {
    const narrow = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } }, kinds: { base: { trust: 'ask' } } })
    expect(open('#/settings/agents/conversation', narrow).html).toContain('data-ui="묻지 않게 바꾸기"')
  })
  it('권한 단계 표 · Claude 시작 권한 줄의 주소(더 옛 주소 auto도)는 「대화의 권한」으로 열리고, 새 대화의 권한으로 가는 길이 있다', () => {
    for (const hash of ['#/settings/agents/permissions', '#/settings/agents/auto']) {
      const { sub, html } = open(hash)
      expect(sub).toBe('permissions')
      expect(html).toContain('data-ui="대화의 권한"')
      expect(html).toMatch(/data-ui="시작 단계 링크"[^>]*href="#\/settings\/agents\/conversation"|href="#\/settings\/agents\/conversation"[^>]*data-ui="시작 단계 링크"/)
      // 없앤 표의 이름 (uiNames.old.en.json의 「권한 단계」)
      expect(html).not.toMatch(/data-ui=.권한 단계./)
    }
  })
})
