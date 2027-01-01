import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID, sameNoteFile } from '@rw/core'
import { FileSaved } from '@rw/core/contract/history'
import { TrashedNote, TrashList } from '@rw/core/contract/research'
import { DocOk } from '@rw/core/contract/docs'
import * as C from '@rw/core/contract/study'
import { ConceptCreated } from '@rw/core/contract/library'
import * as P from '@rw/core/contract/studyProblems'
import { parseBody, replies } from '../contract.js'
import { savedState } from '../fileHistory.js'
import { listNotes } from '../noteList.js'
import { archiveStudy, checkStudy, createStudy, listStudy, listStudyTrash, readStudy, restoreStudy, saveStudy, setStudyState, studyFile, trashStudy } from '../study.js'
import { createStudyCopy, seeOriginal } from '../studyCopy.js'
import { createStudyNote } from '../studyNotes.js'
import { uploadToStudy } from '../studyOutputs.js'
import { addProblems, addTry, readProblems, removeProblem, removeSet, renameSet, saveProblem } from '../studyProblems.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

/** 공부 주제(라이브러리 study/<id>.yaml). 옛 Obsidian Study 읽기(/api/study, /api/study/note)와 겹치지 않게 /api/library/study */
export function registerStudy(app: FastifyInstance, ctx: RouteContext): void {
  const lib = () => ctx.registry.libraryPath
  const read = (id: string): C.StudyBook => { const ix = ctx.conceptIndex(); return readStudy(lib(), id, (ids) => ix?.rows(ids) ?? [], (study) => ix?.studyNotes(study) ?? [], hasNote) }
  const hasNote = (rid: string, file: string): boolean => { try { return listNotes(ctx.wbOf(rid)).some((n) => sameNoteFile(n.file, file)) } catch { return false } }
  app.get('/api/library/study', replies(C.StudyBooks), async (): Promise<C.StudyBooks> => {
    const ix = ctx.conceptIndex()
    await ix?.ready()
    return listStudy(lib(), (ids) => ix?.rows(ids) ?? [], (study) => ix?.studyNotes(study) ?? [])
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
  /** 장에 파일 올리기 (사용자만, 2027-01-01): 파일 내용 그대로(application/octet-stream), ?name=파일 이름 &chapter=장의 차례(0부터) &title=그 장의 제목 */
  app.put<{ Params: { id: string }; Querystring: { name?: string; chapter?: string; title?: string }; Body: Buffer }>('/api/library/study/:id/files', { bodyLimit: 200 * 1024 * 1024, ...replies(C.StudyBook) }, async (req): Promise<C.StudyBook> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('파일은 사용자가 화면에서 올립니다. 에이전트는 output_add로 건넵니다', 'The user uploads files on the screen. An agent hands them over with output_add'))
    const chapter = Number(req.query.chapter || NaN)
    if (!Number.isInteger(chapter) || chapter < 0) throw new WorkbenchError(400, t('파일을 둘 장을 골라 주세요', 'Pick a chapter for the file'))
    uploadToStudy(lib(), req.params.id, { chapter, ...(req.query.title !== undefined && { title: req.query.title }) }, req.query.name ?? '', Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0))
    await ctx.conceptIndex()?.ready()
    return read(req.params.id)
  })
  /** 장에 적힌 개념노트를 고칠 사본을 공부 노트로 만든다 (명세 175 PR 2). 이미 있으면 그것을 준다 */
  app.post<{ Params: { id: string } }>('/api/library/study/:id/copy', replies(ConceptCreated), async (req): Promise<ConceptCreated> => {
    const ix = ctx.conceptIndex()
    await ix?.ready()
    const made = createStudyCopy(lib(), ix, req.params.id, parseBody(C.NewStudyNoteBody, req.body).concept)
    ix?.invalidate()
    return made
  })
  /** 사본을 만든 뒤 바뀐 개념노트의 글을 봤다: 이제 그 글을 바탕으로 반영할 수 있다 */
  app.post('/api/library/study-copy/seen', replies(DocOk), async (req): Promise<DocOk> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('바뀐 글은 사용자만 확인합니다', 'Only the user confirms having read the changes'))
    const { doc, hash } = parseBody(C.StudyCopySeenBody, req.body)
    seeOriginal(lib(), doc, hash)
    ctx.conceptIndex()?.invalidate()
    return { ok: true }
  })
  app.get<{ Params: { id: string } }>('/api/library/study/:id', replies(C.StudyBook), async (req): Promise<C.StudyBook> => {
    await ctx.conceptIndex()?.ready()
    return read(req.params.id)
  })
  /** 저장본이 언제 · 누가 · 어느 커밋과 브랜치의 것인지 (병합 편집기) */
  app.get<{ Params: { id: string } }>('/api/library/study/:id/saved', replies(FileSaved), async (req): Promise<FileSaved> => {
    read(req.params.id) // 라이브러리와 주제가 있는지
    return savedState(lib()!, studyFile(lib()!, req.params.id))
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

  // 문제와 복습 (명세 181 PR 4, ../studyProblems.ts)
  const at = async (id: string): Promise<{ root: string; book: C.StudyBook }> => {
    const ix = ctx.conceptIndex(), root = lib()
    await ix?.ready()
    if (!root) throw new WorkbenchError(409, t('지식 라이브러리가 없습니다', 'There is no knowledge library'))
    return { root, book: read(id) }
  }
  type Topic = { Params: { id: string } }
  const URL = '/api/library/study/:id'
  app.get<Topic>(`${URL}/problems`, replies(P.StudyProblems), async (req): Promise<P.StudyProblems> => { const { root, book } = await at(req.params.id); return readProblems(root, book) })
  app.post<Topic>(`${URL}/problems`, replies(P.StudyProblemsAdded), async (req) => {
    const { root, book } = await at(req.params.id)
    const { chat, ...body } = parseBody(P.AddStudyProblemsBody, req.body), agent = req.headers['x-rw-agent'] !== undefined
    const added = addProblems(root, book, body, agent ? '에이전트' : '사용자'), problems = readProblems(root, book)
    let door = false
    // 카드를 놓지 못해도 더한 문제는 그대로다
    try { door = !!(agent && chat && ctx.agentChats?.solveDoor(chat, added.set.title, { topic: book.id, name: book.title, set: added.set.id, n: problems.problems.filter((p) => p.set === added.set.id).length })) } catch { /* 없는 대화 */ }
    return { ...added, problems, ...(door && { door: true as const }) }
  })
  app.post<Topic>(`${URL}/try`, replies(P.StudyTried), async (req) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('문제의 결과는 사용자가 풀 때만 적습니다', 'Only the user answers problems'))
    const { root, book } = await at(req.params.id)
    return { next: addTry(root, book, parseBody(P.StudyTryBody, req.body)), problems: readProblems(root, book) }
  })
  const change = async (id: string, f: (root: string, book: C.StudyBook) => void): Promise<P.StudyProblems> => { const { root, book } = await at(id); f(root, book); return readProblems(root, book) }
  type One = { Params: { id: string; one: string } }
  app.put<One>(`${URL}/problems/:one`, replies(P.StudyProblems), async (req) => change(req.params.id, (root, book) => saveProblem(root, book, req.params.one, parseBody(P.SaveStudyProblemBody, req.body))))
  app.delete<One>(`${URL}/problems/:one`, replies(P.StudyProblems), async (req) => change(req.params.id, (root, book) => removeProblem(root, book, req.params.one)))
  app.put<One>(`${URL}/sets/:one`, replies(P.StudyProblems), async (req) => change(req.params.id, (root, book) => renameSet(root, book, req.params.one, parseBody(P.SaveStudySetBody, req.body).title)))
  app.delete<One>(`${URL}/sets/:one`, replies(P.StudyProblems), async (req) => change(req.params.id, (root, book) => removeSet(root, book, req.params.one)))
}
