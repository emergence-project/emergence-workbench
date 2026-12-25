// 명세 138 PR 1: 폴더 밖이라 막힌 답에 붙이는 한 줄과, 실행기가 벽이 선 대화에만 그것과 읽기 벽을 넘기는가. SDK · 격리 · 벽 만들기는 가짜다.
// 실제 Claude Code가 이 훅의 말을 모델에게 넘기는지는 .agents/notes/2026-12-25-spec-138-read-walls.md의 방법으로 따로 돌려 본다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { HookCallbackMatcher, HookInput, Options } from '@anthropic-ai/claude-agent-sdk'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Wall } from './envFolders.js'
import type { RunEvent } from './agentRun.js'

const seen = vi.hoisted(() => ({ options: undefined as Options | undefined, cache: undefined as string | undefined, wall: undefined as Wall | undefined, up: true, text: '' }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (o: { options?: Options }) => (seen.options = o.options, {
    async *[Symbol.asyncIterator]() {
      yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: seen.text }] } }
      yield { type: 'result', subtype: 'success', is_error: false, duration_ms: 1, usage: {}, modelUsage: {} }
    },
    setMaxThinkingTokens: async () => undefined, interrupt: async () => undefined, stopTask: async () => undefined, close: () => undefined,
  }),
}))
vi.mock('./agentSandbox.js', async (load) => ({ ...await load<typeof import('./agentSandbox.js')>(), readRules: () => [], sandboxForRun: async () => ({ enabled: true, failIfUnavailable: seen.up }) }))
vi.mock('./envFolders.js', async (load) => ({ ...await load<typeof import('./envFolders.js')>(), wallForRun: async (_i: unknown, _c: string, _s: string, cache?: string) => { seen.cache = cache; return seen.wall } }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
vi.mock('./agentSpend.js', () => ({ noteClaudeSpend: () => undefined }))

const { claudeAgentRunner } = await import('./agentRunner.js')
const { WALL_LINE, wallHooks } = await import('./agentWallNotice.js')

describe.skipIf(process.platform === 'win32')('막힌 답의 한 줄 (명세 138)', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-notice-'))), cwd = path.join(tmp, 'p'), lib = path.join(tmp, 'lib')
  for (const d of [cwd, lib, path.join(tmp, 'config')]) fs.mkdirSync(d)
  afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true }) })
  // 격리된 대화에서 돌려도 같게: 밖에서 물려받은 임시 폴더를 지운다
  beforeEach(() => { vi.stubEnv('CLAUDE_CODE_TMPDIR', undefined); vi.stubEnv('RW_CONFIG_DIR', path.join(tmp, 'config')); vi.stubEnv('RW_AGENT_CACHE_DIR', path.join(tmp, 'cache')); Object.assign(seen, { options: undefined, cache: undefined, wall: undefined, up: true, text: 'cat: /x: Operation not permitted' }) })

  const base = { session_id: 's', transcript_path: '', cwd, tool_use_id: 'x' }
  const call = async (m: HookCallbackMatcher, h: HookInput) => {
    const r = await m.hooks[0]!(h, 'x', { signal: new AbortController().signal })
    return 'hookSpecificOutput' in r && r.hookSpecificOutput && 'additionalContext' in r.hookSpecificOutput ? r.hookSpecificOutput.additionalContext : undefined
  }

  it('읽기 도구: 폴더 밖을 읽으려 할 때만 알리고, 막거나 허락하지는 않는다', async () => {
    const { before } = wallHooks(cwd, [lib])
    const ask = (tool_name: string, tool_input: object) => call(before, { ...base, hook_event_name: 'PreToolUse', tool_name, tool_input })
    fs.symlinkSync(tmp, path.join(cwd, 'out'))
    for (const p of [path.join(tmp, 'far/a'), '~/x', '../far/a', path.join(cwd, 'out/far')]) expect(await ask('Read', { file_path: p }), p).toBe(WALL_LINE)
    expect(await ask('Glob', { pattern: `${tmp}/far/**/*.md` })).toBe(WALL_LINE)
    for (const p of [path.join(cwd, 'a'), path.join(lib, 'b'), 'a/b']) expect(await ask('Read', { file_path: p }), p).toBeUndefined()
    expect(await ask('Grep', { pattern: 'x' })).toBeUndefined()
    const r = await before.hooks[0]!({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/x' } }, 'x', { signal: new AbortController().signal })
    expect(JSON.stringify(r)).not.toContain('permissionDecision')
  })
  it('셸: 격리가 막은 답이면 실패했든 아니든 알리고, 다른 실패에는 알리지 않는다', async () => {
    const { after } = wallHooks(cwd, [lib])
    const done = (text: string) => call(after, { ...base, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: {}, tool_response: { stdout: text, stderr: '' } })
    const failed = (error: string) => call(after, { ...base, hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: {}, error })
    for (const x of ['cat: a: Operation not permitted', 'PermissionError: [Errno 1] Operation not permitted', "EPERM: operation not permitted, open 'a'"]) { expect(await done(x)).toBe(WALL_LINE); expect(await failed(x)).toBe(WALL_LINE) }
    for (const x of ['ok', 'cat: a: No such file or directory', 'Exit code 1']) { expect(await done(x)).toBeUndefined(); expect(await failed(x)).toBeUndefined() }
  })

  const run = async (over: object = {}) => {
    const out: RunEvent[] = [], start = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
    for await (const e of start({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd, extraDirs: [lib], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...over })) out.push(e)
    return { o: seen.options!, text: out.flatMap((e) => (e.type === 'toolDone' ? [e.text] : []))[0]! }
  }
  const wall: Wall = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [lib, '/x/w'], rules: ['Read(//x)'], open: [cwd, lib], write: [] }

  it('벽이 선 대화: 읽기 벽 · 훅 · 도구 캐시를 넘기고, 사용자가 보는 명령 결과에도 한 줄을 붙인다', async () => {
    seen.wall = wall
    const { o, text } = await run()
    expect(o.additionalDirectories).toEqual(wall.dirs)
    expect(o.settings).toEqual({ permissions: { blockReadsOutsideWorkingDirectories: true } })
    expect(Object.keys(o.hooks ?? {}).sort()).toEqual(['PostToolUse', 'PostToolUseFailure', 'PreToolUse'])
    expect(seen.cache).toBeDefined(); expect(seen.cache).toBe(o.env!.RW_LEAN_DIR)
    expect(text).toMatch(/Operation not permitted\n.*(환경|Environments)/)
    seen.text = 'ok'; expect((await run()).text).toBe('ok')
  })
  it('격리를 띄우지 못하거나 벽이 없는 대화는 전과 같다: 읽기 벽도 벽 훅도 없고, 결과를 바꾸지 않는다 (C8)', async () => {
    for (const [w, up] of [[undefined, true], [wall, false]] as const) {
      Object.assign(seen, { wall: w, up })
      const { o, text } = await run()
      expect(o.additionalDirectories).toEqual([lib]); expect(o.settings).toBeUndefined(); expect(o.hooks?.PreToolUse).toBeUndefined(); expect(o.hooks?.PostToolUseFailure).toBeUndefined()
      expect(o.hooks?.PostToolUse?.map((m) => m.matcher)).toEqual(['ExitPlanMode']) // 카드 없이 지나간 계획의 알림만 (12/25)
      expect(o.disallowedTools).not.toContain('Read(//x)'); expect(o.env!.CLAUDE_CODE_TMPDIR).toBeUndefined()
      expect(text).toBe(seen.text)
    }
    expect(Object.keys((await run({ appChat: 'c' })).o.hooks ?? {})).toEqual(['PostToolUse'])
  })
})
