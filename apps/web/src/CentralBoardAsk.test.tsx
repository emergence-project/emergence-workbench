// 작업 현황에서 하위 대화의 허락에 바로 답하기 (12/1 사용자 결정 안 A + 「이 대화에서 늘」도 함께): 줄 아래의 카드는 그 대화의 허락 카드와 같은 선택지를 보이고,
// 줄이 가리키는 물음 id와 맞는 카드만 그린다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Chat, ChatItem } from './api'
import { AskCard } from './AgentAskCards'
import { BoardAsk } from './CentralBoardAsk'
import { boardRows } from './centralBoard'
import { qk } from './queries'

type Ask = Extract<ChatItem, { kind: 'ask' }>
const at = '2026-12-01T12:00:00'
const KID = '2026-12-01-kid00001'
const chatOf = (items: ChatItem[]) => ({ id: KID, rid: 'p', title: '하위 대화', state: 'waiting', wait: 'ask', items, always: [], todos: [] }) as unknown as Chat
/** 그 대화를 받아 둔 화면 캐시로 그린다 */
const render = (chat: Chat | undefined, ask: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  if (chat) client.setQueryData(qk.agentChat(KID), chat)
  return renderToStaticMarkup(<QueryClientProvider client={client}><BoardAsk chat={KID} ask={ask} board="central" /></QueryClientProvider>)
}
const choices = (html: string) => [...html.matchAll(/data-ui="([^"]*(?:버튼|다르게 말하기))"/g)].map((m) => m[1])

describe('작업 현황의 허락 답하기', () => {
  const push: Ask = { kind: 'ask', at, id: 'a1', tool: 'Bash', summary: 'git push origin claude/kempe-note', does: 'outside', once: true, critical: 'outside' }
  const edit: Ask = { kind: 'ask', at, id: 'a2', tool: 'mcp__workbench__edit_note', summary: 'workbench/notes/a/note.md', does: 'edit' }

  it('물은 명령과 그 대화의 카드와 같은 선택지를 보인다: 꼭 매번 묻는 물음에는 「늘」이 없다', () => {
    const html = render(chatOf([push]), 'a1')
    expect(html).toContain('data-ui="작업 현황 허락 답하기"')
    expect(html).toContain('git push origin claude/kempe-note')
    expect(choices(html)).toEqual(['다르게 말하기', '허락 버튼'])
    expect(html).not.toContain('늘')
  })

  it('그 대화의 카드가 「이 대화에서 늘」을 주는 물음이면 여기서도 준다', () => {
    const html = render(chatOf([edit]), 'a2')
    expect(choices(html)).toEqual(['다르게 말하기', '늘 허락 버튼', '허락 버튼'])
    expect(html).toContain('네, 편집은 늘 (편집 자동)')
  })

  it('보호 경로 카드는 PR을 합칠 때까지 그 파일을 허락하는 단추를 준다. 목록을 읽지 못한 카드와 다시 켠 뒤 바뀐 것이 있는 카드에는 없다 (12/27)', () => {
    const guard: Ask = { kind: 'ask', at, id: 'g', tool: 'Edit', summary: '보호 경로 고치기: AGENTS.md', does: 'edit', once: true, critical: 'delete', untilMerge: true }
    const html = render(chatOf([guard]), 'g')
    expect(choices(html)).toEqual(['다르게 말하기', '늘 허락 버튼', '허락 버튼'])
    expect(html).toContain('허락 · PR을 합칠 때까지 이 파일은 묻지 않기')
    const { untilMerge: _, ...unread } = guard
    expect(choices(render(chatOf([unread]), 'g'))).toEqual(['다르게 말하기', '허락 버튼'])
    expect(choices(render(chatOf([{ ...guard, restored: { at } }]), 'g'))).toEqual(['다르게 말하기', '허락 버튼'])
  })

  it('선택지는 그 대화의 허락 카드가 그리는 것과 글자까지 같다 (같은 부품)', () => {
    const wrap = (x: React.ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{x}</QueryClientProvider>)
    for (const a of [push, edit, { ...edit, id: 'a3', restored: { at } } satisfies Ask]) {
      const here = render(chatOf([a]), a.id)
      const there = wrap(<AskCard chat={chatOf([a])} it={a} onError={() => undefined} dock />)
      expect(here).toBe(`<div class="cb-ask" data-ui="작업 현황 허락 답하기">${there}</div>`)
    }
  })

  it('줄이 가리키는 물음이 이미 답했거나 다른 물음으로 바뀌었으면 그리지 않는다', () => {
    expect(render(chatOf([{ ...push, answer: 'allow' }]), 'a1')).toBe('')
    expect(render(chatOf([{ ...push, answer: 'deny', expired: true }]), 'a1')).toBe('')
    // 그 사이 새 물음(a9)으로 바뀜: 옛 id로는 새 물음의 카드를 그리지 않는다
    expect(render(chatOf([{ ...push, answer: 'allow' }, { ...edit, id: 'a9' }]), 'a1')).toBe('')
    expect(render(undefined, 'a1')).toBe('')
  })

  it('계획 · 시안 카드는 여기서 답하지 않는다', () => {
    expect(render(chatOf([{ kind: 'ask', at, id: 'p1', tool: 'ExitPlanMode', summary: '계획', plan: '1. 하나' }]), 'p1')).toBe('')
    expect(render(chatOf([{ kind: 'ask', at, id: 'm1', tool: 'mockup_ask', summary: '시안', mockup: { files: ['a'], options: [] } }]), 'm1')).toBe('')
  })
})

describe('작업 현황 줄의 물음 id', () => {
  const NOW = Date.parse('2026-12-01T12:00:00')
  const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
  const kid = (id: string, o: object) => ({ id, rid: 'app', title: id, state: 'running' as const, archived: false, updated: ago(1), ...o })
  it('허락을 기다리는 내 차례 줄에만 붙는다: 크리티컬 · 정체로 올라온 중앙 몫 · 다시 켠 뒤 남은 카드', () => {
    const rows = boardRows({
      kids: [
        kid('crit', { state: 'waiting', wait: 'ask', turn: true, ask: { id: 'a', critical: '외부로 내보내기' } }),
        kid('central', { state: 'waiting', wait: 'ask', ask: { id: 'b' } }),
        kid('stalled', { state: 'waiting', wait: 'ask', ask: { id: 'c' }, updated: ago(30) }),
        kid('restored', { state: 'stopped', wait: 'ask', turn: true, ask: { id: 'd' } }),
        kid('plan', { state: 'waiting', wait: 'plan', turn: true, ask: { id: 'e' } }),
        kid('mockup', { state: 'idle', wait: 'mockup', turn: true, ask: { id: 'f' } }),
        kid('run', {}),
      ],
    }, NOW)
    const ask = Object.fromEntries(rows.map((r) => [r.key, r.ask]))
    expect(ask).toEqual({ crit: 'a', central: undefined, stalled: 'c', restored: 'd', plan: undefined, mockup: undefined, run: undefined })
  })
})
