// 무거운 허락 카드 (12/9 할 일 31, 사용자 결정 12/5 · 12/8): 되돌릴 수 없는 일은 번호 하나로 허락하지 않고 문장을 친다. 답한 뒤의 한 줄에는 친 문장이 남는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { AskCard } from './AgentAskCards'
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

// 12/23 피드백: 읽지 못한 명령은 문장 없이 한 번 누르고, 묻는 까닭을 명령보다 먼저 보인다
describe('허락 카드의 이유 줄', () => {
  const unread: Ask = { kind: 'ask', at, id: 'u', tool: 'Bash', summary: '$tool check notes', does: 'run', once: true, critical: 'outside' }
  it('읽지 못한 명령: 까닭이 명령보다 먼저 나오고, 「허락」 한 번이며 「늘」과 문장 칸이 없다', () => {
    const html = draw(unread)
    expect(html).toContain('앱이 다 읽지 못한 명령을 실행해도 될까요?')
    expect(html).toContain('변수로 정한 프로그램')
    expect(html.indexOf('묻는 까닭')).toBeGreaterThan(-1)
    expect(html.indexOf('묻는 까닭')).toBeLessThan(html.indexOf('$tool check notes'))
    expect(html).toContain('data-ui="허락 버튼"')
    expect(html).not.toContain('data-ui="늘 허락 버튼"')
    expect(html).not.toContain('허락 문장 칸')
  })
  it('요약이 잘린 명령은 까닭을 지어내지 않는다', () => {
    const html = draw({ ...unread, summary: '$tool check …' })
    expect(html).toContain('앱이 명령을 끝까지 읽지 못해')
    expect(html).not.toContain('변수로 정한 프로그램')
  })
  it('외부 카드는 까닭을 보이고, 삭제 카드와 답한 카드는 보이지 않는다', () => {
    expect(draw({ ...unread, summary: 'curl https://example.com', does: 'outside' })).toContain('이 컴퓨터 밖으로')
    expect(draw(heavy)).not.toContain('묻는 까닭')
    expect(draw({ ...unread, answer: 'allow' })).not.toContain('묻는 까닭')
  })
})
