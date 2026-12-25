// 대화끼리 주고받은 말의 화면 (명세 111, 승인한 시안 다섯 장)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { AskDock } from './AgentAskDock'
import { ItemView } from './AgentChatItems'

const chat = { id: '2026-12-23-aaaa0001', rid: 'demo', state: 'idle', items: [] } as unknown as Chat
const wrap = (x: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{x}</QueryClientProvider>)
const at = '2026-12-23T21:40:00', to = { id: 'b1', title: '전수 확인' }
type Item = Parameters<typeof ItemView>[0]['it']
const view = (it: Item, docked = false) => wrap(<ItemView chat={chat} it={it} docked={docked} onError={() => undefined} onRewind={() => undefined} />)
const text = (html: string) => html.replace(/<[^>]+>/g, '')

describe('대화끼리 주고받은 말', () => {
  it('보낸 부탁: 기다림 · 답이 옴 · 답 없음 · 받을 대화 없음', () => {
    const ask = { kind: 'talk', at, id: 'a-1', to, what: 'ask', text: '맞나' } as const
    expect(text(view({ ...ask, state: 'wait' }))).toBe('전수 확인에 부탁함 · 21:40 · 답을 기다림')
    expect(text(view({ ...ask, state: 'answered' }))).toBe('전수 확인에 부탁함 · 21:40')
    const none = view({ ...ask, state: 'none' })
    expect(none).toContain('class="tag caution"')
    expect(text(none)).toBe('답 없음전수 확인에 부탁함 · 21:40 · 30분 안에 답이 오지 않음')
    expect(text(view({ ...ask, state: 'gone', why: 'archived' }))).toBe('받을 대화 없음전수 확인에 부탁하지 못함 · 21:40 · 보관한 대화')
    expect(view({ ...ask, state: 'wait' })).toContain('b1') // 상대 대화로 가는 링크
  })

  it('중앙에 보낸 요청의 결과: 맡음 · 자리 기다림 · 완료됨 · 맡지 않음, 맡은 대화 링크', () => {
    const line = { kind: 'talk', at, id: 't-1', to, what: 'taken', text: '' } as const
    expect(text(view(line))).toBe('중앙이 요청을 맡음 · 전수 확인 · 21:40')
    expect(view(line)).toContain('b1')
    expect(text(view({ ...line, what: 'read' }))).toBe('중앙이 요청을 읽음 · 전수 확인 · 21:40 · 아직 맡기지 않음')
    expect(text(view({ ...line, what: 'archived' }))).toBe('요청을 맡은 대화를 보관함 · 전수 확인 · 21:40')
    expect(text(view({ ...line, what: 'held' }))).toBe('중앙이 요청을 맡음 · 전수 확인 · 21:40 · 자리가 나면 대화를 엶')
    expect(text(view({ ...line, what: 'done', text: '그림 고침' }))).toBe('중앙에 보낸 요청이 완료됨 · 전수 확인 · 21:40 · 그림 고침')
    expect(text(view({ ...line, what: 'declined', text: '이미 됨' }))).toBe('중앙이 요청을 맡지 않음 · 전수 확인 · 21:40 · 이미 됨')
  })

  it('받은 말:「중앙이 전함」과 같은 말풍선, 머리에 보낸 대화와 종류, 되돌리기 없음', () => {
    const got = (what: 'ask' | 'answer' | 'tell', late?: true): ChatItem => ({ kind: 'user', at, text: '글', point: 'p', relayed: true, from: { ...to, what, ...(late && { late }) } })
    const html = view(got('ask') as Item)
    expect(html).toContain('class="ac-me relayed"')
    expect(html).not.toContain('data-ui="여기로 되돌리기"')
    expect(text(html)).toContain('전수 확인의 부탁 · 21:40')
    expect(text(view(got('answer') as Item))).toContain('전수 확인의 답 · 21:40')
    expect(text(view(got('answer', true) as Item))).toContain('전수 확인의 늦은 답')
    expect(text(view(got('tell') as Item))).toContain('전수 확인의 알림')
  })

  it('차례 카드: 입력란 위에서 답하고 단추는 둘. 답하면 한 줄', () => {
    const card = { kind: 'turns', at, id: 't1', blocked: [{ from: 'a', to: 'b1', title: '전수 확인', text: '한 번 더' }] } as const
    const dock = wrap(<AskDock chat={{ ...chat, items: [{ ...card, blocked: [...card.blocked] }] } as Chat} onError={() => undefined} />)
    expect(text(dock)).toContain('대화끼리 더 주고받게 할까요?')
    expect(text(dock)).toContain('보내지 못한 부탁 1개「전수 확인」에게: 한 번 더')
    expect(dock.indexOf('여기서 멈춤')).toBeLessThan(dock.indexOf('10차례 더'))
    expect(dock).not.toContain('할 말 쓰기')
    expect(view({ ...card, blocked: [] }, true)).toContain('data-ui="답할 카드 자리"')
    expect(text(view({ ...card, blocked: [], answer: 'stop' }))).toContain('대화끼리 주고받기를 멈춤')
  })
})
