// 중앙이 전한 말 · 시안 카드 (11/30 사용자 결정, 시안 C-B-B): 같은 말풍선을 왼쪽에 「중앙이 전함」, 시안 카드는 사용자만 답하고 답하면 한 줄로 접힌다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { ItemView } from './AgentChatItems'
import { MockupCard, PlanCard } from './AgentAskCards'

type Ask = Extract<ChatItem, { kind: 'ask' }>
const chat = { id: '2026-11-30-aaaa0001', rid: '_app', state: 'waiting', items: [] } as unknown as Chat
const wrap = (x: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{x}</QueryClientProvider>)
const at = '2026-11-30T21:40:00'

describe('중앙이 전한 말', () => {
  it('내 말풍선(.ac-me)을 그대로 왼쪽(relayed)에, 머리 「중앙이 전함 · 시각」, 되돌리기 없음', () => {
    const it2: ChatItem = { kind: 'user', at, text: '식 (3)도 봐 줘', point: 'p1', relayed: true }
    const html = wrap(<ItemView chat={{ ...chat, state: 'idle' } as Chat} it={it2} onError={() => undefined} onRewind={() => undefined} />)
    expect(html).toContain('data-ui="중앙이 전함"')
    expect(html).toContain('class="ac-me relayed"')
    expect(html).toMatch(/class="ac-relay-head">중앙이 전함 · 21:40</)
    expect(html).not.toContain('data-ui="여기로 되돌리기"')
    expect(html).not.toContain('data-ui="내 지시"')
  })

  it('사용자 말은 그대로 오른쪽 「내 지시」와 되돌리기', () => {
    const html = wrap(<ItemView chat={{ ...chat, state: 'idle' } as Chat} it={{ kind: 'user', at, text: '내가 말함', point: 'p1' }} onError={() => undefined} onRewind={() => undefined} />)
    expect(html).toContain('data-ui="내 지시"')
    expect(html).toContain('data-ui="여기로 되돌리기"')
    expect(html).not.toContain('relayed')
  })
})

describe('시안 카드', () => {
  const ask: Ask = { kind: 'ask', at, id: 'm1', tool: 'mockup_ask', summary: '시안 · a · b', mockup: { files: ['a', 'b'], options: ['A', 'B'] } }

  it('기다릴 때: 주황 점 · 시안 · 「사용자만 답합니다」 · 안마다 「A로 진행」 · 「아니요, 바꿀 점 쓰기」', () => {
    const html = wrap(<MockupCard chat={chat} it={ask} onError={() => undefined} dock />)
    expect(html).toContain('data-ui="시안 카드"')
    expect(html).toContain('class="turn-dot"')
    expect(html).toContain('이 카드는 사용자만 답합니다')
    expect(html).toContain('A로 진행')
    expect(html).toContain('B로 진행')
    expect(html).toContain('아니요, 바꿀 점 쓰기')
  })

  it('시안 하나면 「진행」 한 버튼', () => {
    const html = wrap(<MockupCard chat={chat} it={{ ...ask, mockup: { files: ['a'], options: [] } }} onError={() => undefined} dock />)
    expect(html.match(/data-ui="시안 진행 버튼"/g)).toHaveLength(1)
    expect(html).not.toContain('로 진행')
    expect(html).toContain('ac-well-label">시안</div>')
  })

  it('시안이 둘 이상이면 이름표에 수를 보인다 (12/27: 그림이 카드 아래로 밀려도 몇 개인지 알게)', () => {
    const html = wrap(<MockupCard chat={chat} it={{ ...ask, mockup: { files: ['a', 'b', 'c'], options: ['A', 'B', 'C'] } }} onError={() => undefined} dock />)
    expect(html).toContain('ac-well-label">시안 3개</div>')
  })

  it('할 말 없이 「아니요」면 「닫음」, 할 말이 있으면 「바꿔서 다시」', () => {
    expect(wrap(<MockupCard chat={chat} it={{ ...ask, answer: 'deny', answeredAt: '2026-11-30T21:42:00' }} onError={() => undefined} />)).toContain('시안 · 닫음 · 사용자 · 21:42')
    expect(wrap(<MockupCard chat={chat} it={{ ...ask, answer: 'deny', note: '더 작게', answeredAt: '2026-11-30T21:42:00' }} onError={() => undefined} />)).toContain('시안 · 바꿔서 다시 · 사용자 · 21:42')
  })

  it('답하면 한 줄: 「시안 · B로 진행 · 사용자 · 21:42」', () => {
    const html = wrap(<MockupCard chat={chat} it={{ ...ask, answer: 'allow', choice: 1, answeredAt: '2026-11-30T21:42:00' }} onError={() => undefined} />)
    expect(html).toContain('시안 · B로 진행 · 사용자 · 21:42')
    expect(html).not.toContain('turn-dot')
    expect(html).toContain('ac-mockup-card done')
  })
})

describe('계획 카드', () => {
  const ask: Ask = { kind: 'ask', at, id: 'p1', tool: 'ExitPlanMode', summary: '계획', plan: '1. 고친다' }

  it('기다릴 때 시안 카드와 같은 물음 줄에 「이 카드는 사용자만 답합니다」 (중앙이 답하는 허락 카드와 헷갈리지 않게, 11/30)', () => {
    const html = wrap(<PlanCard chat={chat} it={ask} onError={() => undefined} dock />)
    expect(html).toContain('data-ui="계획 카드"')
    expect(html).toMatch(/class="muted ac-hint ac-choices-q">이 카드는 사용자만 답합니다 · 자동이어도 삭제 · 외부 전송은 묻습니다</)
  })

  it('첫 답은 「허락 · 자동」이고, 다른 권한으로 이어 가는 답과 거절은 그대로다 (12/26 사용자 결정)', () => {
    const html = wrap(<PlanCard chat={chat} it={ask} onError={() => undefined} dock />)
    expect(html.match(/<button[^>]*primary[^>]*>/g)).toEqual([expect.stringContaining('data-ui="계획 승인 자동 버튼"')])
    for (const ui of ['계획 승인 버튼', '계획 승인 묻기 버튼', '다르게 말하기']) expect(html).toContain(`data-ui="${ui}"`)
  })

  it('새 계획 카드가 대신해 닫힌 카드는 「새 계획으로 바뀜」, 멈춤으로 닫힌 카드는 「답하기 전에 멈춤」', () => {
    expect(wrap(<PlanCard chat={chat} it={{ ...ask, answer: 'deny', expired: true, replaced: true }} onError={() => undefined} />)).toContain('새 계획으로 바뀜')
    expect(wrap(<PlanCard chat={chat} it={{ ...ask, answer: 'deny', expired: true }} onError={() => undefined} />)).toContain('답하기 전에 멈춤')
  })

  it('답한 카드에는 물음 줄이 없다', () => {
    expect(wrap(<PlanCard chat={chat} it={{ ...ask, answer: 'allow' }} onError={() => undefined} />)).not.toContain('사용자만 답합니다')
  })
})
