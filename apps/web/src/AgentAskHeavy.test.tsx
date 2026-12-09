// 무거운 허락 카드 (12/9 할 일 31, 사용자 결정 12/5 · 12/8): 되돌릴 수 없는 일은 번호 하나로 허락하지 않고 문장을 친다. 답한 뒤의 한 줄에는 친 문장이 남는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { AskCard } from './AgentChatItems'
import { heavyEnter, heavyReady } from './AgentAskHeavy'

type Ask = Extract<ChatItem, { kind: 'ask' }>
const at = '2026-12-09T12:00:00'
const chatOf = (items: ChatItem[]) => ({ id: 'c', rid: 'p', title: '대화', state: 'waiting', wait: 'ask', items, always: [], todos: [] }) as unknown as Chat
const draw = (a: Ask) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><AskCard chat={chatOf([a])} it={a} onError={() => undefined} dock /></QueryClientProvider>)
const heavy: Ask = { kind: 'ask', at, id: 'h', tool: 'Bash', summary: 'rm notes/a.md', does: 'delete', once: true, heavy: { ko: 'notes/a.md 삭제', en: 'deleting notes/a.md' } }

describe('무거운 허락 카드', () => {
  it('칠 문장과 칸을 보이고, 친 글이 맞기 전에는 허락이 눌리지 않는다. 한 번에 허락하는 번호 답은 없다', () => {
    const html = draw(heavy)
    expect(html).toContain('사용자는 notes/a.md 삭제를 허용합니다')
    expect(html).toMatch(/data-ui="허락 문장 칸"/)
    expect(html).toMatch(/<button[^>]*data-ui="무거운 허락 버튼"[^>]*disabled/)
    expect(html).not.toContain('data-ui="허락 버튼"')
    expect(html).not.toContain('data-ui="늘 허락 버튼"')
    expect(html).toContain('data-ui="다르게 말하기"')
  })
  it('답한 카드에는 명령과 친 문장이 함께 남는다', () => {
    const html = draw({ ...heavy, answer: 'allow', typed: '사용자는 notes/a.md 삭제를 허용합니다' })
    expect(html).toMatch(/<code[^>]*title="rm notes\/a.md">rm notes\/a.md<\/code>/)
    expect(html).toMatch(/data-ui="친 허락 문장">친 문장: 사용자는 notes\/a.md 삭제를 허용합니다</)
  })
  it('허락은 맞는 문장일 때만 눌리고, Enter는 맞을 때만 · 한글 조합 중에는 보내지 않는다', () => {
    const target = heavy.heavy!
    expect(heavyReady(target, '사용자는 notes/a.md 삭제를 허용합니다', false)).toBe(true)
    expect(heavyReady(target, 'The user allows deleting notes/a.md', false)).toBe(true)
    expect(heavyReady(target, '사용자는 notes/a.md 삭제를 허용합니다', true)).toBe(false)
    for (const bad of ['', '사용자는 notes/a.md 삭제를 허용', '사용자는 notes/b.md 삭제를 허용합니다', '네']) expect(heavyReady(target, bad, false), bad).toBe(false)
    expect(heavyEnter('Enter', false, true)).toBe(true)
    expect(heavyEnter('Enter', true, true)).toBe(false)
    expect(heavyEnter('Enter', false, false)).toBe(false)
    expect(heavyEnter('1', false, true)).toBe(false)
  })
  it('가벼운 카드는 그대로 한 번 누른다', () => {
    const html = draw({ ...heavy, heavy: undefined } as Ask)
    expect(html).toContain('data-ui="허락 버튼"')
    expect(html).not.toContain('허락 문장 칸')
  })
})
