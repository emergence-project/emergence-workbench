/**
 * 달력 메모를 읽고 적고 고치는 도구 (12/28 사용자 결정, looseMemos.ts · routes/memos.ts). 어느 프로젝트에도 속하지 않는 사용자의 메모라 모든 대화에 낸다.
 * 지우기 · 끝냄 · 피드백으로 옮기기는 사용자만 한다: 도구를 두지 않는다. 고친 글에는 에이전트 이름이 남아, 화면이 고치기 전 글을 보이고 되돌린다.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { Memos } from '@rw/core/contract/memos'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
/** 메모 하나의 길이 (looseMemos.ts가 자르는 길이와 같다. 도구는 자르지 않고 거절한다) */
const Body = z.string().trim().min(1).max(4000)

export function registerMemoTools(server: McpServer, d: {
  get(url: string): Promise<Reply>
  send(url: string, payload: unknown, method?: 'POST' | 'PATCH'): Promise<Reply>
  /** 메모에 남길 에이전트 이름 */
  by(): string
}): void {
  server.registerTool('day_memo_list', {
    title: 'Calendar memos',
    description: 'The user\'s calendar memos (달력 메모): short memos that belong to no project, newest first, with id, date, text and hash. Finished memos are left out unless done is true. Project memos are records (record_list).',
    inputSchema: { done: z.boolean().optional().describe('Also list finished memos') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ done }) => {
    const r = await d.get('/api/memos')
    if (!r.ok) return r.error
    const { on, memos } = Memos.parse(r.body)
    if (!on) return text('This app has no feedback folder, so there are no calendar memos.')
    return text(JSON.stringify(memos.filter((m) => done || !m.done).map(({ agent, ...m }) => ({ ...m, ...(agent && { lastBy: agent.by }) })), null, 1))
  })

  server.registerTool('day_memo_add', {
    title: 'Add a calendar memo',
    description: 'Write a new calendar memo when the user asks you to note something that belongs to no project. The first line is its title; #word adds a tag. The user sees that you wrote it. Work of a project goes to record_add instead.',
    inputSchema: { text: Body.describe('The memo (Markdown)') },
    annotations: write,
  }, async (a) => {
    const r = await d.send('/api/memos', { text: a.text, agent: d.by() })
    if (!r.ok) return r.error
    const made = Memos.parse(r.body).memos[0]
    return text(`Added${made ? ` ${made.id} (hash ${made.hash})` : ''}.`)
  })

  server.registerTool('day_memo_edit', {
    title: 'Edit a calendar memo',
    description: 'Replace the text of one calendar memo when the user asks. Send the whole new text with the hash from day_memo_list as baseHash. The user sees what you changed and can undo it. Only the user deletes, finishes or moves a memo.',
    inputSchema: { id: z.string().describe('Memo id from day_memo_list'), baseHash: z.string().describe('hash from day_memo_list'), text: Body.describe('The whole new text (Markdown)') },
    annotations: write,
  }, async ({ id, ...a }) => {
    const r = await d.send(`/api/memos/${encodeURIComponent(id)}`, { ...a, agent: d.by() }, 'PATCH')
    if (!r.ok) return r.error
    const now = Memos.parse(r.body).memos.find((m) => m.id === id)
    return text(`Saved${now ? ` (hash ${now.hash})` : ''}.`)
  })
}
