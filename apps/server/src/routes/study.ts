import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import { TrashedNote, TrashList } from '@rw/core/contract/research'
import * as C from '@rw/core/contract/study'
import { ConceptCreated } from '@rw/core/contract/library'
import { parseBody, replies } from '../contract.js'
import { archiveStudy, checkStudy, createStudy, listStudy, listStudyTrash, readStudy, restoreStudy, saveStudy, setStudyState, trashStudy } from '../study.js'
import { createStudyNote } from '../studyNotes.js'
import type { RouteContext } from './context.js'

/** 공부 주제(라이브러리 study/<id>.yaml). 옛 Obsidian Study 읽기(/api/study, /api/study/note)와 겹치지 않게 /api/library/study */
export function registerStudy(app: FastifyInstance, ctx: RouteContext): void {
  const lib = () => ctx.registry.libraryPath
  const read = (id: string): C.StudyBook => { const ix = ctx.conceptIndex(); return readStudy(lib(), id, (ids) => ix?.rows(ids) ?? [], (study) => ix?.studyNotes(study) ?? []) }
  app.get('/api/library/study', replies(C.StudyBooks), async (): Promise<C.StudyBooks> => {
    const ix = ctx.conceptIndex()
    await ix?.ready()
    return listStudy(lib(), (ids) => ix?.rows(ids) ?? [])
  })
  app.post('/api/library/study', replies(C.StudyCreated), async (req): Promise<C.StudyCreated> => createStudy(lib(), parseBody(C.NewStudyBookBody, req.body)))
  /** 장에 적어 둔 노트를 공부 노트로 만든다 (명세 175). 같은 이름의 노트가 있으면 그 노트를 장에 잇는다 */
  app.post<{ Params: { id: string } }>('/api/library/study/:id/note', replies(ConceptCreated), async (req): Promise<ConceptCreated> => {
    const ix = ctx.conceptIndex()
    await ix?.ready()
    const made = createStudyNote(lib(), ix, req.params.id, parseBody(C.NewStudyNoteBody, req.body).concept)
    ix?.invalidate()
    return made
  })
  app.get<{ Params: { id: string } }>('/api/library/study/:id', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    await ctx.conceptIndex()?.ready()
    return read(req.params.id)
  })
  app.put<{ Params: { id: string } }>('/api/library/study/:id', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    saveStudy(lib(), req.params.id, parseBody(C.SaveStudyBookBody, req.body))
    return read(req.params.id)
  })
  app.post<{ Params: { id: string } }>('/api/library/study/:id/check', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    checkStudy(lib(), req.params.id, parseBody(C.StudyCheckBody, req.body))
    return read(req.params.id)
  })
  app.post<{ Params: { id: string } }>('/api/library/study/:id/state', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    setStudyState(lib(), req.params.id, parseBody(C.StudyStateBody, req.body))
    return read(req.params.id)
  })
  // 보관 · 삭제 (12/31 피드백). 지운 주제는 노트와 같은 휴지통에 15일. 그동안 그 주제의 공부 노트는 지식에 보인다 (명세 175): 색인을 다시 본다
  app.post<{ Params: { id: string } }>('/api/library/study/:id/archive', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    archiveStudy(lib(), req.params.id, parseBody(C.StudyArchiveBody, req.body).archived)
    return read(req.params.id)
  })
  const records = () => ctx.recordsRoot(LIBRARY_RID)
  app.delete<{ Params: { id: string } }>('/api/library/study/:id', replies(TrashedNote), async (req): Promise<TrashedNote> => {
    const gone = trashStudy(lib(), records(), req.params.id)
    ctx.conceptIndex()?.invalidate()
    return gone
  })
  app.get('/api/library/study-trash', replies(TrashList), async (): Promise<TrashList> => (lib() ? listStudyTrash(records()) : []))
  app.post<{ Params: { id: string } }>('/api/library/study-trash/:id/restore', replies(C.StudyCreated), async (req): Promise<C.StudyCreated> => {
    const back = restoreStudy(lib(), records(), req.params.id)
    ctx.conceptIndex()?.invalidate()
    return back
  })
}
