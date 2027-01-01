// 「규칙과 운영」에서 사용자가 하는 일 (명세 158): 글과 폴더를 만들고, 이름을 바꾸고, 옮기고, 지운다. 모두 사용자만 한다:
// 지침 쪽과 운영 쪽은 고치는 법이 달라, 에이전트가 옮길 수 있으면 자기 규칙을 승인 없이 바꾸는 길이 된다.
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/research'
import { commitUserMove, repoTopOf } from '../agentCommit.js'
import { parseBody, replies } from '../contract.js'
import { createDoc, docsIn, moveDoc, moveFolder, renameDoc, trashDoc, trashFolder } from '../docFolders.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { collectWrites, type FileWrite } from '../writeLog.js'
import type { RouteContext } from './context.js'
import { moveNoteToDoc, previewNoteToDoc } from '../noteToDoc.js'
import { changed, refuseWaiting } from './operatingDocs.js'

type Rid = { Params: { rid: string } }
const URL = '/api/researches/:rid/project-docs'

export function registerProjectDocs(app: FastifyInstance, ctx: RouteContext): void {
  const { wbOf, opts } = ctx
  /** 옮긴 것만 담긴 사용자의 커밋으로 곧바로 남긴다: 그래야 git이 문단의 쓴 이를 이어 읽는다 */
  const commitMine = async (rid: string, writes: FileWrite[], what: string): Promise<void> => {
    if (opts.agentCommits === false || opts.sandbox) return
    try {
      const top = await repoTopOf(path.join(wbOf(rid).root, 'x'))
      if (top) await commitUserMove(top, writes, what)
    } catch (e) { app.log.warn(e, '옮긴 글 커밋 실패') }
  }

  void app.register(async (part) => {
    part.addHook('preHandler', async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('이 일은 사용자가 화면에서 합니다', 'Only the user does this, on the screen'))
    })

    part.post<Rid>(URL, replies(C.OperatingDoc), async (req): Promise<C.OperatingDoc> => {
      const made = createDoc(wbOf(req.params.rid), parseBody(C.CreateProjectDocBody, req.body))
      await changed(app, ctx, req.params.rid)
      return made
    })

    part.post<Rid>(`${URL}/move`, replies(C.OperatingDoc), async (req): Promise<C.OperatingDoc> => {
      const { file, ...to } = parseBody(C.MoveProjectDocBody, req.body), { rid } = req.params
      refuseWaiting(ctx, rid, file)
      const { result, writes } = collectWrites(() => moveDoc(wbOf(rid), file, to))
      await commitMine(rid, writes, `move document ${result.title}`)
      await changed(app, ctx, rid)
      return result
    })

    part.post<Rid>(`${URL}/title`, replies(C.OperatingDoc), async (req): Promise<C.OperatingDoc> => {
      const { file, title } = parseBody(C.RenameProjectDocBody, req.body), { rid } = req.params
      refuseWaiting(ctx, rid, file)
      const named = renameDoc(wbOf(rid), file, title)
      await changed(app, ctx, rid)
      return named
    })

    /** 지우기: 노트와 같은 휴지통에 15일. 되살리기는 notes/trash/:id/restore */
    part.delete<Rid & { Querystring: { file?: string } }>(URL, replies(C.TrashedNote), async (req): Promise<C.TrashedNote> => {
      const { rid } = req.params, file = typeof req.query.file === 'string' ? req.query.file : ''
      refuseWaiting(ctx, rid, file)
      const gone = trashDoc(wbOf(rid), file)
      await changed(app, ctx, rid)
      return gone
    })

    part.post<Rid>(`${URL}/folder`, replies(C.MovedDocFolder), async (req): Promise<C.MovedDocFolder> => {
      const { side, name, to } = parseBody(C.MoveDocFolderBody, req.body), { rid } = req.params, wb = wbOf(rid)
      docsIn(wb, side, name).forEach((d) => refuseWaiting(ctx, rid, d.file))
      const { result, writes } = collectWrites(() => moveFolder(wb, side, name, to))
      await commitMine(rid, writes, `move folder ${to.name}`)
      await changed(app, ctx, rid)
      return { docs: result }
    })

    /** 연구노트를 운영 문서로 (PR 3): 먼저 없어지는 것을 보이고, 본 것과 같을 때만 옮긴다 */
    const moveCtx = async () => {
      const index = ctx.conceptIndex()
      await index?.ready()
      return { registry: ctx.registry, place: { lib: ctx.registry.libraryPath, wbOf: ctx.taskWbOf, recordsRoot: ctx.recordsRoot }, index }
    }
    part.post<Rid>(`${URL}/note/preview`, replies(C.NoteToDocPlan), async (req): Promise<C.NoteToDocPlan> => {
      const { note, folder } = parseBody(C.NoteToDocPreviewBody, req.body)
      return previewNoteToDoc(await moveCtx(), req.params.rid, note, folder)
    })
    part.post<Rid>(`${URL}/note`, replies(C.NoteToDocMoved), async (req): Promise<C.NoteToDocMoved> => {
      const { note, folder, plan } = parseBody(C.NoteToDocBody, req.body), { rid } = req.params
      const { moved, writes } = moveNoteToDoc(await moveCtx(), rid, note, folder, plan)
      await commitMine(rid, writes, `move note to operating documents: ${moved.title}`)
      await changed(app, ctx, rid)
      return moved
    })

    part.delete<Rid & { Querystring: { side?: string; name?: string } }>(`${URL}/folder`, replies(C.TrashedNote), async (req): Promise<C.TrashedNote> => {
      const side = C.DocSide.safeParse(req.query.side)
      if (!side.success) throw new WorkbenchError(400, t('어느 쪽의 폴더인지 알 수 없습니다', 'Which side the folder is on is unknown'))
      const { rid } = req.params, wb = wbOf(rid), name = req.query.name ?? ''
      docsIn(wb, side.data, name).forEach((d) => refuseWaiting(ctx, rid, d.file))
      const gone = trashFolder(wb, side.data, name)
      await changed(app, ctx, rid)
      return gone
    })
  })
}
