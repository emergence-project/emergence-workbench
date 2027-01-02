// 노트 문서 (명세 70): 개념노트와 프로젝트 노트를 한 경로로 읽고 고친다 (docs.ts). 옛 경로(/concepts/:id · /notes/meta · /notes/trash)는 화면을 옮길 때까지 둔다
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import * as D from '@rw/core/contract/docs'
import { parseBody, replies } from '../contract.js'
import { docAbsPath, docBacklinks, listDocTrash, patchDocHead, readDoc, renameProjectNote, restoreDoc, searchDocs, trashDoc, writeDocBody, type DocPlace } from '../docs.js'
import { undoChanges } from '../fileChanges.js'
import { linkSource } from '../leanSource.js'
import { moveNote, movePlaces, previewMove } from '../noteMove.js'
import { revealInFinder } from '../materials.js'
import { labelBlock, labelUsers, placedBlocks, projectBlocks } from '../noteBlocks.js'
import { withBase } from '../studyCopy.js'
import { assertStudyMoveByUser } from '../studyNotes.js'
import { WorkbenchError } from '../workbench.js'
import { assertConceptTitleFree } from '../conceptNotes.js'
import { t } from '../i18n.js'
import type { RouteContext } from './context.js'

export function registerDocs(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, taskWbOf: wbOf, recordsRoot } = ctx
  const place = (): DocPlace => ({ lib: registry.libraryPath, wbOf, recordsRoot })
  const { marks } = linkSource({ registry, conceptIndex: ctx.conceptIndex, wbOf })
  const docOf = (q: { doc?: unknown }) => {
    if (typeof q.doc !== 'string' || !q.doc) throw new WorkbenchError(400, t('doc이 없음', 'doc is missing'))
    return q.doc
  }
  type Rid = { Params: { rid: string } }
  type RidDoc = Rid & { Querystring: { doc?: string } }

  app.get<RidDoc>('/api/researches/:rid/docs/body', replies(D.NoteDoc), async (req): Promise<D.NoteDoc> => readDoc(place(), req.params.rid, docOf(req.query)))
  /** 본문 고치기 (머리말 글자는 그대로, 잠긴 노트는 423, 다른 곳에서 바뀌었으면 409) */
  app.put<Rid>('/api/researches/:rid/docs/body', replies(D.NoteDoc), async (req): Promise<D.NoteDoc> => {
    const { doc, body, baseHash } = parseBody(D.DocBodyBody, req.body)
    return writeDocBody(place(), req.params.rid, doc, body, baseHash)
  })
  /** 머리말 고치기: 이름 · 요약 · 잠금 · 사용자 확인 중 보낸 칸만 */
  app.patch<Rid>('/api/researches/:rid/docs/head', replies(D.DocHeadSaved), async (req): Promise<D.DocHeadSaved> => {
    const { doc, patch, baseHash } = parseBody(D.DocHeadBody, req.body)
    // The lock and the checked mark are the user's own marks: the agent entrance does not write them (the same guard as the move and the undo below)
    if (req.headers['x-rw-agent'] !== undefined && (patch.locked !== undefined || patch.review !== undefined)) throw new WorkbenchError(403, t('잠금과 확인 표시는 사용자만 바꿉니다. 에이전트 도구로는 하지 못합니다', 'Only the user changes the lock and the checked mark. An agent tool cannot'))
    const library = req.params.rid === LIBRARY_RID
    // 개념노트 이름은 다른 노트가 이미 쓰는 이름(제목 · 별칭)이면 바꾸지 않는다 (명세 58, /concepts/:id/title과 같은 검사)
    if (library && patch.title !== undefined) {
      const index = ctx.conceptIndex()
      await index?.ready()
      const title = patch.title.trim()
      assertConceptTitleFree(index?.resolve(title), doc, title)
    }
    // 프로젝트 노트를 「확인함」으로 적으면 기댄 글의 해시를 함께 적는다 (명세 156 C30). 링크를 개념노트 색인으로 푼다. 제목과 함께 고칠 때도 같다
    const check = !library && patch.review === 'ok'
    if (check) await ctx.conceptIndex()?.ready()
    const leans = check ? (file: string) => marks(req.params.rid, file) : undefined
    if (!library && patch.title !== undefined) return renameProjectNote(place(), req.params.rid, doc, { ...patch, title: patch.title }, baseHash, leans)
    const out = patchDocHead(place(), req.params.rid, doc, patch, baseHash, leans)
    if (library && patch.title !== undefined) ctx.conceptIndex()?.invalidate()
    return out
  })
  /** 노트 옮기기 (noteMove.ts): 고를 수 있는 곳 · 옮기기 전에 보일 것 · 옮기기 · 되돌리기 */
  const move = async () => { const index = ctx.conceptIndex(); await index?.ready(); return { registry, place: place(), index } }
  app.get<RidDoc>('/api/researches/:rid/docs/move', replies(D.DocMovePlaces), async (req): Promise<D.DocMovePlaces> => movePlaces(await move(), req.params.rid, docOf(req.query)))
  app.post<Rid>('/api/researches/:rid/docs/move/preview', replies(D.DocMovePlan), async (req): Promise<D.DocMovePlan> => {
    const { doc, to } = parseBody(D.DocMovePreviewBody, req.body)
    return withBase(registry.libraryPath, doc, previewMove(await move(), req.params.rid, doc, to))
  })
  app.post<Rid>('/api/researches/:rid/docs/move', replies(D.DocMoved), async (req): Promise<D.DocMoved> => {
    const { doc, to, plan, body } = parseBody(D.DocMoveBody, req.body)
    if (req.headers['x-rw-agent'] !== undefined) assertStudyMoveByUser(registry.libraryPath, req.params.rid, doc, to)
    return moveNote(await move(), req.params.rid, doc, to, plan, body)
  })
  app.post('/api/docs/undo', replies(D.DocUndone), async (req): Promise<D.DocUndone> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('옮긴 노트는 사용자만 되돌립니다. 에이전트 도구로는 하지 못합니다', 'Only the user undoes a move. An agent tool cannot'))
    const { back, skipped } = undoChanges(parseBody(D.DocUndoBody, req.body).undo)
    ctx.conceptIndex()?.invalidate()
    return { ...back, skipped }
  })
  /** 노트의 블록 (명세 123): 프로젝트의 블록 목록과, 가리킬 이름표 붙이기 */
  app.get<Rid>('/api/researches/:rid/docs/blocks', replies(D.DocBlocks), async (req): Promise<D.DocBlocks> => ({ blocks: projectBlocks(wbOf(req.params.rid)) }))
  app.get<Rid>('/api/researches/:rid/docs/blocks/users', replies(D.DocBlockUsers), async (req): Promise<D.DocBlockUsers> => {
    const { rid } = req.params, q = parseBody(D.DocBlockUsersQuery, req.query), wb = wbOf(rid)
    // 다른 노트로 옮긴 블록은 그대로 찾으므로 알리지 않는다
    const kept = new Set([wb, wb.more.shared?.()].flatMap((w) => (w ? placedBlocks(w) : [])).flatMap(({ block: b }) => (b.label && b.doc !== q.not ? [b.label] : [])))
    const labels = new Set(q.labels.split(',').filter((l) => !kept.has(l)))
    const users: D.DocBlockUsers['users'] = labelUsers(wb, labels, q.not).map((u) => ({ ...u, rid }))
    // 라이브러리의 블록은 모든 프로젝트가 쓴다. 읽지 못한 프로젝트는 건너뛴다
    if (rid === LIBRARY_RID) for (const r of registry.list()) try { if (r.available) users.push(...labelUsers(wbOf(r.id), labels).map((u) => ({ ...u, rid: r.id, project: r.title }))) } catch { /* 아래 프로젝트로 */ }
    return { users }
  })
  app.post<Rid>('/api/researches/:rid/docs/blocks/label', replies(D.DocBlockLabel), async (req): Promise<D.DocBlockLabel> => ({ label: labelBlock(place(), req.params.rid, parseBody(D.DocBlockLabelBody, req.body)) }))
  app.post<Rid>('/api/researches/:rid/docs/reveal', replies(D.DocOk), async (req): Promise<D.DocOk> => {
    const file = docAbsPath(place(), req.params.rid, parseBody(D.DocRevealBody, req.body).doc)
    if (!ctx.opts.sandbox && !process.env.VITEST) await revealInFinder(file)
    return { ok: true }
  })
  app.get<RidDoc>('/api/researches/:rid/docs/backlinks', replies(D.DocBacklinks), async (req): Promise<D.DocBacklinks> => {
    await ctx.conceptIndex()?.ready()
    return { count: docBacklinks(place(), registry, ctx.conceptIndex(), req.params.rid, docOf(req.query)) }
  })
  /** 지우기 (15일 보관) */
  app.delete<RidDoc>('/api/researches/:rid/docs', replies(D.DocTrashed), async (req): Promise<D.DocTrashed> => trashDoc(place(), req.params.rid, docOf(req.query)))
  app.get<Rid>('/api/researches/:rid/docs/trash', replies(D.DocTrashList), async (req): Promise<D.DocTrashList> => ({ items: listDocTrash(place(), req.params.rid) }))
  app.post<Rid & { Params: { id: string } }>('/api/researches/:rid/docs/trash/:id/restore', replies(D.DocRestored), async (req): Promise<D.DocRestored> => restoreDoc(place(), req.params.rid, req.params.id))
  /** 두 종류 노트의 본문 찾기 */
  app.get<{ Querystring: { q?: string; limit?: string } }>('/api/docs/search', replies(D.DocSearch), async (req): Promise<D.DocSearch> => {
    await ctx.conceptIndex()?.ready()
    return { items: searchDocs(place(), registry, ctx.conceptIndex(), String(req.query.q ?? ''), Number(req.query.limit) || 20) }
  })
}
