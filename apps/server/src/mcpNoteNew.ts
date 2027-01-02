// 에이전트용 입구(mcp.ts)의 노트 만들기 note_new (11/8 "친구도 에이전트에게 노트 제작을"):
// 빈 Markdown 노트를 만들고, 내용은 note_edit로 채워 수정 검토를 거친다. 보고 노트(kind report, 명세 156 PR 6)는 성격이 「요약」인 노트다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Text } from './mcp.js'
import { OPERATIONS_PLACE } from './mcpNoteMove.js'
import type { registerTopicTools } from './mcpTopics.js'

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const enc = encodeURIComponent
const Made = z.looseObject({ path: z.string() })

export function registerNoteNew(server: McpServer, o: ReturnType<typeof registerTopicTools> & Pick<Parameters<typeof registerTopicTools>[1], 'project' | 'write' | 'w'> & { /** 이 도구를 부르는 대화: 그 대화가 맡은 작업에 노트가 딸린다 */ chat: string | undefined }) {
  const { project, write, w, topics, setNoteHead, chat } = o
  server.registerTool('note_new', {
    title: 'Create note', annotations: w,
    description: 'Create an empty Markdown note (KaTeX math) in a project. Then note_read its path and fill it with note_edit: the user reviews the content. kind calc is a calculation note. Made in a conversation that holds a task and without topics, the note is a task note: it belongs to that task, shows under the reading list of the task and in no topic, and edits to paragraphs an agent wrote are applied without review. Write what the user should read about the task there. kind report is a report note: the user reads it first, so write one when a piece of the task is finished (rules part: "tasks" 5.5). Pass topics only for a note that should be in a topic from the start. With operations it creates an operating document instead: a working reference that agents keep up to date (symbols, terms, a file guide), not a result to check and not a rule.',
    inputSchema: { project, name: z.string().trim().min(1).max(120).describe('Note title the user sees'), kind: z.enum(['note', 'calc', 'report']).default('note'), topics, operations: OPERATIONS_PLACE },
  }, async ({ project: rid, name, kind, topics: ids, operations }) => {
    if (operations) {
      const d = await write(`/api/researches/${enc(rid)}/operating-docs`, { title: name, ...operations })
      return d.ok ? text(`Created: ${JSON.stringify(d.body)}`) : d.error
    }
    const report = kind === 'report'
    const r = await write(`/api/researches/${enc(rid)}/notes`, { kind: report ? 'note' : kind, name, chat })
    if (!r.ok) return r.error
    const made = Made.parse(r.body)
    if (!ids?.length && !report) return text(`Created: ${JSON.stringify(made)}`)
    const put = await setNoteHead(rid, made.path, { ...(ids?.length && { topics: ids }), ...(report && { kind: 'summary' }) })
    // 주제에 넣으면 폴더가 옮겨 가므로 옮긴 뒤의 경로를 준다
    return put.ok ? text(`Created: ${JSON.stringify({ ...made, path: put.file })}${ids?.length ? ` in topics ${ids.join(', ')}` : ''}`) : text(`Created: ${JSON.stringify(made)}, but ${report ? 'its kind (summary) or topics' : 'the topics'} were not set: ${put.error.content[0]?.text ?? ''}`)
  })
}
