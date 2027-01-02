// 노트 한 목록 (연구노트·계산 노트)과 노트 머리말·링크 (10/5 "주제와 노트")
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/notes'
import { parseBody, replies } from '../contract.js'
import { resolveLink } from '../conceptLinks.js'
import { noteLeans } from '../leanChanges.js'
import { listNotes, noteLinks, writeNoteHead, type ConceptLookup, type LinkPlace } from '../noteList.js'
import { revealInFinder } from '../materials.js'
import { requireHash, WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

export function registerNotes(app: FastifyInstance, ctx: RouteContext): void {
  const { wbOf } = ctx
  const lookup = (): ConceptLookup | null => { const ix = ctx.conceptIndex(); return ix && { resolve: (n) => resolveLink(ix, n), rows: (ids) => ix.rows(ids) } }
  const placeOf = (rid: string): LinkPlace => ({ rid, other: (id) => { try { return ctx.registry.get(id) } catch { return null } } })
  /** 프로젝트의 노트 전부 (지운 노트 빼고, 최근 고친 것부터): 상태 · 다시 열 조건 · 성격 · 설명 · 주제 · ★ · 고친 때 */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/notes', replies(C.NoteList), async (req): Promise<C.NoteList> => ({ notes: listNotes(wbOf(req.params.rid)) }))
  /** 노트 머리말 고치기: { file, patch: { title, topics, kind, description, star }, baseHash(줄의 hash) } */
  app.patch<{ Params: { rid: string } }>('/api/researches/:rid/notes/head', replies(C.NoteOne), async (req): Promise<C.NoteOne> => {
    const b = parseBody(C.NoteHeadBody, req.body), marks = b.patch as { locked?: unknown; review?: unknown }
    // The lock and the checked mark are the user's own marks: the agent entrance does not write them (the same guard as docs/head, routes/docs.ts)
    if (req.headers['x-rw-agent'] !== undefined && (marks.locked !== undefined || marks.review !== undefined)) throw new WorkbenchError(403, t('잠금과 확인 표시는 사용자만 바꿉니다. 에이전트 도구로는 하지 못합니다', 'Only the user changes the lock and the checked mark. An agent tool cannot'))
    return { note: writeNoteHead(wbOf(req.params.rid), b.file, b.patch, requireHash(b.baseHash, t('노트 목록 줄의 hash', 'hash of the note list row'))) }
  })
  /** 노트의 링크: 가리키는 개념노트 · 노트 · 작업, 이 노트를 가리키는 노트(최근 고친 순) */
  app.get<{ Params: { rid: string }; Querystring: { file?: string } }>('/api/researches/:rid/notes/links', replies(C.NoteLinks), async (req): Promise<C.NoteLinks> => {
    if (typeof req.query.file !== 'string' || !req.query.file) throw new WorkbenchError(400, t('file이 필요함', 'file is required'))
    return noteLinks(wbOf(req.params.rid), req.query.file, lookup(), placeOf(req.params.rid))
  })
  /** 기댄 글이 바뀐 「확인함」 노트 (명세 156 C23). 개념노트 색인을 쓰므로 쓰는 중인 색인을 기다린다 (app.ts의 preHandler 목록과 같은 까닭) */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/notes/leans', replies(C.NoteLeans), async (req): Promise<C.NoteLeans> => {
    await ctx.conceptIndex()?.ready()
    return { leans: await noteLeans(wbOf(req.params.rid), lookup(), placeOf(req.params.rid), ctx.registry.libraryPath) }
  })
  /** 노트 파일을 Finder에서 보인다 (맥, 노트 머리줄 ⋯ "Finder에서 보기"): { file } */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/notes/reveal', replies(C.NoteOk), async (req): Promise<C.NoteOk> => {
    const wb = wbOf(req.params.rid)
    const { file } = parseBody(C.NoteRevealBody, req.body)
    const row = listNotes(wb).find((n) => n.file === file)
    if (!row) throw new WorkbenchError(404, t(`노트가 아님: ${file}`, `Not a note: ${file}`))
    await revealInFinder(path.join(wb.repo, row.file))
    return { ok: true }
  })
}
