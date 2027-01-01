// 대화를 서버에서 (11/20 3단계 「A 서버에서 돌리기」): 서버가 아닌 컴퓨터는 대화 요청을 서버로 넘기고, 서버는 기기 열쇠로 받는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'
import { isChatPath, mergeLists, relayed, serverOpenPath, serverPageOpens, setLocalChats } from './routes/chatPlace.js'
import { normalizeAgentSettings } from '@rw/core'
import { startOf } from './agentStartTrust.js'
import { passedPassword } from './testPassword.js'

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
    // 이 컴퓨터에 없는 것(이름이 같은 옛 컴퓨터의 대화, 명세 186 PR 2)은 둔다
    const server = { chats: [row('l1', '2026-11-19T10:00:00Z', { machine: 'laptop' }), row('l2', '2026-11-18T10:00:00Z', { machine: 'laptop' })] } as never
    expect(mergeLists(server, [], 'laptop', new Set(['l1'])).chats.map((c) => c.id)).toEqual(['l1'])
  })

  it('서버를 쓰는 새 컴퓨터의 목록에, 이름이 같은 옛 컴퓨터의 대화는 보이고 이 컴퓨터에서 지운 대화는 보이지 않는다 (명세 186 PR 2)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), me = machineName(), at = '2026-11-20T10:00:00Z'
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    fs.mkdirSync(path.join(backup, '_chats', me), { recursive: true })
    for (const id of ['old1', 'gone1']) fs.writeFileSync(path.join(backup, '_chats', me, `${id}.json`), JSON.stringify({ row: full(id, id, at), items: [] }))
    fs.mkdirSync(path.join(dir, 'config', 'agent-chats'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'config', 'agent-chats', 'deleted-chats.txt'), 'gone1\n')
    const chats = ['old1', 'gone1'].map((id) => ({ ...full(id, id, at), machine: me, archived: true }))
    const fake: typeof fetch = async () => new Response(JSON.stringify({ chats, limit: 8, app: false, handOff: false, archive: 's1' }), { status: 200, headers: { 'content-type': 'application/json' } })
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    // 나눠 묻는 목록(mergePart)과 한 번에 묻는 목록(mergeLists) 둘 다
    for (const q of ['?part=archive', '']) {
      const r = await app.inject({ method: 'GET', url: `/api/agent-chats${q}` })
      expect(r.json().chats.map((c: { id: string; machine?: string }) => [c.id, c.machine])).toEqual([['old1', me]])
    }
    await app.close()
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
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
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
    // 올리는 파일(12/26)은 그 대화가 도는 컴퓨터가 받는다
    const file = (q: string) => app.inject({ method: 'PUT', url: `/api/agent-chats/files?name=a.csv${q}`, headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.from('1,2') })
    for (const q of ['&chat=here1', '&here=1']) expect((await file(q)).json()).toMatchObject({ name: 'a.csv', bytes: 3 })
    expect(calls).toHaveLength(2)
    await file('&chat=s1')
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', url: 'https://studio.example.ts.net/api/agent-chats/files?name=a.csv&chat=s1' })
    expect(Buffer.from(calls.at(-1)!.body as Uint8Array).toString()).toBe('1,2')
    // 다시 쓸 수 있는지도 받을 컴퓨터에 묻는다: 이 컴퓨터에 올린 파일은 여기에만 있다
    const mine = (await file('&here=1')).json().ref, before = calls.length
    expect((await app.inject({ method: 'GET', url: `/api/agent-chats/files?ref=${encodeURIComponent(mine)}&here=1` })).json()).toEqual({ have: true })
    expect(calls).toHaveLength(before)
    await app.inject({ method: 'GET', url: `/api/agent-chats/files?ref=${encodeURIComponent(mine)}&chat=s1` })
    expect(calls.at(-1)).toMatchObject({ method: 'GET', url: `https://studio.example.ts.net/api/agent-chats/files?ref=${encodeURIComponent(mine)}&chat=s1` })
    // 댓글로 고른 영역의 그림(12/28)도 같다
    const crop = (chat: string) => app.inject({ method: 'PUT', url: `/api/agent-chats/files/crop?chat=${chat}`, headers: { 'content-type': 'application/octet-stream' }, payload: Buffer.from('jpeg') })
    expect((await crop('here1')).json()).toMatchObject({ name: 'crop.jpg', bytes: 4 })
    await crop('s1')
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/files/crop?chat=s1')
    await app.inject({ method: 'GET', url: '/api/agent-chats/s1' })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/s1')
    // 이 컴퓨터에서 도는 대화가 중앙에게 청하는 중재(central_help): 중앙은 서버에서 돌고 서버는 이 대화를 모른다.
    // 전에는 서버로 넘겨 「대화를 찾을 수 없음」(404)이 돌아왔다. 넘기지 않고, 에이전트가 사용자에게 말하게 까닭을 돌려준다
    const n = calls.length
    const help = await app.inject({ method: 'POST', url: '/api/agent-central/help', payload: { chat: 'here1', text: '다른 프로젝트의 노트를 고쳐야 합니다' } })
    expect(calls).toHaveLength(n)
    expect(help.statusCode).toBe(409)
    expect(help.json().error).toContain('Mac Studio')
    // 이 컴퓨터에서 도는 대화의 feedback_add (12/2 피드백 「검수 대화 #2」): 카드는 그 대화에 열리니 넘기지 않는다 (넘기면 서버가 이 대화를 몰라 404)
    await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { chat: 'here1', kind: '수정', target: '피드백', text: '카드' } })
    expect(calls).toHaveLength(n)
    await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { chat: 's1', kind: '수정', target: '피드백', text: '카드' } })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-central/feedback/add')
    // 지침 제안 카드(guide_propose)도 같다 (12/27)
    const before126 = calls.length, guide = { file: 'AGENTS.md', edits: [{ old: '', new: '- 규칙' }], why: '까닭' }
    await app.inject({ method: 'POST', url: '/api/agent-central/guide/add', payload: { chat: 'here1', ...guide } })
    expect(calls).toHaveLength(before126)
    await app.inject({ method: 'POST', url: '/api/agent-central/guide/add', payload: { chat: 's1', ...guide } })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-central/guide/add')
    // 피드백 카드의 답 (12/1): 화면의 누름은 넘기고, MCP 입구의 표시가 붙은 요청은 넘기지 않고 거절한다 (넘기면 표시가 떨어져 서버가 화면의 요청으로 본다)
    const m = calls.length
    // 명세 맡기기도 같다 (명세 133 PR 4)
    expect((await app.inject({ method: 'POST', url: '/api/agent-work/specs/take', payload: { spec: '.agents/specs/1-x.md' }, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBe(403)
    const viaAgent = await app.inject({ method: 'POST', url: '/api/agent-chats/s1/feedback-card', payload: { card: 'c1', answer: 'file' }, headers: { 'x-rw-agent': 'claude-code' } })
    expect(viaAgent.statusCode).toBe(403)
    expect(calls).toHaveLength(m)
    await app.inject({ method: 'POST', url: '/api/agent-chats/s1/feedback-card', payload: { card: 'c1', answer: 'file' } })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/s1/feedback-card')
    // 확정 카드의 답 (12/23 명세 95 C6 · C9)도 같다: 화면의 누름은 브랜치가 있는 서버로 가고, 에이전트의 요청은 여기서 멈춘다
    const k = calls.length
    // 글자를 바꿔 적은 주소(%2D)는 app.ts의 oddPath가 먼저 거절한다
    for (const [p, code] of [['confirm-card', 403], ['confirm%2Dcard', 400]] as const) expect((await app.inject({ method: 'POST', url: `/api/agent-chats/s1/${p}`, payload: { card: 'c1', answer: 'confirm' }, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBe(code)
    expect(calls).toHaveLength(k)
    await app.inject({ method: 'POST', url: '/api/agent-chats/s1/confirm-card', payload: { card: 'c1', answer: 'confirm' } })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/s1/confirm-card')
    // 프로젝트 정보(12/23 피드백 09:12) · 주제(12/25 피드백 18:59) · 작업(12/26 피드백 19:15) 제안 카드의 답도 같다
    for (const p of ['info-card', 'topic-card', 'task-card']) {
      const before = calls.length
      expect((await app.inject({ method: 'POST', url: `/api/agent-chats/s1/${p}`, payload: { card: 'c1', answer: 'changed' }, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBe(403)
      expect(calls).toHaveLength(before)
      await app.inject({ method: 'POST', url: `/api/agent-chats/s1/${p}`, payload: { card: 'c1', answer: 'changed' } })
      expect(calls.at(-1)!.url).toBe(`https://studio.example.ts.net/api/agent-chats/s1/${p}`)
    }
    // 대화 카드의 답은 화면의 누름만 받는다. 중앙이 하위 대화의 카드에 답하는 길은 따로 있다
    for (const answer of ['allow', 'always', 'deny']) {
      const before = calls.length, post = (url: string, headers: Record<string, string>) => app.inject({ method: 'POST', url, payload: { ask: 'a1', answer }, headers })
      for (const id of ['s1', 'here1']) expect((await post(`/api/agent-chats/${id}/answer`, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
      expect(calls).toHaveLength(before)
      await post('/api/agent-chats/s1/answer', {})
      expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/s1/answer')
      await post('/api/agent-central/answer', { 'x-rw-agent': 'claude-code' })
      expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-central/answer')
    }
    // 돈이 드는 계정 카드의 답 (명세 140): 화면의 표시가 있는 요청만 넘긴다. 표시 없는 요청도 여기서 멈춘다
    const q = calls.length, screen = { 'x-rw-screen': '1' }, card = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/api/agent-chats/s1/account-card', payload: { card: 'c1', answer: 'switch' }, headers })
    for (const h of [{}, { 'x-rw-agent': 'claude-code' }, { ...screen, 'x-rw-agent': 'claude-code' }] as Record<string, string>[]) expect((await card(h)).statusCode).toBe(403)
    expect(calls).toHaveLength(q)
    await card(screen)
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/s1/account-card')
    // 클라우드 카드의 답과 클라우드를 고른 새 대화 (명세 154), 설정 제안 카드의 답 (명세 139)도 같다
    const cloud: [string, object][] = [['/api/agent-chats/s1/setting-card', { card: 'c1', answer: 'changed' }], ['/api/agent-chats/s1/guide-card', { card: 'c1', answer: 'approve' }], ['/api/agent-chats/s1/cloud-card', { answer: 'check' }], ['/api/agent-chats', { rid: 'p', text: '고쳐 줘', cloud: 'claude' }]]
    for (const [url, payload] of cloud) {
      const before = calls.length, post = (headers: Record<string, string>) => app.inject({ method: 'POST', url, payload, headers })
      for (const h of [{}, { 'x-rw-agent': 'claude-code' }, { ...screen, 'x-rw-agent': 'claude-code' }] as Record<string, string>[]) expect((await post(h)).statusCode, url).toBe(403)
      expect(calls).toHaveLength(before)
      await post(screen)
      expect(calls.at(-1)).toMatchObject({ method: 'POST', url: `https://studio.example.ts.net${url}` })
      expect(JSON.parse(String(calls.at(-1)!.body))).toEqual(payload)
    }
    // 고를 수 있는 클라우드: 「이 맥」에서 돌 새 대화면 이 컴퓨터의 것, 아니면 서버의 것
    const c = calls.length
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats/cloud?here=1' })).json().clouds).toHaveLength(3)
    expect(calls).toHaveLength(c)
    await app.inject({ method: 'GET', url: '/api/agent-chats/cloud' })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-chats/cloud')
    // 서버에서 도는 대화의 것은 전처럼 넘긴다
    await app.inject({ method: 'POST', url: '/api/agent-central/help', payload: { chat: 's1', text: '도와 주세요' } })
    expect(calls.at(-1)!.url).toBe('https://studio.example.ts.net/api/agent-central/help')
    await app.close()
  })

  it('이 맥에 더한 에이전트는 ?here=1의 목록에 있고, 서버의 목록은 서버가 답한다: 등록한 기기와 읽는 기기가 갈리지 않게 (12/30)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac mini', url: 'https://studio.example.ts.net' })
    const calls: string[] = []
    const fake: typeof fetch = async (input) => { calls.push(String(input)); return new Response(JSON.stringify(String(input).includes('/models') ? { models: [] } : { agents: [] }), { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    expect((await app.inject({ method: 'POST', url: '/api/acp-agents', payload: { name: 'OpenCode' } })).statusCode).toBe(200)
    const ids = async (q: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/agents${q}` })).json().agents.map((a: { id: string }) => a.id)
    expect(await ids('?here=1')).toContain('x-OpenCode')
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats/extras?rid=_app&agent=x-OpenCode&here=1' })).statusCode).toBe(200)
    expect(calls).toEqual([])
    // 서버에서 도는 대화의 목록: 이 맥에 더한 것이 섞이지 않는다
    expect(await ids('')).toEqual([])
    await app.inject({ method: 'GET', url: '/api/agent-chats/models?agent=x-OpenCode' })
    expect(calls).toEqual(['agents', 'models?agent=x-OpenCode'].map((x) => `https://studio.example.ts.net/api/agent-chats/${x}`))
    await app.close()
  }, 30_000)

  it('?at=server를 붙인 더하기 · 삭제 · 연결 확인만 서버로 넘기고, 에이전트의 것은 넘기지 않으며, 서버가 없으면 이 컴퓨터에 하지 않는다 (12/30)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac mini', url: 'https://studio.example.ts.net' })
    const calls: string[] = []
    const fake: typeof fetch = async (input, init) => { calls.push(`${init?.method} ${String(input)}`); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const add = (q: string, headers = {}) => app.inject({ method: 'POST', url: `/api/acp-agents${q}`, payload: { name: 'OpenCode' }, headers })
    const mine = async () => (await app.inject({ method: 'GET', url: '/api/agent-chats/agents?here=1' })).json().agents.some((a: { id: string }) => a.id === 'x-OpenCode')
    expect((await add('?at=server', { 'x-rw-agent': 'codex' })).statusCode).toBe(403)
    expect(calls).toEqual([])
    expect((await add('?at=server')).statusCode).toBe(200)
    await app.inject({ method: 'POST', url: '/api/acp-agents/x-OpenCode/check?at=server' })
    await app.inject({ method: 'DELETE', url: '/api/acp-agents/x-OpenCode?at=server' })
    const S = 'https://studio.example.ts.net/api/acp-agents'
    expect(calls).toEqual([`POST ${S}?at=server`, `POST ${S}/x-OpenCode/check?at=server`, `DELETE ${S}/x-OpenCode?at=server`])
    expect(await mine()).toBe(false)
    fs.rmSync(path.join(backup, '_settings/server.yaml'))
    expect((await add('?at=server')).statusCode).toBe(409)
    expect(await mine()).toBe(false)
    expect((await add('')).statusCode).toBe(200)
    expect(await mine()).toBe(true)
    expect(calls).toHaveLength(3)
    await app.close()
  }, 30_000)

  it('?at=server를 붙인 확장 켜기는 화면의 것만 서버로 넘기고 이 컴퓨터의 확장은 그대로다. 붙이지 않으면 이 컴퓨터의 것이다 (명세 139)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac mini', url: 'https://studio.example.ts.net' })
    const calls: string[] = []
    const fake: typeof fetch = async (input, init) => { calls.push(`${init?.method} ${String(input)} ${String(init?.body)}`); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const S = '/api/plugins/app-view', screen = { 'x-rw-screen': '1' }
    const put = (q: string, headers: Record<string, string>) => app.inject({ method: 'PUT', url: `${S}${q}`, payload: { installed: true }, headers })
    const on = async () => (await app.inject({ method: 'GET', url: '/api/plugins' })).json().plugins.find((p: { id: string }) => p.id === 'app-view').installed as boolean
    const notScreen: Record<string, string>[] = [{}, { 'x-rw-agent': 'codex' }, { 'x-rw-agent': 'codex', ...screen }]
    for (const h of notScreen) expect((await put('?at=server', h)).statusCode, JSON.stringify(h)).toBe(403)
    expect(calls).toEqual([])
    expect((await put('?at=server', screen)).statusCode).toBe(200)
    expect(calls).toEqual([`PUT https://studio.example.ts.net${S}?at=server {"installed":true}`])
    expect(await on()).toBe(false)
    expect((await put('', screen)).statusCode).toBe(200)
    expect(await on()).toBe(true)
    fs.rmSync(path.join(backup, '_settings/server.yaml'))
    expect((await put('?at=server', screen)).statusCode).toBe(409)
    expect(calls).toHaveLength(1)
    await app.close()
  }, 30_000)

  it('?at=server를 붙인 확장 읽기는 서버의 답을 그대로 준다. 비밀이 없는 읽기라 에이전트의 것도 넘긴다. 서버가 없으면 이 컴퓨터의 것으로 대신하지 않는다 (명세 139)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac mini', url: 'https://studio.example.ts.net' })
    const calls: string[] = [], there = { plugins: [], later: false, groupRoom: true }
    const fake: typeof fetch = async (input, init) => { calls.push(`${init?.method} ${String(input)}`); return new Response(JSON.stringify(there), { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const get = (q: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url: `/api/plugins${q}`, headers })
    const askers: Record<string, string>[] = [{}, { 'x-rw-agent': 'codex' }]
    for (const h of askers) {
      const r = await get('?at=server', h)
      expect(r.statusCode, JSON.stringify(h)).toBe(200)
      expect(r.json(), JSON.stringify(h)).toEqual(there)
    }
    const passed = askers.map(() => 'GET https://studio.example.ts.net/api/plugins?at=server')
    expect(calls).toEqual(passed)
    // 붙이지 않으면 이 컴퓨터의 것이고 서버에 묻지 않는다
    expect((await get('')).json().plugins.length).toBeGreaterThan(0)
    fs.rmSync(path.join(backup, '_settings/server.yaml'))
    expect((await get('?at=server')).statusCode).toBe(409)
    expect(calls).toEqual(passed)
    await app.close()
  }, 30_000)

  it('?at=server를 붙인 설정은 카드가 읽고 저장하는 길만, 화면의 것만 서버로 넘긴다. 키 · 로그인 · 계정 고르기는 넘기지 않는다 (명세 139)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac mini', url: 'https://studio.example.ts.net' })
    const calls: string[] = []
    const fake: typeof fetch = async (input, init) => { calls.push(`${init?.method} ${new URL(String(input)).pathname}`); return new Response('{"from":"server"}', { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const go = (method: 'GET' | 'PUT' | 'POST', url: string, headers: Record<string, string>) => app.inject({ method, url: `${url}?at=server`, headers, ...(method !== 'GET' && { payload: { ui: { theme: 'dark' }, provider: null } }) })
    const agent = { 'x-rw-agent': 'codex' }, screen = { 'x-rw-screen': '1' }
    const reads = ['/api/settings', '/api/settings/agents', '/api/settings/sync', '/api/settings/ai-key', '/api/settings/codex', '/api/multi-device']
    const saves = ['/api/settings', '/api/settings/agents', '/api/settings/sync', '/api/settings/ai-key/use', '/api/multi-device']
    for (const url of reads) expect((await go('GET', url, agent)).statusCode, url).toBe(403)
    for (const url of saves) for (const h of [{}, agent, { ...agent, ...screen }]) expect((await go('PUT', url, h)).statusCode, url).toBe(403)
    expect(calls).toEqual([])
    for (const url of reads) expect((await go('GET', url, {})).json(), url).toEqual({ from: 'server' })
    for (const url of saves) expect((await go('PUT', url, screen)).json(), url).toEqual({ from: 'server' })
    const passed = [...reads.map((x) => `GET ${x}`), ...saves.map((x) => `PUT ${x}`)]
    expect(calls).toEqual(passed)
    // 이 컴퓨터의 값은 그대로다
    expect((await app.inject({ method: 'GET', url: '/api/settings' })).json().ui.theme).toBe('system')
    for (const [m, url] of [['PUT', '/api/settings/ai-key'], ['POST', '/api/settings/codex/login'], ['GET', '/api/settings/common-rules']] as const) await go(m, url, screen)
    expect(calls).toEqual(passed)
    // 계정을 고르는 길은 그 라우트가 돈이 드는지 본 뒤 스스로 넘긴다: 먼저 서버의 계정을 읽는다
    await go('POST', '/api/claude-accounts/roles', screen)
    expect(calls[passed.length]).toBe('GET /api/claude-accounts')
    fs.rmSync(path.join(backup, '_settings/server.yaml'))
    expect((await go('PUT', '/api/settings', screen)).statusCode).toBe(409)
    expect((await app.inject({ method: 'GET', url: '/api/settings' })).json().ui.theme).toBe('system')
    await app.close()
  }, 30_000)

  it('이 맥에서 도는 대화 하나를 읽어도 「이 맥」(local)이 적힌다 (12/30)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup'), configDir = path.join(dir, 'config')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const app = buildApp({ configDir, appPassword: passedPassword(configDir), backup: { dir: backup, remote: null }, chatPlace: { fetch: async () => new Response(JSON.stringify({ chat: { id: 's1' } }), { status: 200, headers: { 'content-type': 'application/json' } }), socket: noSocket } })
    const chat = { ...full('here1', '이 맥 대화', '2026-11-20T11:00:00Z'), items: [] }
    setLocalChats(app, { has: (id) => id === 'here1', list: () => [] })
    app.get('/api/agent-chats/here1', async () => ({ chat }))
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats/here1' })).json().chat.local).toBe(true)
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats/s1' })).json().chat.local).toBeUndefined()
    await app.close()
  })

  it('이 컴퓨터에서 도는 중앙은 이 컴퓨터의 하위 대화를 chat_list로 보고 다룬다. 서버의 대화는 서버로 (12/30 피드백 「chat_send」)', async () => {
    const dir = mk(), backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    const calls: string[] = []
    const kid = (id: string, updated: string) => ({ id, rid: '_app', title: id, state: 'idle', updated, archived: false })
    const fake: typeof fetch = async (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`)
      return new Response(JSON.stringify({ id: 'c-server', kids: [kid('s1', '2026-12-29T09:00:00Z')], app: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    setLocalChats(app, { has: (id) => id === 'here1', list: () => [], kids: () => [kid('here1', '2026-12-29T10:00:00Z') as never] })
    const agent = { 'x-rw-agent': 'claude-code' }
    const ids = async (headers: Record<string, string>) => (await app.inject({ method: 'GET', url: '/api/agent-central', headers })).json().kids.map((k: { id: string }) => k.id)
    expect(await ids(agent)).toEqual(['here1', 's1'])
    // 화면은 서버의 중앙 그대로
    expect(await ids({})).toEqual(['s1'])
    for (const [act, rest] of [['send', { text: '멈춰' }], ['answer', { ask: 'a1', answer: 'deny' }], ['close', { summary: '끝' }], ['move', {}], ['archive', { reason: '끝남' }], ['unarchive', { reason: '다시 봄' }], ['review', {}], ['hold', { on: true }]] as const) {
      const n = calls.length, post = (id: string) => app.inject({ method: 'POST', url: `/api/agent-central/${act}`, payload: { id, ...rest }, headers: agent })
      await post('here1')
      expect(calls, act).toHaveLength(n)
      await post('s1')
      expect(calls.at(-1)).toBe(`POST /api/agent-central/${act}`)
    }
    await app.close()
  })

  it('사용자만 하는 길은 에이전트의 요청이면 하나도 서버로 넘기지 않는다: 라우트가 거절하는 길을 코드에서 모아 견준다', async () => {
    // 넘기면 에이전트의 표시가 떨어져 서버가 화면의 요청으로 본다. 새 카드의 길을 SCREEN_ONLY에 빠뜨리면 여기서 걸린다 (12/26 피드백 14:05)
    const routes = path.join(import.meta.dirname, 'routes')
    const guarded = fs.readdirSync(routes).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).flatMap((f) =>
      fs.readFileSync(path.join(routes, f), 'utf8').split(/\n\s*(?=app\.(?:get|post|put|patch|delete)\b)/).slice(1).flatMap((part) => {
        const m = /^app\.(get|post|put|patch|delete)\b[^'\n]*'([^']+)'/.exec(part)
        return m && isChatPath(m[2]!) && /\b(?:userOnly|screenOnly)\(req|x-rw-agent'\] !== undefined\) throw/.test(part) ? [{ method: m[1]!.toUpperCase() as 'GET' | 'POST', url: m[2]!.replace(/:\w+/g, 's1') }] : []
      }))
    // 모으기가 헛돌지 않는지: 쓰는 꼴이 다른 길을 하나씩
    expect(guarded.map((g) => g.url)).toEqual(expect.arrayContaining(['/api/agent-chats/s1/env-card', '/api/agent-chats/s1/feedback-card', '/api/agent-chats/s1/account-card', '/api/agent-chats/s1/work-order', '/api/agent-chats/main', '/api/agent-work/specs/take', '/api/agent-chats/find', '/api/agent-chats/s1/older']))

    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const calls: string[] = []
    const fake: typeof fetch = async (input) => { calls.push(new URL(String(input)).pathname); return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    for (const g of guarded) await app.inject({ ...g, ...(g.method !== 'GET' && { payload: {} }), headers: { 'x-rw-agent': 'claude-code' } })
    expect(calls).toEqual([])
    // 화면의 누름은 전처럼 모두 넘긴다
    for (const g of guarded) await app.inject({ ...g, ...(g.method !== 'GET' && { payload: {} }), headers: { 'x-rw-screen': '1' } })
    expect(calls).toEqual(guarded.map((g) => g.url))
    // 주소를 어떻게 적든 넘기지 않는다 (다르게 적은 주소는 oddPath가 400으로 거절한다)
    const spell = (u: string) => [u.replace(/.$/, (c) => `%${c.charCodeAt(0).toString(16)}`), u.replace('/api/a', '/api/%61'), `${u}?x=1`, `${u}#x`]
    for (const g of [...guarded, { method: 'POST' as const, url: '/api/agent-chats/s1/answer' }]) for (const url of spell(g.url)) {
      expect((await app.inject({ method: g.method, url, payload: {}, headers: { 'x-rw-agent': 'claude-code' } })).statusCode, url).toBe(url.includes('%') ? 400 : 403)
      expect(calls).toHaveLength(guarded.length)
    }
    // 읽기는 막지 않는다 (같은 주소의 GET: 주 대화 새로 시작의 요약 초안)
    await app.inject({ method: 'GET', url: '/api/agent-chats/s1/main-fresh', headers: { 'x-rw-agent': 'claude-code' } })
    expect(calls.at(-1)).toBe('/api/agent-chats/s1/main-fresh')
    expect(calls).toHaveLength(guarded.length + 1)
    await app.close()
  })

  it('지난 대화에서 찾기: 서버가 찾은 것에 이 컴퓨터의 대화에서 찾은 것을 더한다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const fake: typeof fetch = async () => new Response(JSON.stringify({ hits: [{ id: 's1', text: '서버의 말' }, { id: 'here1', text: '옛 사본' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const asked: string[] = []
    setLocalChats(app, { has: (id) => id === 'here1', list: () => [], find: async (q) => { asked.push(q); return [{ id: 'here1', text: '이 맥의 말' }] } })
    expect((await app.inject({ method: 'GET', url: `/api/agent-chats/find?q=${encodeURIComponent(' 말 ')}` })).json()).toEqual({ hits: [{ id: 's1', text: '서버의 말' }, { id: 'here1', text: '이 맥의 말' }] })
    expect(asked).toEqual(['말'])
    await app.close()
  })

  it('서버에서 열기 (1단계): 서버가 다른 컴퓨터면 서버 화면 주소를 알리고, 「닿으면 서버 화면으로 열기」는 이 컴퓨터 설정에 둔다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    const config = path.join(dir, 'config')
    // 서버를 정하지 않음: 주소 없음, 끔
    let app = buildApp({ configDir: config, appPassword: passedPassword(config), backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json()).toEqual({ server: null, remote: false, live: false, checked: true, open: false })
    await app.close()
    // 이 컴퓨터가 서버: 넘어갈 곳이 없다
    writeServerConfig(backup, { machine: machineName(), url: 'https://here.example.ts.net' })
    app = buildApp({ configDir: config, appPassword: passedPassword(config), backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json()).toMatchObject({ remote: false, checked: true })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().url).toBeUndefined()
    await app.close()
    // 다른 컴퓨터가 서버: 첫 연결 시도 전에는 「아직 모름」, 주소도 아직 없다
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' }, new Date(Date.now() + 1000))
    app = buildApp({ configDir: config, appPassword: passedPassword(config), backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    const before = (await app.inject({ method: 'GET', url: '/api/chat-place' })).json()
    expect(before).toMatchObject({ remote: true, live: false, checked: false, open: false })
    expect(before.url).toBeUndefined()
    const on = await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: true } })
    expect(on.json()).toMatchObject({ open: true })
    expect(fs.readFileSync(path.join(config, 'config.yaml'), 'utf8')).toMatch(/^openServer: true$/m)
    expect((await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: 'yes' } })).statusCode).toBe(400)
    // 모르는 칸도 400 (계약이 strict)
    expect((await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: true, url: 'https://evil.example' } })).statusCode).toBe(400)
    await app.close()
    // 다시 켜도 남아 있고, 끄면 키를 지운다
    app = buildApp({ configDir: config, appPassword: passedPassword(config), backup: { dir: backup, remote: null }, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().open).toBe(true)
    expect((await app.inject({ method: 'PUT', url: '/api/chat-place/open', payload: { on: false } })).json().open).toBe(false)
    expect(fs.readFileSync(path.join(config, 'config.yaml'), 'utf8')).not.toMatch(/openServer/)
    await app.close()
  })

  it('연결 표시 (1단계 검토): 첫 시도 전은 모름, 닿고 열쇠 없이 열리는 서버만 주소, 끊기면 1분은 다시 잇는 중', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    type Fake = { h: Record<string, (...a: unknown[]) => void>; on(ev: string, fn: (...a: unknown[]) => void): void; close(): void }
    const start = (status: number) => {
      const socks: Fake[] = []
      const socket = () => { const s: Fake = { h: {}, on(ev, fn) { s.h[ev] = fn }, close() {} }; socks.push(s); return s }
      const pages: string[] = []
      const fake: typeof fetch = async (input) => { pages.push(String(input)); return new Response('<html>', { status }) }
      const app = buildApp({ configDir: path.join(dir, `config-${status}`), appPassword: passedPassword(path.join(dir, `config-${status}`)), backup: { dir: backup, remote: null }, chatPlace: { socket, fetch: fake, firstConnect: 0 } })
      const get = async () => (await app.inject({ method: 'GET', url: '/api/chat-place' })).json()
      return { app, socks, pages, get }
    }
    // 서버 화면이 열리는 서버 (맥 서비스)
    let s = start(200)
    await vi.waitFor(() => expect(s.socks).toHaveLength(1))
    expect(await s.get()).toMatchObject({ remote: true, live: false, checked: false })
    s.socks[0]!.h.open!()
    await vi.waitFor(async () => expect((await s.get()).checked).toBe(true))
    expect(await s.get()).toMatchObject({ live: true, url: 'https://studio.example.ts.net' })
    // 서버 화면은 열쇠 없이 첫 화면을 물어 본다
    expect(s.pages).toContain('https://studio.example.ts.net/')
    // 이어졌다가 끊김: 1분 동안은 다시 잇는 중 (화면은 「오프라인 사본」을 아직 보이지 않는다)
    s.socks[0]!.h.close!()
    const down = await s.get()
    expect(down).toMatchObject({ live: false, checked: true, reconnecting: true })
    await s.app.close()
    // 설치판 서버(열쇠 문): 닿아도 서버 화면은 401이라 주소를 주지 않는다 → 상단바에 버튼 없음
    s = start(401)
    await vi.waitFor(() => expect(s.socks).toHaveLength(1))
    s.socks[0]!.h.open!()
    await vi.waitFor(async () => expect((await s.get()).checked).toBe(true))
    const keyed = await s.get()
    expect(keyed.live).toBe(true)
    expect(keyed.url).toBeUndefined()
    await s.app.close()
    // 처음부터 닿지 않음: 바로 「알았음」이고 다시 잇는 중이 아니다
    s = start(200)
    await vi.waitFor(() => expect(s.socks).toHaveLength(1))
    s.socks[0]!.h.error!(new Error('연결 거부'))
    s.socks[0]!.h.close!()
    const off = await s.get()
    expect(off).toMatchObject({ live: false, checked: true, error: '연결 거부' })
    expect(off.reconnecting).toBeUndefined()
    await s.app.close()
  })

  it('연결 표시 (재검토): 끊긴 뒤 빨리 다시 잇는 것은 정한 동안만, 잇기를 시작하지 못해도 「알았음」', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    type Fake = { h: Record<string, (...a: unknown[]) => void>; on(ev: string, fn: (...a: unknown[]) => void): void; close(): void }
    const socks: Fake[] = []
    // 첫 소켓 뒤의 것(다시 잇기)은 곧바로 실패해 닫힌다
    const socket = () => {
      const s: Fake = { h: {}, on(ev, fn) { s.h[ev] = fn }, close() {} }
      if (socks.length > 0) setTimeout(() => s.h.close?.(), 1)
      socks.push(s)
      return s
    }
    const fake: typeof fetch = async () => new Response('<html>', { status: 200 })
    let app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { socket, fetch: fake, firstConnect: 0, retryMs: 10, graceMs: 400 } })
    await vi.waitFor(() => expect(socks).toHaveLength(1))
    socks[0]!.h.open!()
    socks[0]!.h.close!()
    // 정한 동안(400ms)은 10ms마다 다시 잇고 (느린 기계에서도 한 번은 다시 이을 만큼 넉넉히, 11/30 3차 검토)
    await vi.waitFor(() => expect(socks.length).toBeGreaterThan(1))
    // 그 뒤로는 멈춘다 (60초 주기에만 맡김)
    await new Promise((r) => setTimeout(r, 600))
    const n = socks.length
    await new Promise((r) => setTimeout(r, 300))
    expect(socks.length).toBe(n)
    const after = (await app.inject({ method: 'GET', url: '/api/chat-place' })).json()
    expect(after).toMatchObject({ live: false, checked: true })
    expect(after.reconnecting).toBeUndefined()
    await app.close()
    // 소켓을 만들다 던짐: 영원히 「모름」이 아니라 닿지 않음으로 안다
    app = buildApp({ configDir: path.join(dir, 'config-throw'), appPassword: passedPassword(path.join(dir, 'config-throw')), backup: { dir: backup, remote: null }, chatPlace: { socket: () => { throw new Error('잘못된 주소') }, fetch: fake, firstConnect: 0 } })
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json()).toMatchObject({ live: false, checked: true, error: '잘못된 주소' }))
    await app.close()
  })

  it('열쇠를 요구하는 서버의 화면은 기기 열쇠로 받은 한 번만 쓰는 번호로 연다 (명세 58)', async () => {
    const url = 'https://studio.example.ts.net'
    const answer = (open: unknown): typeof fetch => async (input, init) => {
      const path = String(input).slice(url.length)
      if (path === '/') return new Response('잠김', { status: 401 })
      return new Headers(init?.headers).get('x-rw-device-key') === 'device' && init?.method === 'POST' ? Response.json({ open }) : new Response('', { status: 401 })
    }
    const good = answer('/__open?t=abc_-1')
    expect(await serverPageOpens(url, good)).toBe(false)
    expect(await serverPageOpens(url, good, 'wrong')).toBe(false)
    expect(await serverPageOpens(url, good, 'device')).toBe(true)
    for (const bad of ['//evil.example', '.evil.example/', '/__open?t=a&to=//x', 1, undefined]) expect(await serverOpenPath(url, 'device', answer(bad))).toBeNull()

    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url })
    const secret = readServerConfig([backup])!.secret
    let code = 200
    const seen: (string | null)[] = []
    const fake: typeof fetch = async (_input, init) => { seen.push(new Headers(init?.headers).get('x-rw-device-key')); return code === 200 ? Response.json({ open: '/__open?t=abc' }) : new Response('', { status: code }) }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    try {
      const go = await app.inject({ method: 'POST', url: '/api/chat-place/go' })
      expect([go.statusCode, go.json()]).toEqual([200, { url: `${url}/__open?t=abc` }])
      expect(seen).toEqual([secret])
      // 열쇠를 쓰지 않는 옛 서버는 첫 화면으로
      code = 404
      expect((await app.inject({ method: 'POST', url: '/api/chat-place/go' })).json()).toEqual({ url: `${url}/` })
    } finally { await app.close() }
  })

  it('풀 수 없는 주소 글자(%)에도 오류를 내지 않고 넘기고, 서버의 JSON이 아닌 목록 답은 「닿지 않음」으로 바꾸지 않는다 (안정성 검토 #23)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const asked: string[] = []
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: async (u) => { asked.push(String(u)); return new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } }) }, socket: noSocket } })
    setLocalChats(app, { has: () => false, list: () => [] })
    try {
      const list = await app.inject({ method: 'GET', url: '/api/agent-chats' })
      expect([list.statusCode, list.body]).toEqual([200, '<html>login</html>'])
      expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).json().error).toBeUndefined()
      const bad = await app.inject({ method: 'GET', url: '/api/agent-mockups/%E0%A4%A/x' })
      expect(bad.statusCode).toBeLessThan(500)
    } finally { await app.close() }
  })

  it('공부: 서버의 대화가 낸 주제 안도 이 컴퓨터의 공부 화면에 보이고, 그만두기는 그 대화가 도는 서버로 간다. 서버에 닿지 않으면 이 컴퓨터의 것만', async () => {
    const dir = mk(), backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const talk = { chat: 's1', rid: '_library', title: '채소', busy: false, asks: false }
    const calls: string[] = []
    let up = true
    const fake: typeof fetch = async (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`)
      if (!up) throw new Error('down')
      return new Response(JSON.stringify({ talks: [talk] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    try {
      const url = '/api/library/study-talks'
      expect((await app.inject({ method: 'GET', url })).json()).toEqual({ talks: [talk], keeps: [] })
      expect((await app.inject({ method: 'DELETE', url: `${url}/s1` })).statusCode).toBe(200)
      expect(calls).toContain(`DELETE ${url}/s1`)
      up = false
      expect((await app.inject({ method: 'GET', url })).json()).toEqual({ talks: [], keeps: [] })
    } finally { await app.close() }
  })

  it('서버에 닿지 않으면 503과 까닭', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: async () => { throw new Error('연결 거부') }, socket: noSocket } })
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
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const got = (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    expect(got).toMatchObject({ feedback: 'instant', minutes: 60, place: { server: 'Mac Studio' } })
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://studio.example.ts.net/api/settings/agents', key: secret })
    const saved = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { feedback: 'manual', review: 'edits' } })).json()
    expect(calls.at(-2)).toMatchObject({ method: 'PUT', body: { feedback: 'manual' } })
    expect(saved).toMatchObject({ feedback: 'manual', review: 'edits', place: { server: 'Mac Studio' } })
    // 제안 검수의 반복주기와 수면시간도 서버의 값: 서버만 저절로 연다 (12/28)
    const plan = { screenEvery: 8, sleepFrom: '23:00', sleepTo: '07:00' }
    const screening = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: plan })).json()
    expect(calls.at(-2)).toMatchObject({ method: 'PUT', body: plan })
    expect(screening).toMatchObject({ ...plan, place: { server: 'Mac Studio' } })
    // 서버에서 온 요청(기기 열쇠)은 이 컴퓨터의 값으로 답한다
    const own = (await app.inject({ method: 'GET', url: '/api/settings/agents', headers: { 'x-rw-device-key': 'k' } })).json()
    expect(own.place).toBeUndefined()
    await app.close()
  })

  it('권한 설정: 서버와 맞추기 전에는 이 맥 값과 서버 값(theirs)을 함께, 맞추면 서버 값을 보이고 고치면 서버에 적는다 (12/1)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    let server: Record<string, unknown> = { instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'manual', merge: 'green', minutes: 30, per: { 'claude-code': { trust: 'ask', role: 'write' } }, review: 'off' }
    const calls: { method: string; body: unknown }[] = []
    const fake: typeof fetch = async (_input, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method: init?.method ?? 'GET', body })
      if (init?.method === 'PUT') server = { ...server, ...body, per: { ...(server.per as object), ...body.per } }
      return new Response(JSON.stringify(server), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const get = async () => (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    // 아직 묻지 않음: 이 맥 값(자동) + 서버 값(묻기)
    let s = await get()
    expect(s.sync).toBeUndefined()
    expect(s.per['claude-code'].trust).toBe('auto')
    expect(s.place.theirs).toMatchObject({ per: { 'claude-code': { trust: 'ask' } }, review: 'off' })
    // 맞추지 않은 맥의 자동 검토는 이 맥에 둔다
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { review: 'edits' } })
    expect(calls.filter((c) => c.method === 'PUT')).toEqual([])
    // 「이 맥 값을 서버에」: 맞춤을 켜며 보낸 per · review가 서버로 간다
    s = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { sync: 'on', review: 'edits', per: { 'claude-code': { trust: 'auto', role: 'write', auto: null } } } })).json()
    expect(calls.at(-2)).toMatchObject({ method: 'PUT', body: { review: 'edits', per: { 'claude-code': { trust: 'auto' } } } })
    expect((calls.at(-2)!.body as object)).not.toHaveProperty('sync')
    expect(s).toMatchObject({ sync: 'on', review: 'edits', per: { 'claude-code': { trust: 'auto' } } })
    // 맞춘 뒤: 서버에서 바뀐 값이 보이고, 고치면 서버에 적힌다
    server = { ...server, per: { 'claude-code': { trust: 'plan', role: 'write' } } }
    expect((await get()).per['claude-code'].trust).toBe('plan')
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { per: { 'claude-code': { trust: 'ask' } } } })
    expect(calls.at(-2)).toMatchObject({ method: 'PUT', body: { per: { 'claude-code': { trust: 'ask' } } } })
    // 따로 두기: 이 맥 값으로 돌아간다 (서버 값은 theirs로만). 맞춘 동안 이 맥 설정도 서버 값으로 맞춰 두었으므로 마지막 서버 값에서 시작한다 (12/1 재검토)
    s = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { sync: 'off' } })).json()
    expect(s.sync).toBe('off')
    expect(s.per['claude-code'].trust).toBe('ask')
    expect(s.place.theirs.per['claude-code'].trust).toBe('ask')
    await app.close()
  })

  it('맞춘 맥은 받은 서버 값(per · review · kinds)을 이 맥 설정에도 적어 둔다: 「이 맥」 새 대화가 서버 값으로 시작하고, 서버에 닿지 않아도 마지막 값이 남는다 (12/1 재검토)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    const server: Record<string, unknown> = { instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'manual', merge: 'green', minutes: 30, per: { 'claude-code': { trust: 'auto', role: 'write', auto: { read: true, run: false, web: false } } }, review: 'off', kinds: { base: { trust: 'auto' }, project: { trust: 'auto' } } }
    let down = false
    const fake: typeof fetch = async () => { if (down) throw new Error('연결 거부'); return new Response(JSON.stringify(server), { status: 200, headers: { 'content-type': 'application/json' } }) }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    // 이 맥 값: 프로젝트 대화는 묻기, 그리고 서버와 맞춤을 켠다
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { sync: 'off', kinds: { project: { trust: 'ask' } } } })
    const mine = async () => (await app.inject({ method: 'GET', url: '/api/settings/agents', headers: { 'x-rw-device-key': 'k' } })).json()
    expect((await mine()).kinds.project).toEqual({ trust: 'ask' })
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { sync: 'on' } })
    expect((await mine()).kinds.project).toEqual({ trust: 'auto' })
    // 서버에서 바뀐 값: GET 하면 이 맥 설정도 따라 바뀐다 (서버가 비운 자동 허용 · 모델도 이 맥에서 지운다)
    server.kinds = { base: { trust: 'edit' }, project: { trust: 'ask' }, app: { model: 'sonnet' } }
    server.per = { 'claude-code': { trust: 'edit', role: 'write' } }
    await app.inject({ method: 'GET', url: '/api/settings/agents' })
    const now = await mine()
    expect(now.kinds).toMatchObject({ base: { trust: 'edit' }, project: { trust: 'ask' }, app: { model: 'sonnet' }, central: {} })
    expect(now.per['claude-code']).toEqual({ trust: 'edit', role: 'write' })
    // 앱이 정하는 값도 (12/2): 서버 값을 이 맥에 적고, 서버가 지우면 이 맥에서도 지운다. 앱이 정한 동시 실행 수는 서버의 것
    server.limits = { chats: 2, compactCentralPct: 10, compactOtherPct: 50 }
    server.chatCap = 6
    const got = (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    expect(got).toMatchObject({ limits: { chats: 2, compactCentralPct: 10, compactOtherPct: 50 }, chatCap: 6 })
    expect((await mine()).limits).toEqual({ chats: 2, compactCentralPct: 10, compactOtherPct: 50 })
    // 옛 버전 서버의 토큰 창 한 값은 두 줄의 %로 옮겨 적는다 (30만 → 30%)
    server.limits = { chats: 2, compact: 300_000 }
    await app.inject({ method: 'GET', url: '/api/settings/agents' })
    expect((await mine()).limits).toEqual({ chats: 2, compactCentralPct: 30, compactOtherPct: 30 })
    delete server.limits
    await app.inject({ method: 'GET', url: '/api/settings/agents' })
    expect((await mine()).limits).toBeUndefined()
    // 「이 맥」 새 대화는 이 맥 설정(registry)으로 startOf를 돈다: 서버 값으로 시작
    expect(startOf({ rid: 'p', text: 'x' }, 'project', normalizeAgentSettings(now))).toMatchObject({ write: 'notes', mode: 'ask' })
    // 서버에 닿지 않으면 마지막으로 맞춘 값이 남는다
    down = true
    expect((await app.inject({ method: 'GET', url: '/api/settings/agents' })).json().kinds.project).toEqual({ trust: 'ask' })
    expect((await mine()).kinds.base).toEqual({ trust: 'edit' })
    await app.close()
  })

  it('대화 종류별 설정 (12/1): 맞춘 맥은 kinds도 서버에 적고, 옛 서버(칸 없음)의 값은 그 서버의 에이전트 값에서 옮겨 보이고, 계약이 다르면 409', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac Studio', url: 'https://studio.example.ts.net' })
    let server: Record<string, unknown> = { instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'manual', merge: 'green', minutes: 30, per: { 'claude-code': { trust: 'ask', role: 'write' } }, review: 'off' }
    const puts: unknown[] = []
    let refuse: string | null = null
    const fake: typeof fetch = async (_input, init) => {
      if (init?.method === 'PUT') {
        if (refuse) return new Response(JSON.stringify({ error: refuse }), { status: 409, headers: { 'content-type': 'application/json' } })
        const body = JSON.parse(String(init.body))
        puts.push(body)
        server = { ...server, ...body }
      }
      return new Response(JSON.stringify(server), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const get = async () => (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    // 옛 서버: kinds가 없으면 서버의 Claude 시작 권한(묻기)에서 옮긴 값. 이 맥의 값(자동)을 서버 값처럼 보이지 않는다
    let s = await get()
    expect(s.kinds.base.trust).toBe('auto')
    expect(s.place.theirs.kinds.base).toEqual({ trust: 'ask' })
    expect(s.isolation).toMatchObject({ kinds: { app: 'off', central: 'on', project: 'on', sub: 'follow' } })
    // 맞추지 않았으면 이 맥에 둔다
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { project: { trust: 'ask' } } } })
    expect(puts).toEqual([])
    expect((await get()).kinds.project).toEqual({ trust: 'ask' })
    // 맞춘 뒤: 서버에 적힌다
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { sync: 'on' } })
    s = (await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { app: { model: 'sonnet' } } } })).json()
    expect(puts.at(-1)).toEqual({ kinds: { app: { model: 'sonnet' } } })
    expect(s.kinds.app).toEqual({ model: 'sonnet' })
    // 서버와 계약 번호가 다르면 서버 문지기의 409를 그대로 (저장된 것처럼 보이지 않게)
    refuse = '요청을 보낸 컴퓨터의 앱이 서버보다 옛 버전이라 읽기만 합니다'
    const r = await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { app: { model: 'haiku' } } } })
    expect(r.statusCode).toBe(409)
    expect(r.json().error).toBe(refuse)
    await app.close()
  })

  it('계정: 서버를 쓰는 맥은 서버의 계정 목록 · 기본 계정을 읽고 쓰고, ?here=1은 이 맥의 목록 (12/1)', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', label: 'Mac mini', url: 'https://studio.example.ts.net' })
    const list = { kind: 'claude', accounts: [{ id: 'default', name: '이 컴퓨터', login: true, plan: 'Max' }, { id: 'a1b2c3', name: 'Pro', login: true, limits: { five: { used: 42 }, at: '2026-12-01T00:00:00.000Z' } }], base: 'default', roles: { central: 'a1b2c3' }, cli: true }
    const calls: { method: string; url: string; body: unknown }[] = []
    let up = true
    const fake: typeof fetch = async (input, init) => {
      if (!up) throw new Error('연결 거부')
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method: init?.method ?? 'GET', url: String(input), body })
      return new Response(JSON.stringify(list), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: fake, socket: noSocket } })
    const got = (await app.inject({ method: 'GET', url: '/api/claude-accounts' })).json()
    expect(got).toMatchObject({ place: { server: 'Mac mini' }, roles: { central: 'a1b2c3' } })
    expect(got.accounts.map((a: { name: string }) => a.name)).toEqual(['이 컴퓨터', 'Pro'])
    expect(calls.at(-1)).toMatchObject({ method: 'GET', url: 'https://studio.example.ts.net/api/claude-accounts' })
    // 이 맥의 목록은 서버에 묻지 않는다
    const n = calls.length
    const here = (await app.inject({ method: 'GET', url: '/api/claude-accounts?here=1' })).json()
    expect(here.place).toBeUndefined()
    expect(calls.length).toBe(n)
    // 기본 계정은 서버에
    await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/claude-accounts/roles', payload: { role: 'base', id: 'a1b2c3' } })
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ url: 'https://studio.example.ts.net/api/claude-accounts/roles', body: { role: 'base', id: 'a1b2c3' } })
    // 서버에 닿지 않으면 이 맥 목록과 그 까닭
    up = false
    const away = (await app.inject({ method: 'GET', url: '/api/claude-accounts' })).json()
    expect(away.place.error).toContain('연결 거부')
    expect((await app.inject({ headers: { 'x-rw-screen': '1' }, method: 'POST', url: '/api/claude-accounts/roles', payload: { role: 'base', id: 'a1b2c3' } })).statusCode).toBe(503)
    await app.close()
  })

  it('피드백 자동 처리 설정: 서버에 닿지 않으면 그렇다고 보이고, 바꾸면 503', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { fetch: async () => { throw new Error('연결 거부') }, socket: noSocket } })
    const got = (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json()
    expect(got.place.server).toBe('studio')
    expect(got.place.error).toContain('연결 거부')
    const r = await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { feedback: 'instant' } })
    expect(r.statusCode).toBe(503)
    expect((await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: 'a' } })).statusCode).toBe(503)
    await app.close()
  })

  it('서버 쪽: 설치판의 창 열쇠 대신 기기 열쇠로 받는다', async () => {
    const dir = mk()
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: machineName(), url: 'https://me.example.ts.net' })
    const secret = readServerConfig([backup])!.secret
    const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, key: 'window-key', port: 4999, chatPlace: { socket: noSocket } })
    expect((await app.inject({ method: 'GET', url: '/api/chat-place' })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: '/api/chat-place', headers: { 'x-rw-device-key': 'wrong-key' } })).statusCode).toBe(401)
    const ok = await app.inject({ method: 'GET', url: '/api/chat-place', headers: { 'x-rw-device-key': secret } })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ remote: false, server: { this: true } })
    await app.close()
  })
})
