// 차례 끝 항목별 몫 (12/2): 실행기가 차례 끝에 get_context_usage를 한 번 묻고, 물음이 없거나 던지거나 늦어도 차례는 그대로 끝난다.
// SDK · 격리 · 커넥터 · 지출 기록은 가짜로 바꿔 이 컴퓨터의 설정을 읽거나 쓰지 않는다
import os from 'node:os'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ extra: {} as Record<string, unknown>, asked: 0, messages: [] as unknown[], options: undefined as Record<string, unknown> | undefined }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (o: { options?: Record<string, unknown> }) => (sdk.options = o.options, {
    ...sdk.extra,
    async *[Symbol.asyncIterator]() { for (const m of sdk.messages) yield m },
    setMaxThinkingTokens: async () => undefined,
    interrupt: async () => undefined,
    stopTask: async () => undefined,
    close: () => undefined,
  }),
}))
vi.mock('./agentSandbox.js', () => ({ readRules: () => [], sandboxForRun: async () => undefined }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
vi.mock('./agentSpend.js', () => ({ noteClaudeSpend: () => undefined }))

const { claudeAgentRunner, SEARCH_TOOLS_ON } = await import('./agentRunner.js')

const turn = [
  { type: 'system', subtype: 'init', session_id: 's1' },
  { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'done' }], usage: { input_tokens: 10, cache_read_input_tokens: 80_000, output_tokens: 500 } } },
  { type: 'result', subtype: 'success', is_error: false, duration_ms: 2000, usage: { input_tokens: 10, output_tokens: 500 }, modelUsage: { opus: { contextWindow: 1_000_000 } } },
]
const usage = {
  totalTokens: 86_000, rawMaxTokens: 150_000, maxTokens: 150_000, percentage: 57, autoCompactThreshold: 117_000,
  categories: [{ name: 'Messages', tokens: 56_000, kind: 'used', color: 'x' }, { name: 'Autocompact buffer', tokens: 33_000, kind: 'buffer', color: 'x' }, { name: 'Free space', tokens: 31_000, kind: 'free', color: 'x' }],
  mcpTools: [], agents: [], memoryFiles: [],
}

async function runOnce() {
  const run = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
  const out = []
  for await (const e of run({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd: os.tmpdir(), extraDirs: [], brief: '', write: 'read', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal })) out.push(e)
  return out.find((e) => e.type === 'result')
}

afterEach(() => { sdk.extra = {}; sdk.asked = 0; sdk.messages = [] })

describe('차례 끝 항목별 몫', () => {
  it('차례가 끝나면 summary로 한 번 묻고 결과에 붙인다', async () => {
    sdk.messages = turn
    sdk.extra = { getContextUsage: async (o: { detail?: string }) => { sdk.asked++; expect(o.detail).toBe('summary'); return usage } }
    const r = await runOnce()
    expect(sdk.asked).toBe(1)
    expect(r).toMatchObject({ type: 'result', ok: true, context: { used: 80_510, window: 1_000_000 }, breakdown: { total: 86_000, window: 150_000, threshold: 117_000 } })
  })
  it('물음이 던지거나 SDK에 없어도 차례는 그대로 끝나고 항목별 몫만 없다', async () => {
    sdk.messages = turn
    sdk.extra = { getContextUsage: async () => { throw new Error('unsupported control request') } }
    const r = await runOnce()
    expect(r).toMatchObject({ type: 'result', ok: true, context: { used: 80_510 } })
    expect(r).not.toHaveProperty('breakdown')
    sdk.extra = {}
    sdk.messages = turn
    const r2 = await runOnce()
    expect(r2).toMatchObject({ type: 'result', ok: true })
    expect(r2).not.toHaveProperty('breakdown')
  })
  it('물음이 안 되면 사용자가 보낸 /context의 구조 값을 남긴다', async () => {
    const slash = { model: 'opus', total_tokens: 40_000, raw_max_tokens: 150_000, percentage: 27, categories: [{ name: 'Messages', tokens: 20_000, kind: 'used' }], mcp_tools: [], memory_files: [], agents: [] }
    sdk.messages = [turn[0], { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: '## Context Usage' }] }, context_usage: slash }, ...turn.slice(1)]
    const r = await runOnce()
    expect(r).toMatchObject({ breakdown: { total: 40_000, window: 150_000, parts: [{ key: 'messages', kind: 'used', tokens: 20_000 }] } })
  })
})

// 12/2 피드백 19:17: 이 판의 Claude Code는 Grep · Glob을 기본으로 주지 않아 중앙 안내(Read/Grep/Glob)와 달랐다
describe('찾기 도구', () => {
  it('Grep · Glob은 있을 수 없는 자리로 좁힌 규칙으로만 켠다 (이름만 적으면 어디서든 묻지 않고 허락된다)', async () => {
    sdk.messages = turn
    await runOnce()
    expect(sdk.options?.allowedTools).toEqual(SEARCH_TOOLS_ON)
    expect(SEARCH_TOOLS_ON.map((r) => r.split('(')[0])).toEqual(['Grep', 'Glob'])
    for (const r of SEARCH_TOOLS_ON) expect(r).toMatch(/^\w+\(\/\/rw-tool-switch-no-such-dir\/\*\*\)$/)
  })
})
