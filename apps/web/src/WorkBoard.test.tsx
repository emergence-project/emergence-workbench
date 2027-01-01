// 작업 현황의 「내 차례」는 입력란 위 답할 카드와 같은 카드를 센다 (명세 127 C4): 카드 종류가 늘어도 두 곳이 어긋나지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { dockPending } from './AgentAskDock'
import type { BoardRow } from './centralBoard'
import type { BoardKid, WorkRow } from './api'
import { dockCards, hasTurn, turnCount } from './WorkBoard'
import { WorkSection } from './WorkNote'

const at = '2026-12-23T12:00:00'
const item = (kind: string, id: string, more: object = {}) => ({ kind, at, id, ...more }) as unknown as ChatItem
const chatOf = (items: ChatItem[]) => ({ id: 'c1', rid: 'p', title: '대화', state: 'idle', items, always: [], todos: [] }) as unknown as Chat
const draw = (chat: Chat, rows: BoardRow[] = [], o: { work?: WorkRow[]; kids?: BoardKid[]; app?: number } = {}) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
  <WorkSection chat={chat.id} board={{ kids: o.kids ?? [], self: { id: 'c1', rid: 'p', title: '대화', state: 'idle', archived: false, updated: at }, ...(o.work && { work: { rows: o.work, loose: [], turns: 0, stale: 0 } }) }} cards={dockCards(chat.items)} need={turnCount(chat, rows)} app={o.app} now={Date.parse(at)} />
</QueryClientProvider>)
const doing = (id: string, chats: string[] = []): WorkRow => ({ id, title: `작업 ${id}`, stage: 'doing', said: [], ...(chats.length && { chats: chats.map((c) => ({ id: c, title: c })) }) })
const waits = (id: string, wait: 'plan' | 'mockup' | 'ask' = 'plan'): BoardKid => ({ id, rid: 'p', title: `대화 ${id}`, state: 'waiting', archived: false, updated: at, turn: true, wait, ...(wait === 'ask' && { ask: { id: `q-${id}` } }) }) as BoardKid
const count = (html: string, x: string) => html.split(x).length - 1
/** The kinds of card the dock shows above the input */
const KINDS = ['ask', 'feedback', 'project', 'send', 'turns', 'confirm', 'info', 'guide', 'topic', 'canon', 'env', 'account', 'accept', 'setting'] as const

describe('작업 현황의 내 차례와 답할 카드', () => {
  it.each(KINDS)('답하지 않은 %s 카드 하나만 있어도 내 차례다', (kind) => {
    const it = item(kind, 'k1')
    expect(dockPending(it)).toBe(true)
    expect(hasTurn(chatOf([it]))).toBe(true)
    const html = draw(chatOf([it]))
    expect(html).toContain('data-ui="작업 현황 답할 카드"')
    expect(html).toContain('답할 카드 1개')
  })

  it.each(KINDS)('답한 %s 카드는 세지 않는다', (kind) => {
    const it = item(kind, 'k1', { answer: kind === 'ask' ? 'allow' : { at } })
    expect(hasTurn(chatOf([it]))).toBe(false)
    expect(draw(chatOf([it]))).toBe('')
  })

  it('레일 단추의 수(turnCount)는 작업 목록의 주황 배지와 같고, 내 차례가 없으면 0이다', () => {
    const row = (id: string, group: BoardRow['group']): BoardRow => ({ key: id, rid: 'p', title: id, stage: '', mark: 'idle', group, rank: 0 })
    const rows = [row('a', 'turn'), row('b', 'turn'), row('c', 'kids'), row('d', 'done')]
    const badge = (chat: Chat, r: BoardRow[]) => Number(/class="rail-count"[^>]*>(\d+)</.exec(draw(chat, r, { work: [doing('w1')] }))?.[1] ?? 0)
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
    expect(draw(chatOf(items))).toContain(`답할 카드 ${KINDS.length}개`)
  })

  it('직접 하는 작업이 하나면 그 줄에서 답하러 가고, 여럿이면 맨 위의 카드 줄 하나가 대신한다', () => {
    const chat = chatOf([item('ask', 'k1'), item('ask', 'k2')])
    const one = draw(chat, [], { work: [doing('w1')] }), many = draw(chat, [], { work: [doing('w1'), doing('w2')] })
    expect(one).not.toContain('data-ui="작업 현황 답할 카드"')
    for (const x of ['답하기 ↓', '답할 카드 2개 · 입력란 위에 있습니다.']) expect(count(one, x)).toBe(1)
    expect(many.indexOf('작업 현황 답할 카드')).toBeLessThan(many.indexOf('작업 w1'))
    expect(count(many, '답하기 ↓')).toBe(1)
    expect(count(many, '답 기다림</span>')).toBe(2)
    // 카드가 없으면 카드 줄도 없다
    expect(draw(chatOf([]), [], { work: [doing('w1')] })).not.toContain('답할 카드')
  })

  it('답할 작업은 셋까지 보이고 나머지는 「답할 것 n개 더 ›」에 접는다. 그 아래에 나머지 작업이 온다', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'], kids = ids.map((x) => waits(x))
    const out = draw(chatOf([]), [], { work: [doing('w0'), ...ids.map((x) => doing(x, [x]))], kids })
    expect(['작업 a', '작업 b', '작업 c', '답할 것 2개 더 ›', '작업 w0'].map((x) => out.indexOf(x))).toEqual(['작업 a', '작업 b', '작업 c', '답할 것 2개 더 ›', '작업 w0'].map((x) => out.indexOf(x)).sort((x, y) => x - y))
    for (const x of ['작업 d', '작업 e', '앱 전체']) expect(out).not.toContain(x)
    // 줄마다 그 대화가 기다리는 것의 이름으로 간다. 「대화 열기」는 겹치므로 없다
    expect(count(out, '계획 보기 ›')).toBe(3)
    expect(out).not.toContain('대화 열기')
    // 카드 줄도 셋 가운데 하나다
    expect(draw(chatOf([item('ask', 'k1')]), [], { work: ids.map((x) => doing(x, [x])), kids })).toContain('답할 것 3개 더 ›')
  })

  it('「앱 전체 n ›」은 이 목록에 답할 것이 있을 때만 보인다', () => {
    const row = { key: 'a', rid: 'p', title: 'a', stage: '', mark: 'user', group: 'turn', rank: 0 } as BoardRow, o = { work: [doing('a', ['a'])], kids: [waits('a')], app: 15 }
    expect(draw(chatOf([]), [row], o)).toContain('앱 전체 15 ›')
    expect(draw(chatOf([]), [], { work: [doing('w1')], app: 15 })).not.toContain('앱 전체')
    expect(draw(chatOf([]), [row], { ...o, app: 0 })).not.toContain('작업 목록 답할 것 더')
  })
})
