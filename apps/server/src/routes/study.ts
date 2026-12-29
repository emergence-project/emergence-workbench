import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/study'
import { ConceptCreated } from '@rw/core/contract/library'
import { parseBody, replies } from '../contract.js'
import { checkStudy, createStudy, listStudy, readStudy, saveStudy } from '../study.js'
import { createStudyNote } from '../studyNotes.js'
import type { RouteContext } from './context.js'

/** 공부(책 · 강의, 라이브러리 study/<id>.yaml). 옛 Obsidian Study 읽기(/api/study, /api/study/note)와 겹치지 않게 /api/library/study */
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
}
