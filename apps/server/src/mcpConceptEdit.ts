// 에이전트용 입구(mcp.ts)의 개념노트 쓰기 도구 concept_edit · concept_new. mcp.ts에서 떼어 냄 (12/23, 구조 래칫).
// 본문 바꾸기 · 정보 칸(머리말, 피드백 12/23 13:01) · 제목 바꾸기. 앞의 둘은 수정 검토를 거친다 (agentEdits.ts)
// concept_new (12/25): 빈 틀의 새 개념노트. 틀도 수정 검토에 오르고, 내용은 concept_edit로 채운다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { SMALL_CHARS } from './agentSmallFix.js'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
export type EditArgs = { baseHash: string; edits: unknown; info?: unknown; infoReason?: string | undefined; summary?: string | undefined }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const Renamed = z.object({ hash: z.string() })
const Created = z.object({ id: z.string(), hash: z.string(), study: z.string().optional() })
const Written = z.object({ hash: z.string(), changes: z.number(), suggested: z.number().optional(), replaced: z.number().optional(), fixed: z.number().optional() })

/** note_edit · concept_edit가 함께 쓰는 고침 칸 */
export const NOTE_EDITS = z.array(z.object({
  old: z.string().describe('Exact text to replace; must occur exactly once in the current text. Only when the body of the note is empty: send one edit with an empty old, and new becomes the body'),
  new: z.string().describe('Replacement text'),
  reason: z.string().trim().min(1).describe('One line: why this change (shown under the changed paragraph in the review, so the user rarely needs to ask)'),
  small: z.boolean().optional().describe(`true only for a small, certain fix inside one paragraph. The small fixes you send together may change at most ${SMALL_CHARS} characters per paragraph in total (removed plus added); beyond that, all small fixes in that paragraph become suggestions. Small means a typo, spacing, a broken link or number, or a wrong sign, index or unit that another equation or definition in the same note confirms. It is written at once, also in a paragraph the user wrote, and the version history of the note shows the reason. Leave it out when a conclusion, claim, definition, assumption or condition changes, when you write, delete or move a paragraph, or when you are not sure`),
})).min(1).describe('Replacements applied in order')
export const EDIT_SUMMARY = z.string().optional().describe('One line on why you made this whole batch of edits, shown to the user above the review as "Why the agent made these edits". Write it in the language the user reads, as a plain sentence a reader of the screen understands: no session-internal numbering ("note 1", "item 3"). Leave it out when each edit\'s reason already says it.')

/** 고친 뒤 에이전트에게 돌려주는 말: 쓴 것 · 바로 고친 것 · 제안으로 남은 것. baseHash = 고치기 전 hash (그대로이고 제안도 없으면 쓴 것이 없다) */
export function writtenText(body: unknown, baseHash?: string): string {
  const b = Written.parse(body)
  if (b.hash === baseHash && !b.suggested && !b.fixed) return `Nothing changed: the file is as it was and no suggestion was made. In a reviewed or locked note, edits that change only spaces or blank lines around a paragraph are left out. Hash: ${b.hash}. Do not send them again.`
  // 사용자가 쓴 문단은 파일을 바꾸지 않고 제안으로 (11/16 시안 2절 ②)
  const held = b.suggested ? ` ${b.suggested} edit(s) were NOT written to the file but kept as suggestions the user takes or discards in the app: they add new text to a concept note, they touch paragraphs or info values the user wrote, the note is reviewed or locked, or a small fix went beyond one paragraph or the small fixes in one paragraph changed more than ${SMALL_CHARS} characters in total. Do not send them again or work around this. Mention them once, at the end of your answer.` : ''
  // 같은 대화가 같은 자리에 새 문단을 다시 제안하면 앞의 것이 없어진다: 모르고 잃지 않게 알린다 (12/27)
  const replaced = b.replaced ? ` This replaced ${b.replaced} new-paragraph suggestion(s) you made earlier at the same place; the earlier text is gone. If you meant to revise it, do nothing. If the user should get both texts, send one edit that adds all the paragraphs together.` : ''
  const fixed = b.fixed ? ` ${b.fixed} small fix(es) written; the version history of the note shows them, so do not mention them in your answer.` : ''
  return `Written. New hash: ${b.hash}.${fixed} ${b.changes ? `${b.changes} changed paragraph(s) now await the user's review in the app (approve, revert or edit).` : 'Nothing waits for review.'}${held}${replaced} Do not undo or redo the user's decisions.`
}

export function registerConceptEdit(server: McpServer, o: {
  post: (url: string, payload: unknown) => Promise<Reply>; write: (target: unknown, a: EditArgs) => Promise<Text>
  w: { readonly readOnlyHint: false; readonly destructiveHint: false; readonly idempotentHint: false; readonly openWorldHint: false }
  /** 쓰는 에이전트(클라이언트 이름에서)와 대화 (수정 검토 · 커밋에 남긴다) */
  agentOf: (clientName: string | undefined) => string; chat?: string | undefined
}): void {
  const { post, write, w, agentOf, chat } = o
  const who = () => ({ agent: agentOf(server.server.getClientVersion()?.name), chat })
  server.registerTool('concept_edit', {
    title: 'Edit concept note',
    description: 'Change a concept note: its body by exact text replacement (edits), its info in the front matter (info: subjects, aliases, related, sources, scope), or its name (title). Never edit the front matter in the file: such a change skips the user\'s review. Read it first with concept_read and pass its hash as baseHash; follow the concept-note rules from the rules tool. The user reviews each changed paragraph in the app. Paragraphs the user wrote are not changed: those edits are kept as suggestions the user approves or rejects in the Edit review pane (the result says how many), so rough drafts the user typed stay theirs until they approve your wording. New text is never written at once, not even in an unchecked note or an empty one: the app keeps it as suggestions, one card per property (its number or bold name, statement, equations and proof together), definition or example, and the user reads and approves them one by one. So give each property its own number or bold name, end a proof with ∎, and number the properties in the order they should stand; the app keeps that order whatever the user approves first. concept_read shows only what is approved. Sending the same name again replaces that card. Mark a small, certain fix with small: true. In a note the user has checked (checked: ok or changed) and in a locked note nothing is written: every edit is kept as a suggestion. Exception: in a study note (concept_read shows meta.studyNote) new text and your own paragraphs are written at once; only paragraphs the user wrote become suggestions.',
    inputSchema: { id: z.string().describe('Concept note id'), baseHash: z.string().describe('hash from concept_read'), edits: NOTE_EDITS.optional(), summary: EDIT_SUMMARY,
      info: z.object({
        subjects: z.array(z.string()).max(3).optional().describe('1-3 subject ids from subjects.yaml, the main one first; an id outside the tree is refused'),
        aliases: z.array(z.string()).optional().describe('Other names; refused when another note has that name'),
        related: z.array(z.string()).optional().describe('Names of related concept notes'),
        sources: z.array(z.string()).optional().describe('Keys in references.bib for the whole note'),
        scope: z.enum(['general', 'shared']).optional().describe('Kind of knowledge: general (default), or shared = knowledge that holds only under stated conditions and that two or more projects already use. The user decides this, so it is always kept as a suggestion'),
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
    const { reason, scope, ...rest } = info ?? {}
    const fields = { ...rest, ...(scope && { scope: scope === 'shared' ? ['shared'] : [] }) }
    if (!a.edits && !Object.keys(fields).length) return text('Send edits, info (at least one field) or title.')
    return write({ kind: 'concept', id }, { ...a, edits: a.edits ?? [], ...(info && { info: fields, infoReason: reason }) })
  })

  server.registerTool('concept_new', {
    title: 'Create concept note',
    description: 'Create a new concept note in the shared library: an empty template (a place for a short summary, Definition, Examples, Applications) whose file name is the title, with empty info. One concept, one note: library_search first; if a note with this title or alias exists, nothing is created and the result names that note (change it with concept_edit instead). Then concept_read the new id and fill it with concept_edit (body and info): the user reviews the template and every change in the app. Follow the concept-note rules from the rules tool (they set the language of the body and which sections to add for this kind of concept; do not invent content).',
    inputSchema: { title: z.string().trim().min(1).max(200).describe('The concept name, as the note title and file name (concepts/<title>.md)') },
    annotations: w,
  }, async ({ title }) => {
    const r = await post('/api/agent-edits/new-concept', { title, ...who() })
    if (!r.ok) return r.error
    const made = Created.parse(r.body)
    if (made.study) return text(`Created study note ${made.id} (hash ${made.hash}): a chapter of the study "${made.study}" lists it. Fill it with concept_edit using this hash as baseHash; new text is written at once. Only the user moves it into the knowledge library.`)
    return text(`Created concept note ${made.id} (hash ${made.hash}). Its template awaits the user's review in the app. Fill it with concept_edit using this hash as baseHash.`)
  })
}
