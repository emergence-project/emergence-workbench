// 실행기가 차례마다 쓴 값(spent)을 세는 길: 이어 연 에이전트의 첫 결과만 앞 세션에서 잇는다. SDK · 격리 · 커넥터는 가짜, 지출 기록은 메모리에만
import os from 'node:os'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ messages: [] as unknown[] }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: () => ({
    async *[Symbol.asyncIterator]() { for (const m of sdk.messages) yield m },
    setMaxThinkingTokens: async () => undefined,
    close: () => undefined,
  }),
}))
vi.mock('./agentSandbox.js', () => ({ readRules: () => [], sandboxForRun: async () => undefined }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))

const { claudeAgentRunner } = await import('./agentRunner.js')
const { setSpendFile } = await import('./agentSpend.js')

const ok = (total: number) => ({ type: 'result', subtype: 'success', is_error: false, session_id: 's1', total_cost_usd: total })
/** 에이전트를 한 번 열어 결과마다 센 몫 */
async function spentOf(messages: unknown[], sessionId?: string) {
  sdk.messages = messages
  const run = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
  const out: (number | undefined)[] = []
  for await (const e of run({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd: os.tmpdir(), extraDirs: [], brief: '', write: 'read', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...(sessionId && { sessionId }) })) if (e.type === 'result') out.push(e.spent)
  return out
}

afterEach(() => setSpendFile(undefined))

describe('차례마다 쓴 값', () => {
  it('다시 켠 뒤 옛 누적값에서 이어 가면 다시 더하지 않고, 그 에이전트 안의 /clear는 새로 센다', async () => {
    setSpendFile(undefined)
    expect(await spentOf([ok(8.5), ok(13.5)])).toEqual([8.5, 5])
    expect(await spentOf([ok(8.5), ok(12), ok(0.5)], 's1')).toEqual([0, 3.5, 0.5])
  })
  it('비용이 0으로 비어 온 실패 결과는 누적값을 0으로 되돌리지 않는다', async () => {
    setSpendFile(undefined)
    expect(await spentOf([ok(5), { type: 'result', subtype: 'error_during_execution', is_error: true, session_id: 's1', total_cost_usd: 0 }])).toEqual([5, 0])
    expect(await spentOf([ok(5.5)], 's1')).toEqual([0.5])
  })
})
