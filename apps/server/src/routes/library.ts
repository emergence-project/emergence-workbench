// 공유 라이브러리와 Study
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/library'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import path from 'node:path'
import { compileLibraryNote } from '../latex.js'
import { isLatexSafePath } from '../fsutil.js'
import { listLibraryPreambles } from '../library.js'
import { contentTypeOf, listMaterials } from '../materials.js'
import { libraryBibEntries } from '../papers.js'
import { nameOwner } from '../conceptNames.js'
import { listLibraryDocs, readLibraryDoc, saveLibraryDoc, setLibraryDoc } from '../libraryDocs.js'
import { createConcept, createPaper, findStudyAsset, libraryNoteFile, readLibraryNote, readStudy, writeLibraryNote } from '../libraryNotes.js'
import { WorkbenchError, ConflictError } from '../workbench.js'
import { linkProjectConcepts, setProjectConcept } from '../projectConcepts.js'
import { checkCitations, citedKeys } from '../libraryBib.js'
import { GitHubUnreachable, leftUnpushed, mergeDiverged, mergeNotPushed, repoInfo, SyncError } from '../gitsync.js'
import { gitUsable } from '../git.js'
import { previewStart, startLibraryGit } from '../libraryGitStart.js'
import { sameComputer } from '../hostGuard.js'
import type { RouteContext } from './context.js'
import { registerLibraryPlaces } from './libraryPlaces.js'
import { t } from '../i18n.js'

/** 공유 라이브러리의 참고문헌 하나 (나중에 Zotero Better BibTeX가 자동으로 내보낼 곳) */
const LIBRARY_BIB = 'references.bib'

export interface LibraryOptions {
  /** 연결된 클라우드를 찾는 홈 (cloudPlaces.ts, 테스트에서 바꿈) */
  home?: string
}

export function registerLibrary(app: FastifyInstance, ctx: RouteContext): void {
  registerLibraryPlaces(app, ctx)
  const { registry, wbOf } = ctx
  /** 공유 라이브러리: 위치와 고를 수 있는 서식 */
  app.get('/api/library', replies(C.LibraryInfo), async (): Promise<C.LibraryInfo> => ctx.libraryReads.library())
  /** 라이브러리 폴더의 Git 상태 (지식 첫 화면의 "라이브러리 정보"): 마지막 커밋 · 올리지 않은 커밋 · 고친 파일. 받아오기·올리기는 하지 않는다 */
  // git을 쓸 수 없는 컴퓨터(맥의 명령줄 도구 없음)에서는 git을 부르지 않는다: /usr/bin/git이 설치 창을 띄운다 (12/1, git.ts gitUsable)
  app.get('/api/library/repo', replies(C.LibraryRepo), async (): Promise<C.LibraryRepo> => {
    if (!registry.libraryPath || !fs.existsSync(registry.libraryPath)) return { repo: null }
    if (!await gitUsable()) return { repo: { state: 'none' }, gitMissing: true }
    return libraryRepo(registry.libraryPath)
  })
  const libraryRepo = async (lib: string): Promise<C.LibraryRepo> => {
    const repo = await repoInfo(lib)
    if (registry.librarySync !== 'github' || repo.state !== 'ok' || !repo.ahead) return { repo }
    if (repo.behind) return { repo, diverged: true }
    // 합친 뒤 올리지 못했으면 받을 것이 없어도 알린다: 같은 요청(merge)을 다시 보내면 올린다
    if (await mergeNotPushed(lib)) return { repo, notPushed: true }
    // 셸로 만든 커밋은 앱이 올리지 않는다: 갈라지기 전에 알려 같은 요청으로 올리게 한다 (12/28 사용자 결정)
    return { repo, ...(await leftUnpushed(lib) && { unpushed: true }) }
  }
  /** Git 줄의 「합치기」 (12/26): 라이브러리가 GitHub와 갈라져 저절로 받기가 멈췄을 때. 조건은 프로젝트의 「합치기」와 같다 (gitsync.ts mergeDiverged) */
  app.post('/api/library/repo/merge', replies(C.LibraryRepo), async (): Promise<C.LibraryRepo> => {
    const lib = registry.libraryPath
    if (!lib || !fs.existsSync(lib)) throw new WorkbenchError(404, t('라이브러리 폴더가 없습니다.', 'There is no library folder.'))
    if (registry.librarySync === 'folder') throw new WorkbenchError(409, t('동기화 폴더가 맞추는 라이브러리라 GitHub와 합치지 않습니다.', 'A sync folder keeps this library in step, so it is not merged with GitHub.'))
    if (registry.librarySync === 'off') throw new WorkbenchError(409, t('라이브러리의 노트와 기록을 이 컴퓨터에만 저장하기로 정했습니다. 설정 › 라이브러리에서 GitHub를 고른 뒤 다시 누르세요.', 'Library notes and records are set to stay on this computer. Choose GitHub in Settings › Library, then try again.'))
    try { await mergeDiverged(lib) } catch (e) {
      // GitHub에 닿지 못함은 502: 화면이 「에이전트에게 맡기기」를 보이지 않는다
      if (e instanceof SyncError) throw new WorkbenchError(e instanceof GitHubUnreachable ? 502 : 409, e.message)
      throw e
    }
    return libraryRepo(lib)
  })
  /** 「git 저장소로 시작」 미리보기: 무엇이 커밋되고 무엇이 빠지는지. 라이브러리에는 쓰지 않는다 (12/1) */
  app.get('/api/library/repo/start', replies(C.LibraryGitPlan), async (): Promise<C.LibraryGitPlan> => previewStart(registry.libraryPath, { pdfFolders: registry.pdfFoldersSet }))
  /**
   * 「git 저장소로 시작」: 사용자가 누를 때만. 로컬 저장소와 첫 커밋까지 (원격 · 올리기 없음). 예제 모드는 만들지 않는다.
   * 이 컴퓨터의 화면에서 온 요청만 받고(다른 기기 · 프록시를 거친 요청은 아님), 사용자가 본 미리보기의 hash가 지금 계획과 같을 때만 만든다
   */
  app.post('/api/library/repo/start', replies(C.LibraryGitStarted), async (req): Promise<C.LibraryGitStarted> => {
    const { hash } = parseBody(C.StartLibraryGitBody, req.body)
    if (ctx.opts.sandbox) throw new WorkbenchError(409, t('개발용 예제 모드에서는 git 저장소를 만들지 않습니다.', 'Sample mode does not make a Git repository.'))
    if (!sameComputer({ headers: req.headers, remoteAddress: req.socket?.remoteAddress })) throw new WorkbenchError(403, t('git 저장소로 시작하기는 라이브러리가 있는 컴퓨터의 화면에서만 합니다.', 'Starting the Git repository is done only from the screen of the computer that holds the library.'))
    return startLibraryGit(registry.libraryPath, hash, { pdfFolders: registry.pdfFoldersSet })
  })
  /** 맨 위의 운영 문서 (설정 › 라이브러리 관리 · 앱 문서). 개념노트가 아니라 지식 목록에 없다 */
  app.get('/api/library/docs', replies(C.LibraryDocs), async (): Promise<C.LibraryDocs> => listLibraryDocs(registry.libraryPath))
  app.put('/api/library/docs', replies(C.LibraryDocs), async (req): Promise<C.LibraryDocs> => {
    const { file, on } = parseBody(C.SetLibraryDocBody, req.body)
    return setLibraryDoc(registry.libraryPath, file, on)
  })
  app.get<{ Params: { file: string } }>('/api/library/docs/:file', replies(C.LibraryDocText), async (req): Promise<C.LibraryDocText> => readLibraryDoc(registry.libraryPath, req.params.file))
  app.put<{ Params: { file: string } }>('/api/library/docs/:file', replies(C.LibraryNoteSaved), async (req): Promise<C.LibraryNoteSaved> => {
    const { text, baseHash } = parseBody(C.SaveLibraryDocBody, req.body)
    return saveLibraryDoc(registry.libraryPath, req.params.file, text, baseHash)
  })
  /** 프로젝트 전체를 개념노트에 잇거나 끊는다 (research.yaml의 concepts:). 노트 없이 메인 노트만 있는 프로젝트용 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/concepts', replies(C.ProjectConcepts), async (req): Promise<C.ProjectConcepts> => {
    const b = parseBody(C.LinkConceptBody, req.body)
    return setProjectConcept(wbOf(req.params.rid), b.id, b.on)
  })
  /** 여러 개를 한 번에 잇기만 한다 (에이전트 도구 concept_link). 있는 노트인지는 색인으로 본다: 파일 이름으로 보면 맥은 대소문자가 다른 이름도 있다고 한다 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/concepts/link', replies(C.ConceptsLinked), async (req): Promise<C.ConceptsLinked> => {
    const { ids } = parseBody(C.LinkConceptsBody, req.body)
    const wb = wbOf(req.params.rid), index = ctx.conceptIndex()
    if (!index) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았음', 'No shared library is set'))
    await index.ready()
    return linkProjectConcepts(wb, ids, (id) => { const row = index.rows([id])[0]; return row && { id: row.id, title: row.title } })
  })
  app.get<{ Params: { kind: string; id: string } }>('/api/library/notes/:kind/:id', replies(C.LibraryNoteText), async (req): Promise<C.LibraryNoteText> => readLibraryNote(registry.libraryPath, req.params.kind, req.params.id))
  app.put<{ Params: { kind: string; id: string } }>('/api/library/notes/:kind/:id', replies(C.LibraryNoteSaved), async (req, reply): Promise<C.LibraryNoteSaved> => {
    const { content, baseHash } = parseBody(C.SaveLibraryNoteBody, req.body)
    const r = writeLibraryNote(registry.libraryPath, req.params.kind, req.params.id, content, baseHash)
    if (!r.ok) throw new ConflictError(t('다른 곳에서 파일이 바뀌어 저장하지 않았음', 'The file changed elsewhere, so it was not saved'), r.currentHash)
    return { hash: r.hash }
  })
  /** 라이브러리 노트를 PDF로 (라이브러리 서식을 모두 불러와서). 빌드는 앱 설정 폴더 아래 library-build/ */
  const libBuildDir = (kind: string, id: string) => path.join(registry.configDir, 'library-build', `${kind}-${id}`)
  /** body.template: 설정의 PDF 서식 id (10/4 13:05 피드백 "compile시 선택"). 없으면 예전처럼 article. 발표 서식은 노트에 쓰지 않는다 */
  app.post<{ Params: { kind: string; id: string } }>('/api/library/notes/:kind/:id/compile', replies(C.LibraryCompiled), async (req): Promise<C.LibraryCompiled> => {
    const tid = parseBody(C.CompileLibraryNoteBody, req.body).template
    const template = typeof tid === 'string' && tid ? registry.template(tid) : undefined
    if (template?.kind === 'slides') throw new WorkbenchError(400, t('발표 서식은 노트 PDF에 쓸 수 없습니다 (본문을 장면으로 나눠야 함).', 'A slides template cannot be used for a note PDF (the body must be split into frames).'))
    const lib = registry.libraryPath
    // 라이브러리는 어느 경로에나 둘 수 있지만 bibtex가 공백 든 경로를 읽지 못한다: PDF를 만들 때만 알린다 (명세 91)
    if (lib && !isLatexSafePath(lib)) throw new WorkbenchError(400, t('라이브러리 경로에 공백이나 특수문자가 있어 노트 PDF를 만들 수 없습니다. 노트를 읽고 고치는 것은 그대로 됩니다.', 'The library path has spaces or special characters, so a note PDF cannot be made. Reading and editing notes still work.'))
    const note = libraryNoteFile(lib, req.params.kind, req.params.id)
    const preambles = listLibraryPreambles(lib).map((p) => path.join(lib!, p.file))
    // 참고문헌: 노트는 \cite{키}만 쓰고, 라이브러리 references.bib(Zotero가 내보낼 곳)에서 인용한 것만 붙인다
    const bib = path.join(lib!, LIBRARY_BIB)
    const text = fs.existsSync(note) ? fs.readFileSync(note, 'utf8') : ''
    const hasBib = fs.existsSync(bib)
    const warnings = checkCitations(text, hasBib ? fs.readFileSync(bib, 'utf8') : null)
    const result = await compileLibraryNote(lib!, preambles, note, libBuildDir(req.params.kind, req.params.id), registry.engine, citedKeys(text).length && hasBib ? bib : undefined, template)
    return { ...result, warnings }
  })
  app.get<{ Params: { kind: string; id: string } }>('/api/library/notes/:kind/:id/pdf', async (req, reply) => {
    libraryNoteFile(registry.libraryPath, req.params.kind, req.params.id)
    const file = path.join(libBuildDir(req.params.kind, req.params.id), 'main.pdf')
    if (!fs.existsSync(file)) return reply.status(404).send({ error: t('아직 컴파일하지 않음', 'Not compiled yet') })
    return reply.type('application/pdf').header('cache-control', 'no-store').send(fs.createReadStream(file))
  })
  /** 새 개념노트 (기본 양식의 Markdown, format: 'tex'면 옛 LaTeX). study를 주면 그 Study 노트 원문을 재료로 붙인다. 재료가 없으면 같은 이름의 노트를 또 만들지 않는다: 개념 하나에 노트 하나 (라이브러리 규칙 3) */
  app.post('/api/library/concepts', replies(C.ConceptCreated), async (req): Promise<C.ConceptCreated> => {
    const b = parseBody(C.NewConceptBody, req.body)
    const st = typeof b.study === 'string' ? { path: b.study, ...readStudy(registry.studyPath, b.study) } : undefined
    const index = !st && b.format !== 'tex' && b.title?.trim() ? ctx.conceptIndex() : null, hit = index && nameOwner(index, b.title!.replace(/\s+/g, ' ').trim())
    if (hit) return { id: hit.id, existed: true }
    return createConcept(registry.libraryPath, { title: typeof b.title === 'string' && b.title.trim() ? b.title : st?.title ?? '', study: st && { path: st.path, text: st.text }, format: b.format === 'tex' ? 'tex' : 'md', ...(b.shared && { fm: { scope: 'shared' } }) })
  })
  /** 새 문헌노트 — 프로젝트 bib의 항목에서, 없으면 공유 라이브러리 references.bib에서 (12/12 시안 3판: 문헌 라이브러리에서 만든다). 이미 있으면 그대로 */
  app.post('/api/library/papers', replies(C.LibraryPaperCreated), async (req): Promise<C.LibraryPaperCreated> => {
    const { rid, key } = parseBody(C.NewLibraryPaperBody, req.body)
    const wb = rid ? wbOf(rid) : null
    const e = (wb ? listMaterials(wb.root, wb.readResearch().sources).bib.find((x) => x.key === key) : undefined)
      ?? libraryBibEntries(registry.libraryPath ?? undefined).find((x) => x.key === key)
    if (!e) throw new WorkbenchError(404, t(`bib에 없는 키: ${key}`, `Key not in bib: ${key}`))
    return createPaper(registry.libraryPath, e)
  })
  /** Study vault (읽기만): Concept-Space 노트 본문 */
  app.get<{ Querystring: { path: string } }>('/api/study/note', replies(C.StudyText), async (req): Promise<C.StudyText> => readStudy(registry.studyPath, String(req.query.path ?? '')))
  /** Study 노트의 ![[그림]] — 이름으로 찾아 내보낸다 (그림만, 읽기만) */
  app.get<{ Querystring: { name: string } }>('/api/study/asset', async (req, reply) => {
    const file = findStudyAsset(registry.studyPath, String(req.query.name ?? ''))
    if (!file) return reply.status(404).send({ error: t('그림을 찾지 못함', 'Figure not found') })
    return reply.type(contentTypeOf(file)).header('cache-control', 'max-age=600').send(fs.createReadStream(file))
  })
}
