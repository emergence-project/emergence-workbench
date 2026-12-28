// 앱이 다시 켜진 뒤 이어 연 에이전트의 첫 빈 결과 (12/28 피드백): 끊긴 백그라운드 명령의 알림일 뿐이라 차례의 끝으로 세지 않는다.
// 메시지의 차례와 값은 Claude Code 2.1.291을 가짜 API로 끊었다가 이어 열어 받은 것이다
import os from 'node:os'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it, vi } from 'vitest'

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

const result = (o: object) => ({ type: 'result', subtype: 'success', is_error: false, session_id: 's1', total_cost_usd: 2, num_turns: 1, queued_turn_count: 0, ...o })
const said = { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: '시안을 고칩니다' }] } }

/** 이어 연 에이전트가 낸 사건 가운데 글과 차례 끝 */
async function seen(messages: unknown[]) {
  sdk.messages = messages
  const run = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
  const out: string[] = []
  for await (const e of run({ prompt: '카드의 답', sessionId: 's1', mode: 'ask', model: 'opus', effort: 'medium', cwd: os.tmpdir(), extraDirs: [], brief: '', write: 'read', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal })) if (e.type === 'text' || e.type === 'result') out.push(e.type)
  return out
}

describe('백그라운드 일의 알림만 적은 빈 결과', () => {
  it('차례의 끝으로 넘기지 않아, 넘긴 지시의 차례가 끝날 때 한 번만 끝난다', async () => {
    const notice = [{ type: 'system', subtype: 'task_notification', task_id: 'b1', status: 'stopped', summary: '' }, result({ num_turns: 0, result: '', origin: { kind: 'task-notification' } })]
    expect(await seen([...notice, said, result({})])).toEqual(['text', 'result'])
  })
  it('알림을 읽고 모델이 답한 차례, 모델 없이 끝난 명령, 실패는 그대로 차례의 끝이다', async () => {
    const origin = { kind: 'task-notification' }
    expect(await seen([said, result({ origin })])).toEqual(['text', 'result'])
    expect(await seen([result({ num_turns: 0 })])).toEqual(['result'])
    expect(await seen([result({ num_turns: 0, origin, subtype: 'error_during_execution', is_error: true })])).toEqual(['result'])
  })
})
