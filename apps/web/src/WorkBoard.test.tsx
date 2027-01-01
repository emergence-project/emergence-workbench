// 작업 현황의 「내 차례」는 입력란 위 답할 카드와 같은 카드를 센다 (명세 127 C4): 카드 종류가 늘어도 두 곳이 어긋나지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { dockPending } from './AgentAskDock'
import type { BoardRow } from './centralBoard'
import { hasTurn, turnCount, TurnSection } from './WorkBoard'

const at = '2026-12-23T12:00:00'
const item = (kind: string, id: string, more: object = {}) => ({ kind, at, id, ...more }) as unknown as ChatItem
const chatOf = (items: ChatItem[]) => ({ id: 'c1', rid: 'p', title: '대화', state: 'idle', items, always: [], todos: [] }) as unknown as Chat
/** The kinds of card the dock shows above the input */
const KINDS = ['ask', 'feedback', 'project', 'send', 'turns', 'confirm', 'info', 'guide', 'topic', 'canon', 'env', 'account', 'accept', 'setting'] as const

describe('작업 현황의 내 차례와 답할 카드', () => {
  it.each(KINDS)('답하지 않은 %s 카드 하나만 있어도 내 차례다', (kind) => {
    const it = item(kind, 'k1')
    expect(dockPending(it)).toBe(true)
    expect(hasTurn(chatOf([it]))).toBe(true)
    const html = renderToStaticMarkup(<TurnSection chat={chatOf([it])} rows={[]} />)
    expect(html).toContain('data-ui="작업 현황 답할 카드"')
    expect(html).toContain('답할 카드 1개')
  })

  it.each(KINDS)('답한 %s 카드는 세지 않는다', (kind) => {
    const it = item(kind, 'k1', { answer: kind === 'ask' ? 'allow' : { at } })
    expect(hasTurn(chatOf([it]))).toBe(false)
    expect(renderToStaticMarkup(<TurnSection chat={chatOf([it])} rows={[]} />)).toBe('')
  })

  it('레일 단추의 수(turnCount)는 「내 차례」 배지와 같고, 내 차례가 없으면 0이다', () => {
    const row = (id: string, group: BoardRow['group']): BoardRow => ({ key: id, rid: 'p', title: id, stage: '', mark: 'idle', group, rank: 0 })
    const rows = [row('a', 'turn'), row('b', 'turn'), row('c', 'kids'), row('d', 'done')]
    const badge = (chat: Chat, r: BoardRow[]) => {
      const client = new QueryClient()
      return Number(/class="rail-count">(\d+)</.exec(renderToStaticMarkup(<QueryClientProvider client={client}><TurnSection chat={chat} rows={r} /></QueryClientProvider>))?.[1] ?? 0)
    }
    // 답할 카드는 여러 개여도 한 줄이다
    const cards = chatOf([item('ask', 'k1'), item('ask', 'k2')])
    for (const [chat, r, n] of [[cards, rows, 3], [chatOf([]), rows, 2], [cards, [], 1], [chatOf([]), rows.slice(2), 0]] as const) {
      expect(turnCount(chat, r)).toBe(n)
      expect(badge(chat, [...r])).toBe(n)
    }
  })

  it('「답할 카드 n개」의 수는 입력란 위 카드 수와 같다', () => {
    const items = [item('user', 'u', { text: '말' }), ...KINDS.map((k, i) => item(k, `k${i}`))]
    expect(items.filter(dockPending)).toHaveLength(KINDS.length)
    expect(renderToStaticMarkup(<TurnSection chat={chatOf(items)} rows={[]} />)).toContain(`답할 카드 ${KINDS.length}개`)
  })
})
