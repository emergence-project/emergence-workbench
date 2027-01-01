// 대화 목록을 나눠 보내기와 압축 (12/31)
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import zlib from 'node:zlib'
import Fastify from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'
import type { ChatList, ChatRow } from '@rw/core/contract/agentChats'
import { archiveStamp, listAsk, listPart } from './agentChatsList.js'
import { freshFetch } from './freshFetch.js'
import { mergePart } from './routes/chatPlace.js'
import { zipReply } from './zipReply.js'

const row = (id: string, o: object = {}) => ({ id, rid: 'p', title: id, scope: { kind: 'project' }, archived: false, updated: '2026-12-31T00:00:00Z', ...o }) as unknown as ChatRow
const ids = (l: { chats: ChatRow[] }) => l.chats.map((c) => c.id).sort()
const closers: (() => void)[] = []
afterEach(() => { for (const f of closers.splice(0)) f() })

describe('나눠 보내기', () => {
  const all = [row('a'), row('b', { rid: 'q' }), row('c', { rid: 'q', scope: { kind: 'project', also: ['p'] } }), row('old', { archived: true }), row('oldq', { rid: 'q', archived: true })]

  it('part가 없으면 예전처럼 모두, live면 보관하지 않은 것과 지문, archive면 보관한 것 전체', () => {
    expect(listPart(all, listAsk({}))).toEqual({ chats: all })
    expect(listPart(all, listAsk({ part: 'other' }))).toEqual({ chats: all })
    expect(ids(listPart(all, listAsk({ rid: 'p', also: '1', part: 'live' })))).toEqual(['a', 'c'])
    expect(ids(listPart(all, listAsk({ rid: 'p', part: 'archive' })))).toEqual(['old', 'oldq'])
  })

  it('지문은 프로젝트와 상관없이 같고, 보관한 대화가 바뀔 때만 바뀐다', () => {
    const at = (rows: ChatRow[], rid?: string) => listPart(rows, { rid, part: 'live' }).archive
    expect(at(all, 'p')).toBe(at(all))
    expect(at([...all, row('new')])).toBe(at(all))
    expect(at(all.map((c) => (c.id === 'old' ? { ...c, title: '새 이름' } : c)))).not.toBe(at(all))
    expect(at(all.filter((c) => c.id !== 'oldq'))).not.toBe(at(all))
  })

  it('서버의 목록에 이 컴퓨터의 대화를 더한다', () => {
    const base = { limit: 1, app: true, handOff: false }, here = [row('h'), row('hq', { rid: 'q' }), row('hold', { archived: true })]
    // 서버가 받아 둔 이 컴퓨터의 사본(copy · hold)은 뺀다
    const live: ChatList = { ...base, chats: [row('a')], archive: 's' }
    const merged = mergePart(live, here, 'laptop', { rid: 'p', part: 'live' })
    expect(ids(merged)).toEqual(['a', 'h'])
    expect(merged.archive).toBe(archiveStamp(here, 's'))
    expect(merged.archive).not.toBe(mergePart(live, here.slice(0, 2), 'laptop', { part: 'live' }).archive)
    expect(merged.archive).not.toBe(mergePart({ ...live, archive: 's2' }, here, 'laptop', { part: 'live' }).archive)
    const old: ChatList = { ...base, chats: [row('old', { archived: true }), row('copy', { archived: true, machine: 'laptop' }), row('hold', { archived: true, machine: 'before' })] }
    const kept = mergePart(old, here, 'laptop', { part: 'archive' })
    expect(ids(kept)).toEqual(['hold', 'old'])
    expect(kept.chats.find((c) => c.id === 'hold')).toMatchObject({ local: true })
  })

  it('나누지 못하는 앞 버전의 서버면 이 컴퓨터도 나누지 않고 모두 준다', () => {
    const got = mergePart({ limit: 1, app: true, handOff: false, chats: [row('a'), row('old', { archived: true })] }, [row('h'), row('hold', { archived: true })], 'laptop', { part: 'live' })
    expect([ids(got), got.archive]).toEqual([['a', 'h', 'hold', 'old'], undefined])
  })
})

describe('압축', () => {
  it('받겠다고 한 요청에만 목록을 압축하고, freshFetch는 풀어서 준다', async () => {
    const app = Fastify(), chats = Array.from({ length: 200 }, (_, i) => row(`c${i}`))
    app.get('/api/agent-chats', { onSend: zipReply }, async () => ({ chats }))
    app.get('/api/other', async () => ({ chats }))
    const plain = await app.inject('/api/agent-chats'), zipped = await app.inject({ url: '/api/agent-chats', headers: { 'accept-encoding': 'gzip, br' } })
    expect([plain.headers['content-encoding'], plain.json().chats.length]).toEqual([undefined, 200])
    expect(zipped.headers).toMatchObject({ 'content-encoding': 'gzip', vary: 'accept-encoding', 'content-length': String(zipped.rawPayload.length) })
    expect(zlib.gunzipSync(zipped.rawPayload).toString()).toBe(plain.body)
    expect(zipped.rawPayload.length).toBeLessThan(plain.rawPayload.length / 4)
    expect((await app.inject({ url: '/api/other', headers: { 'accept-encoding': 'gzip' } })).headers['content-encoding']).toBeUndefined()
    const at = await app.listen({ port: 0, host: '127.0.0.1' })
    closers.push(() => void app.close())
    const r = await freshFetch(`${at}/api/agent-chats`)
    expect([r.headers.get('content-type'), await r.text()]).toEqual(['application/json; charset=utf-8', plain.body])
  })

  it('깨진 압축은 실패로 알린다', async () => {
    const s = http.createServer((_q, a) => { a.writeHead(200, { 'content-encoding': 'gzip' }); a.end('not gzip') })
    await new Promise<void>((ok) => { s.listen(0, '127.0.0.1', ok) })
    closers.push(() => void s.close())
    await expect(freshFetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/`)).rejects.toThrow()
  })
})
