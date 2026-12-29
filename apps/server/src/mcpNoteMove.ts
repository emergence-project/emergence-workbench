// 에이전트용 입구(mcp.ts)의 노트 옮기기 · 제목 바꾸기 도구 note_move · note_rename (12/28 사용자 결정). 화면의 「옮기기…」 · 제목 칸과 같은 서버 코드를 부른다 (routes/agentMoves.ts)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { LIBRARY_RID } from '@rw/core'
import { AgentMoved, AgentRenamed, type AgentMoveBody, type AgentRenameBody } from '@rw/core/contract/agentMove'
import { z } from 'zod'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const LISTED = 20

const names = (of: { title: string }[]) => [...of.slice(0, LISTED).map((x) => `"${x.title}"`), ...(of.length > LISTED ? [`and ${of.length - LISTED} more`] : [])].join(', ')
const linksText = (links: { title: string }[]) => (links.length ? `Links changed in ${links.length} note(s): ${names(links)}. Read a note again before you edit it: its hash changed.` : 'No links needed a change.')

/** note_new가 운영 문서를 만들 자리 (명세 158) */
export const OPERATIONS_PLACE = z.object({
  folder: z.string().min(1).max(60).nullable().describe('Folder name shown to the user, one level only (made if new). null = no folder'),
  file: z.string().optional().describe('File name, e.g. symbols.md: lowercase letters, digits, hyphens. Give one when the title is not English'),
}).optional().describe('Create an operating document in workbench/operations/ instead of a note. kind and topics are ignored')

/** 제목을 바꾼 결과 */
function renamedReply(body: unknown): string {
  const r = AgentRenamed.parse(body)
  return [
    `Renamed "${r.was}" to "${r.title}". The path stays ${r.doc}.`,
    linksText(r.links),
    ...(r.breaks.length ? [`Not changed, as agreed, because the note is locked: ${names(r.breaks)}. Their links with the old title are broken.`] : []),
    'The app did not commit this change: the user publishes it, as after a rename on the screen. Do not commit or push it.',
    'The conversation shows this rename with an Undo button for the user. In your answer say the old and the new title in one line.',
  ].join('\n')
}

/** 옮긴 결과: 새 자리와, 사용자에게 알릴 것 */
export function movedReply(body: unknown): string {
  const r = AgentMoved.parse(body)
  return [
    `Moved "${r.title}": ${r.from.place} → ${r.to.place}.`,
    r.to.rid === LIBRARY_RID ? `It is a concept note now, id ${r.to.doc}.` : `It is at ${r.to.doc} in project ${r.to.rid}. Use this path from now on.`,
    linksText(r.links),
    ...(r.pictures || r.records ? [`Moved with it: ${r.pictures} figure(s), ${r.records} record(s).`] : []),
    ...(r.breaks.length ? [`Broken, as agreed: ${r.breaks.map((b) => `"${b.title}" (${b.why})`).join(', ')}.`] : []),
    ...(r.unread.length ? [`Not checked for links, because the project could not be read: ${r.unread.join(', ')}. Tell the user.`] : []),
    ...(r.from.rid === r.to.rid ? [] : ['The app did not commit this move: the user publishes it, as after a move on the screen. Do not commit or push it.']),
    'The conversation shows this move with an Undo button for the user. In your answer say in one line where the note went.',
  ].join('\n')
}

export function registerNoteMove(server: McpServer, o: {
  project: z.ZodString
  write: (url: string, payload: AgentMoveBody | AgentRenameBody) => Promise<Reply>
  w: { readonly readOnlyHint: false; readonly openWorldHint: false; readonly destructiveHint: false; readonly idempotentHint: false }
  agent: () => string
  /** 부른 앱 안 연구 대화. 앱 밖의 에이전트와 앱 고치기 대화에는 도구가 없다: 옮긴 것을 보이고 되돌릴 대화가 없다 */
  chat: string | undefined
}): void {
  const { project, write, w, agent, chat } = o
  if (!chat) return
  server.registerTool('note_move', {
    title: 'Move note', annotations: w,
    description: 'Move one note to another topic, another project or the concept library, when the user asked for the move in the conversation (their request is the permission; do not move notes on your own idea, propose it instead). The app fixes the links to the note in every project and moves its figures and records; a project note moved to the library becomes a concept note, and the other way round. Nothing moves when the note is locked, is the main note, is LaTeX or has edits the user has not reviewed, or when the destination has a note with the same name: tell the user the reason, do not work around it by copying the text. Several notes: one call each, one after another. The user can undo a move in the conversation. An operating document (workbench/operations/) moves only between the folders there; you may do that without being asked when it tidies them. This tool never deletes a note.',
    inputSchema: {
      project: project.describe(`Project id the note is in, or "${LIBRARY_RID}" for a concept note`),
      file: z.string().min(1).describe('Repository-relative note path from note_list, or the concept note id from library_search'),
      to_project: z.string().min(1).optional().describe(`Project id to move it to, or "${LIBRARY_RID}" for the concept library. Leave out to stay in the same place and change only the topic or subject`),
      to_group: z.string().min(1).nullable().describe('Topic id (from project_status) or, in the library, subject id. null = no topic or subject. For an operating document: the folder name (made if new), null = no folder. A task note moved to a topic becomes an unchecked note of that topic'),
      allow_breaks: z.boolean().optional().describe('true only after you told the user which links break and they agreed'),
    },
  }, async ({ project: rid, file, to_project, to_group, allow_breaks }) => {
    const r = await write('/api/agent-moves', { rid, doc: file, to: { rid: to_project ?? rid, group: to_group }, agent: agent(), chat, ...(allow_breaks && { breaks: true }) })
    return r.ok ? text(movedReply(r.body)) : r.error
  })

  server.registerTool('note_rename', {
    title: 'Rename note', annotations: w,
    description: 'Change the title of one project note, when the user asked for it in the conversation (their request is the permission; do not rename notes on your own idea, propose it instead). The app also changes the [[links]] that use the old title in the notes of that project. The path of the note stays the same. Nothing changes when the note is locked or is LaTeX, or when another note of the project has that title: tell the user the reason. For a concept note use concept_edit with title. The user can undo the rename in the conversation.',
    inputSchema: {
      project, file: z.string().min(1).describe('Repository-relative note path from note_list'),
      title: z.string().trim().min(1).max(120).describe('New title, as the user worded it'),
      allow_breaks: z.boolean().optional().describe('true only after you told the user which links break and they agreed'),
    },
  }, async ({ project: rid, file, title, allow_breaks }) => {
    const r = await write('/api/agent-renames', { rid, doc: file, title, chat, ...(allow_breaks && { breaks: true }) })
    return r.ok ? text(renamedReply(r.body)) : r.error
  })
}
