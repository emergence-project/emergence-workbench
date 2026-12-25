// 에이전트용 입구(mcp.ts)의 개념노트 쓰기 도구 edit_concept · new_concept. mcp.ts에서 떼어 냄 (12/23, 구조 래칫).
// 본문 바꾸기 · 정보 네 칸(머리말, 피드백 12/23 13:01) · 제목 바꾸기. 앞의 둘은 수정 검토를 거친다 (agentEdits.ts)
// new_concept (12/25): 빈 틀의 새 개념노트. 틀도 수정 검토에 오르고, 내용은 edit_concept로 채운다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Edit = { old: string; new: string; reason: string }
export type EditArgs = { baseHash: string; edits: unknown; info?: unknown; infoReason?: string | undefined; approved?: boolean | undefined; summary?: string | undefined }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const Renamed = z.object({ hash: z.string() })
const Created = z.object({ id: z.string(), hash: z.string() })

export function registerConceptEdit(server: McpServer, o: {
  post: (url: string, payload: unknown) => Promise<Reply>; write: (target: unknown, a: EditArgs) => Promise<Text>
  edits: z.ZodType<Edit[], Edit[]>; approved: z.ZodOptional<z.ZodBoolean>; summary: z.ZodOptional<z.ZodString>
  w: { readonly readOnlyHint: false; readonly destructiveHint: false; readonly idempotentHint: false; readonly openWorldHint: false }
  /** 쓰는 에이전트(클라이언트 이름에서)와 대화 (수정 검토 · 커밋에 남긴다) */
  agentOf: (clientName: string | undefined) => string; chat?: string | undefined
}): void {
  const { post, write, edits, approved, summary, w, agentOf, chat } = o
  const who = () => ({ agent: agentOf(server.server.getClientVersion()?.name), chat })
  server.registerTool('edit_concept', {
    title: 'Edit concept note',
    description: 'Change a concept note: its body by exact text replacement (edits), its info in the front matter (info: subjects, aliases, related, sources), or its name (title). Never edit the front matter in the file: such a change skips the user\'s review. Read it first with read_concept and pass its hash as baseHash; follow the concept-note rules from the rules tool. The user reviews each changed paragraph in the app. Paragraphs the user wrote are not changed: those edits are kept as suggestions the user approves or rejects in the Edit review pane (the result says how many), so rough drafts the user typed stay theirs until they approve your wording. A note the user has checked (checked: ok) is refused on the first attempt (the user is notified); ask the user in the conversation, then send again with approved: true. Locked notes are never changed.',
    inputSchema: { id: z.string().describe('Concept note id'), baseHash: z.string().describe('hash from read_concept'), edits: edits.optional(), approved, summary,
      info: z.object({
        subjects: z.array(z.string()).max(3).optional().describe('1-3 subject ids from subjects.yaml, the main one first; an id outside the tree is refused'),
        aliases: z.array(z.string()).optional().describe('Other names; refused when another note has that name'),
        related: z.array(z.string()).optional().describe('Names of related concept notes'),
        sources: z.array(z.string()).optional().describe('Keys in references.bib for the whole note'),
        reason: z.string().trim().min(1).describe('One line: why (shown under the Info change in the review)'),
      }).strict().optional().describe('Each field you send is the full new list; leave out fields you do not change. Added values are written and await review. A field that drops, replaces or reorders values the user already had is not written but kept as a suggestion. Can be sent together with edits'),
      title: z.string().trim().min(1).optional().describe('New title instead of edits (send it alone). The old title is kept as an alias, so old [[links]] still open this note. Refused when another note already has that name or the note is locked') },
    annotations: w,
  }, async ({ id, title, info, ...a }) => {
    if (title && (a.edits || info)) return text('Send title alone, then send edits or info with the new hash.')
    if (title) {
      const r = await post(`/api/concepts/${encodeURIComponent(id)}/title`, { title, baseHash: a.baseHash })
      return r.ok ? text(`Renamed. New hash: ${Renamed.parse(r.body).hash}. The old title is now an alias.`) : r.error
    }
    const { reason, ...fields } = info ?? {}
    if (!a.edits && !Object.keys(fields).length) return text('Send edits, info (at least one field) or title.')
    return write({ kind: 'concept', id }, { ...a, edits: a.edits ?? [], ...(info && { info: fields, infoReason: reason }) })
  })

  server.registerTool('new_concept', {
    title: 'Create concept note',
    description: 'Create a new concept note in the shared library: an empty template (Definition, Properties, Examples) whose file name is the title, with empty info. One concept, one note: search_library first; if a note with this title or alias exists, nothing is created and the result names that note (change it with edit_concept instead). Then read_concept the new id and fill it with edit_concept (body and info): the user reviews the template and every change in the app. Follow the concept-note rules from the rules tool (body in English, do not invent content).',
    inputSchema: { title: z.string().trim().min(1).max(200).describe('The concept name, as the note title and file name (concepts/<title>.md)') },
    annotations: w,
  }, async ({ title }) => {
    const r = await post('/api/agent-edits/new-concept', { title, ...who() })
    if (!r.ok) return r.error
    const made = Created.parse(r.body)
    return text(`Created concept note ${made.id} (hash ${made.hash}). Its template awaits the user's review in the app. Fill it with edit_concept using this hash as baseHash.`)
  })
}
