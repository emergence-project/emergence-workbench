/** 폴더 · 사이트를 청하는 도구 env_request (명세 138 PR 2, 서버 agentEnvAsk.ts): 앱 안 모든 대화. 카드만 연다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { EnvAsked, EnvWant } from '@rw/core/contract/envAsk'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** 중앙의 도구는 대화 id를 몰라 서버가 중앙 대화를 찾는다. 앱 밖 입구에는 없다 */
export function registerEnvAsk(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string }): void {
  const url = opts.central ? '/api/agent-central/env-ask' : opts.chat && `/api/agent-chats/${encodeURIComponent(opts.chat)}/env-ask`
  if (!url) return
  server.registerTool('env_request', {
    title: 'Ask for a folder or site',
    description: 'Ask the user to open one folder or one site to this conversation when the isolation refused it and the work needs it. It only opens a card with your reason; the user allows it for this conversation, for this environment, or refuses. It returns at once: go on with other work, the answer comes as a message. Ask once per folder, for the narrowest folder that is enough. Something refused cannot be asked for again in this conversation. A folder that can never be opened (keys, app settings, the home folder, or a wide personal folder such as all of Documents or a cloud drive) returns the reason without a card.',
    inputSchema: {
      want: EnvWant.describe('read = read a folder, write = read and edit a folder, site = connect to a site'),
      place: z.string().max(4096).describe('Absolute path of the folder, or a host name such as example.org'),
      why: z.string().max(300).describe('One sentence the user reads on the card: what you need it for. In the language of the conversation'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(url, a)
    return r.ok ? { content: [{ type: 'text', text: EnvAsked.parse(r.body).say }] } : r.error
  })
}
