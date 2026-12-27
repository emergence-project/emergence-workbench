// 지침 제안 도구 (명세 126 2단계, agentGuideCard.ts): 파일을 고치지 않고 사용자가 답할 카드를 연다. 프로젝트 대화와 중앙 대화에만 있다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { COMMON_GUIDE, GuideCardAskBody } from '@rw/core/contract/agentGuideCard'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** 중앙 대화와 프로젝트 대화에만 낸다. 앱 고치기 대화 · 시안 대화와, 서버가 거절하는 라이브러리 · 토론 대화(agentGuideCard.ts guideScope)에는 없고, 앱이 일 하나만 시킨 대화는 mcp.ts hideForAsked가 뺀다 */
export function registerGuideFor(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string; appChat?: string; screen?: boolean; library?: boolean; debate?: boolean }): void {
  if (opts.central) registerGuideTool(server, post)
  else if (opts.chat && !opts.appChat && !opts.screen && !opts.library && !opts.debate) registerGuideTool(server, post, opts.chat)
}

/** chat = 그 프로젝트 대화, 없으면 중앙 대화 */
function registerGuideTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat?: string): void {
  const what = chat
    ? 'the guidance files of this project: AGENTS.md, CLAUDE.md or workbench/rules/<name>.md. Other projects and the common rules are refused'
    : `the common rules of every research project (file: "${COMMON_GUIDE}"). Guidance of one project is refused: hand that to the project with project_send`
  server.registerTool('guide_propose', {
    title: 'Propose a guidance change',
    description: `Propose a change to ${what}. Use this instead of editing the file. It changes nothing: it opens a card in this conversation that shows the changed lines, and only the user's approval writes them. Read the file first and copy each old text exactly. A locked file can be proposed too; the lock stays. If the file changes before the user answers, nothing is written and you are told.`,
    inputSchema: {
      ...(chat && { file: GuideCardAskBody.shape.file.describe('AGENTS.md, CLAUDE.md or workbench/rules/<name>.md') }),
      edits: GuideCardAskBody.shape.edits.describe('Changes in order. old = text that appears exactly once in the file (without the front matter), new = its replacement. An empty old adds new at the end of the file'),
      why: GuideCardAskBody.shape.why.describe('One line on why, in the user\'s language'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post('/api/agent-central/guide/add', { file: COMMON_GUIDE, ...a, ...(chat && { chat }) })
    if (!r.ok) return r.error
    const { card } = z.object({ card: z.string() }).parse(r.body)
    return { content: [{ type: 'text', text: `Card ${card} is open for the user. The file is unchanged. Do not ask again in text and do not change the file another way. Tell the user in one short line that the card waits for their answer.` }] }
  })
}
