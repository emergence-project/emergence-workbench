// 터미널 읽기 (12/14 피드백 19:34 2단계 안 A): 앱 안 대화가 그 프로젝트의 터미널 최근 출력을 묻지 않고 읽는다 (mcpChats.ts에서 나눔).
// 열쇠 · 토큰 · 이메일 꼴은 서버가 가려서 주고, 대화에 「터미널 출력 n줄 읽음 · 가린 줄 m」이 남는다 (routes/terminal.ts)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { TerminalRead } from '@rw/core/contract/terminal'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })

/**
 * chat: 읽는 대화의 id. 없으면 중앙 대화 (12/24 피드백 09:35 ①): 지금 중앙 대화의 id를 그때그때 물어,
 * 중앙 화면에서 연 터미널(rid _central, 앱 저장소에서 연 것)을 읽는다. 가림 · 읽은 기록 · 다른 컴퓨터의 터미널은 같다
 */
export function registerTerminalRead(server: McpServer, get: (url: string) => Promise<Reply>, ro: { readonly readOnlyHint: true; readonly openWorldHint: false }, chat?: string): void {
  const chatId = async (): Promise<string | Text> => {
    if (chat) return encodeURIComponent(chat)
    const r = await get('/api/agent-central')
    if (!r.ok) return r.error
    const id = z.object({ id: z.string().optional() }).passthrough().parse(r.body).id
    return id ? encodeURIComponent(id) : text('Not read: there is no central conversation yet.')
  }
  server.registerTool('terminal_read', {
    title: 'Read the terminal',
    description: `Read the latest output of the terminal the user opened ${chat ? 'for this conversation\'s project in the app (right sidebar › 터미널)' : 'on the central screen (right sidebar › 터미널, opened in the app repository)'}, on this computer or on another computer of the user connected to this server (the one used last; the answer names the other computer, whose folders and files are not the ones here), for example the result of a git push the user ran there. Use it instead of asking the user to paste terminal output. Keys, tokens and emails come masked; the conversation shows a line saying how many lines you read and how many were masked. When the user speaks of what is in the terminal, read it right away. If it says it could not read, tell the user why and ask them to paste the output.`,
    inputSchema: { lines: z.number().int().min(1).max(500).optional().describe('How many of the last lines (default 80)') },
    annotations: ro,
  }, async ({ lines }) => {
    const id = await chatId()
    if (typeof id !== 'string') return id
    const r = await get(`/api/agent-chats/${id}/terminal-read${lines ? `?lines=${lines}` : ''}`)
    if (!r.ok) return r.error
    const b = TerminalRead.parse(r.body)
    return text(b.ok ? `Last ${b.lines} terminal lines${b.from ? ` on the other computer ${b.from}` : ''}${b.masked ? ` (${b.masked} masked)` : ''}:\n${b.text}` : `Not read: ${b.reason ?? ''}`)
  })
}
