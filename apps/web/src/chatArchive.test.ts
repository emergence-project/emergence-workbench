import { describe, expect, it, vi } from 'vitest'
import type { ChatList, ChatRow } from '@rw/core/contract/agentChats'
import { chatLists, isPartial } from './chatArchive'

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

  it('takes the whole list of an older server as it is', async () => {
    const { s, lists } = server()
    s.stamp = undefined; s.live = [row('a', '3'), row('z', '1', { archived: true })]
    expect(ids(await lists.list())).toEqual(['a', 'z'])
    expect(s.asked).toEqual(['live'])
  })
})
