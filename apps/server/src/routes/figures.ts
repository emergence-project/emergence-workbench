// 그림 라이브러리 (레일 「작업물」, 12/9 「그림」에서 이름을 바꿈. 주소 · 저장 위치는 그대로)
import { matchesSubject } from '../subjects.js'
import { figureBrief } from '../figures.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/figures'
import { OutputDrawing } from '@rw/core/contract/outputs'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import path from 'node:path'
import * as H from '@rw/core/contract/history'
import { lastChangeOf, yamlEntryLines } from '../fileHistory.js'
import { addFigure, deleteFigure, editFigureSource, FIGURES_META, figureFile, readFigureSource, setFigureMeta, tikzSetupOf, tikzSvg, writeTikzCopy } from '../figures.js'
import { t } from '../i18n.js'
import { outputDrawing } from '../outputDrawing.js'
import { WorkbenchError } from '../workbench.js'
import { importOutputFigure, listFigureOutputs } from '../figureImports.js'
import { openWithSystem, revealInFinder } from '../materials.js'
import type { RouteContext } from './context.js'

/** 부른 쪽: MCP 입구가 붙이는 에이전트 이름(x-rw-agent), 없으면 화면의 사용자 (routes/outputs.ts와 같게) */
const byAgent = (req: FastifyRequest): boolean => { const v = req.headers['x-rw-agent']; return typeof v === 'string' && !!v.trim() }

const TYPES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf' } as const

export function registerFigures(app: FastifyInstance, ctx: RouteContext): void {
  const { registry } = ctx
  /** 공용(shared-library/figures)과 프로젝트 전용(workbench/figures) 그림, 그림마다 쓰는 노트 */
  app.get<{ Querystring: { subjectPrefix?: string } }>('/api/figures', replies(C.FigureList), async (req): Promise<C.FigureList> => {
    const list = await ctx.libraryReads.figures()
    return req.query.subjectPrefix === undefined ? list : { ...list, figures: list.figures.filter((x) => matchesSubject(x.subjects, req.query.subjectPrefix!)) }
  })
  /** 그림 첫 화면: 최근 더한 그림(?recent=개수) · 점검(그림으로 못 바꾼 tikz) · 통계(원본 종류 · 쓰는 노트 없음) · 저장 위치 수 */
  app.get<{ Querystring: { recent?: string; subjectPrefix?: string } }>('/api/figures/brief', replies(C.FigureBrief), async (req): Promise<C.FigureBrief> => {
    const recent = Math.min(Number(req.query.recent) || 8, 50)
    if (req.query.subjectPrefix === undefined) return ctx.libraryReads.figuresBrief(recent)
    const list = await ctx.libraryReads.figures()
    return figureBrief({ ...list, figures: list.figures.filter((x) => matchesSubject(x.subjects, req.query.subjectPrefix!)) }, recent)
  })
  /** 그림 하나. tikz는 SVG로 바꿔서 (맥의 TeX가 있어야), ?source=1이면 원본 글 */
  app.get<{ Querystring: { id?: string; source?: string } }>('/api/figures/file', async (req, reply) => {
    const { abs, folder, kind } = figureFile(registry, req.query.id)
    reply.header('cache-control', 'no-cache')
    // SVG를 주소로 바로 열어도 그 안의 스크립트는 돌지 않게
    reply.header('content-security-policy', "script-src 'none'")
    if (kind === 'tikz') {
      if (req.query.source === '1') return reply.type('text/plain; charset=utf-8').send(fs.readFileSync(abs, 'utf8'))
      try {
        const svg = await tikzSvg(registry.configDir, abs, tikzSetupOf(registry, folder.repo))
        // 옵시디언이 보는 사본 <이름>.tikz.svg (명세 86-7)
        writeTikzCopy(abs, svg)
        return reply.type(TYPES.svg).send(fs.createReadStream(svg))
      }
      finally { ctx.libraryReads.invalidateFigures() }
    }
    return reply.type(TYPES[kind]).send(fs.createReadStream(abs))
  })
  /** 끌어다 놓은 그림 (application/octet-stream, ?name=파일 이름, ?scope=library 또는 프로젝트 id) */
  app.put<{ Querystring: { name?: string; scope?: string }; Body: Buffer }>('/api/figures/upload', { bodyLimit: 50 * 1024 * 1024, ...replies(C.FigureAdded) }, async (req): Promise<C.FigureAdded> => {
    // 에이전트는 그림을 output_add로 건넨다. 라이브러리에 두는 것은 사용자가 한다 (명세 92 C7)
    if (byAgent(req)) throw new WorkbenchError(403, t('라이브러리에 그림을 더하는 것은 사용자만 합니다. 그림은 output_add로 건네세요', 'Only the user adds figures to the library. Hand in a figure with output_add'))
    return addFigure(registry, req.query.scope, req.query.name, req.body)
  })
  /** 그림 원본 글과 hash (tikz · svg, 명세 92) */
  app.get<{ Querystring: { id?: string } }>('/api/figures/source', replies(C.FigureSourceText), async (req): Promise<C.FigureSourceText> =>
    readFigureSource(registry, req.query.id))
  /** 그림 원본 고치기 (사용자만, 명세 92): { id, baseHash, text } */
  app.put('/api/figures/source', replies(C.FigureSourceText), async (req): Promise<C.FigureSourceText> => {
    const b = parseBody(C.FigureSourceBody, req.body)
    try { return editFigureSource(registry, b.id, b.baseHash, b.text, !byAgent(req)) }
    finally { ctx.libraryReads.invalidateFigures() }
  })
  /** 저장하기 전의 tikz 글 그리기 (사용자만, 명세 92 PR 4): { text }. 작업물 탭과 같은 길(outputDrawing: PDF 한 쪽)이고 파일은 바뀌지 않는다 */
  app.post('/api/figures/preview', replies(OutputDrawing), async (req): Promise<OutputDrawing> => {
    if (byAgent(req)) throw new WorkbenchError(403, t('저장하기 전의 글은 사용자의 화면에서만 그립니다', 'Only the user\'s screen draws unsaved text'))
    return outputDrawing(parseBody(C.FigurePreviewBody, req.body).text, tikzSetupOf(registry))
  })
  /** 이름과 설명: { id, name?, description? } (figures.yaml) */
  app.patch('/api/figures/meta', replies(C.FigureOk), async (req): Promise<C.FigureOk> => {
    const b = parseBody(C.FigureMetaBody, req.body)
    setFigureMeta(registry, b.id, b)
    return { ok: true }
  })
  /** 공용 그림 삭제 (명세 51 A, 사용자가 확인 창에서 누를 때만): { id, baseHash }. 그림 파일과 figures.yaml 항목을 지운다. 휴지통 없음 */
  app.delete('/api/figures', replies(C.FigureOk), async (req): Promise<C.FigureOk> => {
    const b = parseBody(C.FigureDeleteBody, req.body)
    try { deleteFigure(registry, b.id, b.baseHash, !byAgent(req)) }
    finally { ctx.libraryReads.invalidateFigures() }
    return { ok: true }
  })
  /** 정보 칸 「기본정보」의 고친 때 (11/30 8e): 그림 파일과 figures.yaml의 그 그림 항목(이름 · 설명 · 분류)을 마지막으로 고친 커밋, 커밋 전 고침 */
  app.get<{ Querystring: { id?: string } }>('/api/figures/last', replies(H.FileLastChange), async (req): Promise<H.FileLastChange> => {
    const { abs, folder, file } = figureFile(registry, req.query.id)
    const rel = (p: string) => path.relative(folder.repo, p).split(path.sep).join('/')
    return lastChangeOf(folder.repo, [{ rel: rel(abs) }, { rel: rel(path.join(folder.dir, FIGURES_META)), block: yamlEntryLines(file) }])
  })
  /** 그림 형식인 프로젝트 작업물 (12/9 라이브러리 › 작업물 › 프로젝트별): 모든 프로젝트 또는 ?rid=, 가져온 것은 pulled · 새 판이 있으면 newer */
  app.get<{ Querystring: { rid?: string } }>('/api/figures/outputs', replies(C.FigureOutputList), async (req): Promise<C.FigureOutputList> =>
    listFigureOutputs(registry, ctx.wbOf, req.query.rid))
  /** 작업물을 공용 그림으로 가져오기: { rid, output, file?, name, description?, replace? } (figures.yaml에 from을 적는다) */
  app.post('/api/figures/import', replies(C.FigureAdded), async (req): Promise<C.FigureAdded> => {
    const b = parseBody(C.FigureImportBody, req.body)
    try { return importOutputFigure(registry, ctx.wbOf(b.rid), b) }
    finally { ctx.libraryReads.invalidateFigures() }
  })
  /** 원본 고치기: 맥의 기본 앱으로 연다 · Finder에서 보기 */
  app.post('/api/figures/open', replies(C.FigureOk), async (req): Promise<C.FigureOk> => {
    const b = parseBody(C.FigureOpenBody, req.body)
    const { abs } = figureFile(registry, b.id)
    await (b.reveal ? revealInFinder(abs) : openWithSystem(abs))
    return { ok: true }
  })
}
