// 논문 라이브러리 (왼쪽 띠 "논문")
import { matchesSubject } from '../subjects.js'
import { paperBrief } from '../papers.js'
import { readInterests, recommendPapers, setInterests } from '../paperRecommend.js'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/papers'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import path from 'node:path'
import { addPaper, addPaperFile, addPaperPdf, findArxiv, setEprint } from '../paperAdd.js'
import { searchPapers } from '../paperSearch.js'
import { peekPaper, peekPdf } from '../paperPeek.js'
import { cloudOf, LIBRARY_BIB, libraryBibEntries, markOpened, PAPERS_FILE, readyPaperPdf, setPaperProjects } from '../papers.js'
import * as H from '@rw/core/contract/history'
import { bibEntryLines, lastChangeOf, yamlEntryLines } from '../fileHistory.js'
import { WorkbenchError } from '../workbench.js'
import { paperText } from '../paperText.js'
import { otherPdfFolders } from '../meSync.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

export function registerPapers(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, opts } = ctx
  const libOf = () => { const lib = registry.libraryPath; if (!lib) throw new WorkbenchError(400, t('공유 라이브러리가 설정되지 않았습니다', 'No shared library is set')); return lib }
  /** 라이브러리 bib의 논문 목록: 관련 프로젝트, PDF 위치(이 맥 · 클라우드 · 없음), 코멘트 수 */
  app.get<{ Querystring: { subjectPrefix?: string } }>('/api/papers', replies(C.PaperList), async (req): Promise<C.PaperList> => {
    const list = await ctx.libraryReads.papers()
    return req.query.subjectPrefix === undefined ? list : { ...list, papers: list.papers.filter((x) => matchesSubject(x.subjects, req.query.subjectPrefix!)) }
  })
  /** 고른 키의 references.bib 항목: 연구노트의 [@키] 가운데 프로젝트 bib에 없는 것을 화면이 여기서 찾는다 (라이브러리가 없으면 빈 목록) */
  app.get<{ Querystring: { keys?: string } }>('/api/papers/bib', replies(C.LibraryBib), async (req): Promise<C.LibraryBib> => {
    const keys = new Set(String(req.query.keys ?? '').split(',').map((k) => k.trim()).filter(Boolean).slice(0, 500))
    return { items: keys.size ? libraryBibEntries(registry.libraryPath).filter((e) => keys.has(e.key)) : [] }
  })
  /** 논문 첫 화면: 최근 더한 논문(?recent=개수) · 점검(PDF 폴더 없음 · 답 온 질문) · 통계(PDF 없음 · arXiv로 받을 수 있음 · 프로젝트에 안 묶임 · 논문 · 책) · PDF 폴더 */
  app.get<{ Querystring: { recent?: string; subjectPrefix?: string } }>('/api/papers/brief', replies(C.PaperBrief), async (req): Promise<C.PaperBrief> => {
    const recent = Math.min(Number(req.query.recent) || 8, 50)
    if (req.query.subjectPrefix === undefined) return ctx.libraryReads.papersBrief(recent)
    const list = await ctx.libraryReads.papers()
    return paperBrief({ ...list, papers: list.papers.filter((x) => matchesSubject(x.subjects, req.query.subjectPrefix!)) }, recent)
  })
  /** 관련 프로젝트(손으로 적은 것)를 바꾼다: shared-library/papers.yaml */
  app.put<{ Params: { key: string } }>('/api/papers/:key/projects', replies(C.PaperProjects), async (req): Promise<C.PaperProjects> => ({ projects: setPaperProjects(registry, req.params.key, parseBody(C.SetPaperProjectsBody, req.body).projects) }))
  /** 더하기: arXiv 번호나 DOI (references.bib 끝에 덧붙이고, arXiv면 PDF도 받는다) */
  app.post('/api/papers', replies(C.PaperAdded), async (req): Promise<C.PaperAdded> => addPaper(registry, parseBody(C.AddPaperBody, req.body).id))
  /** 찾기의 바깥 결과: PDF 폴더에만 있는 PDF와 인터넷(arXiv · Semantic Scholar · Crossref) */
  app.get<{ Querystring: { q?: string } }>('/api/papers/search', replies(C.PaperSearch), async (req): Promise<C.PaperSearch> => searchPapers(registry, (req.query.q ?? '').slice(0, 200)))
  /** 추천 논문: 최근 연 · 더한 논문(관심 분야를 골랐으면 그 분류의 논문)을 기준으로 Semantic Scholar가 고른 최근 논문 (라이브러리에 있는 것은 뺀다) */
  app.get('/api/papers/recommend', replies(C.PaperRecommend), async (): Promise<C.PaperRecommend> => { const l = await ctx.libraryReads.papers(); return recommendPapers(l.papers, Date.now(), readInterests(registry.libraryPath, l.projects, l.papers)) })
  /** 추천의 관심 분야를 고른다: shared-library/recommend.yaml (두 맥이 같게 본다) */
  app.put('/api/papers/interests', replies(C.PaperInterests), async (req): Promise<C.PaperInterests> => { const { interests, baseHash } = parseBody(C.SetPaperInterestsBody, req.body); const l = await ctx.libraryReads.papers(); return setInterests(libOf(), interests, baseHash, l.projects, l.papers) })
  /** PDF 폴더에 있는 PDF를 라이브러리에 더한다 (파일은 옮기지 않고 papers.yaml pdf:로 잇는다) */
  app.post('/api/papers/file', replies(C.PaperAdded), async (req): Promise<C.PaperAdded> => addPaperFile(registry, parseBody(C.AddPaperFileBody, req.body).file))
  /** arXiv 번호가 없는 논문의 arXiv 판 후보 (제목 · 첫 저자로 찾고 DOI가 같은 것을 앞에) */
  app.get<{ Params: { key: string } }>('/api/papers/:key/arxiv', replies(C.ArxivCandidates), async (req): Promise<C.ArxivCandidates> => findArxiv(registry, req.params.key))
  /** 고른 arXiv 번호를 bib 항목에 적는다 */
  app.put<{ Params: { key: string } }>('/api/papers/:key/eprint', replies(C.EprintSet), async (req): Promise<C.EprintSet> => setEprint(registry, req.params.key, parseBody(C.SetEprintBody, req.body).eprint))
  /** 끌어다 놓은 PDF (application/octet-stream, ?name=파일 이름, ?id=번호를 따로 적었을 때) */
  app.put<{ Querystring: { name?: string; id?: string }; Body: Buffer }>('/api/papers/upload', { bodyLimit: 200 * 1024 * 1024, ...replies(C.PaperAdded) }, async (req): Promise<C.PaperAdded> => addPaperPdf(registry, req.query.name, req.body, req.query.id))
  /** 넣기 전에 읽어 보기 (11/5): 정보와 arXiv PDF. 라이브러리에는 아무것도 쓰지 않는다 */
  app.get<{ Querystring: { id?: string } }>('/api/papers/peek', replies(C.PaperPeek), async (req): Promise<C.PaperPeek> => peekPaper(req.query.id))
  app.get<{ Querystring: { id?: string } }>('/api/papers/peek/pdf', async (req, reply) => reply.type('application/pdf').header('cache-control', 'private, max-age=3600').send(await peekPdf(req.query.id)))
  /** 정보 칸 · 프로젝트 참고 자료에서 본 논문도 최근 확인한 논문에 (11/5) */
  app.post<{ Params: { key: string } }>('/api/papers/:key/opened', replies(C.PaperOpened), async (req): Promise<C.PaperOpened> => {
    if (!libraryBibEntries(libOf()).some((e) => e.key === req.params.key)) throw new WorkbenchError(404, t(`references.bib에 없는 키: ${req.params.key}`, `Key not in references.bib: ${req.params.key}`))
    markOpened(registry.configDir, req.params.key); ctx.libraryReads.invalidatePapers()
    return { ok: true }
  })
  /** 정보 칸 「기본정보」의 고친 때 (11/30 8e): references.bib의 그 항목과 papers.yaml의 그 항목을 마지막으로 고친 커밋, 커밋 전 고침 */
  app.get<{ Params: { key: string } }>('/api/papers/:key/last', replies(H.FileLastChange), async (req): Promise<H.FileLastChange> => {
    const lib = libOf(), key = req.params.key
    if (!libraryBibEntries(lib).some((e) => e.key === key)) throw new WorkbenchError(404, t(`references.bib에 없는 키: ${key}`, `Key not in references.bib: ${key}`))
    return lastChangeOf(lib, [{ rel: LIBRARY_BIB, block: bibEntryLines(key) }, { rel: PAPERS_FILE, block: yamlEntryLines(key) }])
  })
  /** PDF. 클라우드에만 있으면 먼저 맥이 받아 오고, 못 받으면 까닭을 503으로 알린다 */
  app.get<{ Params: { key: string }; Querystring: { peek?: string } }>('/api/papers/:key/pdf', async (req, reply) => {
    const file = await readyPaperPdf(registry, req.params.key)
    // 카드 표지(첫 쪽)를 그릴 때는 연 것으로 치지 않는다
    if (req.query.peek !== '1') { markOpened(registry.configDir, req.params.key); ctx.libraryReads.invalidatePapers() }
    return reply.type('application/pdf').header('cache-control', 'no-store').send(fs.createReadStream(file))
  })
  /** PDF 본문 글 (명세 87 PR 2, MCP paper_read): 쪽 머리와 함께 6만 자까지. ?find=구절이면 글 대신 그 구절이 있는 쪽 (명세 144). 열었다고 적지 않는다 */
  app.get<{ Params: { key: string }; Querystring: { from?: string; to?: string; find?: string } }>('/api/papers/:key/text', replies(C.PaperText), async (req): Promise<C.PaperText> => {
    const n = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined)
    return paperText(registry, req.params.key, n(req.query.from), n(req.query.to), req.query.find === undefined ? undefined : String(req.query.find))
  })
  /** 설정 › 라이브러리 관리 › 논문. 첫 화면과 같은 cloudOf 분류를 쓴다. */
  const folders = (): C.PaperFolders => {
    const set = registry.pdfFoldersSet
    const fallback = !registry.pdfFoldersSetByUser
    const dir = [opts.backup?.dir, opts.personalDir].find((d): d is string => !!d && fs.existsSync(path.join(d, '_settings')))
    return { folders: set.map((p) => ({ path: p, exists: fs.existsSync(p), cloud: cloudOf(p), ...(fallback && { fallback: true }) })), others: otherPdfFolders(dir, set).map((p) => ({ path: p, cloud: cloudOf(p) })) }
  }
  app.get('/api/papers/folders', replies(C.PaperFolders), async (): Promise<C.PaperFolders> => folders())
  app.put('/api/papers/folders', replies(C.PaperFolders), async (req): Promise<C.PaperFolders> => {
    registry.setPdfFolders(parseBody(C.SetPdfFoldersBody, req.body).folders)
    return folders()
  })
  // 논문의 기록(메모 · 질문 · 하이라이트)은 라이브러리 기록 API(/api/researches/_library/comments/paper-<키>)로 읽고 쓴다 (11/29, routes/comments.ts)
}
