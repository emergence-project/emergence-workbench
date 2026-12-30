import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Steer, steerWay, type SteerSend } from './acpSteer.js'
import { acpAgentRunner } from './agentAcp.js'
import { Inbox, type RunEvent, type RunInput, type Turn } from './agentChats.js'
import { ACP_AGENTS } from './agentKinds.js'

const says = (xs: readonly Turn[]) => xs.map((x) => x.prompt)

describe('끼어드는 말의 자리', () => {
  const make = (send: SteerSend, images = true, grok = false, lateMs?: number) => { const inbox = new Inbox<Turn>(); return { inbox, steer: new Steer(inbox, { send, images, ...(grok && { grok: true as const }) }, new Promise(() => {}), lateMs) } }
  const never = () => false

  it('차례가 돌 때만 넣고, 명령 · 홀로 갈 말 · 받지 못하는 그림은 다음 차례로 둔다', async () => {
    const sent: string[] = [], { inbox, steer } = make(async (x) => { sent.push(x.prompt); return true }, false)
    inbox.push({ prompt: '쉬는 중' })
    inbox.drain()
    steer.start()
    inbox.push({ prompt: 'a' })
    await vi.waitFor(() => expect(sent).toEqual(['a']))
    for (const x of [{ prompt: '/compact' }, { prompt: 'b', apart: true as const }, { prompt: 'c', images: [{ type: 'image/png' as const, data: 'x' }] }, { prompt: '줄 뒤' }]) inbox.push(x)
    expect(says(inbox.peek())).toEqual(['/compact', 'b', 'c', '줄 뒤'])
    await steer.end(true, never)
    expect(steer.unread()).toEqual([])
    expect(sent).toEqual(['a'])
  })

  it('받지 못한 말은 보낸 차례대로 줄 앞에 되돌리고, 도구가 끝나면 다시 넣어 본다', async () => {
    let ok = false
    const { inbox, steer } = make(async () => ok)
    steer.start()
    for (const prompt of ['a', 'b']) inbox.push({ prompt })
    await vi.waitFor(() => expect(says(inbox.peek())).toEqual(['a', 'b']))
    ok = true
    steer.saw('step')
    expect(inbox.size).toBe(0)
    expect(says(steer.unread())).toEqual(['a', 'b'])
  })

  it('되살릴 때 글이 같은 다른 말을 지우지 않고, 되돌아왔다가 다시 넣은 말은 하나로 본다', async () => {
    const inbox = new Inbox<Turn>(), x: Turn = { prompt: 'go on' }, same: Turn = { prompt: 'go on' }
    const book = { replay: true, note: () => 0, save: () => {} }
    const steer = new Steer(inbox, { send: async (_, id) => id !== 1, images: true }, new Promise(() => {}), undefined, book)
    inbox.push(same) // 다음 차례를 기다리던, 글이 같은 다른 말
    steer.start()
    steer.again({ id: 1, at: 1, x })
    await vi.waitFor(() => expect(inbox.size).toBe(2))
    steer.again({ id: 2, at: 2, x, first: 1 })
    expect(inbox.peek()).toEqual([same])
    expect(steer.unread()).toEqual([x])
  })

  it('받은 말은 한 단계가 끝나고 새 글이 온 뒤에 읽은 것으로 보고, 그 전에 멈추면 돌려준다', async () => {
    const { inbox, steer } = make(async () => true)
    steer.start()
    inbox.push({ prompt: 'a' })
    await Promise.resolve(); await new Promise((r) => setTimeout(r))
    steer.saw('read') // 이미 만들던 글: 읽었는지 모른다
    expect(says(steer.unread())).toEqual(['a'])
    steer.saw('step'); steer.saw('read')
    expect(steer.unread()).toEqual([])
    inbox.push({ prompt: 'b' })
    await steer.end(false, () => true)
    expect(says(steer.unread())).toEqual(['b'])
    // 사용자가 아니라 에이전트가 취소한 차례면 다음 차례로 돌린다
    await steer.end(false, never)
    expect(says(inbox.peek())).toEqual(['b'])
  })

  it('Grok이 늦게 받아 스스로 연 차례는 끝날 때까지 기다린다', async () => {
    let accept = (_: boolean) => {}
    const { inbox, steer } = make(() => new Promise((r) => { accept = r }))
    steer.start()
    inbox.push({ prompt: 'a' })
    await new Promise((r) => setTimeout(r))
    let ended = false
    const end = steer.end(true, never).then(() => { ended = true })
    accept(true)
    await new Promise((r) => setTimeout(r, 20))
    steer.note('_x.ai/session_notification', { update: { sessionUpdate: 'turn_completed', prompt_id: 'other' } })
    await new Promise((r) => setTimeout(r, 20))
    expect(ended).toBe(false)
    steer.note('_x.ai/session_notification', { update: { sessionUpdate: 'turn_completed', prompt_id: 'interject-fallback-1' } })
    await end
    expect(steer.unread()).toEqual([])
  })

  const up = (update: object) => ['session/update', { update }] as const, x = (sessionUpdate: string) => ['_x.ai/session_notification', { update: { sessionUpdate } }] as const
  const call = (id: string) => up({ sessionUpdate: 'tool_call', toolCallId: id, status: 'in_progress' }), done = (id: string) => up({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed' }), usage = up({ sessionUpdate: 'usage_update', used: 1, size: 2 })
  const text = up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'a' } })
  /** 알림을 차례로 주고, 그 뒤에 아직 읽지 않은 것으로 남는 말 */
  const after = async (grok: boolean, ...notes: (readonly [string, Record<string, unknown>])[]) => {
    const { inbox, steer } = make(async () => true, true, grok)
    steer.start(); inbox.push({ prompt: 'a' }); await new Promise((r) => setTimeout(r))
    for (const n of notes) steer.note(...n)
    return says(steer.unread())
  }

  it('Codex: 한 단계의 도구가 차례로 돌면 뒤의 도구가 시작해도 아직 읽지 않은 것이고, 다음 단계가 시작하면 읽은 것이다', async () => {
    expect(await after(false, done('t1'), call('t2'))).toEqual(['a'])
    expect(await after(false, done('t1'), call('t2'), done('t2'), usage)).toEqual(['a'])
    expect(await after(false, done('t1'), call('t2'), done('t2'), usage, call('t3'))).toEqual([])
    expect(await after(false, text, usage, text)).toEqual([]) // 도구 없이 글을 쓰던 중에 보낸 말
  })

  it('Grok: 앞 단계의 도구 알림으로는 읽었다고 보지 않는다', async () => {
    expect(await after(true, x('response_completed'), call('t1'), done('t1'), call('t2'))).toEqual(['a'])
    expect(await after(true, done('t1'), x('tool_call_delta_chunk'))).toEqual([])
    expect(await after(true, done('t1'), text)).toEqual([])
  })

  it('멈춘 뒤에 온 말은 도는 차례에 넣지 않는다', async () => {
    const { inbox, steer } = make(async () => true)
    steer.start(); steer.halt(); inbox.push({ prompt: 'a' })
    expect([says(inbox.peek()), says(steer.unread())]).toEqual([['a'], []])
  })

  it('Grok이 늦게 받고도 차례를 열지 않으면 오래 기다리지 않고 다음 차례로 돌린다', async () => {
    let accept = (_: boolean) => {}
    const { inbox, steer } = make(() => new Promise((r) => { accept = r }), false, true, 30)
    steer.start(); inbox.push({ prompt: 'a' }); await new Promise((r) => setTimeout(r))
    const end = steer.end(true, never)
    accept(true)
    steer.note(...x('last_turn_summary')) // 앞 차례의 뒤늦은 알림은 새 차례가 아니다
    await end
    expect([says(inbox.peek()), says(steer.unread())]).toEqual([['a'], []])
  })

  it('Grok이 연 차례는 조용해도 끝날 때까지 기다린다', async () => {
    let accept = (_: boolean) => {}
    const { inbox, steer } = make(() => new Promise((r) => { accept = r }), false, true, 30)
    steer.start(); inbox.push({ prompt: 'a' }); await new Promise((r) => setTimeout(r))
    let ended = false
    const end = steer.end(true, never).then(() => { ended = true })
    accept(true)
    steer.note('_x.ai/queue/changed', { entries: [], runningPromptId: 'interject-fallback-1' })
    await new Promise((r) => setTimeout(r, 80))
    expect(ended).toBe(false)
    steer.note('_x.ai/session_notification', { update: { sessionUpdate: 'turn_completed', prompt_id: 'interject-fallback-1' } })
    await end
    expect([says(inbox.peek()), says(steer.unread())]).toEqual([[], []])
  })

  it('줄이 닫힌 뒤의 알림으로 기다리던 말을 잃지 않는다', async () => {
    const { inbox, steer } = make(async () => true)
    inbox.push({ prompt: '/compact' }); steer.start(); inbox.close()
    steer.note(...usage)
    expect(says(inbox.peek())).toEqual(['/compact'])
  })

  it('길이 있다고 알린 연결부와 Grok만 끼어들기를 쓴다', () => {
    const way = (id: string, init: unknown) => steerWay(id, init, async () => ({}), 's', true)
    expect(way('gemini', { agentCapabilities: {} })).toBeUndefined()
    expect(way('codex', {})).toBeUndefined()
    expect(way('codex', { _meta: { steering: { supported: true } } })?.images).toBe(true)
    expect(way('x-Grok', {})?.images).toBe(false)
  })
})

// 명령 하나를 돌리는 차례: 끼어든 말을 받으면 명령이 끝난 뒤 그 말을 읽고 답한다. 멈추면 읽지 않은 말을 버린다 (Codex 연결부 2.18.0과 같다)
const FAKE = String.raw`#!/usr/bin/env node
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
const up = (update) => send({ method: 'session/update', params: { sessionId: 's', update } })
let turn, steers = []
const finish = (stopReason) => { clearTimeout(turn.timer); send({ id: turn.id, result: { stopReason } }); turn = undefined; steers = [] }
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l), reply = (result) => send({ id: m.id, result })
  if (m.method === 'initialize') return reply({ protocolVersion: 1, agentCapabilities: {}, _meta: { steering: { supported: process.env.NO_STEER !== '1' } } })
  if (m.method === 'session/new') return reply({ sessionId: 's' })
  if (m.method === 'session/cancel') return turn && finish('cancelled')
  if (m.method === '_session/steering') { if (!turn) return reply({ outcome: 'promptRequired' }); steers.push(m.params.prompt[0].text); return reply({ outcome: 'injected' }) }
  if (m.method !== 'session/prompt') return reply({})
  up({ sessionUpdate: 'tool_call', toolCallId: 't', kind: 'execute', title: 'calc', rawInput: { command: 'calc' } })
  const said = m.params.prompt[0].text.split('---').pop().trim()
  turn = { id: m.id, timer: setTimeout(() => {
    up({ sessionUpdate: 'tool_call_update', toolCallId: 't', status: 'completed' })
    up({ sessionUpdate: 'usage_update', used: 1, size: 2 })
    up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'read ' + [said, ...steers].join('+') } })
    finish('end_turn')
  }, 300) }
})
`

describe.skipIf(process.platform === 'win32')('ACP 실행기의 끼어들기 (가짜 에이전트)', () => {
  let dir = ''
  const old = process.env.RW_CODEX_ACP_BIN
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'steer-')); const bin = path.join(dir, 'fake'); fs.writeFileSync(bin, FAKE, { mode: 0o755 }); process.env.RW_CODEX_ACP_BIN = bin })
  afterEach(() => { if (old === undefined) delete process.env.RW_CODEX_ACP_BIN; else process.env.RW_CODEX_ACP_BIN = old; fs.rmSync(dir, { recursive: true, force: true }) })

  const open = (env: Record<string, string> = {}) => {
    const inbox = new Inbox<Turn>(), got: RunEvent[] = [], abort = new AbortController()
    let control: Parameters<NonNullable<RunInput['control']>>[0] | undefined
    let on: (() => void) | undefined
    abort.signal.addEventListener('abort', () => inbox.close())
    const input: RunInput = { prompt: 'first', mode: 'ask', model: 'default', effort: 'medium', cwd: dir, extraDirs: [], brief: 'B', write: 'notes', inbox, env, signal: abort.signal, control: (c) => { control = c }, canUseTool: async () => ({ allow: true }) }
    const done = (async () => { for await (const e of acpAgentRunner(ACP_AGENTS.codex, () => undefined)(input)) { got.push(e); if (e.type === 'tool' && e.input.command === 'calc') on?.() } })()
    return { inbox, got, abort, done, control: () => control!, onTool: (f: () => void) => { on = () => { on = undefined; f() } }, texts: () => got.flatMap((e) => (e.type === 'text' ? [e.text] : [])) }
  }

  it('도는 명령을 끊지 않고 그 차례에서 읽는다', async () => {
    const r = open()
    r.onTool(() => { r.inbox.push({ prompt: 'second' }); setTimeout(() => r.inbox.close(), 100) })
    await r.done
    expect(r.texts()).toEqual(['read first+second'])
    expect(r.got.filter((e) => e.type === 'result')).toHaveLength(1)
    expect(r.control().unread?.()).toEqual([])
    expect(['x', '/compact'].map((prompt) => r.control().later?.({ prompt }))).toEqual([false, true])
  })

  it('길이 없는 에이전트는 차례가 끝난 뒤 읽는다', async () => {
    const r = open({ NO_STEER: '1' })
    r.onTool(() => { r.inbox.push({ prompt: 'second' }); r.inbox.close() })
    await r.done
    expect(r.texts()).toEqual(['read first', 'read second'])
    expect(r.control().later?.({ prompt: 'x' })).toBe(true)
  })

  it('읽기 전에 멈추면 그 말을 잃지 않고 앱에 돌려준다', async () => {
    const r = open()
    r.onTool(() => { r.inbox.push({ prompt: 'second' }) })
    await vi.waitFor(() => expect(says(r.control().unread!())).toEqual(['second']))
    await new Promise((ok) => setTimeout(ok, 50))
    expect(await r.control().interrupt()).toBe(false)
    r.abort.abort()
    await r.done
    expect([...says(r.control().unread!()), ...says(r.inbox.drain())]).toEqual(['second'])
    expect(r.texts()).toEqual([])
  })
})
