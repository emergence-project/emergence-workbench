/** 작업 설명 도구 work_note (12/23 명세 127 PR 2, 서버 agentWork.ts · agentWorkChats.ts): 앱 안 대화가 제 작업 목록을 적는다. 대화 기록만 고친다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { WORK_STAGES, WorkLinks, WorkNoted } from '@rw/core/contract/agentWork'
import { WORK_TOOL as T } from './agentWorkText.js'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** work_note가 받는 것. 길이는 서버가 다시 본다 (contract/agentWork.ts WorkNoteBody) */
export const WORK_INPUT = {
  items: z.array(z.object({
    id: z.string().optional().describe(T.id),
    title: z.string().max(80).optional().describe(T.itemTitle),
    stage: z.enum(WORK_STAGES).optional().describe(T.stage),
    brief: z.string().max(300).optional().describe(T.brief),
    now: z.string().max(200).optional().describe(T.now),
    change: z.string().max(600).optional().describe(T.change),
    done: z.string().max(600).optional().describe(T.done),
    areas: z.string().max(300).optional().describe(T.areas),
    place: z.string().max(200).optional().describe(T.place),
    from: z.array(z.string()).max(20).optional().describe(T.from),
    links: WorkLinks.optional().describe(T.links),
  })).max(20).optional().describe(T.items),
  skip: z.array(z.string()).max(50).optional().describe(T.skip),
  unchanged: z.boolean().optional().describe(T.unchanged),
}

/** url = 그 대화의 work 길 (중앙은 /api/agent-central/work: 중앙의 도구는 대화 id를 모른다) */
export function registerWorkTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, url: string): void {
  server.registerTool('work_note', {
    title: T.title,
    description: T.description,
    inputSchema: WORK_INPUT,
    // 되풀이해 부르면 안 된다: id 없는 items는 부를 때마다 새 작업을 만든다
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (a) => {
    const r = await post(url, a)
    return r.ok ? { content: [{ type: 'text', text: WorkNoted.parse(r.body).text }] } : r.error
  })
}

/** 작업 설명을 두는 대화에만 낸다: 중앙과 앱 안 대화. 시안 대화(screen)에는 없고, 앱이 일 하나만 시킨 대화는 mcp.ts hideForAsked가 뺀다 */
export function registerWorkFor(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string; screen?: boolean }): void {
  if (opts.central) registerWorkTool(server, post, '/api/agent-central/work')
  else if (opts.chat && !opts.screen) registerWorkTool(server, post, `/api/agent-chats/${encodeURIComponent(opts.chat)}/work`)
}
