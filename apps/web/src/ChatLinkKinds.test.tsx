// 대화의 링크 칸의 종류와 PR 카드 (시안 pr-links-f). 무엇이 드는지는 서버가 정한다 (서버 chatPrs.test.ts)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ChatPr } from '@rw/core/contract/chatPrs'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Chat } from './api'
import { ChatPrList, shownKind, useLinkKinds } from './ChatLinkKinds'
import { AppLinkProvider, MemoText } from './memo'
import { qk } from './queries'

const url = (n: number) => `https://github.com/someone/sample/pull/${n}`
const pr = (number: number, over: Partial<ChatPr> = {}): ChatPr => ({ number, url: url(number), made: false, ...over })
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const chat = { id: 'c', rid: '_app', items: [{ kind: 'text', at: 'x', text: '#7 · #8' }] } as unknown as Chat
function draw(n: React.ReactNode, prs: ChatPr[] = []) {
  const client = new QueryClient()
  client.setQueryData(qk.agentChatList(), { chats: [{ id: 'c', title: '대화', rid: '_app', pr: { number: 7, url: url(7) } }] })
  client.setQueryData(qk.agentChatPrs('c', '/7,8'), { prs })
  client.setQueryData(qk.feedbackLinks('chat', 'c'), [])
  client.setQueryData(qk.feedbackAll, { entries: [] })
  return renderToStaticMarkup(<QueryClientProvider client={client}>{n}</QueryClientProvider>)
}

it('PR 카드에 번호 · 만듦이나 언급 · 상태 · 제목 전문이 있고, 명세는 「ㄴ」으로 잇는다', () => {
  const html = draw(<ChatPrList prs={[pr(7, { made: true, title: '긴 제목', state: 'merged', spec: { path: '.agents/specs/139-a.md', unit: 'PR 1' } }), pr(8, { title: '열린 것', state: 'open' }), pr(9)]} />)
  expect(plain(html)).toBe('#7 만듦 합침 긴 제목 명세 139 · PR 1 › #8 언급 열림 열린 것 #9 언급')
  expect(html.split('kcard-thread"').length - 1).toBe(1)
  expect([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual([url(7), url(8), url(9)])
})

it('다섯을 넘으면 접고, 없으면 까닭을 알린다', () => {
  expect(draw(<ChatPrList prs={[1, 2, 3, 4, 5, 6, 7].map((n) => pr(n))} />)).toContain('2개 더 보기')
  expect(draw(<ChatPrList prs={[]} />)).toContain('이 대화가 만들거나 말한 PR이 없습니다')
})

it('고르기 전에는 든 것이 있는 첫 종류, 고른 뒤에는 비어 있어도 고른 종류다', () => {
  const views = [{ v: 'a', count: 0 }, { v: 'b', count: 2 }]
  expect([shownKind(views, undefined), shownKind(views, 'a')]).toEqual(['b', 'a'])
  // 앞 종류를 받는 중이면 뒤 종류를 먼저 보였다가 바꾸지 않는다. 모두 비면 첫 종류
  expect(shownKind([{ v: 'a', count: undefined }, { v: 'b', count: 2 }], undefined)).toBe('a')
  expect(shownKind([{ v: 'a', count: 0 }, { v: 'b', count: 0 }], undefined)).toBe('a')
})

it('앱을 고치는 대화의 링크 칸 머리줄은 고른 종류와 그 수를 보이고, 단추가 종류를 가른다', () => {
  const Pane = () => { const k = useLinkKinds(chat, true); return <>{k?.name}{k?.tabs}{k?.body}</> }
  const html = draw(<Pane />, [pr(7, { made: true, title: '제목' }), pr(8)])
  expect(plain(html)).toMatch(/^· PR 2 .*#7 만듦 제목/)
  expect([...html.matchAll(/role="tab" aria-selected="(\w+)"[^>]*aria-label="([^"]+)"/g)].map((m) => [m[2], m[1]])).toEqual([['피드백 0', 'false'], ['PR 2', 'true']])
})

it('글 속 PR 번호에 마우스를 올리면 제목이 보이고, 모르는 번호는 번호만 보인다', () => {
  const html = draw(<AppLinkProvider feedback chat={chat}><MemoText text="#7 · #8" /></AppLinkProvider>, [pr(7, { title: '제목' }), pr(8)])
  expect([...html.matchAll(/title="([^"]+)"/g)].map((m) => m[1])).toEqual(['PR #7 · 제목 (GitHub)', 'PR #8 (GitHub)'])
  expect(plain(html)).toBe('#7 · #8')
})
