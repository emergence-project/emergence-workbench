// 대화를 서버에서 (11/20 3단계 「A 서버에서 돌리기」): 서버가 아닌 컴퓨터는 대화 요청을 서버로 넘기고, 서버는 기기 열쇠로 받는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'
import { isChatPath, mergeLists, relayed, setLocalChats } from './routes/chatPlace.js'

let tmp = ''
afterEach(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })
const mk = () => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chatplace-')))
const noSocket = () => ({ on: () => {}, close: () => {} })
/** 계약에 맞는 대화 줄 */
const full = (id: string, title: string, updated: string) => ({ id, rid: 'p', title, agent: 'claude-code', scope: { kind: 'project' }, write: 'notes', state: 'idle', mode: 'edit', model: 'default', effort: 'medium', claims: [], changed: [], added: 0, removed: 0, archived: false, created: updated, updated })

describe('대화를 서버에서', () => {
  it('넘기는 경로와 다시 알리는 알림', () => {
    expect(isChatPath('/api/agent-chats?project=x')).toBe(true)
    expect(isChatPath('/api/agent-central/send')).toBe(true)
    // 토론 열기 · 설정 · 끝내기도 서버로 (빠져 있어 서버의 토론을 이 컴퓨터가 받아 404였다)
    expect(isChatPath('/api/agent-debate')).toBe(true)
    expect(isChatPath('/api/agent-debate/2026-11-20-ab12cd34/end')).toBe(true)
    expect(isChatPath('/api/agent-chatsx')).toBe(false)
    expect(isChatPath('/api/claude-accounts')).toBe(false)
    // 피드백을 에이전트에게 맡기기도 서버에서 (11/20)
    expect(isChatPath('/api/feedback/hand-off')).toBe(true)
    expect(isChatPath('/api/feedback/hand-offx')).toBe(false)
    expect(relayed({ type: 'agent-draft', research: 'p', id: 'c1', text: '쓰는 중' })).toEqual({ type: 'agent-draft', research: 'p', id: 'c1', text: '쓰는 중' })
    expect(relayed({ type: 'note', research: 'p', file: 'a.md', hash: null })).toBeNull()
    expect(relayed({ type: 'agent-chat', research: 'p' })).toBeNull()
  })

  it('목록 합치기: 이 컴퓨터의 대화는 「이 맥」으로, 서버가 받아 둔 이 컴퓨터의 대화(읽기만)는 빼고', () => {
    const row = (id: string, updated: string, extra: Record<string, unknown> = {}) => ({ id, rid: 'p', title: id, state: 'idle', agent: 'claude-code', created: updated, updated, ...extra }) as never
    const merged = mergeLists({ chats: [row('s1', '2026-11-20T10:00:00Z'), row('l1', '2026-11-19T10:00:00Z', { machine: 'laptop', archived: true }), row('m1', '2026-11-18T10:00:00Z', { machine: 'mini', archived: true })], limit: 8, app: true, handOff: true } as never, [row('l1', '2026-11-20T11:00:00Z')], 'laptop')
    expect(merged.chats.map((c) => [c.id, !!c.local, c.machine ?? null])).toEqual([['l1', true, null], ['s1', false, null], ['m1', false, 'mini']])
    expect(merged.limit).toBe(8)
  })

  it('서버가 다른 컴퓨터면 대화 요청을 열쇠와 함께 넘기고, 이 컴퓨터의 대화 · 「이 맥」 새 대화는 넘기지 않는다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    const secret = readServerConfig([backup])!.secret
    const calls: { url: string; method: string; key: string | null; body: unknown }[] = []
    const fake: typeof fetch = async (input, init) => {
      const h = new Headers(init?.headers)
      calls.push({ url: String(input), method: init?.method ?? 'GET', key: h.get('x-rw-device-key'), body: init?.body })
      const list = { chats: [full('s1', '서버 대화', '2026-11-20T10:00:00Z')], limit: 8, app: false, handOff: false }
      return new Response(JSON.stringify(String(input).includes('/api/agent-chats?') || String(input).endsWith('/api/agent-chats') ? list : { from: 'server' }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const localRow = full('here1', '이 맥 대화', '2026-11-20T11:00:00Z')
    setLocalChats(app, { has: (id) => id === 'here1', list: () => [localRow as never] })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json()).toMatchObject({ remote: true, server: { machine: 'studio', label: 'Mac Studio', this: false } })
    const listRes = await app.inject({ method: 'GET', url: '/api/agent-chats' })
    // 넘기는 데 든 시간은 Server-Timing(relay)으로: 다른 컴퓨터에서 대화가 느릴 때 개발 도구로 잰다
    expect(listRes.headers['server-timing']).toMatch(/^relay;dur=\d+(\.\d)?$/)
    const list = listRes.json()
    expect(list.chats.map((c: { id: string; local?: boolean }) => [c.id, !!c.local])).toEqual([['here1', true], ['s1', false]])
    await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })
    expect(calls.map((c) => [c.method, c.url, c.key])).toEqual([
      ['GET', 'https://studio.example.ts.net/api/agent-chats', secret],
      ['POST', 'https://studio.example.ts.net/api/agent-central/messages', secret],
    ])
    expect(JSON.parse(String(calls[1]!.body))).toEqual({ text: '안녕' })
    // 이 컴퓨터의 대화 · 「이 맥」 새 대화 · 대화가 아닌 요청은 넘기지 않는다
    await app.inject({ method: 'GET', url: '/api/agent-chats/here1' })
    await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'p', text: '이 맥에서', here: true } })
    await app.inject({ method: 'GET', url: '/api/devices' })
    expect(calls).toHaveLength(2)
    await app.inject({ method: 'GET', url: '/api/agent-chats/s1' })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/s1')
    // 이 컴퓨터에서 도는 대화가 중앙에게 청하는 중재(central_help): 중앙은 서버에서 돌고 서버는 이 대화를 모른다.
    // 전에는 서버로 넘겨 「대화를 찾을 수 없음」(404)이 돌아왔다. 넘기지 않고, 에이전트가 사용자에게 말하게 까닭을 돌려준다
    const n = calls.length
    const help = await app.inject({ method: 'POST', url: '/api/agent-central/help', payload: { chat: 'here1', text: '다른 프로젝트의 노트를 고쳐야 합니다' } })
    expect(calls).toHaveLength(n)
    expect(help.statusCode).toBe(409)
    expect(help.json().error).toContain('Mac Studio')
    // 서버에서 도는 대화의 것은 전처럼 넘긴다
    await app.inject({ method: 'POST', url: '/api/agent-central/help', payload: { chat: 's1', text: '도와 주세요' } })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-central/help')
    await app.close()
  })

  it('서버에서 열기 (1단계): 서버가 다른 컴퓨터면 서버 화면 주소를 알리고, 「닿으면 서버 화면으로 열기」는 이 컴퓨터 설정에 둔다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    const config = path.join(dir, 'config')
    // 서버를 정하지 않음: 주소 없음, 끔
    let app = buildApp({ configDir: config, backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json()).toEqual({ server: null, remote: false, live: false, open: false })
    await app.close()
    // 이 컴퓨터가 서버: 넘어갈 곳이 없다
    writeServerConfig(backup, { machine: machineName(), url: 'https://here.example.ts.net' })
    app = buildApp({ configDir: config, backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().url).toBeUndefined()
    await app.close()
    // 다른 컴퓨터가 서버: 그 주소. 닿지 않았어도 알린다(화면은 live로 버튼 · 「오프라인 사본」을 가른다)
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' }, new Date(Date.now() + 1000))
    app = buildApp({ configDir: config, backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json()).toMatchObject({ remote: true, live: false, url: 'https://studio.example.ts.net', open: false })
    const on = await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: true } })
    expect(on.json()).toMatchObject({ open: true, url: 'https://studio.example.ts.net' })
    expect(fs.readFileSync(path.join(config, 'config.yaml'), 'utf8')).toMatch(/^openServer: true$/m)
    expect((await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: 'yes' } })).statusCode).toBe(400)
    await app.close()
    // 다시 켜도 남아 있고, 끄면 키를 지운다
    app = buildApp({ configDir: config, backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().open).toBe(true)
    expect((await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: false } })).json().open).toBe(false)
    expect(fs.readFileSync(path.join(config, 'config.yaml'), 'utf8')).not.toMatch(/openServer/)
    await app.close()
  })

  it('서버에 닿지 않으면 503과 까닭', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: async () => { throw new Error('연결 거부') }, socket: noSocket } })
    const r = await app.inject({ method: 'GET', url: '/api/agent-chats' })
    expect(r.statusCode).toBe(503)
    expect(r.json().error).toContain('studio')
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().error).toBe('연결 거부')
    await app.close()
  })

  it('피드백 자동 처리 설정: 서버가 아닌 맥은 서버의 값을 읽고 쓰고, 나머지 칸은 이 맥에 둔다 (11/20)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    const secret = readServerConfig([backup])!.secret
    let server = { instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'instant', merge: 'green', minutes: 60, per: {}, review: 'off' }
    const calls: { method: string; url: string; key: string | null; body: unknown }[] = []
    const fake: typeof fetch = async (input, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method: init?.method ?? 'GET', url: String(input), key: new Headers(init?.headers).get('x-rw-device-key'), body })
      if (init?.method === 'PUT') server = { ...server, ...body }
      return new Response(JSON.stringify(server), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const got = (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    expect(got).toMatchObject({ feedback: 'instant', minutes: 60, place: { server: 'Mac Studio' } })
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://studio.example.ts.net/api/settings/agents', key: secret })
    const saved = (await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { feedback: 'manual', review: 'edits' } })).json()
    expect(calls.at(-2)).toMatchObject({ method: 'PUT', body: { feedback: 'manual' } })
    expect(saved).toMatchObject({ feedback: 'manual', review: 'edits', place: { server: 'Mac Studio' } })
    // 서버에서 온 요청(기기 열쇠)은 이 컴퓨터의 값으로 답한다
    const own = (await app.inject({ method: 'GET', url: '/api/settings/agents', headers: { 'x-rw-device-key': 'k' } })).json()
    expect(own.place).toBeUndefined()
    await app.close()
  })

  it('피드백 자동 처리 설정: 서버에 닿지 않으면 그렇다고 보이고, 바꾸면 503', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: async () => { throw new Error('연결 거부') }, socket: noSocket } })
    const got = (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    expect(got.place.server).toBe('studio')
    expect(got.place.error).toContain('연결 거부')
    const r = await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { feedback: 'instant' } })
    expect(r.statusCode).toBe(503)
    expect((await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: 'a' } })).statusCode).toBe(503)
    await app.close()
  })

  it('서버 쪽: 설치판의 창 열쇠 대신 기기 열쇠로 받는다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: machineName(), url: 'https://me.example.ts.net' })
    const secret = readServerConfig([backup])!.secret
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, key: 'window-key', port: 4999, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: '/api/chat-place', headers: { 'x-rw-device-key': 'wrong-key' } })).statusCode).toBe(401)
    const ok = await app.inject({ method: 'GET', url: '/api/chat-place', headers: { 'x-rw-device-key': secret } })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ remote: false, server: { this: true } })
    await app.close()
  })
})
