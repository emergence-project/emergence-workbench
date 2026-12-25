// 명세 138 PR 2 (C3 · C4): env_request는 카드만 열고, 답은 화면의 사용자만 한다. 실행기는 가짜이고 벽을 세웠다고 알리기만 한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { EnvCard } from '@rw/core/contract/envAsk'
import type { AgentRunner, RunInput } from './agentChats.js'
import { buildApp } from './app.js'

describe.skipIf(process.platform === 'win32')('폴더 · 사이트를 청하는 카드', () => {
  let tmp = '', cfg = '', lib = '', seen: RunInput[] = [], ended = 0, walled = true, app: ReturnType<typeof buildApp>
  const runner: AgentRunner = async function* (input) {
    seen.push(input)
    const f = input.folders
    if (walled && f) input.onSandbox?.(true, true, { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [...f.read, ...f.write], write: f.write })
    yield { type: 'session', id: `s${seen.length}` }
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
    for await (const _ of input.inbox!) { yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } }
    ended++
  }
  beforeEach(() => {
    vi.spyOn(process, 'getuid').mockReturnValue(7) // 격리 안에서 돌리면 임시 폴더가 진짜 번호의 대화 임시 폴더 안이다
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-envq-'))); cfg = path.join(tmp, 'cfg'); lib = path.join(tmp, 'lib'); seen = []; ended = 0; walled = true
    for (const d of [cfg, lib, path.join(lib, 'in'), path.join(tmp, 'app')]) fs.mkdirSync(d)
    app = buildApp({ configDir: cfg, agentRunner: runner, appRepo: { root: path.join(tmp, 'app'), running: 'x' } } as Parameters<typeof buildApp>[0])
  })
  afterEach(async () => { await app.close(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })
  const post = async (url: string, payload: object, agent = false) => { const r = await app.inject({ method: 'POST', url, payload, headers: agent ? { 'x-rw-agent': 'claude-code' } : {} }); return { code: r.statusCode, body: r.json() } }
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const cards = async (id: string) => (await chatOf(id)).items.filter((x: ChatItem): x is EnvCard => x.kind === 'env')
  const idle = (id: string, runs = 1) => vi.waitFor(async () => { expect(seen.length).toBeGreaterThanOrEqual(runs); expect((await chatOf(id)).state).toBe('idle') })
  const project = async (title: string) => (await post('/api/researches/new', { title, parent: tmp, question: 'q' })).body.id as string
  const chat = async (rid: string) => { const n = seen.length, r = await post('/api/agent-chats', { rid, text: '안녕' }); expect(r.code, JSON.stringify(r.body)).toBe(200); await idle(r.body.chat.id, n + 1); return r.body.chat.id as string }
  const ask = async (id: string, want: string, place: string) => { const r = await post(`/api/agent-chats/${id}/env-ask`, { want, place, why: '자료를 읽어야 합니다' }, true); expect(r.code, JSON.stringify(r.body)).toBe(200); return r.body as { card?: string; say: string } }
  const answer = (id: string, card: string, a: string, agent = false) => post(`/api/agent-chats/${id}/env-card`, { card, answer: a }, agent)
  const envs = async () => (await app.inject({ method: 'GET', url: '/api/settings/env-folders' })).json().envs as { env: string; folders: { path: string; access: string }[]; net: { sites: string[] } }[]
  const net = (payload: object, agent = false) => post('/api/settings/env-net', payload, agent)

  it('카드만 열고 아무것도 바꾸지 않는다. 같은 것을 다시 청하면 그 카드를 돌려주고, 에이전트 도구의 답은 403이다', async () => {
    const id = await chat(await project('a')), r = await ask(id, 'read', lib)
    expect(r.card).toBeTruthy(); expect((await ask(id, 'read', `${lib}/`)).card).toBe(r.card)
    expect(await cards(id)).toMatchObject([{ want: 'read', place: lib, why: '자료를 읽어야 합니다' }])
    expect((await answer(id, r.card!, 'chat', true)).code).toBe(403)
    expect((await cards(id))[0]!.answer).toBeUndefined(); expect((await envs()).every((e) => !e.folders.length)).toBe(true); expect(seen).toHaveLength(1)
    const row = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { id: string }) => c.id === id)
    expect(row.waiting).toMatchObject({ kind: 'question', text: expect.stringContaining(lib) })
  })
  it('「이 대화만」: 다시 연 이 대화에만 폴더가 열리고, 다른 대화에는 없다. 「늘 허락한 것」에서 빼면 닫는다', async () => {
    const rid = await project('a'), id = await chat(rid), other = await chat(rid)
    expect((await answer(id, (await ask(id, 'read', lib)).card!, 'chat')).code).toBe(200)
    await idle(id, 3)
    expect([ended, seen[2]!.folders!.read.includes(lib), seen[2]!.prompt.includes('allowed reading the folder')]).toEqual([1, true, true])
    expect((await envs()).every((e) => !e.folders.length)).toBe(true)
    expect((await ask(id, 'read', path.join(lib, 'in'))).say).toContain('already open')
    // 다른 대화는 다시 열지도 않고 폴더도 없다
    expect((await post(`/api/agent-chats/${other}/messages`, { text: '둘째' })).code).toBe(200); await idle(other); expect(seen).toHaveLength(3)
    expect(seen[1]!.folders!.read).not.toContain(lib)
    // 수정은 따로 청한다. 허락하면 읽기와 수정 하나만 남는다
    expect((await answer(id, (await ask(id, 'write', lib)).card!, 'chat')).code).toBe(200); await idle(id, 4)
    expect([seen[3]!.folders!.write, seen[3]!.folders!.read.includes(lib)]).toEqual([[lib], false])
    const labels = (await chatOf(id)).always; expect(labels).toHaveLength(2)
    for (const label of labels) await post(`/api/agent-chats/${id}/forget`, { label })
    await vi.waitFor(() => expect(ended).toBeGreaterThanOrEqual(3))
    expect((await post(`/api/agent-chats/${id}/messages`, { text: '셋째' })).code).toBe(200); await idle(id, 5)
    expect([...seen[4]!.folders!.read, ...seen[4]!.folders!.write]).not.toContain(lib)
  })
  it('「이 환경에 늘」: 그 환경의 설정에만 더한다', async () => {
    const id = await chat(await project('a'))
    expect((await answer(id, (await ask(id, 'read', lib)).card!, 'always')).code).toBe(200); await idle(id, 2)
    expect((await envs()).map((e) => [e.env, e.folders.map((f) => [f.path, f.access])])).toEqual([['central', []], ['project', [[lib, 'read']]], ['app', []]])
    expect(seen[1]!.folders!.read).toContain(lib); expect((await chatOf(id)).always).toEqual([])
  })
  it('거절한 폴더와 그 안 · 그것을 품은 폴더는 이 대화에서 다시 청하지 못하고, 다른 대화는 청할 수 있다', async () => {
    const rid = await project('a'), id = await chat(rid), up = path.join(lib, 'in')
    expect((await answer(id, (await ask(id, 'read', up)).card!, 'denied')).code).toBe(200); await idle(id)
    for (const [want, p] of [['read', up], ['write', up], ['read', lib], ['read', path.join(up, 'x')]] as const) { const r = await ask(id, want, p); expect(r.card, p).toBeUndefined(); expect(r.say, p).toContain('already refused') }
    expect(await cards(id)).toHaveLength(1)
    expect((await ask(await chat(rid), 'read', up)).card).toBeTruthy()
  })
  it('더할 수 없는 폴더는 카드 없이 까닭을 돌려주고, 청한 뒤 다른 곳을 가리키게 바뀐 폴더는 허락해도 열지 않는다 (C3)', async () => {
    const id = await chat(await project('a')), link = path.join(tmp, 'link'); fs.symlinkSync(cfg, link)
    for (const p of [cfg, link, tmp, os.homedir(), path.join(os.homedir(), '.ssh'), '/', 'a', path.join(tmp, 'none')]) for (const want of ['read', 'write']) expect((await ask(id, want, p)).card, p).toBeUndefined()
    expect((await ask(id, 'write', path.join(tmp, 'app'))).card).toBeUndefined()
    expect(await cards(id)).toEqual([])
    const r = await ask(id, 'read', lib)
    fs.renameSync(lib, `${lib}2`); fs.symlinkSync(cfg, lib)
    for (const a of ['chat', 'always']) expect((await answer(id, r.card!, a)).code).toBeGreaterThanOrEqual(400)
    expect((await cards(id))[0]!.answer).toBeUndefined(); expect((await envs()).every((e) => !e.folders.length)).toBe(true); expect((await chatOf(id)).always).toEqual([])
  })
  it('벽이 없는 대화는 청할 것이 없다고 답한다 (C8)', async () => {
    walled = false
    const r = await ask(await chat(await project('a')), 'read', lib); expect(r.card).toBeUndefined(); expect(r.say).toContain('no folder list')
  })
  it('사이트: 「모든 사이트」에서는 카드를 열지 않고, 「적은 사이트만」에서 청해 대화나 환경에 허락한다', async () => {
    const id = await chat(await project('a'))
    expect((await ask(id, 'site', 'example.org')).say).toContain('No need to ask')
    expect((await net({ env: 'project', all: false, packages: true, sites: [] }, true)).code).toBe(403)
    expect((await net({ env: 'project', all: false, packages: true, sites: ['localhost'] })).code).toBe(400)
    expect((await net({ env: 'project', all: false, packages: true, sites: ['https://a.org/x', 'a.org'] })).body.envs[1].net).toEqual({ all: false, packages: true, sites: ['a.org'] })
    await vi.waitFor(() => expect(ended).toBe(1)) // 좁히면 그 환경의 쉬는 대화를 닫는다
    for (const p of ['a.org', 'pypi.org', 'localhost', '127.0.0.1', '192.168.0.2']) expect((await ask(id, 'site', p)).card, p).toBeUndefined()
    expect((await answer(id, (await ask(id, 'site', 'https://b.org/data')).card!, 'chat')).code).toBe(200); await idle(id, 2)
    const go = async (host: string) => (await seen.at(-1)!.canUseTool('WebFetch', { url: `https://${host}/` })).allow
    expect([await go('a.org'), await go('c.org')]).toEqual([true, false])
    expect((await envs())[1]!.net.sites).toEqual(['a.org'])
    expect((await answer(id, (await ask(id, 'site', 'c.org')).card!, 'always')).code).toBe(200); await idle(id, 3)
    expect((await envs())[1]!.net.sites).toEqual(['a.org', 'c.org'])
    expect((await answer(id, (await ask(id, 'site', 'd.org')).card!, 'denied')).code).toBe(200); await idle(id)
    expect((await ask(id, 'site', 'd.org')).say).toContain('already refused')
  })
})
