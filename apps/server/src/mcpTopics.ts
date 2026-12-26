// 에이전트용 입구(mcp.ts)의 주제 도구 (12/14 피드백 14:38 「프로젝트 안 하위 항목은 그 프로젝트 에이전트가」): new_topic · note_topics,
// 그리고 new_note가 함께 쓰는 노트 주제 정하기. 화면의 주제 만들기 · 노트 머리말 고치기와 같은 API만 부른다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { TOPIC_DESCRIPTION_MAX } from '@rw/core'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: false; readonly openWorldHint: false; readonly destructiveHint: false; readonly idempotentHint: false }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const fail = (s: string): Text => ({ content: [{ type: 'text', text: s }], isError: true })
const enc = encodeURIComponent

export function registerTopicTools(server: McpServer, o: {
  project: z.ZodString
  read: (url: string) => Promise<Reply>
  write: (url: string, payload: unknown, method?: 'POST' | 'PATCH') => Promise<Reply>
  w: Hints
}) {
  const { project, read, write, w } = o
  const topics = z.array(z.string()).optional().describe('Topic ids the note belongs to (from project_status or new_topic), main topic first')
  /** 노트 머리말의 주제를 바꾼다: 목록 줄의 hash로 (notes/head는 baseHash가 있어야 한다) */
  const setNoteTopics = async (rid: string, file: string, ids: string[]): Promise<Reply> => {
    const list = await read(`/api/researches/${enc(rid)}/notes`)
    if (!list.ok) return list
    const row = (list.body as { notes: { file: string; hash: string }[] }).notes.find((n) => n.file === file)
    if (!row) return { ok: false, error: fail(`No note with file ${file} in list_notes`) }
    return write(`/api/researches/${enc(rid)}/notes/head`, { file, patch: { topics: ids }, baseHash: row.hash }, 'PATCH')
  }

  server.registerTool('new_topic', {
    title: 'Create topic', annotations: w,
    description: 'Create a topic in a project (a group of notes, shown on the project\'s topic board). Returns its id; put notes in it with new_note topics or note_topics.',
    inputSchema: { project, title: z.string().trim().min(1).max(80).describe('Topic name the user sees'), description: z.string().trim().optional().describe(`What the topic is about: one line first, then "- " list lines when it needs more. Up to ${TOPIC_DESCRIPTION_MAX} characters (math counts visible characters)`) },
  }, async ({ project: rid, title, description }) => {
    const list = await read(`/api/researches/${enc(rid)}/topics`)
    if (!list.ok) return list.error
    const r = await write(`/api/researches/${enc(rid)}/topics`, { title, ...(description && { description }), baseHash: (list.body as { hash: string }).hash })
    return r.ok ? text(`Created topic: ${JSON.stringify((r.body as { topic: { id: string; title: string } }).topic)}`) : r.error
  })
  server.registerTool('note_topics', {
    title: 'Set note topics', annotations: w,
    description: 'Set which topics a project note belongs to (topic ids from project_status or new_topic; the first is its main topic, an empty list moves it to loose notes). The note body is not changed.',
    inputSchema: { project, file: z.string().describe('Repository-relative note path from list_notes'), topics: topics.unwrap() },
  }, async ({ project: rid, file, topics: ids }) => { const r = await setNoteTopics(rid, file, ids); return r.ok ? text(`Topics of ${file}: ${ids.join(', ') || '(none)'}`) : r.error })

  return { topics, setNoteTopics }
}
