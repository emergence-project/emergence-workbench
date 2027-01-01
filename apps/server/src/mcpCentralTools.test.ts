// 중앙 대화의 도구 목록: 프로젝트 제안 · 보내기 카드(12/25 피드백 13:21)와 터미널 읽기(12/24 피드백 09:35 ①)
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { createMcpServer } from './mcp.js'

const toolsOf = async (o: Parameters<typeof createMcpServer>[0], fetch?: typeof globalThis.fetch) => {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', plugins: [], ...(fetch && { fetch }), ...o }).connect(a)
  const c = new Client({ name: 'test', version: '0' })
  await c.connect(b)
  return c
}
const names = async (c: Client) => (await c.listTools()).tools.map((x) => x.name)
const textOf = (r: unknown) => ((r as { content: { text: string }[] }).content[0]?.text ?? '')

describe('중앙 대화의 도구', () => {
  it('중앙은 project_propose · project_send · terminal_read를 받고, 앱 고치기 대화는 두 카드 도구를 받지 않는다', async () => {
    const central = await names(await toolsOf({ central: true }))
    expect(central).toEqual(expect.arrayContaining(['project_propose', 'project_send', 'terminal_read']))
    // 카드는 늘 중앙 대화에 열린다(agentFeedbackCardChats.ts): 앱 고치기 대화가 열면 자기 대화가 아닌 중앙에 뜬다
    const appChat = await names(await toolsOf({ appChat: 'c', chat: 'c' }))
    expect(appChat).not.toContain('project_propose')
    expect(appChat).not.toContain('project_send')
    expect(appChat).toContain('terminal_read')
    // 설정 제안 (명세 139)도 중앙만
    expect(central).toEqual(expect.arrayContaining(['settings_read', 'setting_propose']))
    expect(appChat.filter((x) => x.startsWith('setting_'))).toEqual([])
  })

  it('중앙의 terminal_read는 지금 중앙 대화의 id로 읽고, 중앙 대화가 없으면 읽지 못했다고 답한다', async () => {
    const asked: string[] = []
    let id: string | undefined = 'central-1'
    const f = (async (input: string | URL) => {
      const u = new URL(String(input))
      asked.push(u.pathname + u.search)
      const body = u.pathname === '/api/agent-central' ? { ...(id && { id }), kids: [], app: { id: 'app', title: 'app' } }
        : { ok: true, lines: 1, masked: 1, text: 'token=<masked>' }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const c = await toolsOf({ central: true }, f)
    const r = textOf(await c.callTool({ name: 'terminal_read', arguments: { lines: 5 } }))
    expect(r).toBe('Last 1 terminal lines (1 masked):\ntoken=<masked>')
    expect(asked).toContain('/api/agent-chats/central-1/terminal-read?lines=5')
    id = undefined
    expect(textOf(await c.callTool({ name: 'terminal_read', arguments: {} }))).toMatch(/no central conversation/)
  })
})
