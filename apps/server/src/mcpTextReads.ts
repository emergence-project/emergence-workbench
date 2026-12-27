// 에이전트용 입구(mcp.ts)의 본문 도구 (명세 87): 논문 PDF 본문 읽기(read_paper_text, PR 2)와 모든 프로젝트의 노트 · 원고 · 일지 본문 찾기(search_text, PR 3).
// mcp.ts에서 떼어 냄 (12/13, 구조 래칫). 앱 서버 API만 부르고 파일을 직접 읽지 않는다. 모두 읽기 도구다. project_status 요약의 정리 안 한 인용 줄(PR 4)도 여기 둔다
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { PaperText, type UnsummarizedCite } from '@rw/core/contract/papers'
import { TextSearch } from '@rw/core/contract/search'
import type { Text } from './mcp.js'
import { registerLibraryReads } from './mcpLibraryReads.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
type Hints = { readonly readOnlyHint: boolean; readonly openWorldHint: false }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const enc = encodeURIComponent

/** project_status 요약에 붙이는 한 줄 (명세 87 PR 4): 「정리하지 않은 인용 N개」와 키 앞 10개 */
export function unsummarizedLine(items: UnsummarizedCite[]): string {
  const shown = items.slice(0, 10).map((i) => i.key).join(', ')
  return `정리하지 않은 인용 ${items.length}개: ${shown}${items.length > 10 ? ' …' : ''} (문헌노트 papers/<키>.md나 개념노트 sources:로 정리)`
}

/** read_paper_text의 find 답 (명세 144 PR 1): 쪽과 앞뒤 글. 찾은 구절은 >>> <<< 사이에 둔다 */
function foundText(b: PaperText, f: NonNullable<PaperText['found']>): string {
  const where = `pages ${b.from}-${b.to} of ${b.pages}`
  const unread = f.noText.length ? `\nNo text could be taken from page(s) ${f.noText.join(', ')}, so they were not searched.` : ''
  if (!f.total) return `${b.key}: Not found in ${where}.${unread}`
  const hits = f.hits.map((h) => `[page ${h.page}${h.endPage ? `-${h.endPage}` : ''}]\n${h.before}>>>${h.match}<<<${h.after}`)
  return `${b.key}: found ${f.total} time(s) in ${where}${f.total > hits.length ? `, first ${hits.length} shown` : ''}.${unread}\n\n${hits.join('\n\n')}`
}

export function registerTextReads(server: McpServer, o: { get: (url: string) => Promise<Reply>; ro: Hints }): void {
  const { get, ro } = o
  // 라이브러리 상태 · 공부 계획의 한 장 (12/20 피드백). mcp.ts가 줄 한도에 닿아 여기서 건다
  registerLibraryReads(server, o)
  // 논문 PDF 본문 (명세 87 PR 2): 문헌노트를 쓰거나 근거를 확인할 때 PDF를 직접 읽는다. 읽기만 한다
  server.registerTool('read_paper_text', {
    title: 'Read paper text',
    description: 'The text of a paper\'s PDF by its bib key, with [page n] marks, at most 60,000 characters per call. Pass from / to for a page range; when the answer stops early, next is the first page to read next. Keys come from search_library or the project bib. A key without a PDF answers why. Pass find to check a quotation instead: the answer gives the pages where that exact phrase is, with the text around it, or "Not found". Only line breaks, words split at a line end and joined letters (ﬁ) are treated as the same; a similar phrase is not a match. Pages are counted from the first page of the PDF.',
    inputSchema: {
      key: z.string().describe('Bib key of the paper (in the library references.bib)'),
      from: z.number().int().min(1).optional().describe('First page (default 1)'),
      to: z.number().int().min(1).optional().describe('Last page (default: the last page)'),
      find: z.string().min(1).max(1000).optional().describe('A phrase copied from the paper: return where it is instead of the text'),
    },
    annotations: ro,
  }, async ({ key, from, to, find }) => {
    const q = new URLSearchParams([...(from ? [['from', String(from)]] : []), ...(to ? [['to', String(to)]] : []), ...(find ? [['find', find]] : [])])
    const r = await get(`/api/papers/${enc(key)}/text${q.size ? `?${q}` : ''}`)
    if (!r.ok) return r.error
    const p = PaperText.safeParse(r.body)
    if (!p.success) return text('The app answered in an unexpected shape.')
    const b = p.data
    if (b.found) return text(foundText(b, b.found))
    return text(`${b.key}: pages ${b.from}-${b.to} of ${b.pages}${b.next ? ` (continue with from: ${b.next})` : ''}\n\n${b.text}`)
  })

  // 본문 찾기 (명세 87 PR 3): 모든 프로젝트의 노트 · 원고 · 일지에서 쓴 것. 중앙 대화는 「X에 대해 모든 프로젝트에서 쓴 것」을 이것으로 답한다
  server.registerTool('search_text', {
    title: 'Search note text',
    description: 'Find lines in the text of notes, calculation notes, manuscripts (Markdown and LaTeX) and journals across all projects. Every word must be on the line; case and accents are ignored. Each hit gives the project, file, line number and the lines before and after, so you can read that part of a note with read_note (project = the rid shown). Journal hits come with their lines only.',
    inputSchema: {
      query: z.string().min(1).describe('Words to find on one line'),
      limit: z.number().int().min(1).max(50).optional().describe('How many lines to return (default 20)'),
    },
    annotations: ro,
  }, async ({ query, limit }) => {
    const r = await get(`/api/search/text?q=${enc(query)}&limit=${limit ?? 20}`)
    if (!r.ok) return r.error
    const p = TextSearch.safeParse(r.body)
    if (!p.success) return text('The app answered in an unexpected shape.')
    const b = p.data
    if (!b.items.length) return text(`No line matches "${query}".`)
    const lines = b.items.map((h) => [`${h.project} (${h.rid}) · ${h.file}:${h.line} · ${h.kind === 'log' ? 'journal' : h.name}`, ...(h.before ? [`  ${h.before}`] : []), `> ${h.text}`, ...(h.after ? [`  ${h.after}`] : [])].join('\n'))
    return text(`${b.total} matching line(s)${b.total > b.items.length ? `, first ${b.items.length}` : ''}.\n\n${lines.join('\n\n')}`)
  })
}
