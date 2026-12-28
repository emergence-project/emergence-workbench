// 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26): 도구는 카드만 열고, 계정은 사용자가 화면에서 승인할 때만 바뀐다. 진짜 계정은 쓰지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNT_WHY_MAX, type AccountCard } from '@rw/core/contract/accountCard'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import { EnvAskChats } from './agentEnvAsk.js'
import { saveClaudeLimits, setLimitsFile } from './agentLimits.js'
import type { AgentRunner, RunInput } from './agentRun.js'
import { noteClaudeSpend, setSpendFile } from './agentSpend.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { passedPassword } from './testPassword.js'

const USER = { 'x-rw-screen': '1' }, TOOL = { 'x-rw-agent': 'claude-code' }
/** 화면이 아닌 요청: 표시 없는 루프백 요청, 앱 도구의 요청, 화면의 머리까지 붙인 앱 도구의 요청 */
const AGENTS: Record<string, string>[] = [{}, TOOL, { ...USER, ...TOOL }]
const SUB = { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }
const PAID = { oauthAccount: { emailAddress: 'b@example.com', billingType: 'prepaid' } }
const LIMIT = "You've hit your 5-hour limit · resets in 2h"

describe('돈이 드는 계정으로 바꾸자는 카드', () => {
  let dir: string, app: FastifyInstance, seen: RunInput[], fail: string | undefined, free: (() => void) | undefined, console_: string, extra: string, rid: string
  const runner: AgentRunner = async function* (input) {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    if (fail) { yield { type: 'result', ok: false, error: fail }; return }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { free = r; input.signal.addEventListener('abort', () => r()) })
    if (input.prompt.includes('[tasks]')) yield { type: 'tasks', count: 1 }
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
    if (input.prompt.includes('[tasks]') && input.inbox) for await (const _ of input.inbox) yield { type: 'result', ok: true }
  }
  const config = () => path.join(dir, 'config'), dirOf = (id: string) => path.join(config(), 'claude-accounts', id)
  const open = () => { app = buildApp({ configDir: config(), appPassword: passedPassword(config()), agentRunner: runner }) }
  const call = async (url: string, headers: Record<string, string>, payload: object) => { const r = await app.inject({ method: 'POST', url, headers, payload }); return { code: r.statusCode, body: r.json() } }
  const add = async (name: string, cfg: object, more: object = {}) => {
    const id: string = (await call('/api/claude-accounts', USER, { name, ...more })).body.accounts.at(-1).id
    fs.writeFileSync(path.join(dirOf(id), '.claude.json'), JSON.stringify(cfg))
    return id
  }
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acard-')); seen = []; fail = undefined; free = undefined
    const home = path.join(dir, 'home'); fs.mkdirSync(home); fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(SUB))
    vi.stubEnv('HOME', home); vi.stubEnv('USERPROFILE', home)
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']) vi.stubEnv(k, undefined)
    setLimitsFile(path.join(dir, 'limits.json')); setSpendFile(path.join(dir, 'spend.json'))
    open()
    console_ = await add('콘솔', PAID, { type: 'console' })
    extra = await add('추가', { oauthAccount: { ...SUB.oauthAccount, hasExtraUsageEnabled: true } })
    rid = (await call('/api/researches/new', USER, { title: 'a', parent: dir, question: 'q' })).body.id
  })
  afterEach(async () => { free?.(); await app.close(); setLimitsFile(undefined); setSpendFile(undefined); vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })

  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const cards = async (id: string) => (await chatOf(id)).items.filter((x: ChatItem): x is AccountCard => x.kind === 'account')
  const state = (id: string, s: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe(s))
  const chat = async (text = '검산해 줘', until = 'idle') => { const r = await call('/api/agent-chats', USER, { rid, text }); expect(r.code, JSON.stringify(r.body)).toBe(200); await state(r.body.chat.id, until); return r.body.chat.id as string }
  const central = async () => { const r = await call('/api/agent-central/messages', USER, { text: '안녕' }); expect(r.code).toBe(200); await state(r.body.chat.id, 'idle'); return r.body.chat.id as string }
  const ask = async (id: string, account = console_, why = '한도에 걸려 검산이 멈췄습니다.') => { const r = await call(`/api/agent-chats/${id}/account-ask`, TOOL, { account, why }); expect(r.code, JSON.stringify(r.body)).toBe(200); return r.body as { card?: string; say: string } }
  const answer = (id: string, card: string | undefined, a: string, note?: string, headers: Record<string, string> = USER) => call(`/api/agent-chats/${id}/account-card`, headers, { card, answer: a, ...(note && { note }) })
  const ran = () => seen.at(-1)!

  it('화면에서 연 대화만 「직접 엶」으로 적는다. 다시 켜도 남는다 (12/28)', async () => {
    const id = await chat(), other = (await call('/api/agent-chats', {}, { rid, text: '스크립트' })).body.chat.id as string
    await state(other, 'idle')
    await app.close(); open()
    expect([(await chatOf(id)).openedBy, (await chatOf(other)).openedBy]).toEqual([{ kind: 'user' }, undefined])
  })

  it('도구는 카드만 열고 바로 돌아온다. 계정은 그대로고, 앱을 다시 켜도 카드가 남으며, 새 제안이 옛 카드를 대신한다 (1 · 2)', async () => {
    const id = await chat(), first = await ask(id)
    expect(first.say).toContain('Nothing changed yet')
    const { account } = await chatOf(id); expect(account).toBeUndefined(); expect(seen).toHaveLength(1)
    const row = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { id: string }) => c.id === id)
    expect(row.waiting).toMatchObject({ kind: 'question', text: expect.stringContaining('콘솔') })
    await app.close(); open()
    expect(await cards(id)).toMatchObject([{ id: first.card, from: { id: 'default' }, to: { id: console_ } }]); expect((await cards(id))[0]!.answer).toBeUndefined()
    const second = await ask(id, '추가')
    expect(second.say).toContain('in place of the earlier card')
    expect((await cards(id)).map((x) => [x.id, x.to.id, x.answer])).toEqual([[first.card, console_, 'withdrawn'], [second.card, extra, undefined]])
    expect((await answer(id, first.card, 'switch')).code).toBe(409); expect((await chatOf(id)).account).toBeUndefined()
  })

  it('다른 대화의 계정은 중앙만 제안하고, 카드는 그 대화에 뜬다 (1)', async () => {
    const a = await chat(), b = await chat(), hub = await central()
    const no = await call(`/api/agent-chats/${a}/account-ask`, TOOL, { account: console_, why: '이유', chat: b })
    expect(no.code).toBe(403); expect(await cards(a)).toEqual([]); expect(await cards(b)).toEqual([])
    expect((await call('/api/agent-central/account-ask', TOOL, { account: console_, why: '이유', chat: b })).body.card).toBeTruthy()
    expect([(await cards(a)).length, (await cards(b)).length, (await cards(hub)).length]).toEqual([0, 1, 0])
    // 대화를 적지 않으면 중앙 자신
    expect((await call('/api/agent-central/account-ask', TOOL, { account: console_, why: '이유' })).body.card).toBeTruthy(); expect(await cards(hub)).toHaveLength(1)
  })

  it('도구 account_propose는 중앙과 앱 안 대화에 있고, 하위 대화가 다른 대화를 적으면 서버의 거절을 돌려준다 (1)', async () => {
    const id = await chat(), other = await chat()
    const inject = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input)), r = await app.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search, headers: { ...TOOL, 'content-type': 'application/json' }, ...(typeof init?.body === 'string' && { payload: init.body }) })
      return new Response(r.body, { status: r.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const client = async (o: { chat?: string; central?: boolean; appChat?: string }) => { const [x, y] = InMemoryTransport.createLinkedPair(); await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: inject, ...o }).connect(x); const c = new Client({ name: 'test', version: '0' }); await c.connect(y); return c }
    const has = async (o: Parameters<typeof client>[0]) => (await (await client(o)).listTools()).tools.some((x) => x.name === 'account_propose')
    expect([await has({}), await has({ chat: id }), await has({ chat: id, appChat: id }), await has({ central: true })]).toEqual([false, true, true, true])
    const say = async (args: object) => JSON.stringify((await (await client({ chat: id, appChat: id })).callTool({ name: 'account_propose', arguments: { account: '콘솔', why: '이유', ...args } })).content)
    expect(await say({ chat: other })).toContain('중앙 대화만'); expect([await cards(id), await cards(other)]).toEqual([[], []])
    expect(await say({})).toContain('Proposed'); expect(await cards(id)).toHaveLength(1)
  })

  it('승인하면 이 대화의 계정만 바뀌고, 이어서 하라는 말이 새 계정으로 간다 (3)', async () => {
    const id = await chat(), other = await chat(), { card } = await ask(id)
    expect((await answer(id, card, 'switch')).code).toBe(200)
    await vi.waitFor(() => expect(seen).toHaveLength(3)); await state(id, 'idle')
    expect(await chatOf(id)).toMatchObject({ account: console_, accountBy: 'pick' }); expect((await chatOf(other)).account).toBeUndefined()
    expect(ran().env).toMatchObject({ CLAUDE_CONFIG_DIR: dirOf(console_) }); expect(ran().prompt).toContain('The user approved the account card')
    expect(await cards(id)).toMatchObject([{ answer: 'switched' }]); expect((await answer(id, card, 'refuse')).code).toBe(409)
    expect((await app.inject({ url: '/api/claude-accounts' })).json()).toMatchObject({ base: 'default' })
  })

  it('한도에 걸려 멈춘 대화도 승인하면 멈춘 일을 이어 간다 (3)', async () => {
    fail = LIMIT; const id = await chat('넷째 보조정리를 검산해 줘', 'error'); fail = undefined
    const { body } = await call('/api/agent-central/account-ask', TOOL, { account: console_, why: '이유', chat: id })
    expect((await answer(id, body.card, 'switch')).code).toBe(200)
    await vi.waitFor(() => expect(seen).toHaveLength(2)); await state(id, 'idle')
    expect(ran().env).toMatchObject({ CLAUDE_CONFIG_DIR: dirOf(console_) })
    expect(ran().prompt).toContain('approved the account card'); expect(ran().prompt).toContain('넷째 보조정리를 검산해 줘')
  })

  it('거절과 이유는 대화에 전한다. 한도에 걸린 대화는 깨우지 않고 다음 말에 한 번 붙인다 (3)', async () => {
    const id = await chat(), { card } = await ask(id)
    expect((await answer(id, card, 'refuse', '한도가 풀릴 때까지 기다리세요')).code).toBe(200)
    await vi.waitFor(() => expect(seen).toHaveLength(2)); await state(id, 'idle')
    expect(ran().prompt).toContain('refused'); expect(ran().prompt).toContain('한도가 풀릴 때까지 기다리세요'); expect((await chatOf(id)).account).toBeUndefined()

    fail = LIMIT; const stuck = await chat('계산', 'error'); fail = undefined
    const b = (await call('/api/agent-central/account-ask', TOOL, { account: console_, why: '이유', chat: stuck })).body
    expect((await answer(stuck, b.card, 'refuse', '내일 하세요')).code).toBe(200)
    expect((await chatOf(stuck)).state).toBe('error'); expect(seen).toHaveLength(3)
    for (const [n, there] of [[4, true], [5, false]] as const) {
      expect((await call(`/api/agent-chats/${stuck}/messages`, USER, { text: '이어서' })).code).toBe(200)
      await vi.waitFor(() => expect(seen).toHaveLength(n)); await state(stuck, 'idle')
      expect(ran().prompt.includes('내일 하세요')).toBe(there)
    }
  })

  it('화면이 아닌 요청 · 중앙의 대신 답하기 · 허락 카드의 답으로는 승인도 거절도 못 한다 (4)', async () => {
    const id = await chat(), { card } = await ask(id); await central()
    for (const h of AGENTS) for (const a of ['switch', 'refuse']) expect((await answer(id, card, a, undefined, h)).code).toBe(403)
    for (const a of ['allow', 'always', 'deny']) expect((await call(`/api/agent-chats/${id}/answer`, USER, { ask: card, answer: a })).code).toBe(409)
    for (const h of [TOOL, USER]) for (const a of ['allow', 'deny']) expect((await call('/api/agent-central/answer', h, { id, ask: card, answer: a })).code).toBeGreaterThanOrEqual(400)
    expect((await cards(id))[0]!.answer).toBeUndefined(); expect((await chatOf(id)).account).toBeUndefined(); expect(seen).toHaveLength(2)
  })

  it('권한이 「자동」이고 모두 묻지 않게 해 둔 대화에서도 카드는 기다린다 (4)', async () => {
    const id = await chat()
    expect((await call(`/api/agent-chats/${id}/settings`, USER, { write: 'notes', mode: 'auto', auto: { read: true, run: true, web: true } })).code).toBe(200)
    await ask(id)
    expect((await call(`/api/agent-chats/${id}/messages`, USER, { text: '이어서' })).code).toBe(200)
    await vi.waitFor(() => expect(seen).toHaveLength(2)); await state(id, 'idle')
    expect((await cards(id))[0]!.answer).toBeUndefined(); expect((await chatOf(id)).account).toBeUndefined()
  })

  it('계정을 바꾼 뒤 말을 보내지 못하면 앞의 계정과 답하지 않은 카드로 되돌린다 (3)', async () => {
    const id = await chat(), { card } = await ask(id)
    const send = vi.spyOn(EnvAskChats.prototype, 'send').mockImplementation(() => { throw new Error('보내지 못함') })
    try { expect((await answer(id, card, 'switch')).code).toBeGreaterThanOrEqual(400); expect(send).toHaveBeenCalledOnce() } finally { send.mockRestore() }
    expect((await chatOf(id)).account).toBeUndefined(); expect((await cards(id))[0]!.answer).toBeUndefined()
    expect((await answer(id, card, 'switch')).code).toBe(200); expect((await chatOf(id)).account).toBe(console_)
  })

  it('계정 이름 · 이번 달 추정 · 돈이 드는 이유는 서버가 정하고, 에이전트의 글은 한 줄로 잘라 why에만 둔다 (5)', async () => {
    noteClaudeSpend(dirOf(console_), 'one', 12.4)
    const id = await chat()
    const forged = await call(`/api/agent-chats/${id}/account-ask`, TOOL, { account: console_, why: '이유', to: { name: '공짜' }, usd: 0 }); expect(forged.code).toBe(400)
    await ask(id, console_, `첫 줄\n\n둘째\u202e 줄 ${'가'.repeat(1000)}`)
    const it = (await cards(id))[0]!
    expect(it).toMatchObject({ from: { id: 'default', name: '이 컴퓨터' }, to: { id: console_, name: '콘솔', usd: 12.4, cost: expect.stringContaining('콘솔 계정') } })
    expect(it.why.startsWith('첫 줄 둘째 줄 가')).toBe(true); expect([...it.why].length).toBe(ACCOUNT_WHY_MAX + 1)
    // 열린 카드의 금액은 볼 때의 값이다
    noteClaudeSpend(dirOf(console_), 'one', 20); expect((await cards(id))[0]!.to.usd).toBe(20)
    // 이번 달 추정이 없는 계정은 이유만
    await ask(id, extra); const second = (await cards(id))[1]!
    expect(second.to.usd).toBeUndefined(); expect(second.to.cost).toContain('추가 사용량이 켜져')
  })

  it('카드가 뜬 뒤 없어진 계정 · 로그아웃된 계정 · 달라진 지금 계정이면 바꾸지 않고 까닭을 알린다 (6)', async () => {
    const id = await chat(), { card } = await ask(id)
    const refused = async (why: string) => { const r = await answer(id, card, 'switch'); expect([r.code, r.body.error]).toEqual([409, expect.stringContaining(why)]); expect((await cards(id))[0]!.answer).toBeUndefined() }
    const file = path.join(dirOf(console_), '.claude.json'), saved = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(file, '{}'); await refused('로그아웃'); fs.writeFileSync(file, saved)
    expect((await call(`/api/agent-chats/${id}/settings`, USER, { account: extra })).code).toBe(200); await refused('바뀌어'); expect((await chatOf(id)).account).toBe(extra)
    expect((await call(`/api/agent-chats/${id}/settings`, USER, { account: 'default' })).code).toBe(200)
    await call(`/api/agent-chats/${id}/messages`, USER, { text: '[hold]' }); await vi.waitFor(() => expect(free).toBeDefined()); free!(); await state(id, 'idle')
    expect((await app.inject({ method: 'DELETE', url: `/api/claude-accounts/${console_}`, headers: USER })).statusCode).toBe(200); await refused('없어져')
    expect((await chatOf(id)).account).toBeUndefined()
    // 그래도 거절은 된다
    expect((await answer(id, card, 'refuse')).code).toBe(200)
  })

  it('돈이 들지 않는 계정 · 없는 계정 · 로그아웃된 계정 · 지금 계정은 카드 없이 까닭을 돌려준다. 바로 고르기의 거절은 그대로고 도구를 알린다 (7)', async () => {
    const plain = await add('구독', SUB), out = await add('빈', {}), id = await chat()
    saveClaudeLimits(dirOf(plain), { at: new Date().toISOString(), extra: 'off' })
    for (const [account, why] of [[plain, 'does not cost extra money'], ['없음', 'no such account'], [out, 'signed out'], ['default', 'already runs on']] as const) { const r = await ask(id, account); expect(r.card, why).toBeUndefined(); expect(r.say).toContain(why) }
    expect(await cards(id)).toEqual([])
    const at = `/api/agent-chats/${id}/settings`
    for (const h of AGENTS) { const r = await call(at, h, { account: console_ }); expect(r.code).toBe(403); expect(r.body.error).toContain('사용자가 화면에서만'); expect(r.body.error).toContain('account_propose') }
    expect((await call(at, TOOL, { account: plain })).code).toBe(200); expect((await chatOf(id)).account).toBe(plain)
  })

  it('읽을 글이 없는 설명은 카드 없이 돌려주고, 거절 이유는 따옴표로 묶어 전한다', async () => {
    const id = await chat(), r = await ask(id, console_, '\u200b\u200e')
    expect(r.card).toBeUndefined(); expect(r.say).toContain('no readable text'); expect(await cards(id)).toEqual([])
    const { card } = await ask(id)
    expect((await call(`/api/agent-chats/${id}/account-card`, USER, { card, answer: 'refuse', note: '내일 하세요' })).code).toBe(200)
    await vi.waitFor(() => expect(seen).toHaveLength(2)); expect(seen[1]!.prompt).toContain('The user\'s reason: "내일 하세요". Do not propose')
  })

  it('중앙을 새로 시작하면 옛 중앙의 답하지 않은 카드를 닫고, 옛 중앙에는 새로 제안하지 못한다', async () => {
    const made = await call('/api/agent-central/messages', USER, { text: '안녕' }); expect(made.code, JSON.stringify(made.body)).toBe(200)
    const old: string = made.body.chat.id; await state(old, 'idle')
    expect((await call('/api/agent-central/account-ask', TOOL, { account: console_, why: '이유' })).body.card).toBeDefined()
    const next = await call('/api/agent-central/fresh', USER, { from: old, text: '이어서' }); expect(next.code, JSON.stringify(next.body)).toBe(200)
    expect((await cards(old)).map((x) => x.answer)).toEqual(['withdrawn'])
    expect((await call('/api/agent-central/account-ask', TOOL, { account: console_, why: '이유', chat: old })).code).toBe(409)
  })

  const reply = (id: string, body: object, headers: Record<string, string> = USER) => call(`/api/agent-chats/${id}/account-card`, headers, body)
  const hold = async (id: string) => { free = undefined; await call(`/api/agent-chats/${id}/messages`, USER, { text: '[hold]' }); await vi.waitFor(() => expect(free).toBeDefined()) }

  it('사용자는 카드에서 제안과 다른 계정을 고른다. 로그아웃된 계정 · 지금 계정 · 없는 계정은 안 된다', async () => {
    const plain = await add('구독', SUB), out = await add('빈', {}), id = await chat(), { card } = await ask(id)
    for (const [account, why] of [[out, '로그아웃'], ['default', '이미'], ['a999999', '없어져']] as const) { const r = await reply(id, { card, answer: 'switch', account }); expect([r.code, r.body.error]).toEqual([409, expect.stringContaining(why)]) }
    for (const h of AGENTS) expect((await reply(id, { card, answer: 'switch', account: plain }, h)).code).toBe(403)
    expect((await reply(id, { card, answer: 'switch', account: plain })).code).toBe(200)
    expect((await chatOf(id)).account).toBe(plain); expect((await cards(id))[0]).toMatchObject({ answer: 'switched', to: { id: console_ }, picked: { id: plain } })
    await vi.waitFor(() => expect(seen).toHaveLength(2)); expect(seen[1]!.prompt).toContain('runs on "구독", not the proposed "콘솔"')
  })

  it('일하는 중에 누르면 차례가 끝난 뒤 저절로 바뀌고 이어서 일한다', async () => {
    const id = await chat(), { card } = await ask(id)
    await hold(id); expect((await reply(id, { card, answer: 'switch' })).code).toBe(200)
    expect((await cards(id))[0]).toMatchObject({ later: { id: console_ } }); expect((await chatOf(id)).account).toBeUndefined()
    const again = await ask(id); expect(again.card).toBeUndefined(); expect(again.say).toContain('already approved')
    const n = seen.length; free!(); await vi.waitFor(async () => expect((await chatOf(id)).account).toBe(console_)); await vi.waitFor(() => expect(seen).toHaveLength(n + 1)); await state(id, 'idle')
    expect(seen.at(-1)!.prompt).toContain('approved the account card'); expect((await cards(id))[0]).toMatchObject({ answer: 'switched' }); expect((await cards(id))[0]!.later).toBeUndefined()
  })

  it('기다리는 동안 거두면 바뀌지 않는다. 그사이 로그아웃되면 바꾸지 않고 까닭을 적어 카드를 다시 연다', async () => {
    const id = await chat(), { card } = await ask(id)
    expect((await reply(id, { card, answer: 'cancel' })).code).toBe(409)
    await hold(id); await reply(id, { card, answer: 'switch' })
    expect((await reply(id, { card, answer: 'cancel' }, TOOL)).code).toBe(403)
    expect((await reply(id, { card, answer: 'cancel' })).code).toBe(200); free!(); await state(id, 'idle')
    expect((await chatOf(id)).account).toBeUndefined(); expect((await cards(id))[0]!.answer).toBeUndefined()
    await hold(id); await reply(id, { card, answer: 'switch' }); fs.writeFileSync(path.join(dirOf(console_), '.claude.json'), '{}'); free!(); await state(id, 'idle')
    await vi.waitFor(async () => expect((await cards(id))[0]!.fail).toContain('로그아웃')); expect((await cards(id))[0]!.later).toBeUndefined(); expect((await chatOf(id)).account).toBeUndefined()
  })

  it('차례가 끝나기 전에 앱이 다시 켜지거나 대화를 보관하면 바꾸지 않고 카드를 다시 연다', async () => {
    const id = await chat(), { card } = await ask(id)
    await hold(id); await reply(id, { card, answer: 'switch' }); await app.close()
    // 앱이 갑자기 꺼진 것처럼, 바꾸기로 한 표시가 파일에 남아 있는 것을 확인한다
    const kept = fs.readdirSync(config(), { recursive: true, encoding: 'utf8' }).filter((f) => f.includes(id) && f.endsWith('.json')).map((f) => fs.readFileSync(path.join(config(), f), 'utf8')).join('')
    expect(kept).toContain('"later"'); open()
    expect((await cards(id))[0]).toMatchObject({ fail: expect.stringContaining('다시 켜져') }); expect((await cards(id))[0]!.later).toBeUndefined()
    await call(`/api/agent-chats/${id}/messages`, USER, { text: '이어서' }); await state(id, 'idle'); expect((await chatOf(id)).account).toBeUndefined()

    // 뒤에서 명령만 도는 대화: 보관은 되지만 계정은 아직 바꿀 수 없다
    const two = await chat('[tasks]'), second = await ask(two)
    expect((await reply(two, { card: second.card, answer: 'switch' })).code).toBe(200); expect((await cards(two))[0]!.later).toBeDefined()
    const box = (archived: boolean) => call(`/api/agent-chats/${two}/archive`, USER, { archived })
    expect((await box(true)).code).toBe(200); expect((await box(false)).code).toBe(200)
    expect((await cards(two))[0]).toMatchObject({ fail: expect.stringContaining('보관해') }); expect((await cards(two))[0]!.later).toBeUndefined()
    await call(`/api/agent-chats/${two}/messages`, USER, { text: '이어서' }); await state(two, 'idle'); expect((await chatOf(two)).account).toBeUndefined()
  })

  it('기다리는 동안 사용자가 대화를 멈추면 계정만 바꾸고 다시 일하게 하지 않는다. 다음 말에 한 번 알린다', async () => {
    const id = await chat(), { card } = await ask(id)
    await hold(id); await reply(id, { card, answer: 'switch' }); const n = seen.length
    expect((await call(`/api/agent-chats/${id}/stop`, USER, {})).code).toBe(200)
    await vi.waitFor(async () => expect((await chatOf(id)).account).toBe(console_)); await state(id, 'stopped'); expect(seen).toHaveLength(n)
    await call(`/api/agent-chats/${id}/messages`, USER, { text: '이어서' }); await vi.waitFor(() => expect(seen).toHaveLength(n + 1)); expect(seen.at(-1)!.prompt).toContain('approved the account card')
  })
})
