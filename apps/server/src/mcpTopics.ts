// 에이전트용 입구(mcp.ts)의 주제 도구 (12/14 피드백 14:38 「프로젝트 안 하위 항목은 그 프로젝트 에이전트가」): topic_new · note_topics · note_info · concept_link,
// 그리고 note_new가 함께 쓰는 노트 주제 정하기. 화면의 주제 만들기 · 노트 머리말 고치기와 같은 API만 부른다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { TOPIC_DESCRIPTION_MAX } from '@rw/core'
import { ConceptsLinked } from '@rw/core/contract/library'
import { NOTE_CATEGORIES, NoteList } from '@rw/core/contract/notes'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: false; readonly openWorldHint: false; readonly destructiveHint: false; readonly idempotentHint: false }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const fail = (s: string): Text => ({ content: [{ type: 'text', text: s }], isError: true })
const enc = encodeURIComponent

/** 옛 경로로 부른 노트의 지금 경로를 알리는 말. 상대 링크는 지금 폴더에서 세어야 맞다 */
export const movedText = (now: string): string => `This note has moved to ${now}. Use this path from now on, and write relative links and figure paths from its folder.`

export function registerTopicTools(server: McpServer, o: {
  project: z.ZodString
  read: (url: string) => Promise<Reply>
  write: (url: string, payload: unknown, method?: 'POST' | 'PATCH') => Promise<Reply>
  w: Hints
}) {
  const { project, read, write, w } = o
  const topics = z.array(z.string()).optional().describe('Topic ids the note belongs to (from project_status or topic_new), main topic first')
  /** 노트 머리말(주제 · 성격)을 바꾼다: 목록 줄의 hash로 (notes/head는 baseHash가 있어야 한다). file = 바꾼 뒤의 경로 (주 주제가 바뀌면 폴더가 옮겨 간다) */
  const setNoteHead = async (rid: string, file: string, patch: { topics?: string[]; kind?: 'summary' }): Promise<{ ok: true; file: string } | { ok: false; error: Text }> => {
    const list = await read(`/api/researches/${enc(rid)}/notes`)
    if (!list.ok) return list
    const row = (list.body as { notes: { file: string; hash: string }[] }).notes.find((n) => n.file === file)
    if (!row) return { ok: false, error: fail(`No note with file ${file} in note_list`) }
    const r = await write(`/api/researches/${enc(rid)}/notes/head`, { file, patch, baseHash: row.hash }, 'PATCH')
    return r.ok ? { ok: true, file: (r.body as { note: { file: string } }).note.file } : r
  }

  server.registerTool('topic_new', {
    title: 'Create topic', annotations: w,
    description: 'Create a topic in a project (a group of notes, shown on the project\'s topic board). Returns its id; put notes in it with note_new topics or note_topics.',
    inputSchema: { project, title: z.string().trim().min(1).max(80).describe('Topic name the user sees'), description: z.string().trim().optional().describe(`What the topic is about: one line first, then "- " list lines when it needs more. Up to ${TOPIC_DESCRIPTION_MAX} characters (math counts visible characters)`) },
  }, async ({ project: rid, title, description }) => {
    const list = await read(`/api/researches/${enc(rid)}/topics`)
    if (!list.ok) return list.error
    const r = await write(`/api/researches/${enc(rid)}/topics`, { title, ...(description && { description }), baseHash: (list.body as { hash: string }).hash })
    return r.ok ? text(`Created topic: ${JSON.stringify((r.body as { topic: { id: string; title: string } }).topic)}`) : r.error
  })
  server.registerTool('note_topics', {
    title: 'Set note topics', annotations: w,
    description: 'Set which topics a project note belongs to (topic ids from project_status or topic_new; the first is its main topic, an empty list moves it to loose notes). The note body is not changed. Changing the main topic can move the note folder: the answer gives the path to use next.',
    inputSchema: { project, file: z.string().describe('Repository-relative note path from note_list'), topics: topics.unwrap() },
  }, async ({ project: rid, file, topics: ids }) => { const r = await setNoteHead(rid, file, { topics: ids }); return r.ok ? text(`Topics of ${r.file}: ${ids.join(', ') || '(none)'}${r.file === file ? '' : `. ${movedText(r.file)}`}`) : r.error })

  // 노트 정보의 빈 칸 채우기 (12/28 피드백 02:21): 이미 적힌 값 · 잠긴 노트 · 해결한 노트는 바꾸지 않는다. 읽은 줄의 hash로 써서 그새 적은 값도 덮지 않는다
  server.registerTool('note_info', {
    title: 'Fill empty note info', annotations: w,
    description: 'Fill the kind or the description of a project note when it is empty (for example what the format check reports as missing). A value that is already written is not changed, and a locked or solved note is refused: tell the user what you would change instead. The note body is not changed.',
    inputSchema: {
      project, file: z.string().describe('Repository-relative note path from note_list'),
      kind: z.enum(NOTE_CATEGORIES).optional().describe('What the note is'),
      description: z.string().trim().min(1).optional().describe('What the note is about, in the language of the note: one line first, then "- " list lines when it needs more. Up to 200 characters'),
    },
  }, async ({ project: rid, file, kind, description }) => {
    if (!kind && !description) return fail('Send kind, description or both')
    const list = await read(`/api/researches/${enc(rid)}/notes`)
    if (!list.ok) return list.error
    const row = NoteList.parse(list.body).notes.find((n) => n.file === file)
    if (!row) return fail(`No note with file ${file} in note_list`)
    if (row.locked || row.status === 'solved') return fail(`Not changed: this note is ${row.locked ? 'locked' : 'solved (the user confirmed it)'}. Tell the user what you would write`)
    // 계산 노트에 성격이 없으면 사용자가 미분류로 정한 것이다 (kind: none, noteList.ts)
    const taken = [...(kind && (row.kind ? !row.kindAuto : row.type === 'calc') ? [`kind (${row.kind ?? 'none'})`] : []), ...(description && row.description && !row.descriptionAuto ? ['description'] : [])]
    if (taken.length) return fail(`Not changed: already written by someone: ${taken.join(', ')}. This tool fills only empty fields. Tell the user what you would change`)
    const r = await write(`/api/researches/${enc(rid)}/notes/head`, { file, patch: { ...(kind && { kind }), ...(description && { description }) }, baseHash: row.hash }, 'PATCH')
    return r.ok ? text(`Filled ${[kind && `kind: ${kind}`, description && 'description'].filter(Boolean).join(', ')} of ${file}`) : r.error
  })

  // 개념노트를 프로젝트에 잇기 (12/28 피드백 21:39): 링크 더하기라 카드가 없다. 끊기는 화면에서 사용자만 한다
  server.registerTool('concept_link', {
    title: 'Link concept notes to project', annotations: w,
    description: 'Link concept notes to a whole project (the same as "Link" on the concept note; the project then shows under "Used in" of each note). Link only the notes the user named or agreed to; ask first when a name fits several notes or when you want to add others. If one id does not exist, nothing is linked. Afterwards tell the user the titles you linked. It only adds: the user unlinks on the concept note.',
    inputSchema: { project, ids: z.array(z.string().min(1)).min(1).max(50).describe('Concept note ids from library_search, all in one call') },
  }, async ({ project: rid, ids }) => {
    const r = await write(`/api/researches/${enc(rid)}/concepts/link`, { ids })
    if (!r.ok) return r.error
    const { added, already } = ConceptsLinked.parse(r.body)
    const titles = (of: typeof added) => of.map((c) => c.title).join(' · ') || '(none)'
    return text(`Linked to the project: ${titles(added)}${already.length ? `\nAlready linked: ${titles(already)}` : ''}`)
  })

  return { topics, setNoteHead }
}
