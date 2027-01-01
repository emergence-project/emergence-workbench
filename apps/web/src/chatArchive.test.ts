import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatList, ChatRow } from '@rw/core/contract/agentChats'
import { chatLists, isPartial, refreshPartial, type ChatListed } from './chatArchive'
import { qk } from './queries'

const row = (id: string, updated: string, o: object = {}) => ({ id, rid: 'p', scope: { kind: 'project' }, archived: false, updated, ...o }) as unknown as ChatRow
const reply = (chats: ChatRow[], archive?: string) => ({ chats, limit: 1, app: true, handOff: false, ...(archive && { archive }) }) as ChatList

/** 지문과 보관한 대화를 바꿔 볼 수 있는 서버 */
function server() {
  const s = { live: [row('a', '3')], old: [row('z', '1', { archived: true }), row('y', '2', { archived: true, rid: 'q' })], stamp: 's1' as string | undefined, down: false, asked: [] as string[] }
  const lists = chatLists(async ({ rid, part }) => {
    s.asked.push(rid ? `${part}:${rid}` : part)
    if (part === 'live') return reply(s.live, s.stamp)
    if (s.down) throw new Error('down')
    return reply(s.old)
  }, 5)
  return { s, lists }
}
const ids = (l: ChatList) => l.chats.map((c) => c.id)

describe('chatLists', () => {
  it('shows the live ones first, then the whole list, and does not ask for the archive again while its stamp stays', async () => {
    const { s, lists } = server(), told = vi.fn()
    lists.watch(told)
    const first = await lists.list()
    expect([ids(first), isPartial(first)]).toEqual([['a'], true])
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1))
    const whole = await lists.list()
    expect([ids(whole), isPartial(whole)]).toEqual([['a', 'y', 'z'], false])
    expect(ids(await lists.list('p'))).toEqual(['a', 'z'])
    expect(s.asked).toEqual(['live', 'archive', 'live', 'live:p'])
  })

  it('waits for the archive when it changed, so a conversation just archived does not vanish', async () => {
    const { s, lists } = server()
    await lists.list(); await vi.waitFor(async () => expect(isPartial(await lists.list())).toBe(false))
    s.live = []; s.old = [row('a', '3', { archived: true }), ...s.old]; s.stamp = 's2'
    const [all, own] = await Promise.all([lists.list(), lists.list('p')])
    expect([ids(all), ids(own)]).toEqual([['a', 'y', 'z'], ['a', 'z']])
    expect(s.asked.filter((x) => x === 'archive')).toHaveLength(2)
  })

  it('keeps one row when a conversation was restored but the archive is the older one', async () => {
    const { s, lists } = server()
    await lists.list(); await vi.waitFor(async () => expect(isPartial(await lists.list())).toBe(false))
    s.live = [row('a', '3'), row('z', '4')]; s.stamp = 's2'; s.down = true
    const got = await lists.list()
    expect(got.chats.map((c) => [c.id, c.archived])).toEqual([['z', false], ['a', false], ['y', true]])
  })

  it('asks again after a failed first read', async () => {
    const { s, lists } = server(), told = vi.fn()
    lists.watch(told); s.down = true
    await lists.list()
    await vi.waitFor(() => expect(told).toHaveBeenCalled())
    s.down = false
    await lists.list(); await vi.waitFor(async () => expect(isPartial(await lists.list())).toBe(false))
  })

  it('says so when the archive that changed could not be read, then shows the conversation just archived', async () => {
    const { s, lists } = server(), told = vi.fn()
    await lists.list(); await vi.waitFor(async () => expect(isPartial(await lists.list())).toBe(false))
    s.live = []; s.old = [row('a', '3', { archived: true }), ...s.old]; s.stamp = 's2'; s.down = true
    lists.watch(told)
    const got = await lists.list()
    // a는 두 목록 어디에도 없다: 「없음」이 아니라 아직 받지 못한 것이다
    expect([ids(got), got.partial, got.failed]).toEqual([['y', 'z'], true, 'down'])
    s.down = false
    await vi.waitFor(() => expect(told).toHaveBeenCalled())
    const whole = await lists.list()
    expect([ids(whole), whole.partial, whole.failed]).toEqual([['a', 'y', 'z'], undefined, undefined])
  })

  it('takes the whole list of an older server as it is', async () => {
    const { s, lists } = server()
    s.stamp = undefined; s.live = [row('a', '3'), row('z', '1', { archived: true })]
    expect(ids(await lists.list())).toEqual(['a', 'z'])
    expect(s.asked).toEqual(['live'])
  })
})

// 온전하지 않은 목록을 모두 다시 부르는 알림(refreshPartial)까지 이어서, 요청이 회차마다 늘지 않는지 센다
describe('chatLists with a QueryClient', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const SCREENS: [string?, boolean?][] = [[], ['p'], ['p', true]]
  function open({ liveMs = 10, archiveMs = 10, down = false, liveDown = false } = {}) {
    const s = { live: [row('a', '3')], old: [row('z', '1', { archived: true })], stamp: 's1', down, liveDown, n: { live: 0, archive: 0 } }
    const lists = chatLists(async ({ part }) => {
      s.n[part]++
      const { live, old, stamp } = s
      await new Promise((ok) => setTimeout(ok, part === 'live' ? liveMs : archiveMs))
      if (part === 'live' ? s.liveDown : s.down) throw new Error('down')
      return part === 'live' ? reply(live, stamp) : reply(old)
    }, 1000)
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
    const stops = [refreshPartial(lists, client, qk.agentChatLists), ...SCREENS.map(([rid, also]) =>
      new QueryObserver(client, { queryKey: qk.agentChatList(rid, also), queryFn: () => lists.list(rid, also) }).subscribe(() => undefined))]
    const taken = () => { const n = { ...s.n }; s.n.live = s.n.archive = 0; return n }
    const data = () => SCREENS.map(([rid, also]) => client.getQueryData<ChatListed>(qk.agentChatList(rid, also)))
    return { s, client, taken, data, close: () => { for (const f of stops) f(); client.clear() } }
  }

  it('asks for the archive once when it is slow, however often the lists are read meanwhile', async () => {
    const q = open({ archiveMs: 5000 })
    await vi.advanceTimersByTimeAsync(100)
    expect(q.data().map((d) => [d?.partial, d?.failed])).toEqual(SCREENS.map(() => [true, undefined]))
    expect(q.taken()).toEqual({ live: 3, archive: 1 })
    for (let i = 0; i < 4; i++) { void q.client.invalidateQueries({ queryKey: qk.agentChatLists }); await vi.advanceTimersByTimeAsync(100) }
    expect(q.taken()).toEqual({ live: 12, archive: 0 })
    await vi.advanceTimersByTimeAsync(60_000)
    // 다 받으면 목록마다 한 번만 다시 부른다
    expect(q.taken()).toEqual({ live: 3, archive: 0 })
    expect(q.data().map((d) => [d && ids(d), d?.partial])).toEqual(SCREENS.map(() => [['a', 'z'], undefined]))
    q.close()
  })

  it('keeps the number of requests the same in every round while the archive cannot be read', async () => {
    const q = open({ down: true })
    await vi.advanceTimersByTimeAsync(500)
    // 「읽는 중」을 오류로 바꾸는 데에는 목록을 다시 부르지 않는다
    expect(q.taken()).toEqual({ live: 3, archive: 1 })
    expect(q.data().map((d) => [d?.partial, d?.failed])).toEqual(SCREENS.map(() => [true, 'down']))
    const rounds: object[] = []
    for (let i = 0; i < 5; i++) { await vi.advanceTimersByTimeAsync(1030); rounds.push(q.taken()) }
    expect(rounds).toEqual(Array.from({ length: 5 }, () => ({ live: 3, archive: 1 })))
    q.s.down = false
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.data().map((d) => [d && ids(d), d?.partial, d?.failed])).toEqual(SCREENS.map(() => [['a', 'z'], undefined, undefined]))
    q.taken()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(q.taken()).toEqual({ live: 0, archive: 0 })
    q.close()
  })

  it('does not ask for the archive again between two tries when conversations change', async () => {
    const q = open({ down: true })
    await vi.advanceTimersByTimeAsync(500); q.taken()
    for (let i = 0; i < 4; i++) { void q.client.invalidateQueries({ queryKey: qk.agentChatLists }); await vi.advanceTimersByTimeAsync(50) }
    expect(q.taken()).toEqual({ live: 12, archive: 0 })
    q.close()
  })

  it('tells and tries again when a conversation was just archived and the read failed', async () => {
    const q = open()
    await vi.advanceTimersByTimeAsync(500); q.taken()
    q.s.live = []; q.s.old = [row('a', '3', { archived: true }), ...q.s.old]; q.s.stamp = 's2'; q.s.down = true
    void q.client.invalidateQueries({ queryKey: qk.agentChatLists })
    await vi.advanceTimersByTimeAsync(500)
    expect(q.taken()).toEqual({ live: 3, archive: 1 })
    expect(q.data().map((d) => [d && ids(d), d?.partial, d?.failed])).toEqual(SCREENS.map(() => [['z'], true, 'down']))
    q.s.down = false
    await vi.advanceTimersByTimeAsync(1000)
    expect(q.taken()).toEqual({ live: 3, archive: 1 })
    expect(q.data().map((d) => [d && ids(d), d?.partial])).toEqual(SCREENS.map(() => [['a', 'z'], undefined]))
    q.close()
  })

  it('goes on trying, once a round, when the live list fails too', async () => {
    const q = open({ down: true })
    await vi.advanceTimersByTimeAsync(500); q.taken()
    q.s.liveDown = true
    const rounds: object[] = []
    for (let i = 0; i < 4; i++) { await vi.advanceTimersByTimeAsync(1030); rounds.push(q.taken()) }
    expect(rounds).toEqual(Array.from({ length: 4 }, () => ({ live: 3, archive: 0 })))
    q.s.liveDown = q.s.down = false
    await vi.advanceTimersByTimeAsync(3000)
    expect(q.data().map((d) => d?.partial)).toEqual(SCREENS.map(() => undefined))
    q.close()
  })
})
