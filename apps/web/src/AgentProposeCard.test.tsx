// 검토나 토론을 제안하는 카드 (명세 168, 승인 시안): 묻는 말 · 까닭 · 검토자나 참가자 · 단추 둘. 서버의 거절은 apps/server/src/agentProposeCard.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat } from './api'
import { dockPending } from './AgentAskDock'
import { ProposeCard, proposeCardPending, type ProposeCardItem } from './AgentProposeCard'

const card = (more: Partial<ProposeCardItem> = {}): ProposeCardItem => ({ kind: 'propose', at: '2026-12-29T00:00:00', id: 'k1', what: 'review', why: '경우를 새로 나누었습니다.', by: ['codex', 'x-Antigravity'], ...more })
const chat = { id: 'c1', rid: 'p', agent: 'claude-code', items: [] } as unknown as Chat
const draw = (it: ProposeCardItem) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ProposeCard chat={chat} it={it} dock /></QueryClientProvider>)
const text = (html: string) => html.replace(/<[^>]*>/g, '')

describe('검토 · 토론 제안 카드', () => {
  it('검토: 까닭과 검토자, 「하지 않기」와 「검토하기」', () => {
    const html = draw(card())
    for (const x of ['검토할까요?', 'Claude의 제안', '경우를 새로 나누었습니다.', '검토자: Codex · Antigravity', '하지 않기검토하기']) expect(text(html)).toContain(x)
    expect(html.match(/<button/g)).toHaveLength(2)
    expect([proposeCardPending(card()), dockPending(card())]).toEqual([true, true])
  })
  it('토론: 물음과 참가자를 보인다', () => {
    for (const x of ['토론할까요?', '물음맞나?', '참가자: Codex · Antigravity', '하지 않기토론 열기']) expect(text(draw(card({ what: 'debate', q: '맞나?' })))).toContain(x)
  })
  it('답한 카드는 한 줄이고 단추가 없다', () => {
    const done = card({ answer: 'refused' })
    expect(text(draw(done))).toBe('검토하지 않음경우를 새로 나누었습니다.')
    expect(text(draw(card({ answer: 'started' })))).toContain('검토를 맡김')
    expect(draw(done)).not.toContain('<button')
    expect(dockPending(done)).toBe(false)
  })
})
