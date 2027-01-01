import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acpAgentRunner, callsOf } from './agentAcp.js'
import type { RunEvent, RunInput, ToolDecision } from './agentChats.js'
import { customSpec } from './agentKinds.js'
import { AGY_ID, agyArgs, agyRepoOk, agySettings, agyToolDoc, repoRuns } from './agyGuard.js'

// 가짜 agy: 받은 인자와 요청을 적고, 거절되면 실제 agy(1.6.4)처럼 글 없이 end_turn으로 끝낸다
const FAKE = String.raw`#!/usr/bin/env node
const fs = require('fs')
const log = (m) => fs.appendFileSync(__dirname + '/log', JSON.stringify(m) + '\n')
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
log({ args: process.argv.slice(2) })
let wait
// 읽기 둘을 함께 청한다: 하나라도 거절되면 허락된 것도 멈추고 글 없이 끝낸다 (12/29 실제 계정에서 본 것)
let left = 0, bad = false, end
const pair = (m) => { bad ||= m.result.outcome.optionId !== 'y'; if (--left === 0) end(bad) }
const update = (u) => send({ method: 'session/update', params: { sessionId: 's', update: u } })
require('readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line)
  if (!m.method) return m.id >= 200 ? pair(m) : wait(m.result)
  log({ method: m.method, params: m.params })
  const reply = (result) => send({ id: m.id, result })
  if (m.method === 'initialize') return reply({ protocolVersion: 1, agentCapabilities: {} })
  if (m.method === 'session/new') return reply({ sessionId: 's', modes: { currentModeId: 'auto', availableModes: [{ id: 'default' }, { id: 'auto' }] } })
  if (m.method !== 'session/prompt') return reply({})
  const text = m.params.prompt[0].text
  const say = (t) => send({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } } } })
  if (text.includes('did not run') && !text.includes('STUBBORN')) { say('went on'); return reply({ stopReason: 'end_turn' }) }
  const files = /READ (.*)/.exec(text)?.[1].split(' ')
  if (files) {
    left = files.length; bad = false
    files.forEach((path, i) => {
      const toolCall = { toolCallId: 'r' + i, kind: 'read', title: 'File', locations: [{ path }], rawInput: { Path: path } }
      update({ sessionUpdate: 'tool_call', ...toolCall, status: 'in_progress' })
      send({ id: 200 + i, method: 'session/request_permission', params: { sessionId: 's', toolCall, options: [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] } })
    })
    const stopped = await new Promise((ok) => { end = ok })
    files.forEach((_, i) => update({ sessionUpdate: 'tool_call_update', toolCallId: 'r' + i, status: stopped ? 'failed' : 'completed' }))
    if (!stopped) say('read all')
    return reply({ stopReason: 'end_turn' })
  }
  const r = await new Promise((ok) => { wait = ok; send({ id: 99, method: 'session/request_permission', params: { sessionId: 's', toolCall: { toolCallId: 't', kind: 'execute', title: 'ls', rawInput: { CommandLine: 'ls' } }, options: [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] } }) })
  if (r.outcome.optionId === 'y') say('ran')
  reply({ stopReason: 'end_turn' })
})
`

describe('Antigravity 대화가 앱의 허락을 지난다 (12/29)', () => {
  let dir = '', repo = '', cfg = ''
  beforeEach(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agy-')))
    repo = path.join(dir, 'repo'); cfg = path.join(dir, 'cfg')
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(cfg)
    fs.writeFileSync(path.join(dir, 'agy'), FAKE, { mode: 0o755 })
    vi.spyOn(os, 'homedir').mockReturnValue(dir)
  })
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }) })
  const put = (rel: string, text: string) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
  const run = async (canUseTool: RunInput['canUseTool'], prompt = 'hi') => {
    const spec = customSpec({ id: AGY_ID, name: 'Antigravity', command: path.join(dir, 'agy'), args: ['acp'] })
    const out: RunEvent[] = []
    for await (const e of acpAgentRunner(spec, () => undefined, cfg)({ prompt, mode: 'ask', model: 'default', effort: 'medium', cwd: repo, extraDirs: [], brief: 'B', write: 'read', canUseTool, signal: new AbortController().signal })) out.push(e)
    return out
  }
  const logged = () => fs.readFileSync(path.join(dir, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args?: string[]; method?: string; params?: Record<string, unknown> })
  const no: ToolDecision = { allow: false, message: 'read-only' }

  it('설정: 허용 규칙을 빼고 모두 묻게 하며, 막기 · 묻기와 나머지는 옮긴다. 사용자의 파일은 그대로다', () => {
    expect(agySettings({ modelProvider: 'gemini', agentMode: 'auto', toolPermission: 'always-proceed', permissions: { allow: ['command(*)'], deny: ['read_file(/k)'], ask: ['command(rm)'] } }))
      .toEqual({ modelProvider: 'gemini', agentMode: '', toolPermission: 'strict', permissions: { deny: ['read_file(/k)'], ask: ['command(rm)'] } })
    const base = path.join(dir, '.gemini/antigravity-cli')
    fs.mkdirSync(base, { recursive: true })
    const mine = '{"permissions":{"allow":["command(*)"]}}'
    fs.writeFileSync(path.join(base, 'settings.json'), mine)
    const args = agyArgs(dir)
    expect(args[0]).toBe('--cli_dir_name')
    expect(JSON.parse(fs.readFileSync(path.join(base, args[1]!, 'settings.json'), 'utf8'))).toEqual({ permissions: {}, toolPermission: 'strict', agentMode: '' })
    expect(fs.readFileSync(path.join(base, 'settings.json'), 'utf8')).toBe(mine)
  })

  it('저장소의 훅 · MCP 서버: 띄우기 전에 묻고, 허락한 내용은 기억하며, 바뀌면 다시 묻는다', async () => {
    let asked = 0
    const input = (cwd: string, d: ToolDecision) => ({ cwd, canUseTool: async () => { asked++; return d } })
    put('AGENTS.md', 'x'); put('.agents/skills/a/SKILL.md', 'x')
    expect(repoRuns(repo)).toBeUndefined() // 규칙과 스킬은 묻지 않는다
    put('.agents/hooks.json', '{}'); put('sub/a.md', '')
    const sub = path.join(repo, 'sub')
    expect(repoRuns(sub)?.files).toEqual([path.join('..', '.agents', 'hooks.json')]) // 저장소의 맨 위까지 본다
    await expect(agyRepoOk(input(repo, no), cfg)).rejects.toThrow('hooks.json')
    await agyRepoOk(input(repo, { allow: true }), cfg)
    await agyRepoOk(input(repo, no), cfg)
    expect(asked).toBe(2)
    put('.agents/hooks.json', '{"p":{}}')
    await expect(agyRepoOk(input(repo, no), cfg)).rejects.toThrow()
    put('.agents/plugins/p/hooks.json', '{}')
    await agyRepoOk(input(repo, { allow: true }), cfg)
    put('.agents/plugins/p/hooks.json', '{"q":{}}')
    await expect(agyRepoOk(input(repo, no), cfg)).rejects.toThrow()
    // 다른 곳을 가리키는 목록은 내용을 다 알 수 없어 기억하지 않는다
    put('.agents/plugins.json', '{}')
    await agyRepoOk(input(repo, { allow: true }), cfg)
    await expect(agyRepoOk(input(repo, no), cfg)).rejects.toThrow()
  })

  it('답을 기다리는 사이 내용이 바뀌면 바뀐 내용으로 다시 묻는다', async () => {
    put('.agents/hooks.json', '{}')
    let asked = 0
    await agyRepoOk({ cwd: repo, canUseTool: async () => { if (++asked === 1) put('.agents/hooks.json', '{"p":{}}'); return { allow: true } } }, cfg)
    expect(asked).toBe(2)
    await agyRepoOk({ cwd: repo, canUseTool: async () => no }, cfg) // 마지막으로 허락한 내용을 기억한다
  })

  it('거절한 저장소에서는 agy를 띄우지 않는다', async () => {
    put('.agents/mcp_config.json', '{}')
    await expect(run(async () => no)).rejects.toThrow('mcp_config.json')
    expect(fs.existsSync(path.join(dir, 'log'))).toBe(false)
  })

  it('묻는 모드로 열고, 거절한 뒤 글 없이 끝나면 까닭을 알려 이어 간다. 그래도 답이 없으면 알린다', async () => {
    const out = await run(async () => no)
    expect(logged()[0]!.args).toEqual(['acp', '--cli_dir_name', 'emergence-workbench'])
    expect(logged().find((m) => m.method === 'session/set_mode')?.params?.modeId).toBe('default')
    expect(out).toContainEqual({ type: 'text', text: 'went on' })
    expect(JSON.stringify(logged().filter((m) => m.method === 'session/prompt').at(-1))).toContain('read-only')
    const mute = await run(async () => ({ allow: false, message: 'STUBBORN' }))
    expect(mute.some((e) => e.type === 'notice' && e.warn)).toBe(true)
    const ran = await run(async () => ({ allow: true }))
    expect(ran).toContainEqual({ type: 'text', text: 'ran' })
    expect(ran.some((e) => e.type === 'notice')).toBe(false)
  })

  it('읽기 여럿을 함께 청해 하나만 거절해도, 뒤의 허락이 거절을 지우지 않고 이어 간다', async () => {
    for (const files of ['/secret /a', '/a /secret', '/a /secret /a']) {
      const out = await run(async (_, input) => (input.file_path === '/secret' ? no : { allow: true }), `READ ${files}`)
      expect(out, files).toContainEqual({ type: 'text', text: 'went on' })
    }
    expect(await run(async () => ({ allow: true }), 'READ /a /b')).toContainEqual({ type: 'text', text: 'read all' })
  })

  it('앱 도구의 설명 파일만 묻지 않고 읽는다', async () => {
    const mcp = path.join(dir, '.gemini/antigravity-cli/mcp'), own = path.join(mcp, 'workbench')
    const file = (f: string) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '{}'); return f }
    const doc = file(path.join(own, 'note_read.json'))
    const asks = [
      file(path.join(mcp, 'mine/note_read.json')), file(path.join(own, 'sub/a.json')), file(path.join(own, 'a.txt')), file(path.join(dir, '.gemini/antigravity-cli/settings.json')),
      `${own}/../../settings.json`, own, path.join(own, 'none.json'), 'note_read.json', '',
    ]
    fs.symlinkSync(path.join(dir, '.gemini/antigravity-cli/settings.json'), path.join(own, 'link.json'))
    fs.symlinkSync(doc, path.join(own, 'near.json'))
    expect(agyToolDoc(doc, 'workbench', dir)).toBe(true)
    for (const f of [...asks, path.join(own, 'link.json'), path.join(own, 'near.json')]) expect(agyToolDoc(f, 'workbench', dir), f).toBe(false)
    const asked: unknown[] = []
    const out = await run(async (_, input) => { asked.push(input.file_path); return { allow: true } }, `READ ${doc} ${asks[0]}`)
    expect(asked).toEqual([asks[0]])
    expect(out).toContainEqual({ type: 'text', text: 'read all' })
    // 폴더가 통째로 다른 곳을 가리키면 묻는다
    fs.rmSync(own, { recursive: true }); fs.symlinkSync(path.join(mcp, 'mine'), own)
    expect(agyToolDoc(doc, 'workbench', dir)).toBe(false)
  })

  it('MCP 호출: 앱 도구는 앱 도구로, 다른 커넥터는 이름을 보이고, 명령은 명령으로', () => {
    const mcp = (ServerName: string, ToolName: string, more = {}) => callsOf({ kind: 'execute', title: `MCP Tool ${ToolName}`, rawInput: { ServerName, ToolName, Arguments: { file: 'n.md' }, ...more } })
    expect(mcp('workbench', 'note_read')).toEqual([{ tool: 'mcp__workbench__note_read', input: { file: 'n.md' }, mcp: true }])
    expect(mcp('mine', 'note_read')).toEqual([{ tool: 'MCP mine · note_read', input: { file: 'n.md' }, foreign: true }])
    expect(mcp('workbench', 'note_read', { CommandLine: 'rm x' })[0]!.tool).toBe('Bash')
  })
})
