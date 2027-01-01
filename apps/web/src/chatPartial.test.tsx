// 보관한 대화를 아직 받지 못했거나 받지 못한 목록(chatArchive.ts의 partial · failed)을 화면이 「없음」이라고 말하지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentChatsPage } from './AgentChatsPage'
import type { ChatRow, NoteChats } from './api'
import type { ChatListed } from './chatArchive'
import { ReplyBox } from './CommentReceiver'
import { qk } from './queries'
import { SideChatList } from './SideChatList'
import { store } from './store'

const find = vi.hoisted(() => ({ on: false, busy: false }))
vi.mock('./useChatFind', () => ({ useChatFind: () => ({ finding: find.on, busy: find.busy, error: null, hitOf: () => undefined, found: () => false }) }))
// 화면의 작은 저장소들은 서버에서 그릴 값이 없다: 시험에서는 지금 값을 그대로 읽는다
vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))
beforeEach(() => { find.on = find.busy = false; vi.restoreAllMocks() })

const row = (id: string, o: Partial<ChatRow> = {}) => ({ id, rid: 'p', title: id, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', claims: [], changed: [], added: 0, removed: 0, archived: false, created: '2026-12-31T00:00:00Z', updated: '2026-12-31T00:00:00Z', ...o }) as unknown as ChatRow
const PART = { partial: true } as const, FAILED = { partial: true, failed: 'down' } as const
const WHY = '보관한 대화를 불러오지 못했습니다: down'
const draw = (node: ReactNode, chats: ChatRow[], more: Pick<ChatListed, 'partial' | 'failed'>, known: NoteChats = {}) => {
  const client = new QueryClient(), list: ChatListed = { chats, app: true, limit: 1, handOff: false, ...more }
  for (const k of [qk.agentChatList(), qk.agentChatList('p'), qk.agentChatList('p', true)]) client.setQueryData(k, list)
  client.setQueryData(qk.noteChats('p', 'k'), known)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

describe('찾기', () => {
  for (const [name, node] of [['대화 목록 쪽', <AgentChatsPage key="a" />], ['오른쪽 칸', <SideChatList key="b" rid="p" onOpen={() => {}} />]] as const) {
    it(`${name}: 받는 중이면 찾는 중, 받지 못했으면 까닭, 다 받았으면 없음`, () => {
      find.on = true
      const at = (more: Pick<ChatListed, 'partial' | 'failed'>) => { const html = draw(node, [row('a')], more); return ['찾는 중…', WHY, '맞는 대화가 없습니다'].filter((s) => html.includes(s)) }
      expect(at(PART)).toEqual(['찾는 중…'])
      expect(at(FAILED)).toEqual([WHY])
      expect(at({})).toEqual(['맞는 대화가 없습니다'])
    })
  }
})

describe('보관함', () => {
  it('받지 못했으면 「읽는 중」에 머물지 않고 까닭을 보인다. 전에 받은 것은 그대로 보인다', () => {
    vi.spyOn(store, 'get').mockImplementation(((key: string, d: unknown) => (key.includes('archive') || d === 'all' ? 'archived' : d)) as typeof store.get)
    const at = (chats: ChatRow[], more: Pick<ChatListed, 'partial' | 'failed'>) => { const html = draw(<AgentChatsPage />, chats, more); return ['읽는 중…', WHY, '보관한 대화가 없습니다'].filter((s) => html.includes(s)) }
    expect(at([], PART)).toEqual(['읽는 중…'])
    expect(at([], FAILED)).toEqual([WHY])
    expect(at([row('old', { archived: true })], FAILED)).toEqual([WHY])
    expect(at([], {})).toEqual(['보관한 대화가 없습니다'])
  })
})

describe('받을 대화', () => {
  const box = (known: NoteChats, more: Pick<ChatListed, 'partial' | 'failed'>, picked: 'new' | null = null) =>
    draw(<ReplyBox scope="p" editKey="k" target={{ kind: 'note', rid: 'p', file: 'a.md' } as never} value="x" onChange={() => {}} focus={false} stop={false} picked={picked} onPick={() => {}} onSend={() => {}} />, [row('main', { main: true })], more, known)
  it('노트를 만든 대화가 아직 받지 못한 보관함에 있을 수 있으면 다른 대화를 처음 값으로 고르지 않는다', () => {
    expect(box({ made: 'old' }, PART)).toContain('받을 대화: 불러오는 중…')
    expect(box({ made: 'old' }, FAILED)).toContain(WHY)
    expect(box({ made: 'old' }, {})).toContain('받을 대화: main')
  })
  it('만든 대화를 모르는 노트이거나 사용자가 골랐으면 기다리지 않는다', () => {
    expect(box({}, PART)).toContain('받을 대화: main')
    expect(box({ made: 'old' }, FAILED, 'new')).toContain('받을 대화: 새 대화')
  })
})
