// 오른쪽 에이전트 칸의 목록 (12/28 사용자 결정): 중앙 아래에 보는 것과 관련된 대화가 먼저, 나머지는 접힌 「다른 대화」
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { APP_RID, CENTRAL_RID, type ChatRow, type OutputRow } from './api'
import { qk } from './queries'
import { SideChatList } from './SideChatList'
import { firstPlace, RECENT, sideChats } from './sideChats'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const chat = (id: string, rid: string, o: Partial<ChatRow> = {}) => ({ id, rid, title: id, agent: 'claude-code', state: 'idle', scope: { kind: 'project' }, claims: [], changed: [], added: 0, removed: 0, archived: false, created: '2020-01-01T00:00:00Z', updated: '2020-01-01T00:00:00Z', ...o }) as ChatRow
const day = (n: number) => ({ updated: `2020-01-${String(n).padStart(2, '0')}T00:00:00Z` })
const all = [
  chat('central', CENTRAL_RID), chat('p1', 'p', day(3)), chat('p2', 'p', day(2)), chat('p-old', 'p', { archived: true }), chat('q1', 'q', day(9)),
  chat('lib-main', LIBRARY_RID, { main: true, ...day(1) }), chat('lib-a', LIBRARY_RID, day(5)), chat('lib-b', LIBRARY_RID, day(6)), chat('lib-c', LIBRARY_RID, day(4)), chat('fix', APP_RID, day(8)),
]
const mine = all.filter((c) => c.rid === 'p')
const ids = (r: ReturnType<typeof sideChats>) => ({ groups: r.groups.map((g) => [g.key, g.chats.map((c) => c.id)]), others: r.others.map((c) => c.id) })

describe('먼저 둘 대화', () => {
  it('프로젝트의 노트를 보면 그 프로젝트의 대화가 먼저, 앱 개발과 지식의 대화는 다른 대화에', () => {
    expect(ids(sideChats({ all, rid: 'p', mine }))).toEqual({ groups: [['place', ['p1', 'p2']]], others: ['q1', 'fix', 'lib-b', 'lib-a', 'lib-c', 'lib-main'] })
  })
  it('개념노트 · 논문을 보면 지식 · 문헌의 대화 셋(주 대화부터)이 프로젝트보다 먼저', () => {
    const r = ids(sideChats({ all, rid: 'p', mine, library: true }))
    expect(r.groups).toEqual([['library', ['lib-main', 'lib-b', 'lib-a']], ['place', ['p1', 'p2']]])
    expect(r.others).toEqual(['q1', 'fix', 'lib-c'])
  })
  it('작업물을 보면 마지막 판을 건넨 대화가 먼저이고, 같은 대화가 두 번 나오지 않는다', () => {
    const output = { chat: 'p1', versions: [{ by: 'p1' }, { by: 'p2' }] } as unknown as OutputRow
    expect(ids(sideChats({ all, rid: 'p', mine, output })).groups).toEqual([['output', ['p2']], ['place', ['p1']]])
  })
  it('지식 화면의 칸은 지식의 대화 하나로 묶는다', () => {
    expect(ids(sideChats({ all, rid: LIBRARY_RID, library: true })).groups.map(([k]) => k)).toEqual(['place'])
  })
  it('함께 보는 대화는 이 프로젝트에 있고 다른 대화에는 없다', () => {
    const r = ids(sideChats({ all, rid: 'p', mine: [...mine, all.find((c) => c.id === 'q1')!] }))
    expect(r.groups).toEqual([['place', ['q1', 'p1', 'p2']]])
    expect(r.others).not.toContain('q1')
  })
  it('앱 문서 · 소개 · 피드백 화면은 앱 개발이 먼저, 그 밖은 최근 대화', () => {
    expect([firstPlace('feedback'), firstPlace('about'), firstPlace('docs'), firstPlace('home'), firstPlace('settings')]).toEqual([APP_RID, APP_RID, APP_RID, undefined, undefined])
    const many = Array.from({ length: RECENT + 3 }, (_, i) => chat(`f${i}`, APP_RID))
    const r = sideChats({ all: [...all, ...many], rid: APP_RID, limit: RECENT })
    expect(r.groups[0]!.chats).toHaveLength(RECENT)
    expect(r.others.filter((c) => c.rid === APP_RID)).toHaveLength(4) // 넘친 것도 잃지 않는다
  })
  it('먼저 둘 곳이 없으면 최근 대화이고, 가운데에 연 대화는 뺀다', () => {
    const r = ids(sideChats({ all, except: 'q1' }))
    expect(r.groups[0]).toEqual(['recent', ['fix', 'lib-b', 'lib-a', 'lib-c', 'p1', 'p2', 'lib-main']])
    expect(r.others).toEqual([])
    // 앱 개발 대화가 없는 앱의 피드백 화면도 최근 대화를 보인다
    expect(sideChats({ all: mine, rid: APP_RID, limit: RECENT }).groups[0]!.key).toBe('recent')
  })
})

describe('칸', () => {
  const draw = (own?: ChatRow[]) => {
    const client = new QueryClient()
    client.setQueryData(qk.agentChatList(), { chats: all })
    if (own) client.setQueryData(qk.agentChatList('p', true), { chats: own })
    return renderToStaticMarkup(<QueryClientProvider client={client}><SideChatList rid="p" onOpen={() => {}} /></QueryClientProvider>)
  }
  it('찾기 → 중앙 → 이 프로젝트 → 접힌 다른 대화 → 접힌 보관한 대화', () => {
    const html = draw(mine)
    const at = ['모든 대화에서 찾기', 'data-ui="중앙 대화 줄"', 'data-ui-item="이 프로젝트"', 'data-ui="다른 대화"', 'data-ui="보관한 대화"'].map((s) => html.indexOf(s))
    expect(at.every((n) => n >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(html).not.toContain('data-ui-item="q1"') // 접혀 있다
  })
  it('이 프로젝트의 목록을 읽기 전에는 그 대화를 다른 대화로 세지 않는다', () => {
    expect(draw()).not.toContain('data-ui="다른 대화"')
  })
})
