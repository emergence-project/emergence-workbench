import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import { TrashedNote, TrashList } from '@rw/core/contract/research'
import * as C from '@rw/core/contract/study'
import { parseBody, replies } from '../contract.js'
import { archiveStudy, checkStudy, createStudy, listStudy, listStudyTrash, readStudy, restoreStudy, saveStudy, setStudyState, trashStudy } from '../study.js'
import type { RouteContext } from './context.js'

/** 공부 주제(라이브러리 study/<id>.yaml). 옛 Obsidian Study 읽기(/api/study, /api/study/note)와 겹치지 않게 /api/library/study */
export function registerStudy(app: FastifyInstance, ctx: RouteContext): void {
  const lib = () => ctx.registry.libraryPath
  app.get('/api/library/study', replies(C.StudyBooks), async (): Promise<C.StudyBooks> => {
    const ix = ctx.conceptIndex()
    await ix?.ready()
    return listStudy(lib(), (ids) => ix?.rows(ids) ?? [])
  })
  app.post('/api/library/study', replies(C.StudyCreated), async (req): Promise<C.StudyCreated> => createStudy(lib(), parseBody(C.NewStudyBookBody, req.body)))
  app.get<{ Params: { id: string } }>('/api/library/study/:id', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    const ix = ctx.conceptIndex()
    await ix?.ready()
    return readStudy(lib(), req.params.id, (ids) => ix?.rows(ids) ?? [])
  })
  app.put<{ Params: { id: string } }>('/api/library/study/:id', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    saveStudy(lib(), req.params.id, parseBody(C.SaveStudyBookBody, req.body))
    const ix = ctx.conceptIndex()
    return readStudy(lib(), req.params.id, (ids) => ix?.rows(ids) ?? [])
  })
  app.post<{ Params: { id: string } }>('/api/library/study/:id/check', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    checkStudy(lib(), req.params.id, parseBody(C.StudyCheckBody, req.body))
    const ix = ctx.conceptIndex()
    return readStudy(lib(), req.params.id, (ids) => ix?.rows(ids) ?? [])
  })
  app.post<{ Params: { id: string } }>('/api/library/study/:id/state', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    setStudyState(lib(), req.params.id, parseBody(C.StudyStateBody, req.body))
    const ix = ctx.conceptIndex()
    return readStudy(lib(), req.params.id, (ids) => ix?.rows(ids) ?? [])
  })
  // 보관 · 삭제 (12/31 피드백). 지운 주제는 노트와 같은 휴지통에 15일
  app.post<{ Params: { id: string } }>('/api/library/study/:id/archive', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    archiveStudy(lib(), req.params.id, parseBody(C.StudyArchiveBody, req.body).archived)
    const ix = ctx.conceptIndex()
    return readStudy(lib(), req.params.id, (ids) => ix?.rows(ids) ?? [])
  })
  const records = () => ctx.recordsRoot(LIBRARY_RID)
  app.delete<{ Params: { id: string } }>('/api/library/study/:id', replies(TrashedNote), async (req): Promise<TrashedNote> => trashStudy(lib(), records(), req.params.id))
  app.get('/api/library/study-trash', replies(TrashList), async (): Promise<TrashList> => (lib() ? listStudyTrash(records()) : []))
  app.post<{ Params: { id: string } }>('/api/library/study-trash/:id/restore', replies(C.StudyCreated), async (req): Promise<C.StudyCreated> => restoreStudy(lib(), records(), req.params.id))
}
