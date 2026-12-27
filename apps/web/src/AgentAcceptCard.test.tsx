// 받기 카드의 화면 (12/27): 보고마다 네모와 여는 링크, 누르면 고른 보고만 보낸다. 서버는 apps/server/src/plugins/proposals/accept.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { agentChatsApi, type Chat } from './api'
import { AcceptCard, AcceptCardSpot, type AcceptCardItem } from './AgentAcceptCard'

const shown: { choices: { ui: string; label: unknown; run(): void }[] } = { choices: [] }
vi.mock('./AgentAskFrame', async (orig) => {
  const real = await orig<typeof import('./AgentAskFrame')>()
  return { ...real, Choices: (p: Parameters<typeof real.Choices>[0]) => { shown.choices = p.choices as typeof shown.choices; return real.Choices(p) } }
})

const A = 'r-20261227-100000-aaaaaa', B = 'r-20261227-100001-bbbbbb'
const card = (more: Partial<AcceptCardItem> = {}): AcceptCardItem => ({
  kind: 'accept', at: '2026-12-27T00:00:00', id: 'k1', reports: [
    { id: A, what: '저장 알림이 두 번 뜬다', type: '수정', kind: '버그', importance: '높음' },
    { id: B, what: '표가 잘린다', type: '제안', kind: '디자인', importance: '낮음' },
  ], ...more,
})
const chat = { id: 'c1', rid: '_app', items: [] } as unknown as Chat
const draw = (x: AcceptCardItem) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><AcceptCard chat={chat} it={x} dock /></QueryClientProvider>)

it('보고를 모두 고른 채로 보이고, 줄마다 그 보고를 여는 링크가 있다', () => {
  const html = draw(card())
  for (const x of ['피드백으로 받을까요?', '저장 알림이 두 번 뜬다', '표가 잘린다', '2건 받기', '받지 않기', `href="#/feedback/proposals/${A}"`]) expect(html).toContain(x)
  expect(html.match(/checked=""/g)).toHaveLength(2)
  expect(renderToStaticMarkup(<AcceptCardSpot it={card()} />)).toContain('피드백으로 받을까요? · 보고 2건')
})

it('「받기」는 고른 보고를, 「받지 않기」는 답만 보낸다', async () => {
  const sent = vi.spyOn(agentChatsApi, 'acceptCard').mockResolvedValue(chat)
  draw(card())
  shown.choices.find((c) => c.ui === '보고 받기 버튼')!.run()
  shown.choices.find((c) => c.ui === '보고 받지 않기 버튼')!.run()
  expect(sent.mock.calls).toEqual([['c1', { card: 'k1', answer: 'accept', ids: [A, B] }], ['c1', { card: 'k1', answer: 'drop' }]])
})

it('답한 카드는 받은 수와 피드백 링크, 받지 못한 까닭을 보인다', () => {
  const html = draw(card({ answer: 'accepted', done: [{ id: A, key: '2026-12-27 10:00 노트' }], failed: [{ id: B, why: '이미 거른 보고' }] }))
  for (const x of ['1건을 피드백으로 받음', `#/feedback/${encodeURIComponent('2026-12-27 10:00 노트')}`, '1건은 받지 못했습니다', '표가 잘린다 (이미 거른 보고)']) expect(html).toContain(x)
  expect(html).not.toContain('<button')
  expect(draw(card({ answer: 'dropped' }))).toContain('받지 않음')
  expect(draw(card({ answer: 'withdrawn' }))).toContain('새 카드로 바뀜')
})
