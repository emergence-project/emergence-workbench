// 폰 에이전트 탭의 「중앙」 줄 (2027-01-01 피드백): 중앙 대화가 있으면 그 대화를, 없을 때만 처음 말하는 화면을 연다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CENTRAL_RID, type ChatRow } from '../api'
import { qk } from '../queries'
import type { PhoneLine as Line } from './lines'

const seen = vi.hoisted(() => ({ lines: new Map<string, () => void>(), go: vi.fn() }))
vi.mock('../router', async (orig) => ({ ...await orig<typeof import('../router')>(), go: seen.go }))
vi.mock('./lines', async (orig) => {
  const real = await orig<typeof import('./lines')>()
  return { ...real, PhoneLine: (p: ComponentProps<typeof Line>) => { seen.lines.set(p.ui, p.onClick); return <real.PhoneLine {...p} /> } }
})
const { PhoneChats } = await import('./PhoneChats')

const row = (o: Partial<ChatRow>): ChatRow => ({ id: 'c1', rid: CENTRAL_RID, title: '중앙', state: 'idle', archived: false, updated: '2027-01-01T09:00:00Z', ...o }) as ChatRow
const opened = (chats: ChatRow[]) => {
  const client = new QueryClient()
  client.setQueryData(qk.agentChatList(undefined), { chats, app: true })
  renderToStaticMarkup(<QueryClientProvider client={client}><PhoneChats /></QueryClientProvider>)
  seen.go.mockReset()
  seen.lines.get('중앙 대화 줄')!()
  return seen.go.mock.calls[0]![0]
}

it('중앙 대화가 있으면 그 대화를 연다', () => {
  expect(opened([row({ id: 'old', archived: true }), row({ id: 'now' })])).toEqual({ page: 'agent', id: 'now' })
})
it('중앙 대화가 없으면 처음 말하는 화면을 연다', () => {
  expect(opened([])).toEqual({ page: 'agent', id: 'central' })
  expect(opened([row({ id: 'old', archived: true })])).toEqual({ page: 'agent', id: 'central' })
})
