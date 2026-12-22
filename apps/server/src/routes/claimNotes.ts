// 「노트에 반영」 (명세 109). 요청 · 응답 모양은 @rw/core/contract/claimNotes, 하는 일은 claimToNote.ts
import type { FastifyInstance } from 'fastify'
import * as N from '@rw/core/contract/claimNotes'
import { AgentEditStore } from '../agentEdits.js'
import { writeStatusFor } from '../agentStatus.js'
import { linkStatesOf, notesOfTask, putAgain, putInNote, sectionsOfNote, type NoteCtx } from '../claimToNote.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export function registerClaimNotes(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, wbOf, broadcast } = ctx
  type P = { rid: string; id: string }
  type File = { Params: { rid: string }; Querystring: { file?: string } }
  const of = (rid: string): NoteCtx => ({ wb: wbOf(rid), rid, library: registry.libraryPath, io: { lib: registry.libraryPath, wbOf }, store: new AgentEditStore(AgentEditStore.fileFor(registry.configDir, registry.libraryPath)) })
  const userOnly = (req: { headers: Record<string, unknown> }) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('주장을 노트에 반영하는 일은 사용자가 앱에서 직접 합니다. 에이전트 도구로는 하지 못합니다', 'Only the user puts a claim into a note, in the app. Agent tools cannot'))
  }
  const fileOf = (q: { file?: string }) => { if (!q.file) throw new WorkbenchError(400, t('file이 필요함', 'file is required')); return q.file }
  /** 화면이 다시 읽게 (노트 · 수정 검토 · 작업의 반영 표시) */
  const wrote = async (rid: string) => {
    broadcast({ type: 'research', research: rid })
    try { await writeStatusFor(registry, rid) } catch (e) { app.log.error(e, '노트에 반영한 뒤 STATUS 갱신 실패') }
  }
  app.get<File>('/api/researches/:rid/note-sections', replies(N.NoteSections), async (req): Promise<N.NoteSections> => sectionsOfNote(wbOf(req.params.rid), fileOf(req.query)))
  app.get<File>('/api/researches/:rid/note-claims', replies(N.ClaimLinkStates), async (req): Promise<N.ClaimLinkStates> => linkStatesOf(wbOf(req.params.rid), registry.libraryPath, fileOf(req.query)))
  app.get<{ Params: P }>('/api/researches/:rid/tasks/:id/notes', replies(N.ClaimNotes), async (req): Promise<N.ClaimNotes> => notesOfTask(of(req.params.rid), req.params.id))
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/to-note', replies(N.NotePut), async (req): Promise<N.NotePut> => {
    userOnly(req)
    const { rid, id } = req.params
    const done = await putInNote(of(rid), id, parseBody(N.PutInNoteBody, req.body))
    await wrote(rid)
    return done
  })
  app.post<{ Params: P }>('/api/researches/:rid/tasks/:id/to-note-again', replies(N.NotePut), async (req): Promise<N.NotePut> => {
    userOnly(req)
    const { rid, id } = req.params
    const done = await putAgain(of(rid), id, parseBody(N.PutAgainBody, req.body))
    await wrote(rid)
    return done
  })
}
