/** MCP pr_close (앱 고치기 대화 · 중앙 대화): 허락은 판정이 카드로 묻고(agentPolicy.ts), 닫기는 서버가 한다(prClose.ts) */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { PrCloseBody, PrClosed } from '@rw/core/contract/agentChats'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** chat = 앱 고치기 대화의 id. 없으면 중앙 대화 */
export function registerPrClose(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat?: string): void {
  server.registerTool('pr_close', {
    title: 'Close a pull request',
    description: 'Close an open pull request of the app repository that is no longer needed, for example a duplicate or one that another pull request replaced. Read it first with github_read (pr-view) and make sure nothing in it is lost. Every call opens a permission card that only the user answers; it shows the title, your reason and the replacing pull request. The branch is kept, so the user can reopen it on GitHub. The app leaves a fixed sentence on GitHub; your reason is shown only on the card. Refused for a merged or closed pull request, one from a fork, and when a new commit arrives after the approval. One pull request per call.',
    inputSchema: {
      number: PrCloseBody.shape.number.describe('Pull request number'),
      why: PrCloseBody.shape.why.describe('Why it should be closed, one or two short sentences in the user\'s language'),
      replaced_by: PrCloseBody.shape.replaced_by.describe('Number of the pull request that replaced it, if any'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  }, async (a) => {
    const r = await post(chat ? `/api/agent-chats/${encodeURIComponent(chat)}/pr-close` : '/api/agent-central/pr-close', a)
    if (!r.ok) return r.error
    const b = PrClosed.parse(r.body)
    return { content: [{ type: 'text', text: `Closed pull request #${b.number} (${b.title}). Its branch is kept.` }] }
  })
}
