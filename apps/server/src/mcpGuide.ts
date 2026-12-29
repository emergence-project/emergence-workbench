// 지침 제안 도구 (명세 126 2단계, agentGuideCard.ts): 파일을 고치지 않고 사용자가 답할 카드를 연다. 프로젝트 대화 · 중앙 대화 · 앱 고치기 대화에 있다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { COMMON_GUIDE, GuideCardAskBody } from '@rw/core/contract/agentGuideCard'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** 그 대화가 제안하는 글. path = 도구가 받는 file의 설명 (중앙은 공통 규칙 하나라 받지 않는다) */
interface What { text: string; read: string; path?: string; replaces?: true }
const PROJECT: What = {
  text: 'the guidance files of this project (AGENTS.md, CLAUDE.md or workbench/rules/<name>.md), or a new decision of the user (workbench/decisions/<YYYY-MM-DD-name>.md) or a new rule. Other projects and the common rules are refused. Use this instead of editing or creating the file',
  read: 'Read the file first and copy each old text exactly. For a new file send one edit with an empty old and the whole text in new: it starts with "# Title" and has no front matter (the app writes status: accepted). An existing decision is not edited: propose a new one with replaces.',
  path: 'AGENTS.md, CLAUDE.md, workbench/rules/<name>.md, or a new workbench/decisions/<YYYY-MM-DD-name>.md. Names: lowercase letters, digits, hyphens', replaces: true,
}
const CENTRAL: What = {
  text: `the common rules of every research project (file: "${COMMON_GUIDE}"). Guidance of one project is refused: hand that to the project with project_send. Use this instead of editing the file`,
  read: PROJECT.read,
}
/** 앱 고치기 대화 (12/27): 앱 문서 화면에서 사용자가 고칠 수 있는 글. 코드와 함께 바뀌는 글은 작업 폴더에서 고친다 */
const APP_DOC: What = {
  text: 'the text of an app document on main that the user can edit on the app documents screen, such as a spec, a goal, a rule or a decision. Use this when the user asks to change only the text; a document that changes together with your code goes in your own pull request. The approval section of a spec is refused: only the user\'s button writes it',
  read: 'Copy each old text exactly from main. If the old text is not found, your folder may be behind main: call app_sync and read the file again.', path: 'Path from the root of the app repository, for example .agents/specs/<name>.md',
}

/** 시안 대화와, 서버가 거절하는 라이브러리 · 토론 대화 · 다른 앱을 고치는 대화(agentGuideCard.ts guideScope)에는 없고, 앱이 일 하나만 시킨 대화는 mcp.ts hideForAsked가 뺀다 */
export function registerGuideFor(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string; appChat?: string; otherApp?: boolean; screen?: boolean; library?: boolean; debate?: boolean }): void {
  if (opts.central) registerGuideTool(server, post, CENTRAL)
  else if (opts.screen || opts.library || opts.debate || opts.otherApp) return
  else if (opts.appChat) registerGuideTool(server, post, APP_DOC, opts.appChat)
  else if (opts.chat) registerGuideTool(server, post, PROJECT, opts.chat)
}

/** chat = 카드를 열 대화, 없으면 중앙 대화 */
function registerGuideTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, what: What, chat?: string): void {
  server.registerTool('guide_propose', {
    title: 'Propose a guidance change',
    description: `Propose a change to ${what.text}. It changes nothing: it opens a card in this conversation that shows the changed lines, and only the user's approval writes them. The user can edit your text on the card or send a comment back; you are told what went in. ${what.read} A locked file can be proposed too; the lock stays. If the file changes before the user answers, nothing is written and you are told.`,
    inputSchema: {
      ...(what.path && { file: GuideCardAskBody.shape.file.describe(what.path) }),
      edits: GuideCardAskBody.shape.edits.describe('Changes in order. old = text that appears exactly once in the file (without the front matter), new = its replacement. An empty old adds new at the end of the file'),
      why: GuideCardAskBody.shape.why.describe('One line on why, in the user\'s language'),
      ...(what.replaces && { replaces: GuideCardAskBody.shape.replaces.describe('Only for a new decision that reverses an old one: path of the old decision. On approval its status becomes superseded') }),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post('/api/agent-central/guide/add', { file: COMMON_GUIDE, ...a, ...(chat && { chat }) })
    if (!r.ok) return r.error
    const { card } = z.object({ card: z.string() }).parse(r.body)
    return { content: [{ type: 'text', text: `Card ${card} is open for the user. The file is unchanged. Do not ask again in text and do not change the file another way. Tell the user in one short line that the card waits for their answer.` }] }
  })
}
