// 에이전트 프로그램의 알림 줄 (12/28 피드백): 답변 말풍선이 아닌 옅은 줄, 경고만 「경고」를 앞에 붙인다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import { ItemView } from './AgentChatItems'

const at = '2026-12-28T01:00:00.000Z'
const chat: Chat = {
  id: 'c', rid: 'p', title: 't', agent: 'codex', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium',
  claims: [], changed: [], added: 0, removed: 0, archived: false, created: at, updated: at, always: [], todos: [], items: [],
}
const row = (it: Extract<ChatItem, { kind: 'notice' }>) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ItemView chat={chat} it={it} onError={() => {}} /></QueryClientProvider>)

it('경고에는 「경고」를 붙이고, 알려 주는 말에는 붙이지 않는다', () => {
  const warn = row({ kind: 'notice', at, text: 'resuming with m0', warn: true })
  expect(warn).toContain('data-ui="에이전트 프로그램 알림"')
  expect(warn).toContain('ac-note muted')
  expect(warn).toContain('경고 · resuming with m0')
  const info = row({ kind: 'notice', at, text: 'compacted' })
  expect(info).toContain('compacted')
  expect(info).not.toContain('경고')
})
