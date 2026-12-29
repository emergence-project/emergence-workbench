// 답하지 않는 ACP 에이전트 (안정성 검토 #17, 가짜 프로세스로): 여는 요청에만 기한을 두고, 종료 신호를 무시하면 강제로 끈다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { acpAgentRunner } from './agentAcp.js'
import type { RunEvent, RunInput } from './agentChats.js'
import { ACP_AGENTS } from './agentKinds.js'

/** FAKE_HANG에 적은 요청에는 답하지 않는다. FAKE_CHATTY면 그동안 알림을 보내다 답한다. FAKE_LOGS면 프로토콜이 아닌 줄만 보낸다. 종료 신호는 무시한다. 오래 남지 않게 스스로도 끝난다 */
const FAKE = String.raw`#!/usr/bin/env node
const fs = require('fs')
const { FAKE_DIR, FAKE_HANG, FAKE_CHATTY, FAKE_LOGS, FAKE_ASK } = process.env
fs.writeFileSync(FAKE_DIR + '/pid', String(process.pid))
process.on('SIGTERM', () => fs.writeFileSync(FAKE_DIR + '/term', '1'))
setTimeout(() => process.exit(9), 15000)
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
const results = { initialize: { protocolVersion: 1, agentCapabilities: { loadSession: true } }, 'session/new': { sessionId: 's1', modes: { availableModes: [{ id: 'read-only' }, { id: 'auto' }] } }, 'session/prompt': { stopReason: 'end_turn' } }
process.stdin.on('error', () => {})
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line)
  if (!m.method) return
  fs.appendFileSync(FAKE_DIR + '/log', m.method + '\n')
  // FAKE_WARN: 세션을 여는 요청을 받으면 경고부터 보낸다. FAKE_FAIL에 적은 요청에는 오류로 답한다
  if (process.env.FAKE_WARN && /^session\/(new|load)$/.test(m.method)) send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'notice', severity: 'warning', title: 'early warning' } } })
  const reply = () => send(m.method === process.env.FAKE_FAIL ? { id: m.id, error: { code: -32603, message: 'cannot open' } } : { id: m.id, result: results[m.method] ?? {} })
  if (m.method !== FAKE_HANG) return reply()
  if (FAKE_ASK) { send({ id: 900, method: 'session/request_permission', params: { sessionId: 's1', toolCall: { toolCallId: 't', kind: 'execute', rawInput: { command: 'ls' } }, options: [] } }); fs.closeSync(0); return }
  if (FAKE_LOGS) setInterval(() => process.stdout.write('waiting...\n"text"\n{"level":"info"}\n'), 100)
  if (!FAKE_CHATTY) return
  let n = 0
  const tick = setInterval(() => { send({ method: 'session/update', params: {} }); if (++n === 8) { clearInterval(tick); reply() } }, 100)
})
`

describe('답하지 않는 ACP 에이전트', () => {
  let dir = ''
  const old = process.env.RW_CODEX_ACP_BIN
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-quiet-'))
    fs.writeFileSync(path.join(dir, 'fake'), FAKE, { mode: 0o755 })
    process.env.RW_CODEX_ACP_BIN = path.join(dir, 'fake')
  })
  beforeEach(() => { for (const f of ['pid', 'term', 'log']) fs.rmSync(path.join(dir, f), { force: true }) })
  afterAll(() => {
    if (old === undefined) delete process.env.RW_CODEX_ACP_BIN; else process.env.RW_CODEX_ACP_BIN = old
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const read = (f: string) => { try { return fs.readFileSync(path.join(dir, f), 'utf8') } catch { return '' } }
  const alive = () => { try { process.kill(Number(read('pid')), 0); return true } catch { return false } }
  const run = (env: Record<string, string>, o: Partial<RunInput> = {}) => acpAgentRunner(ACP_AGENTS.codex, () => undefined, undefined, { quietMs: 500, killMs: 300 })({
    prompt: 'hi', mode: 'edit', model: 'default', effort: 'medium', cwd: dir, extraDirs: [], brief: '', write: 'read',
    canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, env: { FAKE_DIR: dir, ...env }, ...o,
  })
  const collect = async (it: AsyncIterable<RunEvent>) => { const out: RunEvent[] = []; for await (const e of it) out.push(e); return out }

  it('여는 요청에 답이 없으면 오류로 끝내고 프로세스를 강제로 끈다', async () => {
    for (const hang of ['initialize', 'session/new', 'session/set_mode']) {
      await expect(collect(run({ FAKE_HANG: hang })), hang).rejects.toThrow('안에 답하지 않았습니다')
      // 읽기 전용으로 바꾸지 못한 채 지시를 보내지 않는다
      expect(read('log'), hang).not.toContain('session/prompt')
      await vi.waitFor(() => expect(alive()).toBe(false), { timeout: 3000 })
      expect(read('term'), hang).toBe('1') // 종료 신호를 먼저 받았고 무시했다
    }
  })
  it('여는 과정이 실패해도 그 전에 온 경고를 오류 앞에 한 번 내보낸다 (12/28)', async () => {
    const cases: [Record<string, string>, Partial<RunInput>, string][] = [
      [{ FAKE_FAIL: 'session/new' }, {}, 'cannot open'],
      [{ FAKE_HANG: 'session/load' }, { sessionId: 'old' }, '안에 답하지 않았습니다'],
      [{ FAKE_HANG: 'session/set_mode' }, {}, '안에 답하지 않았습니다'],
      [{ FAKE_HANG: 'session/set_model' }, { model: 'm1' }, '안에 답하지 않았습니다'],
    ]
    for (const [env, o, error] of cases) {
      const got: RunEvent[] = []
      await expect((async () => { for await (const e of run({ FAKE_WARN: '1', ...env }, o)) got.push(e) })(), JSON.stringify(env)).rejects.toThrow(error)
      expect(got.filter((e) => e.type === 'notice'), JSON.stringify(env)).toEqual([{ type: 'notice', text: 'early warning', warn: true }])
    }
  })
  it('이어 열기에 답이 없으면 맥락 없는 새 세션으로 넘어가지 않는다', async () => {
    await expect(collect(run({ FAKE_HANG: 'session/load' }, { sessionId: 'old' }))).rejects.toThrow('안에 답하지 않았습니다')
    expect(read('log')).not.toContain('session/new')
  })
  it('말을 하고 있으면 기한을 넘겨도 기다린다', async () => {
    expect((await collect(run({ FAKE_HANG: 'session/load', FAKE_CHATTY: '1' }, { sessionId: 'old' }))).at(-1)).toMatchObject({ type: 'result', ok: true })
  })
  it('프로토콜이 아닌 줄은 말로 세지 않는다', async () => {
    await expect(collect(run({ FAKE_HANG: 'session/new', FAKE_LOGS: '1' }))).rejects.toThrow('안에 답하지 않았습니다')
  })
  it('지시(session/prompt)에는 기한이 없다: 멈출 때까지 기다리고, 멈추면 강제로 끈다', async () => {
    const stop = new AbortController()
    let ended = false
    const all = collect(run({ FAKE_HANG: 'session/prompt' }, { signal: stop.signal })).finally(() => { ended = true })
    await vi.waitFor(() => expect(read('log')).toContain('session/prompt'), { timeout: 3000 })
    await new Promise((ok) => setTimeout(ok, 1200))
    expect(ended).toBe(false)
    stop.abort()
    await all
    await vi.waitFor(() => expect(alive()).toBe(false), { timeout: 3000 })
  })
  it('입력을 닫은 에이전트에게 답을 써도 서버가 죽지 않는다', async () => {
    const stop = new AbortController()
    let answered = false
    const all = collect(run({ FAKE_HANG: 'session/prompt', FAKE_ASK: '1' }, { signal: stop.signal, canUseTool: async () => { await new Promise((ok) => setTimeout(ok, 200)); answered = true; return { allow: true } } }))
    await vi.waitFor(() => expect(answered).toBe(true), { timeout: 3000 })
    await new Promise((ok) => setTimeout(ok, 200)) // 듣는 곳이 없으면 여기서 EPIPE가 처리되지 않은 오류로 시험을 떨어뜨린다
    stop.abort()
    await all
  })
})
