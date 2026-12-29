/** 검토나 토론을 제안하는 도구 review_propose (명세 168, 서버 agentProposeCard.ts): 앱 안 모든 대화. 카드만 연다. 토론이 꺼져 있으면 토론을 적지 않는다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { PROPOSE_WHY_MAX, ProposeAsked } from '@rw/core/contract/proposeCard'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

export function registerProposeCard(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string; groupRoom: boolean }): void {
  const url = opts.central ? '/api/agent-central/review-ask' : opts.chat && `/api/agent-chats/${encodeURIComponent(opts.chat)}/review-ask`
  if (!url) return
  const room = opts.groupRoom, by = z.array(z.string().max(60)).max(8).optional()
  server.registerTool('review_propose', {
    title: room ? 'Propose a review or a debate' : 'Propose a review',
    description: `Propose that ${room ? 'other agents review your work, or debate one question' : 'other agents review your work'}. It only opens a card with your reason; nobody is called until the user presses it. It returns at once: do not wait or poll. Propose one only when a mistake would be costly: a verdict that later work rests on, a change to the core of a proof or a calculation, or a result you are not sure of yourself. Not for routine edits.${room ? ' review: other agents read your changes and list what to fix. debate: two to four agents answer one question alone, then a moderator questions them, for a yes-or-no judgement that is hard to settle by reading.' : ''} One card waits at a time (a new one replaces it), and after the user answers, the same work cannot be proposed again.`,
    inputSchema: {
      what: room ? z.enum(['review', 'debate']) : z.enum(['review']),
      why: z.string().max(4000).describe(`One sentence the user reads on the card, up to ${PROPOSE_WHY_MAX} characters (the rest is cut). Plain text in the language of the conversation`),
      by: by.describe(`Agents by name, such as Codex or Gemini. Leave it out and the app picks ${room ? 'the reviewers, or the usual debaters' : 'the reviewers'}`),
      ...(room && { question: z.string().max(4000).optional().describe('Only for a debate: the one question, complete by itself') }),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (a) => {
    const r = await post(url, a)
    return r.ok ? { content: [{ type: 'text', text: ProposeAsked.parse(r.body).say }] } : r.error
  })
}
