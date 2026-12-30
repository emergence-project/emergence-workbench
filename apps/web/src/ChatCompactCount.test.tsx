// 「압축 n번」 줄과 마우스를 올린 설명 (12/28 피드백 「요약 횟수」)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ChatContext } from './AgentChatContext'
import type { Chat } from './api'

const compact = { kind: 'compact', at: '2026-12-28T00:00:00.000Z', auto: true, before: 199_000, after: 23_000 }
const chat = (more: object) => ({ id: 'c', rid: 'p', title: 'T', agent: 'claude-code', model: 'default', effort: 'medium', state: 'idle', scope: { kind: 'project' }, items: [compact], always: [], todos: [], changed: [], claims: [], ...more }) as unknown as Chat
/** 그 줄의 설명(title)과 글 */
const line = (c: Chat) => {
  const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ChatContext chat={c} /></QueryClientProvider>)
  const m = /<span[^>]*data-ui="요약 횟수"[^>]*title="([^"]*)"[^>]*>(.*?)<\/span>/.exec(html)
  return { tip: m?.[1], text: m?.[2] }
}
const LOST = '지워진 줄의 압축은 빠져 있습니다'

it('저장하지 않고 지운 앞줄이 있는 대화에서만 그 압축이 빠졌다고 알린다', () => {
  expect(line(chat({ trimmed: 43 })).tip).toContain(LOST) // 앞줄을 하나도 저장하지 않음
  expect(line(chat({ trimmed: 43, older: 3, cutCompacts: 1 })).tip).toContain(LOST) // 일부만 저장함
  expect(line(chat({ trimmed: 43, older: 43, cutCompacts: 1 })).tip).toBe('앞 내용을 압축한 횟수 (자동 · /compact)')
  expect(line(chat({})).tip).toBe('앞 내용을 압축한 횟수 (자동 · /compact)')
})

it('잘린 앞줄의 압축을 더해 보이고, 남은 줄에 압축이 없으면 횟수만 보인다', () => {
  expect(line(chat({ trimmed: 9, older: 9, cutCompacts: 4 })).text).toMatch(/^압축 5번 · 마지막 .*\(199k → 23k\)$/)
  expect(line(chat({ trimmed: 9, older: 9, cutCompacts: 4, items: [] })).text).toBe('압축 4번')
  expect(line(chat({ items: [] })).text).toBe('아직 압축하지 않았습니다')
})

it('shows the Codex completion count without invented token counts', () => {
  const item = { kind: 'compact', at: compact.at, auto: true, before: 0 }
  const { text } = line(chat({ agent: 'codex', items: [item] }))
  expect(text).toMatch(/^압축 1번 · 마지막 /)
  expect(text).not.toContain('(')
})
