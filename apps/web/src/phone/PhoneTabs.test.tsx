// 폰의 아래 탭 다섯 (2027-01-02 사용자 승인). 중앙 탭은 중앙 대화가 있으면 그 대화를, 없을 때만 처음 말하는 화면을 연다 (2027-01-01 피드백)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CENTRAL_RID, type ChatRow } from '../api'
import { CENTRAL_PAGE } from '../CentralChat'
import { qk } from '../queries'
import type { Route } from '../router'
import { tabRoute } from './screen'

vi.mock('../phoneLayout', async (orig) => ({ ...await orig<typeof import('../phoneLayout')>(), usePhone: () => true }))
vi.mock('./turns', async (orig) => ({ ...await orig<typeof import('./turns')>(), useTurns: () => ({ items: [] }) }))
const { PhoneTabs } = await import('./PhoneTabs')

const row = (o: Partial<ChatRow>): ChatRow => ({ id: 'c1', rid: CENTRAL_RID, title: '중앙', state: 'idle', archived: false, updated: '2027-01-01T09:00:00Z', ...o }) as ChatRow
const draw = (route: Route, chats: ChatRow[], app = true) => {
  const client = new QueryClient()
  client.setQueryData(qk.agentChatList(undefined), { chats, app })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}><PhoneTabs route={route} /></QueryClientProvider>)
  return { tabs: [...html.matchAll(/data-ui-item="(\w+)"/g)].map((m) => m[1]), on: /aria-current="page"[^>]*data-ui-item="(\w+)"/.exec(html)?.[1] }
}
const chats = [row({ id: 'old', archived: true }), row({ id: 'now' }), row({ id: 'other', rid: 'p1' })]

it('탭은 홈 · 대화 · 중앙 · 둘러보기 · 관리이고 지금 화면의 탭이 켜진다', () => {
  expect(draw({ page: 'home' }, chats)).toEqual({ tabs: ['home', 'agent', 'central', 'browse', 'manage'], on: 'home' })
  expect(draw({ page: 'agent' }, chats).on).toBe('agent')
  expect(draw({ page: 'study' }, chats).on).toBe('browse')
})
it('대화 가운데 중앙에만 아래 탭이 있다', () => {
  expect(draw({ page: 'agent', id: 'now' }, chats).on).toBe('central')
  expect(draw({ page: 'agent', id: CENTRAL_PAGE }, []).on).toBe('central')
  for (const id of ['old', 'other']) expect(draw({ page: 'agent', id }, chats).tabs).toEqual([])
})
it('중앙을 쓸 수 없는 앱에는 중앙 탭이 없다', () => {
  expect(draw({ page: 'home' }, [row({ id: 'other', rid: 'p1' })], false).tabs).toEqual(['home', 'agent', 'browse', 'manage'])
})
it('중앙 탭은 하던 중앙 대화를, 없으면 처음 말하는 화면을 연다', () => {
  expect(tabRoute('central', 'now')).toEqual({ page: 'agent', id: 'now' })
  expect(tabRoute('central')).toEqual({ page: 'agent', id: CENTRAL_PAGE })
})
