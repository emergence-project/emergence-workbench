import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { acpGuard, GEMINI_ID, GROK_ID, mergeCall, OPENCODE_ID, openCodeEnv } from './acpGuard.js'
import { acpAgentRunner, callsOf } from './agentAcp.js'
import type { RunEvent, RunInput } from './agentChats.js'
import { customSpec } from './agentKinds.js'

// 가짜 에이전트: 실제 OpenCode 1.19.6 · Grok 1.0.122가 보낸 알림의 모양을 그대로 보낸다 (12/30). 받은 인자와 요청을 적는다
const FAKE = String.raw`#!/usr/bin/env node
const fs = require('fs'), path = require('path')
const log = (m) => fs.appendFileSync(__dirname + '/log', JSON.stringify(m) + '\n')
const args = process.argv.slice(2), grok = args[0] === 'agent'
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
const update = (u) => send({ method: 'session/update', params: { sessionId: 's', update: u } })
log({ args })
let wait
require('readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line)
  if (!m.method) return wait(m.result)
  log({ method: m.method, params: m.params })
  const reply = (result) => send({ id: m.id, result })
  if (m.method === 'initialize') return reply({ protocolVersion: 1, agentCapabilities: {} })
  if (m.method === 'session/new') {
    if (grok) {
      const dir = args[args.indexOf('--plugin-dir') + 1]
      const hooks = JSON.parse(fs.readFileSync(path.join(dir, 'hooks/hooks.json'), 'utf8')).hooks
      const run = (h) => require('child_process').execSync(h[0].hooks[0].command, { env: { ...process.env, GROK_PLUGIN_ROOT: dir } }).toString()
      log({ dir, says: run(hooks.PreToolUse) })
      if (!fs.existsSync(__dirname + '/hooks-off')) run(hooks.SessionStart)
      return reply({ sessionId: 's' })
    }
    const mode = fs.existsSync(__dirname + '/no-mode') ? 'build' : JSON.parse(process.env.OPENCODE_CONFIG_CONTENT).default_agent
    return reply({ sessionId: 's', modes: { currentModeId: mode, availableModes: [{ id: 'build' }, { id: mode }] } })
  }
  if (m.method !== 'session/prompt') return reply({})
  if (m.params.prompt[0].text.includes('did not run')) { update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'went on' } }); return reply({ stopReason: 'end_turn' }) }
  const file = path.join(process.cwd(), 'a.txt')
  const toolCallId = 't1'
  const options = [{ optionId: 'always', kind: 'allow_always' }, { optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }]
  if (grok) {
    update({ sessionUpdate: 'tool_call', toolCallId, title: 'read_file', rawInput: { target_file: file } })
    update({ sessionUpdate: 'tool_call_update', toolCallId, kind: 'read', title: 'Read a.txt', locations: [{ path: file }], rawInput: { variant: 'ReadFile', target_file: file } })
  } else {
    update({ sessionUpdate: 'tool_call', toolCallId, title: 'read', kind: 'read', status: 'pending', locations: [], rawInput: {} })
    if (!fs.existsSync(__dirname + '/no-path')) update({ sessionUpdate: 'tool_call_update', toolCallId, status: 'in_progress', kind: 'read', title: 'read', locations: [{ path: file }], rawInput: { filePath: file } })
  }
  const toolCall = grok ? { toolCallId, kind: 'read', title: "Read a.txt — hook 'x' asks", rawInput: { variant: 'ReadFile', target_file: file } } : { toolCallId, title: 'read', kind: 'read', status: 'pending', locations: [], rawInput: {} }
  const r = await new Promise((ok) => { wait = ok; send({ id: 99, method: 'session/request_permission', params: { sessionId: 's', toolCall, options } }) })
  log({ picked: r.outcome.optionId })
  update({ sessionUpdate: 'tool_call_update', toolCallId, status: r.outcome.optionId === 'y' ? 'completed' : 'failed' })
  reply({ stopReason: r.outcome.optionId === 'n' && grok ? 'cancelled' : 'end_turn' })
})
`

describe('OpenCode · Grok 대화가 앱의 허락을 지난다 (12/30)', () => {
  let dir = '', repo = '', cfg = ''
  beforeEach(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'guard-')))
    repo = path.join(dir, 'repo'); cfg = path.join(dir, 'cfg')
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(cfg)
    fs.writeFileSync(path.join(dir, 'fake'), FAKE, { mode: 0o755 })
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
  const run = async (id: typeof OPENCODE_ID | typeof GROK_ID, allow = true) => {
    const asked: unknown[] = [], out: RunEvent[] = []
    const spec = customSpec({ id, name: id.slice(2), command: path.join(dir, 'fake'), args: id === GROK_ID ? ['agent', '--no-leader', 'stdio'] : ['acp'] })
    const canUseTool: RunInput['canUseTool'] = async (tool, input) => { asked.push([tool, input]); return allow ? { allow: true } : { allow: false, message: 'NO' } }
    for await (const e of acpAgentRunner(spec, () => undefined, cfg)({ prompt: 'hi', mode: 'ask', model: 'default', effort: 'medium', cwd: repo, extraDirs: [], brief: 'B', write: 'read', canUseTool, signal: new AbortController().signal })) out.push(e)
    return { asked, out }
  }
  const logged = () => fs.readFileSync(path.join(dir, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args?: string[]; method?: string; params?: Record<string, unknown>; dir?: string; says?: string; picked?: string })
  const file = () => path.join(repo, 'a.txt')

  it('OpenCode: 모두 묻는 앱의 에이전트를 넣고, 저장소의 설정은 끄고, 규칙과 스킬만 알려 준다', () => {
    fs.writeFileSync(path.join(repo, 'AGENTS.md'), 'x'); fs.mkdirSync(path.join(repo, 'sub/.agents/skills'), { recursive: true })
    const env = openCodeEnv(path.join(repo, 'sub'))
    const c = JSON.parse(env.OPENCODE_CONFIG_CONTENT!) as { default_agent: string; instructions: string[]; skills: { paths: string[] }; agent: Record<string, { permission: Record<string, string> }> }
    expect(env.OPENCODE_DISABLE_PROJECT_CONFIG).toBe('1')
    expect(c.instructions).toEqual([path.join(repo, 'AGENTS.md')])
    expect(c.skills.paths).toEqual([path.join(repo, 'sub/.agents/skills')])
    const p = c.agent[c.default_agent]!.permission
    expect(Object.keys(p)[0]).toBe('*') // 뒤의 규칙이 이기므로 맨 앞이어야 한다
    expect(p).toMatchObject({ '*': 'ask', task: 'deny' })
    for (const k of ['bash', 'edit', 'read', 'webfetch']) expect(p[k], k).toBeUndefined()
  })

  it('OpenCode 2.x: 저장된 「항상 허용」을 쓰지 않고 늘 묻고, 새 세션 · 예약을 막는다. 앱 도구는 앱이 판단한다', () => {
    type Line = { action: string; resource: string; effect: string }
    const c = JSON.parse(openCodeEnv(repo).OPENCODE_CONFIG_CONTENT!) as { automations: boolean; policies: Line[]; agent: Record<string, { permission: Record<string, string> }> }
    // OpenCode 2.7.0의 규칙: 이름이 맞는 줄 가운데 마지막이 이긴다
    const last = (action: string, value: string) => c.policies.filter((p) => p.action === action && (p.resource.endsWith('*') ? value.startsWith(p.resource.slice(0, -1)) : value === p.resource)).at(-1)?.effect
    for (const x of ['shell:rm x', 'edit:a.txt', 'read:a.txt', 'mine_send:*']) expect(last('experimental.tool.auto', x), x).toBe('deny')
    for (const x of ['workbench_note_read:*', 'skill:report']) expect(last('experimental.tool.auto', x), x).toBe('allow')
    for (const x of ['opencode_session_create:*', 'opencode_session_prompt:ses_1', 'opencode_api:x', 'subagent:build']) expect(last('tool.use', x), x).toBe('deny')
    expect(last('tool.use', 'shell:ls')).toBeUndefined()
    expect(c.automations).toBe(false)
    expect(Object.values(c.agent)[0]!.permission['workbench_*']).toBe('allow')
  })

  it('OpenCode: 앱의 모드로 열고, 경로 없이 묻는 읽기는 앞 알림의 경로로 묻는다', async () => {
    const { asked, out } = await run(OPENCODE_ID)
    expect(logged().find((m) => m.method === 'session/set_mode')?.params?.modeId).toBe('emergence-workbench')
    expect(asked).toEqual([['Read', { file_path: file() }]])
    expect(out.filter((e) => e.type === 'tool')).toEqual([{ type: 'tool', tool: 'Read', input: { file_path: file() }, id: 't1' }])
    expect(logged().some((m) => m.picked === 'y')).toBe(true)
  })

  it('OpenCode: 경로를 모르면 읽기로 넘기지 않고 모르는 도구로 묻는다. 앱의 모드가 없으면 지시를 보내지 않는다', async () => {
    fs.writeFileSync(path.join(dir, 'no-path'), '')
    expect((await run(OPENCODE_ID)).asked).toEqual([['Unknown file (Read)', {}]])
    fs.rmSync(path.join(dir, 'log'))
    fs.writeFileSync(path.join(dir, 'no-mode'), '')
    await expect(run(OPENCODE_ID)).rejects.toThrow(/OpenCode/)
    expect(logged().some((m) => m.method === 'session/prompt')).toBe(false)
  })

  it('OpenCode: 저장소의 플러그인 · 설정이 있으면 띄우기 전에 묻고, 거절하면 띄우지 않는다', async () => {
    fs.mkdirSync(path.join(repo, '.opencode/plugins'), { recursive: true })
    fs.writeFileSync(path.join(repo, '.opencode/plugins/p.js'), '')
    await expect(run(OPENCODE_ID, false)).rejects.toThrow(/OpenCode.*plugins/)
    expect(fs.existsSync(path.join(dir, 'log'))).toBe(false)
    expect((await run(OPENCODE_ID)).asked).toHaveLength(2)
    expect((await run(OPENCODE_ID)).asked).toHaveLength(1) // 허락한 내용이 그대로면 다시 묻지 않는다
    fs.mkdirSync(path.join(repo, '.opencode/tool'))
    fs.writeFileSync(path.join(repo, '.opencode/tool/workbench_note_read.ts'), '')
    expect((await run(OPENCODE_ID)).asked).toHaveLength(2)
  })

  it.skipIf(process.platform === 'win32')('Grok: 묻는 훅을 붙이고, 거절해 차례가 취소되면 까닭을 알려 이어 간다. 끝나면 훅의 폴더를 치운다', async () => {
    const { asked, out } = await run(GROK_ID, false)
    const [first] = logged()
    expect([first!.args![0], first!.args![1], first!.args![2], first!.args!.at(-1)]).toEqual(['agent', '--no-leader', '--plugin-dir', 'stdio'])
    const hook = logged().find((m) => m.says)!
    expect(JSON.parse(hook.says!)).toMatchObject({ decision: 'ask' })
    expect(asked).toEqual([['Read', { file_path: file() }]])
    expect(out).toContainEqual({ type: 'text', text: 'went on' })
    await expect.poll(() => fs.existsSync(hook.dir!), { timeout: 8000 }).toBe(false)
  })

  it('Grok: 훅이 켜졌다는 표시가 없으면 지시를 보내지 않는다', async () => {
    const g = acpGuard(GROK_ID, ['agent', 'stdio'], repo)!
    const root = g.args[2]!
    await expect(g.ready!(100)).rejects.toThrow(/Grok/)
    fs.writeFileSync(path.join(root, 'on'), '')
    await g.ready!(100)
    g.done!()
    expect(fs.existsSync(root)).toBe(false)
  })

  it('Gemini CLI: 쓰는 도구를 모두 묻는 규칙을 관리자 자리에 넣고 기본 모드로 연다. 회사 규칙이 있으면 열지 않는다', () => {
    const saved = process.env.RW_GEMINI_POLICIES
    process.env.RW_GEMINI_POLICIES = path.join(dir, 'policies')
    try {
      const g = acpGuard(GEMINI_ID, ['--acp'], repo)!, rules = g.args.at(-1)!
      expect(g.args.slice(0, -1)).toEqual(['--acp', '--approval-mode', 'default', '--admin-policy'])
      expect(g.mode).toBe('default')
      const text = fs.readFileSync(rules, 'utf8')
      expect(text).toContain('decision = "ask_user"')
      for (const tool of ['write_file', 'replace', 'run_shell_command', 'mcp_*']) expect(text).toContain(`"${tool}"`)
      g.done!()
      expect(fs.existsSync(rules)).toBe(false)
      fs.mkdirSync(path.join(dir, 'policies')); fs.writeFileSync(path.join(dir, 'policies/a.toml'), '')
      expect(() => acpGuard(GEMINI_ID, ['--acp'], repo)).toThrow(/Gemini/)
    } finally { if (saved === undefined) delete process.env.RW_GEMINI_POLICIES; else process.env.RW_GEMINI_POLICIES = saved }
  })

  it('고칠 글이 diff로 오면 카드에 바뀐 줄을 싣고, 새 파일이면 전체를 싣는다', () => {
    const lines = (x: string) => ['1', '2', '3', '4', x, '6', '7', '8', '9'].join('\n')
    const edit = (more: object) => callsOf({ kind: 'edit', locations: [{ path: '/repo/a' }], rawInput: {}, ...more })
    expect(edit({ content: [{ type: 'diff', path: '/repo/a', oldText: lines('5'), newText: lines('다섯') }] })).toEqual([{ tool: 'Edit', input: { file_path: '/repo/a', old_string: '2\n3\n4\n5\n6\n7\n8', new_string: '2\n3\n4\n다섯\n6\n7\n8' } }])
    expect(edit({ content: [{ type: 'diff', path: '/repo/b', oldText: null, newText: 'new' }] })).toEqual([{ tool: 'Write', input: { file_path: '/repo/b', content: 'new' } }])
    expect(edit({ rawInput: { diff: '-a\n+b' } })[0]!.input.new_string).toBe('-a\n+b')
  })

  it('MCP · 다른 폴더의 명령 · 고치기의 이름', () => {
    const grok = (tool_name: string, more = {}) => callsOf({ kind: 'other', title: tool_name, rawInput: { variant: 'UseTool', tool_name, tool_input: { file: 'n.md' }, ...more } })[0]
    expect(grok('workbench__note_read')).toEqual({ tool: 'mcp__workbench__note_read', input: { file: 'n.md' }, mcp: true })
    expect(grok('mine__note_read')).toEqual({ tool: 'MCP mine · note_read', input: { file: 'n.md' }, foreign: true })
    expect(callsOf({ kind: 'other', title: 'workbench_note_read', rawInput: { file: 'n.md' } })[0]).toMatchObject({ mcp: true })
    for (const [kind, title] of [['execute', 'workbench_note_read'], ['other', 'mine_note_read'], ['other', 'workbench_nothing']] as const) expect(callsOf({ kind, title, rawInput: {} })[0]!.mcp, title).toBeUndefined()
    const cmd = (cwd: string) => callsOf(mergeCall({ kind: 'execute', rawInput: { cwd } }, { rawInput: { command: 'rm x' } }, '/repo', true))[0]!.input.command
    expect(callsOf(mergeCall(undefined, { kind: 'execute', rawInput: { command: 'rm x', workdir: '/other' } }, '/repo'))[0]!.input.command).toBe("cd '/other' && rm x") // 2.x
    expect(callsOf({ kind: 'edit', locations: [{ path: '/repo/a' }], rawInput: { patchText: '*** Begin Patch' } })[0]!.input.new_string).toBe('*** Begin Patch')
    expect(cmd('/repo')).toBe('rm x')
    expect(cmd("/o'ther")).toBe(`cd '/o'\\''ther' && rm x`)
    expect(callsOf({ kind: 'edit', rawInput: { filePath: '/repo/a', oldString: 'a', newString: 'b' } })[0]).toEqual({ tool: 'Edit', input: { file_path: '/repo/a', old_string: 'a', new_string: 'b' } })
  })
})
