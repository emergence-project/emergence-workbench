// 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26, 시안 acct-card): 제목 · 두 칸 · 단추 둘. 서버의 거절은 apps/server/src/agentAccountCard.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat } from './api'
import { AccountCard, accountCardPending, type AccountCardItem } from './AgentAccountCard'

const TO = { id: 'a1', name: 'Claude 콘솔', cost: '쓴 만큼 돈을 내는 콘솔 계정입니다', usd: 12.4 }
const card = (more: Partial<AccountCardItem> = {}): AccountCardItem => ({ kind: 'account', at: '2026-12-26T00:00:00', id: 'k1', why: '검산이 멈췄습니다.', from: { id: 'default', name: 'Claude Max' }, to: TO, ...more })
const chat = { id: 'c1', rid: 'p', items: [] } as unknown as Chat
const draw = (it: AccountCardItem) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><AccountCard chat={chat} it={it} dock /></QueryClientProvider>)
const text = (html: string) => html.replace(/<[^>]*>/g, '')

describe('돈이 드는 계정 카드', () => {
  it('제목 · 에이전트의 설명 · 바꿀 계정과 단추 둘을 보인다 (9)', () => {
    const html = draw(card())
    for (const x of ['이 대화를 돈 드는 계정으로 바꿀까요?', '이 대화에서만', '에이전트의 설명: 검산이 멈췄습니다.', 'Claude Max지금', 'Claude 콘솔이번 달 추정 12.40달러', '거절 · 이유 쓰기', '이 계정으로 바꾸기']) expect(text(html)).toContain(x)
    expect(html.match(/<button/g)).toHaveLength(2)
    expect(accountCardPending(card())).toBe(true)
  })
  it('이번 달 추정이 없는 계정은 돈이 드는 이유를 대신 보인다 (9)', () => {
    const { usd: _, ...to } = TO
    expect(text(draw(card({ to: { ...to, cost: '추가 사용량이 켜져 있어 한도를 넘으면 돈이 듭니다' } })))).toContain('Claude 콘솔추가 사용량이 켜져 있어 한도를 넘으면 돈이 듭니다')
  })
  it('요금제가 이름과 다르면 함께 보이고, 기다렸다가 바꾸지 못한 까닭을 보인다', () => {
    const html = text(draw(card({ from: { id: 'default', name: '이 컴퓨터', plan: 'Claude Max' }, fail: '로그아웃되어 바꾸지 않았습니다' })))
    expect(html).toContain('이 컴퓨터Claude Max지금'); expect(html).toContain('로그아웃되어 바꾸지 않았습니다')
  })
  it('제안한 계정이 골라져 있고 로그인한 다른 계정도 고를 수 있다. 지금 계정과 로그아웃된 계정은 없다', () => {
    const client = new QueryClient(), row = (id: string, name: string, login = true) => ({ id, name, login, limits: { five: { used: 8 }, week: { used: 31 } } })
    client.setQueryData(['claude-accounts'], { kind: 'claude', accounts: [row('default', 'Claude Max'), row('a1', 'Claude 콘솔'), row('a2', '둘째'), row('a3', '나간 계정', false)], base: 'default', roles: {}, cli: true })
    const html = renderToStaticMarkup(<QueryClientProvider client={client}><AccountCard chat={chat} it={card()} dock /></QueryClientProvider>)
const rows = [...html.matchAll(/<label.*?<\/label>/g)].map((m) => m[0])
    expect(rows.map(text)).toEqual(['Claude 콘솔제안이번 달 추정 12.40달러이번 주31%', '둘째추가로 돈이 들지 않음이번 주31%'])
    expect(rows.map((r) => r.includes('checked'))).toEqual([true, false])
  })
  it('일하는 중에 누른 카드는 접혀 취소만 보이고 답할 카드로 세지 않는다', () => {
    const it_ = card({ later: { id: 'a2', name: '둘째' } }), html = draw(it_)
    expect(text(html)).toContain('차례가 끝나면 바꿈Claude Max → 둘째취소'); expect(html.match(/<button/g)).toHaveLength(1); expect(accountCardPending(it_)).toBe(false)
  })
  it('에이전트의 글은 꾸밈없이 글자 그대로 보인다 (5)', () => {
    const html = draw(card({ why: '**굵게** [링크](https://example.org) <b>표시</b>' }))
    expect(html).toContain('**굵게** [링크](https://example.org) &lt;b&gt;표시&lt;/b&gt;'); expect(html).not.toContain('<a ')
  })
  it('답한 카드는 단추 없이 답과 이유를 한 줄로 보인다', () => {
    for (const [answer, word] of [['switched', '계정을 바꿈'], ['refused', '거절함'], ['withdrawn', '답하기 전에 닫힘']] as const) {
      const html = draw(card({ answer, note: '기다리세요' }))
      expect(html).not.toContain('<button'); expect(text(html)).toContain(`${word}Claude Max → Claude 콘솔 · 기다리세요`); expect(accountCardPending(card({ answer }))).toBe(false)
    }
  })
})
