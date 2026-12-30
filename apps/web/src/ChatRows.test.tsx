// 대화 줄은 보이는 것이 바뀐 줄만 다시 그린다 (명세 141): 그대로인 줄은 같은 객체로 남고, 바뀐 줄은 새 객체다.
// 화면에서 다시 그린 줄의 수는 scripts/scale/chat-render.mjs가 센다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { chatRows, keepRows, useChatRows } from './ChatRows'
import { rowChat } from './rowChat'

const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString()
const me = (n: number, more: object = {}): ChatItem => ({ kind: 'user', at: at(n), text: `부탁 ${n}`, ...more })
const say = (n: number): ChatItem => ({ kind: 'text', at: at(n), text: `글 ${n}` })
const read = (n: number): ChatItem => ({ kind: 'step', at: at(n), tool: 'Read', summary: `a${n}.md` })
const done = (n: number): ChatItem => ({ kind: 'result', at: at(n), ok: true, seconds: 3 })
const review = (n: number, by: 'codex' | 'gemini', text?: string): ChatItem => ({ kind: 'review', at: at(n), by, edits: 1, ...(text && { text }) })
const p1 = { rid: 'p1', state: 'running' } as const
/** 서버의 답은 올 때마다 새 객체다 */
const sent = (items: ChatItem[]) => structuredClone(items)
/** 앞의 줄과 다른 객체가 된 줄 */
const drawn = (before: ChatItem[], now: ChatItem[], chat: Pick<Chat, 'rid' | 'state'> = p1, after = chat) => {
  const old = chatRows(sent(before), chat)
  return keepRows(old, chatRows(sent(now), after)).filter((r) => !old.includes(r)).map((r) => r.key.split(' ')[0])
}
const talk = [me(1), read(2), say(3), done(4), me(5), read(6), say(7)]

it('항목이 하나 늘면 새 줄만 바뀐다. 400줄이 차서 앞줄이 빠져도 같다', () => {
  expect(drawn(talk, talk)).toEqual([])
  expect(drawn(talk, [...talk, say(8)])).toEqual(['text'])
  expect(drawn([me(0), ...talk], [...talk, say(8)])).toEqual(['text'])
})

it('이어지는 도구는 그 「과정」 줄만, 차례가 끝나면 그 차례의 답만 바뀐다', () => {
  const busy = talk.slice(0, 6)
  expect(drawn(busy, [...busy, read(8)])).toEqual(['proc'])
  expect(drawn(talk, [...talk, done(9)])).toEqual(['answer'])
})

it('카드의 답과 검토의 결과는 그 줄에, 새 검토는 같은 검토자의 앞 카드에도 보인다', () => {
  const ask = (answer?: 'allow'): ChatItem => ({ kind: 'ask', at: at(8), id: 'k', tool: 'Bash', summary: 'ls', ...(answer && { answer }) }) as ChatItem
  expect(drawn([...talk, ask()], [...talk, ask('allow')])).toEqual(['ask'])
  const first = [review(1, 'codex', '좋음'), review(2, 'gemini', '좋음')]
  expect(drawn(first, [...first, review(3, 'codex')])).toEqual(['review', 'review'])
  expect(chatRows([...first, review(3, 'codex')], p1).map((r) => r.lastReview)).toEqual([false, true, true])
})

it('답 앞뒤의 지시로 정하는 작업물의 범위가 바뀌면 그 답도 다시 그린다', () => {
  const ended = talk.slice(0, 4)
  expect(chatRows(ended, p1).find((r) => r.b.kind === 'answer')?.span).toEqual({ from: at(1) })
  expect(drawn(ended, [...ended, me(5)])).toEqual(['answer', 'user'])
})

const base = { id: 'c1', rid: 'p1', title: '제목', agent: 'claude-code', state: 'idle', items: [], todos: [], always: [], updated: at(0) } as unknown as Chat
function Rows({ chat }: { chat: Chat }) {
  const none = () => undefined
  return <>{useChatRows(rowChat(chat), chat.items, { onError: none, onRewind: none, onPass: none })?.lines}</>
}
const html = (chat: Partial<Chat>) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><Rows chat={{ ...base, ...chat }} /></QueryClientProvider>)

it('되돌리기 단추는 쉬는 대화의 지시에만 있고, 대화가 돌기 시작하면 없어진다', () => {
  const items = [me(1, { point: 'x' }), say(2), done(3)]
  expect(html({ items })).toContain('여기로 되돌리기')
  expect(html({ items, state: 'running' })).not.toContain('여기로 되돌리기')
})

it('줄이 받는 대화에는 일하는 동안 늘 바뀌는 칸이 없다', () => {
  expect(rowChat({ ...base, draft: '쓰는 중', tasks: 1 })).toEqual({ id: 'c1', rid: 'p1', title: '제목', agent: 'claude-code', state: 'idle', always: [] })
})
