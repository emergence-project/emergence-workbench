/** 돈이 드는 계정으로 바꾸자고 제안하는 도구 account_propose (명세 140, 서버 agentAccountCard.ts): 앱 안 모든 대화. 카드만 연다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { ACCOUNT_WHY_MAX, AccountAsked } from '@rw/core/contract/accountCard'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** 중앙의 도구는 대화 id를 몰라 서버가 중앙 대화를 찾는다. chat은 어느 대화의 도구에나 두고 서버가 거절한다: 목록에서만 빼면 적은 값이 조용히 버려져 제 대화에 카드가 열린다 */
export function registerAccountCard(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string }): void {
  const url = opts.central ? '/api/agent-central/account-ask' : opts.chat && `/api/agent-chats/${encodeURIComponent(opts.chat)}/account-ask`
  if (!url) return
  server.registerTool('account_propose', {
    title: 'Propose a paid account',
    description: `Propose that ${opts.central ? 'a conversation' : 'this conversation'} changes to an account that can cost money as it is used (a Console account, an API key, a subscription with extra usage on). You cannot pick such an account yourself. It only opens a card with your reason; the user approves or refuses it on the screen. It returns at once: do not wait, the answer comes as a message to the conversation of the card. A new proposal replaces the open one. ${opts.central ? 'Use chat for a conversation that stopped at a usage limit, because it cannot propose for itself.' : 'Propose it only when the work cannot go on with the current account.'}`,
    inputSchema: {
      account: z.string().max(100).describe('Name or id of the account in the app settings. An unknown name returns the list'),
      why: z.string().max(4000).describe(`One or two sentences the user reads on the card, up to ${ACCOUNT_WHY_MAX} characters (the rest is cut). Plain text in the language of the conversation. The app itself shows the accounts and the cost`),
      chat: z.string().max(200).optional().describe(opts.central ? 'Id of the conversation to change. Without it: this central conversation' : 'Leave this out. Only the central conversation can name another conversation; the server refuses it here'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (a) => {
    const r = await post(url, a)
    return r.ok ? { content: [{ type: 'text', text: AccountAsked.parse(r.body).say }] } : r.error
  })
}
