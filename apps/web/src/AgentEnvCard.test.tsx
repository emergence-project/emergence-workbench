// 폴더 · 사이트를 청하는 카드 (명세 138 PR 2): 물음 · 이유 · 자리와 단추 셋, 답한 뒤의 한 줄. 서버의 거절은 apps/server/src/agentEnvAsk.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat } from './api'
import { EnvCard, envCardPending, type EnvCardItem } from './AgentEnvCard'

const card = (more: Partial<EnvCardItem> = {}): EnvCardItem => ({ kind: 'env', at: '2026-12-25T00:00:00', id: 'e1', want: 'read', place: '/Users/someone/data/runs', why: '측정값을 읽어야 합니다', ...more })
const chat = { id: 'c1', rid: 'p', items: [] } as unknown as Chat
const draw = (it: EnvCardItem) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><EnvCard chat={chat} it={it} dock /></QueryClientProvider>)

describe('폴더 · 사이트를 청하는 카드', () => {
  it('이유와 자리를 보이고, 단추는 이 대화만 · 거절 · 환경에 추가 셋이다. 어느 환경의 목록에 들어가는지 적는다', () => {
    const html = draw(card())
    for (const x of ['측정값을 읽어야 합니다', '/Users/someone/data/runs', '이 대화만 허락 버튼', '폴더 · 사이트 거절 버튼', '환경에 추가 버튼', '프로젝트와 라이브러리의 폴더 목록']) expect(html).toContain(x)
    expect(html.match(/<button/g)).toHaveLength(3)
    expect(envCardPending(card())).toBe(true)
  })
  it('사이트는 이름만, 답한 카드는 단추 없이 답과 자리를 한 줄로 보인다', () => {
    expect(draw(card({ want: 'site', place: 'example.org' })).match(/example\.org/g)).toHaveLength(1)
    const html = draw(card({ answer: 'denied' }))
    expect(html).not.toContain('허락 버튼'); expect(html).toContain('/Users/someone/data/runs'); expect(html).toContain('#/settings/agents/environments/project')
    expect(envCardPending(card({ answer: 'denied' }))).toBe(false)
    expect(envCardPending(card({ answer: 'withdrawn' }))).toBe(false); expect(draw(card({ answer: 'withdrawn' }))).not.toContain('<button')
  })
})
