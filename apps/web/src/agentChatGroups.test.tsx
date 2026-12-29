// 에이전트 사이드바의 상태 묶음 (12/27 사용자 결정): 내 차례는 답할 것만, 작업 중은 비어도 보이고, 합치지 않은 PR은 종료와 나눈다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { APP_RID, type ChatRow } from './api'
import { AgentSide } from './AgentChatList'
import { stateOf } from './agentChatGroups'
import { qk } from './queries'

// 화면의 작은 저장소들은 서버에서 그릴 값이 없다: 시험에서는 지금 값을 그대로 읽는다
vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const OLD = '2020-01-01T00:00:00Z', NEW = '2099-01-01T00:00:00Z' // 본 기록이 시작되기 전(본 것) · 뒤(열어 보지 않은 것)
const pr = { number: 5, url: 'https://example.org/pull/5' }
const chat = (o: Partial<ChatRow> = {}) => ({ id: 'c1', rid: APP_RID, title: '대화', agent: 'claude-code', state: 'idle', scope: { kind: 'app' }, claims: [], changed: [], added: 0, removed: 0, archived: false, created: OLD, updated: OLD, ...o }) as ChatRow

describe('상태 묶음', () => {
  it('내 차례는 답하거나 허락할 대화만: 열어 보지 않은 끝은 제 묶음에 남는다', () => {
    expect(stateOf(chat({ asks: true }))).toBe('mine')
    expect(stateOf(chat({ state: 'waiting', wait: 'ask' }))).toBe('mine')
    expect(stateOf(chat({ state: 'error', fix: 'login' }))).toBe('mine')
    expect(stateOf(chat({ updated: NEW }))).toBe('done')
    expect(stateOf(chat({ updated: NEW, pr }))).toBe('merge')
  })
  it('차례가 끝났고 PR을 합치지 않았으면 합치기 전, 합쳤거나 다른 대화에 넘겼으면 종료', () => {
    expect(stateOf(chat({ pr }))).toBe('merge')
    expect(stateOf(chat({ pr, state: 'stopped' }))).toBe('merge')
    expect(stateOf(chat({ pr, merged: 'abc' }))).toBe('done')
    expect(stateOf(chat({ pr, handedTo: 'c2' }))).toBe('done')
  })
  it('도는 대화와 줄 선 대화는 PR이 있어도 작업 중 · 대기', () => {
    expect(stateOf(chat({ pr, state: 'running' }))).toBe('live')
    expect(stateOf(chat({ pr, tasks: 1 }))).toBe('live')
    expect(stateOf(chat({ pr, state: 'queued' }))).toBe('queued')
  })
})

describe('사이드바', () => {
  const draw = (chats: ChatRow[]) => {
    const client = new QueryClient()
    client.setQueryData(qk.agentChatList(),{ chats, app: true })
    return renderToStaticMarkup(<QueryClientProvider client={client}><AgentSide /></QueryClientProvider>)
  }
  const groups = (html: string) => [...html.matchAll(/data-ui="상태 묶음" data-ui-item="([^"]+)"/g)].map((m) => m[1])

  it('내 차례 · 작업 중 · 대기 · 합치기 전 · 종료 순서로 보인다', () => {
    const html = draw([chat({ id: 'd' }), chat({ id: 'p', pr }), chat({ id: 'q', state: 'queued' }), chat({ id: 'r', state: 'running' }), chat({ id: 'a', asks: true })])
    expect(groups(html)).toEqual(['내 차례', '작업 중', '대기', '합치기 전', '종료'])
    expect(html).not.toContain('지금 일하는 대화가 없습니다')
  })
  it('중앙이 연 하위 대화 · 피드백 대화 · 이 컴퓨터의 대화도 일하는 동안 작업 중에 모두 보인다', () => {
    const run = { state: 'running' } as const
    const html = draw([chat({ ...run, id: 'k', title: '하위 대화', parent: 'central' }), chat({ ...run, id: 'f', title: '피드백 대화', parent: 'central', feedback: '2026-12-27 08:12 가' }), chat({ ...run, id: 'l', title: '이 컴퓨터 대화', local: true })])
    expect(groups(html)).toEqual(['작업 중'])
    for (const title of ['하위 대화', '피드백 대화', '이 컴퓨터 대화']) expect(html).toContain(`data-ui="대화 줄" data-ui-item="${title}"`)
  })
  it('일하는 대화가 없어도 작업 중을 보이고 없다고 적는다. 대화가 하나도 없으면 빈 상자만', () => {
    const html = draw([chat({ asks: true })])
    expect(groups(html)).toEqual(['내 차례', '작업 중'])
    expect(html).toContain('지금 일하는 대화가 없습니다')
    expect(groups(draw([]))).toEqual([])
  })
  it('종료는 접혀 있어도 열어 보지 않은 대화를 보인다', () => {
    const html = draw([chat({ id: 'seen', title: '본 대화' }), chat({ id: 'new', title: '새로 끝난 대화', updated: NEW })])
    expect(html).toContain('새로 끝난 대화')
    expect(html).not.toContain('본 대화')
  })
})
