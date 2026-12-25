// 오래된 줄이 잘린 대화도 비용은 처음부터 센 값이다 (안정성 검토 #12)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ChatUsage } from './AgentChatInfo'
import type { Chat } from './api'

const turn = (cost: number, spent: number) => ({ kind: 'result', at: '', ok: true, cost, spent, tokens: { in: 10, out: 1 } })
const chat = (more: object) => ({ id: 'c', rid: 'p', title: 'T', agent: 'claude-code', model: 'default', effort: 'medium', state: 'idle', scope: { kind: 'project' }, items: [turn(8.5, 0.5), turn(9, 0.5)], always: [], todos: [], changed: [], claims: [], ...more }) as unknown as Chat
const shown = (c: Chat) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ChatUsage chat={c} /></QueryClientProvider>)

it('잘린 대화는 남은 첫 차례 앞의 누적값부터 더하고, 잘리지 않은 대화(되돌려 가른 것)는 차례 몫만 더한다', () => {
  expect(shown(chat({ trimmed: 40 }))).toContain('$9.00')
  expect(shown(chat({}))).toContain('$1.00')
})
