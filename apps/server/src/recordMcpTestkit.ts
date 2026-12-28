// 시험 도우미: 대화가 앱 안 MCP의 record_add로 기록을 쓴다 (12/28, recordOrigin.ts). HTTP 본문의 chat만으로는 쓴 대화로 보지 않으므로 실제 길로 쓴다.
// 쓰는 시험은 agentMcpHttp.js의 registerChatMcp를 가로채 앱이 대화에 주는 서버(mcpFor)를 catchMcp로 받아 둔다
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type * as Http from './agentMcpHttp.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
let made: Make | undefined

/** vi.mock('./agentMcpHttp.js', async (orig) => (await import('./recordMcpTestkit.js')).catchMcp(await orig())) */
export const catchMcp = (real: typeof Http): typeof Http => ({ ...real, registerChatMcp: (app, make) => { made = make; return real.registerChatMcp(app, make) } })

/** 대화가 프로젝트 기록에 쓴다. app이면 앱 고치기 대화가 받는 서버로. 쓴 기록의 id를 준다 */
export async function recordAdd(chat: string, project: string, o: { kind?: '메모' | '질문'; text?: string; app?: boolean } = {}): Promise<string> {
  const [a, b] = InMemoryTransport.createLinkedPair(), client = new Client({ name: 'claude-code', version: '0' })
  await (o.app ? made!(chat) : made!(undefined, false, chat)).connect(a)
  await client.connect(b)
  try {
    const r = await client.callTool({ name: 'record_add', arguments: { project, target: 'project', kind: o.kind ?? '메모', text: o.text ?? '확인함' } })
    const said = (r.content as { text: string }[])[0]!.text, id = /^Added \S+ (c-[\w-]+) on /.exec(said)?.[1]
    if (!id) throw new Error(said)
    return id
  } finally { await client.close() }
}
