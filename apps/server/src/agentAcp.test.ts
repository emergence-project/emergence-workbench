import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { acpAgentRunner, callsOf, commandOf, endsTurn, modelPick, modelsOf, optionFor } from './agentAcp.js'
import { Inbox, type RunEvent, type RunInput, type ToolDecision, type Turn } from './agentChats.js'
import { ACP_AGENTS, acpBin, acpCommand, agentsHere, isAcp } from './agentKinds.js'
import { gateCall } from './agentMcpHttp.js'
import { codexBin } from './codexCli.js'
import { removeAiKey, saveAiKey } from './aiKey.js'

describe('ACP 도구 → 앱의 도구 이름', () => {
  it('명령 · 고치기 · 지우기 · 읽기 · 웹 · 앱 MCP', () => {
    expect(commandOf(['bash', '-lc', 'pnpm test'])).toBe('pnpm test')
    expect(commandOf(['/bin/zsh', '-c', 'ls -la'])).toBe('ls -la')
    expect(commandOf(['git', 'status'])).toBe('git status')
    expect(callsOf({ kind: 'execute', rawInput: { command: ['bash', '-lc', 'rm -rf x'] } })).toEqual([{ tool: 'Bash', input: { command: 'rm -rf x' } }])
    // 여러 파일을 고치면 파일마다 판단한다
    expect(callsOf({ kind: 'edit', locations: [{ path: '/r/a.md' }, { path: '/r/b.md' }], rawInput: {} }).map((c) => c.input.file_path)).toEqual(['/r/a.md', '/r/b.md'])
    // Gemini write_file은 Write, replace는 Edit (앞뒤 글이 있음)
    expect(callsOf({ kind: 'edit', rawInput: { file_path: '/r/a.md', content: 'x' } })).toEqual([{ tool: 'Write', input: { file_path: '/r/a.md', content: 'x' } }])
    expect(callsOf({ kind: 'edit', rawInput: { file_path: '/r/a.md', old_string: 'a', new_string: 'b' } })[0]).toEqual({ tool: 'Edit', input: { file_path: '/r/a.md', old_string: 'a', new_string: 'b' } })
    expect(callsOf({ kind: 'delete', locations: [{ path: '/r/a.md' }] })).toEqual([{ tool: 'Bash', input: { command: 'rm "/r/a.md"' } }])
    expect(callsOf({ kind: 'read', locations: [{ path: '/r/a.md' }] })[0]).toEqual({ tool: 'Read', input: { file_path: '/r/a.md' } })
    expect(callsOf({ kind: 'fetch', rawInput: { url: 'https://x' } })[0]!.tool).toBe('WebFetch')
    expect(callsOf({ kind: 'other', title: 'note_edit (workbench MCP Server)', rawInput: { file: 'n.md' } })).toEqual([{ tool: 'mcp__workbench__note_edit', input: { file: 'n.md' }, mcp: true }])
    expect(callsOf({ kind: 'other', title: 'mcp: workbench.note_read', rawInput: { arguments: { file: 'n.md' } } })[0]).toMatchObject({ tool: 'mcp__workbench__note_read', input: { file: 'n.md' } })
    expect(callsOf({ kind: 'think' })[0]!.free).toBe(true)
  })
  it('앱 MCP 도구는 앱 서버라고 적힌 호출만, 등록된 도구 표에서 찾는다 (12/5)', () => {
    const tool = (tc: Record<string, unknown>) => { const c = callsOf(tc)[0]!; return c.mcp ? c.tool : undefined }
    // Codex: kind는 execute이고 서버 이름은 rawInput에 (codex-acp McpToolReporter)
    const codex = (server: string, name: string) => ({ kind: 'execute', title: `mcp.${server}.${name}`, rawInput: { server, tool: name, arguments: { project: 'p' } } })
    expect(callsOf(codex('workbench', 'journal_add'))).toEqual([{ tool: 'mcp__workbench__journal_add', input: { project: 'p' }, mcp: true }])
    // Gemini: 인자가 있으면 제목에 서버가 없고, 허락 요청의 _meta나 호출 id에 있다
    const meta = (server_name: string) => ({ 'gemini-cli': { mcp: { server_name, tool_name: 'chat_open' } } })
    expect(tool({ kind: 'other', title: 'chat_open(project: p)', _meta: meta('workbench') })).toBe('mcp__workbench__chat_open')
    expect(tool({ kind: 'other', title: 'about(section: a)', toolCallId: 'mcp_workbench_about-1764900000000-1' })).toBe('mcp__workbench__about')
    // 다른 서버의 같은 이름, 글에 나온 낱말, 앱 도구인 척하는 명령은 앱 도구가 아니다: 허락을 묻는다
    expect(tool(codex('emergence-workbench', 'note_read'))).toBeUndefined()
    expect(tool({ kind: 'other', title: 'note_read (workbench MCP Server)', _meta: meta('other') })).toBeUndefined()
    expect(tool({ kind: 'other', title: 'mcp: emergence-workbench.note_read' })).toBeUndefined()
    expect(tool({ kind: 'read', title: 'apps/web/src/about/rules', locations: [{ path: '/r/about' }] })).toBeUndefined()
    expect(callsOf({ kind: 'execute', title: 'workbench.note_read', rawInput: { command: ['bash', '-lc', 'workbench.note_read'] } })).toEqual([{ tool: 'Bash', input: { command: 'workbench.note_read' } }])
  })
  it('허락 답은 에이전트가 준 선택지 중에서, 없으면 취소', () => {
    const options = [{ optionId: 'a1', kind: 'allow_once' }, { optionId: 'a2', kind: 'allow_always' }, { optionId: 'r1', kind: 'reject_once' }]
    expect(optionFor(options, true)).toEqual({ outcome: { outcome: 'selected', optionId: 'a1' } })
    expect(optionFor(options, false)).toEqual({ outcome: { outcome: 'selected', optionId: 'r1' } })
    expect(optionFor([], false)).toEqual({ outcome: { outcome: 'cancelled' } })
    // Codex: 거절이 둘(계속 decline · 차례 취소 cancel)이면 계속하는 쪽, cancel뿐이면 그것 (차례가 끝난다)
    const codex = [{ optionId: 'allow_once', kind: 'allow_once' }, { optionId: 'cancel', kind: 'reject_once' }, { optionId: 'decline', kind: 'reject_once' }]
    expect(optionFor(codex, false)).toEqual({ outcome: { outcome: 'selected', optionId: 'decline' } })
    expect(endsTurn(optionFor(codex, false))).toBe(false)
    expect(endsTurn(optionFor([{ optionId: 'allow_once', kind: 'allow_once' }, { optionId: 'cancel', kind: 'reject_once' }], false))).toBe(true)
  })
  it('모델 목록: 기본을 앞에, 지금 모델을 기본의 실제 모델로', () => {
    expect(modelsOf({ models: { currentModelId: 'gpt-5-codex/high', availableModels: [{ modelId: 'gpt-5-codex/high', name: 'GPT-5 Codex (high)' }, { modelId: 'bad id!', name: 'x' }] } }))
      .toEqual([{ value: 'default', name: '기본 모델', desc: '', resolved: 'gpt-5-codex/high' }, { value: 'gpt-5-codex/high', name: 'GPT-5 Codex (high)', desc: '', resolved: 'gpt-5-codex/high' }])
    expect(modelsOf({})).toEqual([])
    // models가 없는 새 규약은 모델 칸에서 (묶음으로 와도)
    const options = { configOptions: [{ id: 'm', category: 'model', type: 'select', currentValue: 'neon', options: [{ group: 'g', name: 'G', options: [{ value: 'neon', name: 'Neon' }, { value: 'argon-high', name: 'Argon High' }] }] }] }
    expect(modelsOf(options)).toEqual([{ value: 'default', name: '기본 모델', desc: '', resolved: 'neon' }, { value: 'neon', name: 'Neon', desc: '', resolved: 'neon' }, { value: 'argon-high', name: 'Argon High', desc: '' }])
    // 고른 값의 깊이는 떼되, 그 이름 그대로 모델 칸에 있으면 떼지 않는다
    expect(['neon-high', 'neon[xhigh]', 'neon/low', 'neon', 'argon-high', 'gone[high]'].map((x) => modelPick(options, x)))
      .toEqual([{ base: 'neon', depth: 'high' }, { base: 'neon', depth: 'xhigh' }, { base: 'neon', depth: 'low' }, { base: 'neon' }, { base: 'argon-high' }, undefined])
    // Codex 연결부가 줄인 이름은 GPT를 되살린다
    expect(modelsOf({ models: { currentModelId: 'gpt-6-astra/ultra', availableModels: [{ modelId: 'gpt-6-astra/ultra', name: '6 Astra (ultra)' }] } })[1]!.name).toBe('GPT-6 Astra (ultra)')
    expect(isAcp('codex') && isAcp('gemini') && !isAcp('claude-code')).toBe(true)
  })
  it('앱 MCP 입구: 도구 부르기마다 대화의 판단을 거치고, 막히면 도구 오류로 답한다', async () => {
    const seen: string[] = []
    const gate = async (tool: string): Promise<ToolDecision> => { seen.push(tool); return tool.endsWith('note_edit') ? { allow: false, message: 'read-only' } : { allow: true } }
    expect(await gateCall(gate, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'note_edit', arguments: { file: 'a' } } }))
      .toEqual({ jsonrpc: '2.0', id: 3, result: { content: [{ type: 'text', text: 'read-only' }], isError: true } })
    expect(await gateCall(gate, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'note_read', arguments: {} } })).toBeUndefined()
    expect(await gateCall(gate, { jsonrpc: '2.0', id: 5, method: 'tools/list' })).toBeUndefined()
    expect(seen).toEqual(['mcp__workbench__note_edit', 'mcp__workbench__note_read'])
  })
})

// 가짜 ACP 에이전트: 받은 요청을 기록 파일에 적고, 지시 글에 따라 허락을 묻거나 글을 흘려 보낸다
const FAKE = String.raw`#!/usr/bin/env node
const fs = require('fs')
const log = (m) => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(m) + '\n')
let seq = 100
const waiting = new Map()
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
const update = (sessionId, u) => send({ method: 'session/update', params: { sessionId, update: u } })
const opt = { model: 'small', effort: 'low', mode: 'agent' }
const ask = (params) => new Promise((ok) => { const id = seq++; waiting.set(id, ok); send({ id, method: 'session/request_permission', params }) })
require('readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line)
  if (!m.method) { const w = waiting.get(m.id); waiting.delete(m.id); return w && w(m.result) }
  log({ method: m.method, params: m.params, ...(m.method === 'initialize' && { codexPath: process.env.CODEX_PATH ?? null, node: process.argv[0], geminiKey: process.env.GEMINI_API_KEY ?? null, geminiSettings: process.env.GEMINI_CLI_SYSTEM_SETTINGS_PATH ?? null }) })
  const reply = (result) => send({ id: m.id, result })
  if (m.method === 'initialize') return reply({ protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true }, mcpCapabilities: { http: true } } })
  if (m.method === 'session/new') return reply({ sessionId: 's-new', modes: { currentModeId: 'auto', availableModes: [{ id: 'read-only' }, { id: 'auto' }, { id: 'default' }] }, models: { currentModelId: 'm1', availableModels: [{ modelId: 'm1', name: 'M one' }] } })
  // 새 규약: 모드 · 모델 · 깊이를 설정 칸으로 정하는 세션 (s-opt). set_model · set_mode는 없다
  if (m.params?.sessionId === 's-opt' && (m.method === 'session/load' || m.method === 'session/set_config_option')) {
    if (m.params.configId) opt[m.params.configId] = m.params.value
    if (opt.model === 'big' && m.params.configId === 'model') opt.effort = 'medium'
    const pick = (id, category, values) => ({ id, category, type: 'select', currentValue: opt[id], options: values.map((value) => ({ value, name: value })) })
    return reply({ configOptions: [pick('model', 'model', ['small', 'big']), pick('effort', 'thought_level', opt.model === 'big' ? ['medium', 'high'] : ['low']), { ...pick('mode', 'mode', []), options: [{ group: 'g', name: 'G', options: [{ value: 'read-only', name: 'R' }] }] }] })
  }
  if (m.method === 'session/load') {
    update(m.params.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OLD' } })
    if (m.params.sessionId === 's-compact') update('s-compact', { sessionUpdate: 'compaction_update', compactionId: 'old', status: 'completed' })
    if (m.params.sessionId === 's-warn') update('s-warn', { sessionUpdate: 'notice', severity: 'warning', title: 'This session was recorded with model m1 but is resuming with m0.' })
    return reply({})
  }
  if (m.method === 'session/cancel') return
  if (m.method === 'session/set_model' && m.params.modelId === 'gone') return send({ id: m.id, error: { code: -32603, message: 'Internal error', data: { details: 'Unknown model gone' } } })
  if (m.method !== 'session/prompt') return reply({})
  const sid = m.params.sessionId
  const text = m.params.prompt[0].text
  if (text.includes('did not run')) { update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'went on: ' + text.split('\n')[0] } }); return reply({ stopReason: 'end_turn' }) }
  if (text.includes('COMPACT_TEST')) {
    const compact = (compactionId, status) => update(sid, { sessionUpdate: 'compaction_update', compactionId, status })
    update('other', { sessionUpdate: 'compaction_update', compactionId: 'foreign', status: 'completed' })
    for (const end of ['failed', 'cancelled']) { compact(end, 'in_progress'); compact(end, end) }
    compact('one', 'in_progress')
    compact('one', 'completed')
    compact('one', 'completed')
    compact('two', 'completed')
    compact('missing', 'in_progress')
    return reply({ stopReason: 'end_turn' })
  }
  if (text.includes('RESUMED')) update(sid, { sessionUpdate: 'notice', severity: 'warning', title: 'This session was recorded with model m1 but is resuming with m0.' })
  if (text.includes('PUSH')) {
    const r = await ask({ sessionId: sid, toolCall: { toolCallId: 't3', kind: 'execute', title: 'git push', rawInput: { command: ['bash', '-lc', 'git push'] } }, options: [{ optionId: 'allow_once', kind: 'allow_once' }, { optionId: 'cancel', kind: 'reject_once' }] })
    return reply({ stopReason: r.outcome.optionId === 'cancel' ? 'cancelled' : 'end_turn' })
  }
  if (text.includes('OWNTOOL') || text.includes('NAMELESS')) {
    if (text.includes('OWNTOOL')) update(sid, { sessionUpdate: 'tool_call', toolCallId: 'm2', kind: 'execute', title: 'mcp.mail.send', rawInput: { server: 'mail', tool: 'send', arguments: { to: 'a' } } })
    await ask({ sessionId: sid, toolCall: { toolCallId: 'm2', kind: 'execute', status: 'pending' }, options: [{ optionId: 'allow_once', kind: 'allow_once' }, { optionId: 'decline', kind: 'reject_once' }] })
    return reply({ stopReason: 'end_turn' })
  }
  if (text.includes('APPTOOL')) {
    update(sid, { sessionUpdate: 'tool_call', toolCallId: 'm1', kind: 'execute', title: 'mcp.workbench.record_add', rawInput: { server: 'workbench', tool: 'record_add', arguments: {} } })
    const r = await ask({ sessionId: sid, toolCall: { toolCallId: 'm1', kind: 'execute', status: 'pending' }, options: [{ optionId: 'allow_once', kind: 'allow_once' }, { optionId: 'cancel', kind: 'reject_once' }] })
    return reply({ stopReason: r.outcome.optionId === 'allow_once' ? 'end_turn' : 'cancelled' })
  }
  if (text.includes('EDIT')) {
    const r = await ask({ sessionId: sid, toolCall: { toolCallId: 't1', kind: 'edit', title: 'Edit', locations: [{ path: '/r/a.md' }] }, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }] })
    update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'picked ' + r.outcome.optionId } })
    return reply({ stopReason: 'end_turn' })
  }
  update(sid, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking' } })
  update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hello ' } })
  update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'world' } })
  update(sid, { sessionUpdate: 'tool_call', toolCallId: 't2', kind: 'execute', title: 'ls', rawInput: { command: ['bash', '-lc', 'ls'] } })
  update(sid, { sessionUpdate: 'tool_call_update', toolCallId: 't2', status: 'in_progress' })
  update(sid, { sessionUpdate: 'tool_call_update', toolCallId: 't2', status: 'completed' })
  update(sid, { sessionUpdate: 'plan', entries: [{ content: 'read', status: 'completed' }] })
  reply({ stopReason: 'end_turn', usage: { inputTokens: 12, outputTokens: 3 }, ...(text.includes('QUOTA') && { _meta: { quota: { model_usage: [{ model: 'g-pro' }, { model: 'g-flash' }] } } }) })
})
`

describe('ACP 실행기 (가짜 에이전트)', () => {
  let dir = ''
  let logFile = ''
  const old = { bin: process.env.RW_CODEX_ACP_BIN, log: process.env.FAKE_LOG }
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-'))
    const bin = path.join(dir, 'fake-acp')
    fs.writeFileSync(bin, FAKE, { mode: 0o755 })
    logFile = path.join(dir, 'log.jsonl')
    process.env.RW_CODEX_ACP_BIN = bin
    process.env.FAKE_LOG = logFile
  })
  afterAll(() => {
    if (old.bin === undefined) delete process.env.RW_CODEX_ACP_BIN; else process.env.RW_CODEX_ACP_BIN = old.bin
    if (old.log === undefined) delete process.env.FAKE_LOG; else process.env.FAKE_LOG = old.log
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const logged = () => fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { method: string; params: Record<string, unknown> })
  const input = (o: Partial<RunInput>): RunInput => ({
    prompt: 'hi', mode: 'edit', model: 'default', effort: 'medium', cwd: dir, extraDirs: [], brief: 'BRIEF', write: 'notes',
    canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...o,
  })
  const collect = async (it: AsyncIterable<RunEvent>) => { const out: RunEvent[] = []; for await (const e of it) out.push(e); return out }

  it('실행 파일은 환경 변수가 먼저', () => expect(acpBin(ACP_AGENTS.codex)).toBe(process.env.RW_CODEX_ACP_BIN))

  it('새 세션: 안내를 첫 지시 앞에 붙이고, 모드 · 앱 MCP를 넘기고, 글 · 생각 · 명령 · 할 일 · 차례 끝을 사건으로', async () => {
    fs.rmSync(logFile, { force: true })
    let closed = false
    const run = acpAgentRunner(ACP_AGENTS.codex, () => ({ url: 'http://127.0.0.1:1/api/agent-mcp/k', key: 'k', origin: 'http://127.0.0.1:1', tools: () => [], close: () => { closed = true } }))
    const ev = await collect(run(input({ write: 'read', chat: 'c-1' })))
    expect(ev[0]).toEqual({ type: 'session', id: 's-new' })
    expect(ev.filter((e) => e.type === 'delta').map((e) => e.type === 'delta' && e.text).join('')).toBe('hello world')
    expect(ev).toContainEqual({ type: 'think', text: 'thinking' })
    expect(ev).toContainEqual({ type: 'text', text: 'hello world' })
    expect(ev).toContainEqual({ type: 'tool', tool: 'Bash', input: { command: 'ls' }, id: 't2' })
    // 결과가 돌아온 호출은 한 번만 끝남으로 (진행 중 알림은 아니다): 다시 켜질 때 끊긴 명령을 가린다
    expect(ev.filter((e) => e.type === 'toolDone')).toEqual([{ type: 'toolDone', id: 't2' }])
    expect(ev).toContainEqual({ type: 'tool', tool: 'TodoWrite', input: { todos: [{ content: 'read', status: 'completed' }] } })
    expect(ev.at(-1)).toMatchObject({ type: 'result', ok: true, tokens: { in: 12, out: 3 } })
    const log = logged()
    expect(log.find((m) => m.method === 'session/new')!.params.mcpServers).toEqual([{ type: 'http', name: 'workbench', url: 'http://127.0.0.1:1/api/agent-mcp/k', headers: [] }])
    // 읽기 전용 연구 대화 → Codex 읽기 전용 샌드박스
    expect(log.find((m) => m.method === 'session/set_mode')!.params).toEqual({ sessionId: 's-new', modeId: 'read-only' })
    expect(JSON.stringify(log.find((m) => m.method === 'session/prompt')!.params.prompt)).toContain('BRIEF')
    expect(closed).toBe(true)
  })

  it('counts only distinct completed Codex compactions from this live session', async () => {
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const events = await collect(run(input({ sessionId: 's-compact', prompt: 'COMPACT_TEST' })))
    expect(logged().find(m => m.method === 'initialize')!.params.clientCapabilities).toMatchObject({ session: { notices: {}, compaction: {} } })
    const busy = { type: 'status', compacting: true }
    const idle = { type: 'status', compacting: false }
    const done = { type: 'compact', auto: true, before: 0 }
    expect(events.filter(e => e.type === 'status' || e.type === 'compact')).toEqual([busy, idle, busy, idle, busy, done, done, busy, idle])
  })

  it('stores the two distinct Codex completions and clears the busy state', async () => {
    const { AgentChats } = await import('./agentChats.js')
    const { vi } = await import('vitest')
    const repo = fs.mkdtempSync(path.join(dir, 'compact-'))
    const codex = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const deps = { dir: repo, runner: codex, others: { codex }, limit: 2, project: () => ({ repo, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} }
    const chats = new AgentChats(deps)
    try {
      const { id } = chats.create({ rid: 'p', text: 'COMPACT_TEST', agent: 'codex' })
      await vi.waitFor(() => expect(chats.get(id).state).toBe('idle'), { timeout: 5000 })
      expect(chats.get(id).compacting).toBeFalsy()
      expect(chats.get(id).items.filter(i => i.kind === 'compact')).toHaveLength(2)
    } finally { chats.stopAll() }
  })

  it('쓴 모델은 답에 적혀 있을 때만 알린다 (12/26): 세션의 지금 모델(설정)로 대신하지 않는다', async () => {
    const seen: unknown[] = [], run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const onModel = (x: unknown) => { seen.push(x) }
    await collect(run(input({ model: 'm1', onModel })))
    expect(seen).toEqual([])
    await collect(run(input({ prompt: 'QUOTA', onModel })))
    expect(seen).toEqual([{ model: 'g-pro, g-flash' }])
  })

  it('앱 MCP는 종류 표시가 있는 대화에만 붙고, 중앙 표시를 넘긴다: 토론방의 자리 · 검토자는 받지 않는다 (12/5)', async () => {
    const asked: Record<string, unknown>[] = []
    const run = acpAgentRunner(ACP_AGENTS.gemini, ({ gate: _g, ...o }) => { asked.push(o); return undefined })
    const saved = process.env.RW_GEMINI_BIN
    process.env.RW_GEMINI_BIN = process.env.RW_CODEX_ACP_BIN
    try {
      await collect(run(input({})))
      expect(asked).toEqual([])
      await collect(run(input({ central: true })))
      await collect(run(input({ appChat: 'a', chat: 'a' })))
      expect(asked).toEqual([{ central: true }, { appChat: 'a', chat: 'a' }])
    } finally { if (saved === undefined) delete process.env.RW_GEMINI_BIN; else process.env.RW_GEMINI_BIN = saved }
  })

  it('Gemini: 앱에 넣은 Gemini 키가 있으면 그 키와 앱의 시스템 설정으로 띄우고, 로그인한 것으로 본다 (12/12)', async () => {
    const saved = process.env.RW_GEMINI_BIN
    process.env.RW_GEMINI_BIN = process.env.RW_CODEX_ACP_BIN
    const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-gemini-'))
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-gemini-home-'))
    try {
      // 키가 없으면 환경을 더하지 않고, 터미널 로그인 흔적이 없으면 로그인 안 됨
      expect(acpCommand(ACP_AGENTS.gemini, cfg)?.env).toBeUndefined()
      expect(agentsHere(home, cfg).find((a) => a.id === 'gemini')).not.toHaveProperty('key')
      saveAiKey(cfg, 'gemini', 'AIza-test-key-1234')
      const env = acpCommand(ACP_AGENTS.gemini, cfg)?.env
      expect(env).toEqual({ GEMINI_API_KEY: 'AIza-test-key-1234', GEMINI_CLI_SYSTEM_SETTINGS_PATH: path.join(cfg, 'gemini-system-settings.json') })
      // 사용자의 ~/.gemini/settings.json은 건드리지 않고, 앱이 띄울 때만 읽는 설정이 키 방식과 키 가리기를 정한다
      expect(JSON.parse(fs.readFileSync(env!.GEMINI_CLI_SYSTEM_SETTINGS_PATH!, 'utf8'))).toEqual({ security: { auth: { selectedType: 'gemini-api-key' }, environmentVariableRedaction: { enabled: true, blocked: ['GEMINI_API_KEY'] } } })
      expect(fs.existsSync(path.join(home, '.gemini'))).toBe(false)
      expect(agentsHere(home, cfg).find((a) => a.id === 'gemini')).toMatchObject({ login: true, key: true })
      fs.rmSync(logFile, { force: true })
      const run = acpAgentRunner(ACP_AGENTS.gemini, () => undefined, cfg)
      expect((await collect(run(input({})))).at(-1)).toMatchObject({ type: 'result', ok: true })
      expect(logged().find((m) => m.method === 'initialize')).toMatchObject({ geminiKey: 'AIza-test-key-1234', geminiSettings: env!.GEMINI_CLI_SYSTEM_SETTINGS_PATH })
      // 키를 지우면 다시 그 컴퓨터의 로그인을 따른다
      removeAiKey(cfg, 'gemini')
      expect(acpCommand(ACP_AGENTS.gemini, cfg)?.env).toBeUndefined()
    } finally {
      if (saved === undefined) delete process.env.RW_GEMINI_BIN; else process.env.RW_GEMINI_BIN = saved
      fs.rmSync(cfg, { recursive: true, force: true })
      fs.rmSync(home, { recursive: true, force: true })
    }
  })

  it('앱 도구의 허락 요청은 이름 없이 호출 id만 와도 카드를 열지 않는다 (앱 입구가 판단한다)', async () => {
    const gated: string[] = []
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const ev = await collect(run(input({ prompt: 'APPTOOL', chat: 'c-1', canUseTool: async (tool) => { gated.push(tool); return { allow: false, message: 'no' } } })))
    expect(gated).toEqual([])
    expect(ev).toContainEqual({ type: 'tool', tool: 'mcp__workbench__record_add', input: {}, id: 'm1' })
    expect(ev.at(-1)).toMatchObject({ type: 'result', ok: true })
  })

  it('Codex가 제 설정에서 띄운 커넥터의 도구는 이름을 밝혀 묻고, 이름을 모르는 요청도 명령 없는 읽기로 넘기지 않는다 (12/29)', async () => {
    const gated: unknown[] = []
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const canUseTool = async (tool: string, x: Record<string, unknown>) => { gated.push([tool, x]); return { allow: true as const } }
    const ev = await collect(run(input({ prompt: 'OWNTOOL', canUseTool })))
    expect(ev).toContainEqual({ type: 'tool', tool: 'MCP mail · send', input: { to: 'a' }, id: 'm2' })
    await collect(run(input({ prompt: 'NAMELESS', canUseTool })))
    expect(gated).toEqual([['MCP mail · send', { to: 'a' }], ['Unnamed command', {}]])
  })

  it('새 규약의 에이전트: 모드 · 모델 · 깊이를 설정 칸으로 정하고, 없는 깊이면 답하는 모델을 알린다 (12/29)', async () => {
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const went = async (model: string) => {
      fs.rmSync(logFile, { force: true })
      const ev = await collect(run(input({ sessionId: 's-opt', model })))
      return { set: logged().filter((m) => m.method.startsWith('session/set')).map((m) => [m.method, m.params.configId, m.params.value]), notices: ev.filter((e) => e.type === 'notice') }
    }
    const mode = ['session/set_config_option', 'mode', 'read-only'], big = ['session/set_config_option', 'model', 'big']
    expect(await went('big[high]')).toEqual({ set: [mode, big, ['session/set_config_option', 'effort', 'high']], notices: [] })
    expect(await went('big')).toEqual({ set: [mode, big], notices: [] })
    const no = await went('big[ultra]')
    expect(no.set).toEqual([mode, big])
    expect(no.notices).toEqual([{ type: 'notice', warn: true, model: true, text: '고른 모델을 적용하지 못했습니다: big[ultra] (big: no ultra)\n답하는 모델: big[medium]' }])
  })

  it('설치 파일로 깐 앱: 앱에 든 Codex 연결부를 앱의 node로 띄우고, 앱이 받은 codex를 CODEX_PATH로 (앱 고치기 모드는 옛 이름 auto로)', async () => {
    const saved = { bin: process.env.RW_CODEX_ACP_BIN, js: process.env.RW_CODEX_ACP_JS, codex: process.env.RW_CODEX_BIN }
    const js = path.join(dir, 'vendor-index.js')
    fs.writeFileSync(js, FAKE)
    const codex = path.join(dir, 'codex-own')
    fs.writeFileSync(codex, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    delete process.env.RW_CODEX_ACP_BIN
    process.env.RW_CODEX_ACP_JS = js
    process.env.RW_CODEX_BIN = codex
    try {
      expect(acpCommand(ACP_AGENTS.codex, dir)).toEqual({ file: process.execPath, args: [js], shell: false, env: { CODEX_PATH: codex }, bundled: true })
      // 설정 폴더를 모르면(옛 부르는 곳) 앱에 든 연결부를 보지 않는다
      expect(acpCommand(ACP_AGENTS.codex)?.bundled).toBeUndefined()
      fs.rmSync(logFile, { force: true })
      const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined, dir)
      const ev = await collect(run(input({ appChat: 'x', write: 'notes' })))
      expect(ev.at(-1)).toMatchObject({ type: 'result', ok: true })
      const log = logged()
      expect(log.find((m) => m.method === 'initialize')).toMatchObject({ codexPath: codex, node: process.execPath })
      expect(log.find((m) => m.method === 'session/set_mode')!.params).toEqual({ sessionId: 's-new', modeId: 'auto' })
      const codexRow = agentsHere(dir, dir).find((a) => a.id === 'codex')!
      expect(codexRow).toMatchObject({ installed: true, bundled: true })
      expect(codexRow.install).toBeUndefined()
      // codex를 아직 받지 않았으면 깔리지 않은 것 (깔 명령 대신 「ChatGPT로 연결」). 이 컴퓨터 PATH 밖(Homebrew 등)에 codex가 있으면 그것을 쓴다
      delete process.env.RW_CODEX_BIN
      const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-cfg-'))
      const before = { path: process.env.PATH, home: process.env.CODEX_HOME }
      process.env.PATH = ''
      process.env.CODEX_HOME = empty
      try {
        const machine = codexBin(empty)
        expect(acpCommand(ACP_AGENTS.codex, empty)?.env?.CODEX_PATH).toBe(machine)
        const row = agentsHere(empty, empty).find((a) => a.id === 'codex')!
        expect(row).toMatchObject({ installed: !!machine, bundled: true })
        expect(row.install).toBeUndefined()
      } finally {
        process.env.PATH = before.path
        if (before.home === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = before.home
        fs.rmSync(empty, { recursive: true, force: true })
      }
    } finally {
      for (const [k, v] of [['RW_CODEX_ACP_BIN', saved.bin], ['RW_CODEX_ACP_JS', saved.js], ['RW_CODEX_BIN', saved.codex]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
    }
  })

  it('허락 요청은 앱의 판단으로, 거절하면 거절 선택지를 고른다', async () => {
    const asked: [string, Record<string, unknown>][] = []
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const deny = await collect(run(input({ prompt: 'EDIT', canUseTool: async (tool, i) => { asked.push([tool, i]); return { allow: false, message: 'no' } } })))
    expect(asked).toEqual([['Edit', { file_path: '/r/a.md', old_string: '', new_string: '' }]])
    expect(deny).toContainEqual({ type: 'text', text: 'picked no' })
    const allow = await collect(run(input({ prompt: 'EDIT' })))
    expect(allow).toContainEqual({ type: 'text', text: 'picked yes' })
  })

  it('막은 명령에 에이전트가 차례 취소만 주면, 까닭을 알리고 그 명령 없이 이어 간다 (11/9 피드백 "! cancelled")', async () => {
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const ev = await collect(run(input({ prompt: 'PUSH', canUseTool: async () => ({ allow: false, message: 'Pushing is done by the app.' }) })))
    expect(ev).toContainEqual({ type: 'text', text: 'went on: The app did not run that command: Pushing is done by the app.' })
    expect(ev.at(-1)).toMatchObject({ type: 'result', ok: true })
    // 허락하면 그 명령으로 그대로 끝난다
    const okRun = await collect(run(input({ prompt: 'PUSH' })))
    expect(okRun.at(-1)).toMatchObject({ type: 'result', ok: true })
  })

  it('이어 하기: 같은 세션을 다시 열고(앞 기록 알림은 버림) 안내를 다시 붙이지 않으며, inbox의 지시를 이어 받는다', async () => {
    fs.rmSync(logFile, { force: true })
    const inbox = new Inbox<Turn>()
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const seen: RunEvent[] = []
    const done = (async () => { for await (const e of run(input({ sessionId: 's-old', model: 'm1', inbox }))) { seen.push(e); if (e.type === 'result' && seen.filter((x) => x.type === 'result').length === 1) { inbox.push({ prompt: 'again' }); inbox.close() } } })()
    await done
    expect(seen[0]).toEqual({ type: 'session', id: 's-old' })
    expect(seen.some((e) => e.type === 'text' && e.text.includes('OLD'))).toBe(false)
    expect(seen.filter((e) => e.type === 'result')).toHaveLength(2)
    const log = logged()
    expect(log.find((m) => m.method === 'session/set_model')!.params).toEqual({ sessionId: 's-old', modelId: 'm1' })
    const prompts = log.filter((m) => m.method === 'session/prompt').map((m) => JSON.stringify(m.params.prompt))
    expect(prompts).toHaveLength(2)
    expect(prompts[0]).not.toContain('BRIEF')
  })

  it('다시 열 때의 모델 경고는 답변이 아니라 알림으로, 적용된 모델은 확인한 때만 함께 알린다 (12/28)', async () => {
    fs.rmSync(logFile, { force: true })
    const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
    const go = async (o: Partial<RunInput>) => { const ev = await collect(run(input({ sessionId: 's-old', prompt: 'RESUMED', ...o }))); return { notices: ev.filter((e) => e.type === 'notice'), texts: ev.filter((e) => e.type === 'text') } }
    const WARN = 'This session was recorded with model m1 but is resuming with m0.'
    // 고른 모델을 적용했다: 경고 표시 없이, 답하는 모델을 함께
    const ok = await go({ model: 'm1' })
    expect(ok.texts).toEqual([{ type: 'text', text: 'hello world' }])
    expect(ok.notices).toEqual([{ type: 'notice', text: `${WARN}\n그 뒤 고른 모델을 적용했습니다. 답하는 모델: m1` }])
    expect(logged().find((m) => m.method === 'initialize')!.params.clientCapabilities).toMatchObject({ session: { notices: {} } })
    // 세션을 여는 중(session/load)에 온 경고도 모델을 정한 뒤에 한 번, 답하는 모델과 함께
    expect((await go({ model: 'm1', sessionId: 's-warn', prompt: 'hi' })).notices).toEqual(ok.notices)
    // 적용하지 못했다: 그 까닭과 경고를 그대로
    const bad = await go({ model: 'gone' })
    expect(bad.notices).toEqual([{ type: 'notice', warn: true, model: true, text: '고른 모델을 적용하지 못했습니다: gone (Unknown model gone)' }, { type: 'notice', warn: true, text: WARN }])
    // 기본 모델: 앱이 바꾸지 않았으니 경고가 맞다
    expect((await go({})).notices).toEqual([{ type: 'notice', warn: true, text: WARN }])
  })

  it('실행 파일이 없으면 깔 명령을 알린다', async () => {
    const run = acpAgentRunner(ACP_AGENTS.gemini, () => undefined)
    const was = process.env.RW_GEMINI_BIN
    process.env.RW_GEMINI_BIN = path.join(dir, 'none')
    try { await expect(collect(run(input({})))).rejects.toThrow(/npm i -g @google\/gemini-cli/) } finally { if (was === undefined) delete process.env.RW_GEMINI_BIN; else process.env.RW_GEMINI_BIN = was }
  })
})

describe('앱 MCP HTTP 입구', () => {
  it('열린 열쇠로만 받고, 판단이 막은 도구는 부르지 않는다', async () => {
    const { default: Fastify } = await import('fastify')
    const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js')
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
    const { registerChatMcp } = await import('./agentMcpHttp.js')
    const app = Fastify()
    const called: string[] = []
    const open = registerChatMcp(app, () => {
      const s = new McpServer({ name: 't', version: '1' })
      for (const name of ['note_read', 'note_edit']) s.registerTool(name, { description: name }, async () => { called.push(name); return { content: [{ type: 'text', text: `${name} ok` }] } })
      return s
    })
    expect(open({ gate: async () => ({ allow: true }) })).toBeUndefined() // 아직 듣지 않음
    await app.listen({ port: 0, host: '127.0.0.1' })
    try {
      const m = open({ gate: async (tool) => (tool.endsWith('note_edit') ? { allow: false, message: 'blocked by the app' } : { allow: true }) })!
      const client = new Client({ name: 'codex', version: '1' })
      await client.connect(new StreamableHTTPClientTransport(new URL(m.url)))
      expect((await client.listTools()).tools.map((x) => x.name).sort()).toEqual(['note_edit', 'note_read'])
      expect(await client.callTool({ name: 'note_read', arguments: {} })).toMatchObject({ content: [{ text: 'note_read ok' }] })
      expect(await client.callTool({ name: 'note_edit', arguments: {} })).toMatchObject({ isError: true, content: [{ text: 'blocked by the app' }] })
      expect(called).toEqual(['note_read'])
      await client.close()
      m.close()
      const res = await fetch(m.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
      expect(res.status).toBe(404)
    } finally { await app.close() }
  })
})

describe('대화의 에이전트', () => {
  it('에이전트 프로그램의 알림: 줄로 남기고(길면 자름, 경고 표시 그대로), 쉬는 대화를 도는 중으로 바꾸지 않는다 (12/28)', async () => {
    const { AgentChats } = await import('./agentChats.js')
    const { MAX_TEXT } = await import('./agentChatsStored.js')
    const { vi } = await import('vitest')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-notice-'))
    let late = () => {}
    const rest = new Promise<void>((ok) => { late = ok })
    const codex = async function* (input: RunInput): AsyncIterable<RunEvent> {
      yield { type: 'session', id: 's' }
      yield { type: 'notice', text: 'x'.repeat(MAX_TEXT + 5), warn: true }
      yield { type: 'result', ok: true }
      await rest
      yield { type: 'notice', text: 'late' }
      await new Promise<void>((ok) => { if (input.signal.aborted) ok(); else input.signal.addEventListener('abort', () => ok(), { once: true }) })
    }
    const chats = new AgentChats({ dir, runner: codex, others: { codex }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    try {
      const c = chats.create({ rid: 'p', text: '봐 줘', agent: 'codex' })
      const notices = () => chats.get(c.id).items.filter((x) => x.kind === 'notice')
      await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
      late()
      await vi.waitFor(() => expect(notices()).toHaveLength(2))
      expect(chats.get(c.id).state).toBe('idle')
      expect(notices()).toEqual([{ kind: 'notice', at: expect.any(String), text: 'x'.repeat(MAX_TEXT), warn: true }, { kind: 'notice', at: expect.any(String), text: 'late' }])
    } finally { chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('Codex 대화는 Codex 실행기로, 계획은 수동으로, 안내에서 Claude만의 줄은 뺀다', async () => {
    const { AgentChats } = await import('./agentChats.js')
    const { vi } = await import('vitest')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-agent-'))
    const got: { who: string; input: RunInput }[] = []
    const runner = (who: string) => async function* (input: RunInput): AsyncIterable<RunEvent> { got.push({ who, input }); yield { type: 'session', id: `${who}-s` }; yield { type: 'result', ok: true } }
    const chats = new AgentChats({ dir, runner: runner('claude'), others: { codex: runner('codex') }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {} })
    const c = chats.create({ rid: 'p', text: '봐 줘', agent: 'codex', mode: 'plan' })
    expect(c).toMatchObject({ agent: 'codex', mode: 'ask' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(got[0]!.who).toBe('codex')
    expect(got[0]!.input.brief).not.toContain('TodoWrite')
    expect(got[0]!.input.brief).not.toContain('subagent')
    expect(chats.settings(c.id, { mode: 'plan' }).mode).toBe('ask')
    const d = chats.create({ rid: 'p', text: '봐 줘' })
    await vi.waitFor(() => expect(chats.get(d.id).state).toBe('idle'))
    expect(got[1]!.who).toBe('claude')
    expect(got[1]!.input.brief).toContain('TodoWrite')
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
