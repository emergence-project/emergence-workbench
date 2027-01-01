// 지침 제안 도구 (명세 126 2단계, agentGuideCard.ts): 파일을 고치지 않고 사용자가 답할 카드를 연다. 프로젝트 · 라이브러리 · 중앙 대화와 앱 고치기 대화에 있다. 앱에 든 지침은 그 글을 받는 대화만 제안한다 (명세 157)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { MY_GUIDE_ASKS, myGuideFile, SUBJECTS_FILE } from '@rw/core'
import { COMMON_GUIDE, GuideCardAskBody } from '@rw/core/contract/agentGuideCard'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** 그 대화가 제안하는 글. path = 도구가 받는 file의 설명 (없으면 공통 규칙) */
interface What { text: string; read: string; path: string; optional?: true; replaces?: true }
const asks = (kind: keyof typeof MY_GUIDE_ASKS) => MY_GUIDE_ASKS[kind].map((id) => `"${myGuideFile(id)}"`).join(', ')
/** 앱에 든 지침 (명세 157): 파일이 아니라 이름으로 낸다. 받은 글에서 제목만 단계가 다르다 */
const mineText = (kind: keyof typeof MY_GUIDE_ASKS) => `the guides that the app puts in your instructions (file: ${asks(kind)})`
const MINE_READ = 'For an "app:" guide copy the old text from your own instructions (headings there are three levels deeper; "app:forms" is the forms section, and an empty old adds to its rules for every form). On approval it becomes the user\'s own text for every new conversation that receives it; the default in the app does not change. Never leave out a safety rule unless the user asks, and never use this to restore the default: only the user does that on the screen.'
const PROJECT: What = {
  text: `the guidance files of this project (AGENTS.md, CLAUDE.md or workbench/rules/<name>.md), or a new decision of the user (workbench/decisions/<YYYY-MM-DD-name>.md) or a new rule. Also ${mineText('project')}, when the user wants a change for all projects. Other projects and the common rules are refused. Use this instead of editing or creating the file`,
  read: `Read the file first and copy each old text exactly. For a new file send one edit with an empty old and the whole text in new: it starts with "# Title" and has no front matter (the app writes status: accepted). An existing decision is not edited: propose a new one with replaces. ${MINE_READ}`,
  path: `AGENTS.md, CLAUDE.md, workbench/rules/<name>.md, or a new workbench/decisions/<YYYY-MM-DD-name>.md. Names: lowercase letters, digits, hyphens. Or ${asks('project')}`, replaces: true,
}
const CENTRAL: What = {
  text: `the common rules of every research project (file: "${COMMON_GUIDE}"), or ${mineText('central')}. Guidance of one project is refused: hand that to the project with project_send. Use this instead of editing the file`,
  read: `Read the text first and copy each old text exactly. ${MINE_READ}`,
  path: `"${COMMON_GUIDE}" (the default), ${asks('central')}`, optional: true,
}
/** 라이브러리 대화: 라이브러리의 글 둘(명세 171)과 앱에 든 지침 */
const LIBRARY: What = {
  text: `how this library is organized: the first subjects (${SUBJECTS_FILE}, only while the library has none) or the concept note rules (README.md, only its "## concepts/" section: language, structure, and which sections to add for each kind of concept). Also ${mineText('library')}. Other guidance is refused`,
  read: `For ${SUBJECTS_FILE} send one edit with an empty old and the whole YAML in new: each subject is "<id>:" with "name: <name>" below it; an id is lowercase English letters, digits and hyphens, a subject below another is "<parent id>/<id>", and every parent is listed too. Start with at most five top subjects and two levels. The card shows the user only the names. For README.md read the section with rules (part: "concepts"), leave out the first line in parentheses if there is one, and copy each old text exactly; keep the heading line. ${MINE_READ}`,
  path: `${SUBJECTS_FILE}, README.md, or ${asks('library')}`,
}
/** 앱 고치기 대화 (12/27): 앱 문서 화면에서 사용자가 고칠 수 있는 글. 코드와 함께 바뀌는 글은 작업 폴더에서 고친다 */
const APP_DOC: What = {
  text: 'the text of an app document on main that the user can edit on the app documents screen, such as a spec, a goal, a rule or a decision. Use this when the user asks to change only the text; a document that changes together with your code goes in your own pull request. The approval section of a spec is refused: only the user\'s button writes it',
  read: 'Copy each old text exactly from main. If the old text is not found, your folder may be behind main: call app_sync and read the file again.', path: 'Path from the root of the app repository, for example .agents/specs/<name>.md',
}

/** 시안 대화와, 서버가 거절하는 토론 대화 · 다른 앱을 고치는 대화(agentGuideCard.ts guideScope)에는 없고, 앱이 일 하나만 시킨 대화는 mcp.ts hideForAsked가 뺀다 */
export function registerGuideFor(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, opts: { central?: boolean; chat?: string; appChat?: string; otherApp?: boolean; screen?: boolean; library?: boolean; debate?: boolean }): void {
  if (opts.central) registerGuideTool(server, post, CENTRAL)
  else if (opts.screen || opts.debate || opts.otherApp) return
  else if (opts.appChat) registerGuideTool(server, post, APP_DOC, opts.appChat)
  else if (opts.chat) registerGuideTool(server, post, opts.library ? LIBRARY : PROJECT, opts.chat)
}

/** chat = 카드를 열 대화, 없으면 중앙 대화 */
function registerGuideTool(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, what: What, chat?: string): void {
  server.registerTool('guide_propose', {
    title: 'Propose a guidance change',
    description: `Propose a change to ${what.text}. It changes nothing: it opens a card in this conversation that shows the changed lines, and only the user's approval writes them. The user can edit your text on the card or send a comment back; you are told what went in. ${what.read} A locked file can be proposed too; the lock stays. If the file changes before the user answers, nothing is written and you are told. One card waits per file: a new proposal for the same file closes your unanswered card for it, so put every change that should still go in into the new one.`,
    inputSchema: {
      file: (what.optional ? GuideCardAskBody.shape.file.optional() : GuideCardAskBody.shape.file).describe(what.path),
      edits: GuideCardAskBody.shape.edits.describe('Changes in order. old = text that appears exactly once in the file (without the front matter), new = its replacement. An empty old adds new at the end of the file'),
      why: GuideCardAskBody.shape.why.describe('One line on why, in the user\'s language'),
      ...(what.replaces && { replaces: GuideCardAskBody.shape.replaces.describe('Only for a new decision that reverses an old one: path of the old decision. On approval its status becomes superseded') }),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post('/api/agent-central/guide/add', { ...a, file: a.file ?? COMMON_GUIDE, ...(chat && { chat }) })
    if (!r.ok) return r.error
    const { card, replaced } = z.object({ card: z.string(), replaced: z.boolean().optional() }).parse(r.body)
    return { content: [{ type: 'text', text: `Card ${card} is open for the user${replaced ? '. It replaced your unanswered card for this file: changes that were only on that card are no longer proposed' : ''}. The file is unchanged. Do not ask again in text and do not change the file another way. Tell the user in one short line that the card waits for their answer.` }] }
  })
}
