// 허락 카드 아래의 한 줄 (명세 138 PR 3 검토): 이 대화의 종류가 좁게 시작할 때만 보이고, 종류마다 따로 고른 값이 있는 환경은 카드에서 풀지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { agentSettingsAtInstall, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import { AutoDefaultLine } from './AgentAskAutoDefault'
import { APP_RID } from './api'
import { qk } from './queries'

const draw = (s: AgentSettings, chat: { rid: string; feedback?: string; record?: unknown; parent?: string }) => {
  const client = new QueryClient()
  client.setQueryData(qk.agentSettings, s)
  return renderToStaticMarkup(<QueryClientProvider client={client}><AutoDefaultLine chat={chat} /></QueryClientProvider>)
}
const BUTTON = /<button[^>]*>앞으로 [^<]*「맡기기」로 시작<\/button>/

describe('허락 카드의 「앞으로 맡기기로 시작」 줄', () => {
  it('기본 값만 좁으면(새 설치의 처음 값) 누르는 단추가 보인다', () => {
    const html = draw(agentSettingsAtInstall({}, true), { rid: 'p' })
    expect(html).toMatch(BUTTON)
    expect(html).toContain('프로젝트와 라이브러리')
  })
  it('종류마다 따로 고른 좁은 값이 있는 환경은 단추 대신 설정으로 가는 길을 보인다 (피드백 처리가 읽기만인 옛 설정)', () => {
    const s = normalizeAgentSettings({ per: { 'claude-code': { trust: 'ask' } }, kinds: { base: { trust: 'ask' }, feedback: { trust: 'read' } } })
    const html = draw(s, { rid: APP_RID })
    expect(html).not.toMatch(BUTTON)
    expect(html).toContain('href="#/settings/agents/conversation"')
    expect(html).toContain('data-ui="자동 기본 줄"')
  })
  it('이 대화의 종류가 이미 맡기기로 시작하면 줄이 없다 (기록 줄만 좁은 옛 설정의 프로젝트 대화)', () => {
    const s = normalizeAgentSettings({ kinds: { base: { trust: 'auto' }, record: { trust: 'read' } } })
    expect(draw(s, { rid: 'p' })).toBe('')
    expect(draw(s, { rid: 'p', record: { id: 'r' } })).toContain('href="#/settings/agents/conversation"')
  })
})
