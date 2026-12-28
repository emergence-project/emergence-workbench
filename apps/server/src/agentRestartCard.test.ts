// 앱이 다시 켜진 뒤 시안 카드의 답으로 이어 가기 (12/28 피드백): 대화 관리자와 Claude 실행기를 함께 돌려 처음부터 끝까지 본다. SDK만 가짜다.
// 이어 연 SDK는 끊긴 백그라운드 명령의 알림만 적은 빈 결과를 먼저 내고, 그 뒤에 카드의 답을 읽는다 (agentRunnerNotice.test.ts의 메시지 차례)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { afterEach, describe, expect, it, vi } from 'vitest'

type Said = { message: { content: string }; uuid: string }
type Query = { prompt: AsyncIterable<Said>; options: { resume?: string; cwd: string; abortController: AbortController } }
const sdk = vi.hoisted(() => ({ run: undefined as undefined | ((q: Query) => AsyncIterable<unknown>) }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (q: Query) => Object.assign(sdk.run!(q), { setMaxThinkingTokens: async () => undefined, interrupt: async () => undefined, close: () => undefined }),
}))
vi.mock('./agentSandbox.js', async (load) => ({ ...(await load<object>()), readRules: () => [], sandboxForRun: async () => undefined }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))

const { claudeAgentRunner } = await import('./agentRunner.js')
const { CentralChats } = await import('./agentCentral.js')
const { sampleAppWork } = await import('./appWorktree.js')

const REPORT = '고친 시안입니다\n\n## 보고\n- 결론: 답대로 고침'
const result = (o: object = {}) => ({ type: 'result', subtype: 'success', is_error: false, session_id: 's1', total_cost_usd: 1, num_turns: 1, queued_turn_count: 0, ...o })
const said = (text: string, uuid: string) => ({ type: 'assistant', parent_tool_use_id: null, user_message_uuids: [uuid], message: { content: [{ type: 'text', text }] } })

describe('앱이 다시 켜진 뒤 시안 카드에 답하기', () => {
  const dirs: string[] = []
  const all: InstanceType<typeof CentralChats>[] = []
  afterEach(async () => {
    for (const c of all.splice(0)) c.stopAll()
    await new Promise((r) => setTimeout(r, 50))
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
  })
  const open = (dir: string) => {
    const chats = new CentralChats({ dir, runner: claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' })), limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app: sampleAppWork(path.join(dir, 'wt')), settings: () => DEFAULT_AGENT_SETTINGS })
    chats.wakeMs = 60_000
    all.push(chats)
    return chats
  }

  it('답을 읽기 전에 온 빈 결과로 차례를 끝내거나 보고를 부탁하지 않고, 그 답대로 일을 잇는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-restart-card-'))
    dirs.push(dir)
    /** 이어 연 에이전트가 읽은 말 */
    const read: string[] = []
    let chats = open(dir)
    sdk.run = async function* ({ prompt, options }) {
      yield { type: 'system', subtype: 'init', session_id: 's1' }
      if (options.resume) {
        yield { type: 'system', subtype: 'task_notification', task_id: 'b1', status: 'stopped', summary: '' }
        yield result({ num_turns: 0, result: '', origin: { kind: 'task-notification' } })
        await new Promise((r) => setTimeout(r, 30)) // 앱이 차례 끝으로 셌다면 이 사이에 보고를 부탁한다
      }
      for await (const m of prompt) {
        if (options.resume) read.push(m.message.content)
        else if (m.message.content.includes('[card]')) {
          fs.mkdirSync(path.join(options.cwd, 'mockups'), { recursive: true })
          fs.writeFileSync(path.join(options.cwd, 'mockups', 'a.png'), 'png')
          chats.mockupAsk(path.basename(options.cwd), { mockups: ['a'] })
          await new Promise<void>((r) => options.abortController.signal.addEventListener('abort', () => r(), { once: true })) // 답을 기다리는 중에 앱이 꺼진다
          return
        }
        yield said(REPORT, m.uuid)
        yield result()
      }
    }
    chats.talk('시작')
    const kid = await chats.openKid({ role: 'app', title: '시안', task: '[card]' })
    await vi.waitFor(() => expect(chats.get(kid.id).state).toBe('waiting'))
    chats.stopAll()
    await new Promise((r) => setTimeout(r, 50))

    chats = open(dir)
    chats.resumeRestarted()
    const card = chats.get(kid.id).items.find((i): i is Extract<ChatItem, { kind: 'ask' }> => i.kind === 'ask' && !!i.mockup)!
    expect(card.answer).toBeUndefined()
    const before = chats.get(kid.id).items.length
    chats.answer(kid.id, card.id, 'deny', { note: '머리줄을 줄여 줘' })
    await vi.waitFor(() => expect(chats.get(kid.id).items.at(-1)?.kind).toBe('result'))
    await new Promise((r) => setTimeout(r, 60))

    expect(read).toHaveLength(1)
    expect(read[0]).toContain('머리줄을 줄여 줘')
    expect(chats.get(kid.id).items.slice(before).map((i) => i.kind)).toEqual(['user', 'text', 'result'])
    expect(chats.get(kid.id).state).toBe('idle')
  })
})
