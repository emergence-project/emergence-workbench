// 보고서의 「관련 대화」와 대화의 「관련 피드백」 (명세 155). 어느 것이 이어지는지는 서버가 정한다 (서버 feedbackLinks.test.ts)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { FeedbackLink } from '@rw/core/contract/feedback'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Chat, ChatRow } from './api'
import { ChatFeedback, FeedbackChats, type ChatFeedbackLinks } from './FeedbackLinks'
import { qk } from './queries'

const KEY = '2026-12-28 10:00 홈'
const link = (chat: string, role: FeedbackLink['role']): FeedbackLink => ({ key: KEY, chat, title: `${chat} 대화`, role })
const row = (id: string, over: object) => ({ id, title: id, rid: '_app', changed: [], updated: '2026-12-01', state: 'idle', ...over }) as unknown as ChatRow
function draw(n: React.ReactNode, chats: ChatRow[] = []) {
  const client = new QueryClient()
  client.setQueryData(qk.agentChatList(), { chats, app: true })
  return renderToStaticMarkup(<QueryClientProvider client={client}>{n}</QueryClientProvider>)
}

it('관련 대화는 역할과 함께 나오고, 오른쪽 끝은 도는 중이면 상태, 아니면 PR이다', () => {
  const html = draw(<FeedbackChats links={[link('owner', 'owner'), link('maker', 'maker')]} />, [row('owner', { state: 'running', pr: { number: 9, url: 'x' } }), row('maker', { pr: { number: 12, url: 'x' } })])
  expect([...html.matchAll(/doc-chip-t">([^<]+)<.*?class="rel-role"[^>]*>([^<]+)<.*?rel-meta">(.*?)<\/div>/g)].map((m) => [m[1], m[2], m[3]!.replace(/<[^>]*>/g, '')]))
    .toEqual([['owner 대화', '맡음', '작업 중'], ['maker 대화', '만듦', '#12']])
})

it('관련 피드백은 역할과 피드백의 상태를 보이고, 없으면 까닭을 알린다', () => {
  const chat = { id: 'c', rid: '_app' } as unknown as Chat
  const item = { key: KEY, date: '2026-12-28', time: '10:00', target: '홈', kind: '수정', text: '카드를 끌고 싶다', n: 1 }
  const html = draw(<ChatFeedback chat={chat} links={{ rows: [{ item, role: 'maker' }], count: 1 } as unknown as ChatFeedbackLinks} />)
  for (const said of ['관련 피드백', '카드를 끌고 싶다', '만듦', '에이전트 차례']) expect(html).toContain(said)
  expect(draw(<ChatFeedback chat={chat} links={{ rows: [], count: 0 }} />)).toContain('이 대화가 맡거나 만든 피드백이 없습니다')
})
