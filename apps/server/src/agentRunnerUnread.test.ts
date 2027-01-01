// 일하는 중에 넘긴 지시를 읽었는지 (1/2 피드백): 사용자의 말로 연 차례는 첫 답에만 그 말의 uuid를 붙이고,
// 그 차례가 중간에 읽은 지시의 uuid는 차례 끝의 결과에만 적혀 온다 (sdk.d.ts user_message_uuids). SDK만 가짜다
import os from 'node:os'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { describe, expect, it, vi } from 'vitest'
import { Inbox } from './agentInbox.js'
import type { RunInput, Turn } from './agentRun.js'

type Said = { message: { content: string }; uuid: string }
const sdk = vi.hoisted(() => ({ run: undefined as undefined | ((prompt: AsyncIterable<Said>) => AsyncIterable<unknown>) }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (q: { prompt: AsyncIterable<Said> }) => Object.assign(sdk.run!(q.prompt), { setMaxThinkingTokens: async () => undefined, close: () => undefined }),
}))
vi.mock('./agentSandbox.js', () => ({ readRules: () => [], sandboxForRun: async () => undefined }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))

const { claudeAgentRunner } = await import('./agentRunner.js')

/** 첫 지시의 차례가 도는 중에 지시 하나를 더 넘긴다. 결과를 받은 때에 읽히지 않은 것으로 남은 지시 */
async function leftAfter(end: (uuids: string[]) => object): Promise<string[]> {
  const inbox = new Inbox<Turn>()
  inbox.push({ prompt: '일하는 중에 보낸 말' })
  sdk.run = async function* (prompt) {
    const it = prompt[Symbol.asyncIterator]()
    const first = (await it.next()).value as Said
    yield { type: 'assistant', parent_tool_use_id: null, user_message_uuid: first.uuid, user_message_uuids: [first.uuid], message: { content: [{ type: 'text', text: '시작합니다' }] } }
    const mid = (await it.next()).value as Said
    yield { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: '보내신 말에 답합니다' }] } }
    yield { type: 'result', session_id: 's1', total_cost_usd: 1, num_turns: 2, queued_turn_count: 0, user_message_uuid: first.uuid, ...end([first.uuid, mid.uuid]) }
  }
  let unread: (() => Turn[]) | undefined
  let left: string[] = []
  const input: RunInput = { prompt: '첫 지시', mode: 'ask', model: 'opus', effort: 'medium', cwd: os.tmpdir(), extraDirs: [], brief: '', write: 'read', inbox, control: (c) => { unread = c.unread }, canUseTool: async () => ({ allow: true }), signal: new AbortController().signal }
  for await (const e of claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))(input)) if (e.type === 'result') left = unread!().map((x) => x.prompt)
  return left
}

describe('일하는 중에 넘긴 지시', () => {
  it('잘 끝난 차례의 결과가 읽었다고 알리면 남지 않는다 (새 차례로 다시 보내지 않게)', async () => {
    expect(await leftAfter((uuids) => ({ subtype: 'success', is_error: false, user_message_uuids: uuids }))).toEqual([])
  })
  it('결과가 알리지 않은 지시와 실패한 차례의 지시는 남는다 (잃지 않게)', async () => {
    expect(await leftAfter(([first]) => ({ subtype: 'success', is_error: false, user_message_uuids: [first] }))).toEqual(['일하는 중에 보낸 말'])
    expect(await leftAfter((uuids) => ({ subtype: 'success', is_error: true, result: 'API Error', user_message_uuids: uuids }))).toEqual(['일하는 중에 보낸 말'])
    expect(await leftAfter((uuids) => ({ subtype: 'error_during_execution', is_error: true, user_message_uuids: uuids }))).toEqual(['일하는 중에 보낸 말'])
  })
})
