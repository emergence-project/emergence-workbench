/**
 * spec_ask: 앱 고치기 대화가 명세의 물음을 적는 MCP 도구 (2026-12-31 사용자 결정). 원문은 개인 저장소에 두고(specTalks.ts), 공개 명세에 넣을 한 줄을 돌려준다.
 * 부르는 대화는 agentChatsAppPr.ts specAsk가 확인한다.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { SpecAskBody, SpecAsked } from '@rw/core/contract/appDocs'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

export function registerSpecAsk(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat: string): void {
  const s = SpecAskBody.shape
  server.registerTool('spec_ask', {
    title: 'Ask a question in a spec',
    description: 'Write a question that the user must decide for a spec or a goal of this app. The app repository is public, so the question, background, options and answer stay in the user\'s private repository; the public file gets one line only. The tool returns that line: put it under 「정할 것」 of the spec in your folder and submit. The app documents screen shows the full question there, and the user\'s answer comes to this conversation as a message. The app then writes the result in the public line: the name of the chosen option, or 「정함」 when the user wrote their own words. Replace 「정함」 with one sentence of the result that can be public, without quoting the user, and keep the date. Option names become public when chosen, so write them without private details. Call it again with the same id to correct a question that has no answer yet; after an answer, use a new id. The text is kept under the file name of the spec: after you rename a spec or change its number, call this for each such question with the new path, id and moved_from (the old path) and without question. app_submit refuses a new question written in full in the public file, and a result that is not the user\'s answer.',
    inputSchema: {
      path: s.path.describe('The spec or goal, for example .agents/specs/200-name.md'),
      id: s.id.describe('Question number that the file does not use yet, for example Q1'),
      moved_from: s.moved_from.describe('Only after a rename: the old path of the spec. Carries the question and its answers to the new path'),
      question: s.question.describe('The question in one sentence, in the user\'s language. Required unless you send moved_from'),
      background: s.background.describe('What the user needs to know to decide, in plain words'),
      multi: s.multi.describe('true when the user may choose several options'),
      recommended: s.recommended.describe('Names of the options you recommend'),
      options: s.options.describe('The options. Leave out for a free answer'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (a) => {
    const r = await post(`/api/agent-chats/${encodeURIComponent(chat)}/spec-ask`, a)
    if (!r.ok) return r.error
    const b = SpecAsked.parse(r.body)
    if (a.moved_from) return { content: [{ type: 'text', text: `Carried ${a.id} over from ${a.moved_from}. Keep its line in ${a.path} as it was.` }] }
    return { content: [{ type: 'text', text: `Saved. Put this line under 「정할 것」 of ${a.path}, with nothing below it:\n${b.line}${b.shared ? '' : '\nThis app has no personal repository, so the question is only on this computer. Tell the user.'}` }] }
  })
}
