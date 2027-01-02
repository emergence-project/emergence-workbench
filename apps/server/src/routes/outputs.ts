// 작업물 (12/2 사용자 결정 「작업물 · Outputs」, docs/repo-format.md §17): 프로젝트 › 자료 › 작업물 화면과 에이전트의 건네기(MCP output_add)
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { studyOfPlace, studyOutputUrl } from '@rw/core'
import { FileSaved } from '@rw/core/contract/history'
import * as C from '@rw/core/contract/outputs'
import { parseBody, replies } from '../contract.js'
import { contentTypeOf, openWithSystem, revealInFinder } from '../materials.js'
import { outputFrame, OUTPUT_FRAME_CSP } from '../outputFrame.js'
import { outputDrawing } from '../outputDrawing.js'
import { savedState } from '../fileHistory.js'
import { tikzSetupOf } from '../figures.js'
import { printPage, SLIDE_PRINT_CSP } from '../slidePrint.js'
import { SLIDE_FRAME, SLIDE_STRIP, slidePlace } from '../slideFrame.js'
import { SVG_FRAME,SVG_FRAME_CSP } from '../svgFrame.js'
import { addOutput, deleteOutput, editOutputText, listOutputs, newSlides, outputFile, outputInbox, patchOutput, readOutput } from '../outputs.js'
import { checkSpot, linkOutput } from '../study.js'
import { studyPlace } from '../studyOutputs.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'
import { t } from '../i18n.js'

/** 부른 쪽: MCP 입구가 붙이는 에이전트 이름(x-rw-agent), 없으면 화면의 사용자 */
const agentOf = (req: FastifyRequest): string | null => { const v = req.headers['x-rw-agent']; return typeof v === 'string' && v.trim() ? v.trim() : null }
/** 글 미리보기 · 열기에서 브라우저가 글로 그릴 확장자 */
const PLAIN = /\.(md|txt|tex|csv|tsv|json|jsonl|bib|py|js|ts|log)$/i
/** 고친 글을 받는 끝: 10MB의 글이 JSON에서 늘어나는 만큼. 그림을 품은 슬라이드는 공통 한도(5MB)를 넘는다 */
const TEXT_BODY_MAX = 24 * 1024 * 1024

export function registerOutputs(app: FastifyInstance, ctx: RouteContext): void {
  /** rid는 프로젝트이거나, 공부 주제가 가진 작업물의 곳(_study:<주제>, studyOutputs.ts)이다 */
  const wbOf = (rid: string) => studyPlace(ctx.registry.libraryPath, rid) ?? ctx.wbOf(rid)
  /** 공용 그림으로 가져와 쓰는 노트도 쓰임으로 센다 (명세 51 B). 공부 주제의 것은 공용 그림으로 가져가지 않는다 */
  const lib = (rid: string) => (studyOfPlace(rid) ? undefined : { registry: ctx.registry, rid })
  /** 에이전트 › 작업물 받은편지함 (12/8): 등록한 모든 프로젝트의 기다림 작업물과 곳마다의 수 · 크기 */
  app.get('/api/outputs/inbox', replies(C.OutputInbox), async (): Promise<C.OutputInbox> =>
    outputInbox(ctx.registry.list().map((r) => ({ rid: r.id, title: r.title, wb: () => wbOf(r.id) })), ctx.registry))
  /** svg의 레전드 · 글을 끄는 가둔 틀 (늘 같은 쪽, svg는 화면이 넣는다: svgFrame.ts) */
  app.get('/api/outputs/svg-frame', async (_req, reply) => reply.header('content-security-policy', SVG_FRAME_CSP).header('referrer-policy', 'no-referrer').header('cache-control', 'no-cache').type('text/html; charset=utf-8').send(SVG_FRAME))
  /** HTML 슬라이드의 글을 고치는 가둔 틀 (늘 같은 쪽, 슬라이드는 화면이 넣는다: slideFrame.ts) */
  app.get('/api/outputs/slide-frame', async (_req, reply) => reply.header('content-security-policy', OUTPUT_FRAME_CSP).header('x-dns-prefetch-control', 'off').header('referrer-policy', 'no-referrer').header('cache-control', 'no-cache').type('text/html; charset=utf-8').send(SLIDE_FRAME))
  /** 슬라이드 줄: 장마다의 작은 그림 (같은 벽 안, 슬라이드의 스크립트는 돌지 않는다) */
  app.get('/api/outputs/slide-strip', async (_req, reply) => reply.header('content-security-policy', OUTPUT_FRAME_CSP).header('x-dns-prefetch-control', 'off').header('referrer-policy', 'no-referrer').header('cache-control', 'no-cache').type('text/html; charset=utf-8').send(SLIDE_STRIP))
  /** 새 HTML 슬라이드 (사용자만, 12/28): { from? }. from이 있으면 그 슬라이드의 사본 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/outputs/slides', replies(C.OutputOne), async (req): Promise<C.OutputOne> => ({ output: newSlides(wbOf(req.params.rid), parseBody(C.OutputSlidesBody, req.body ?? {}).from, agentOf(req) === null) }))
  /** 프로젝트의 작업물 (최근 판부터) · 모든 판 크기 · 정리해도 될 것 */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/outputs', replies(C.OutputList), async (req): Promise<C.OutputList> => listOutputs(wbOf(req.params.rid), undefined, lib(req.params.rid), false))
  /** 작업물 하나 */
  app.get<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid', replies(C.OutputOne), async (req): Promise<C.OutputOne> => ({ output: readOutput(wbOf(req.params.rid), req.params.oid, lib(req.params.rid)) }))
  /** 지금 판의 파일이 어느 커밋 · 브랜치의 것인지 (병합 편집기) */
  app.get<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid/saved', replies(FileSaved), async (req): Promise<FileSaved> => savedState(wbOf(req.params.rid).repo, outputFile(wbOf(req.params.rid), req.params.oid)))
  /**
   * 판 하나의 파일 (?v=판, 없으면 지금 판): 미리보기 · 보기. 스크립트는 돌지 않게 (이 CSP는 app.ts의 공통 훅이 덮지 않는다).
   * ?view=frame: 웹 쪽만, 작업물 탭의 가둔 틀이 여는 감싼 쪽. 스크립트는 돌지만 바깥 연결 · 이동 · 앱 API는 막는다 (outputFrame.ts).
   * &at=장: 슬라이드를 그 장에서 열고 지금 장을 화면에 알린다 (0이면 처음부터, slideFrame.ts)
   */
  app.get<{ Params: { rid: string; oid: string }; Querystring: { v?: string; view?: string; at?: string } }>('/api/researches/:rid/outputs/:oid/file', async (req, reply) => {
    const v = req.query.v === undefined ? undefined : Number(req.query.v)
    if (v !== undefined && !(Number.isInteger(v) && v > 0)) throw new WorkbenchError(400, t('판 번호가 올바르지 않음', 'Invalid version number'))
    const file = outputFile(wbOf(req.params.rid), req.params.oid, v)
    reply.header('cache-control', 'no-cache')
    // 슬라이드를 PDF로 내보내기 (명세 169): 같은 벽에 인쇄 창만 더 연다
    if (req.query.view === 'print' && /\.html?$/i.test(file)) {
      reply.header('content-security-policy', SLIDE_PRINT_CSP).header('x-dns-prefetch-control', 'off').header('referrer-policy', 'no-referrer')
      return reply.type('text/html; charset=utf-8').send(printPage(await fs.promises.readFile(file, 'utf8')))
    }
    if (req.query.view !== undefined) {
      if (req.query.view !== 'frame' || !/\.html?$/i.test(file)) throw new WorkbenchError(400, t('웹 쪽만 이렇게 봅니다', 'Only web pages are shown this way'))
      reply.header('content-security-policy', OUTPUT_FRAME_CSP).header('x-dns-prefetch-control', 'off').header('referrer-policy', 'no-referrer')
      return reply.type('text/html; charset=utf-8').send(outputFrame(await fs.promises.readFile(file, 'utf8'), /^\d{1,4}$/.test(req.query.at ?? '') ? slidePlace(Number(req.query.at)) : ''))
    }
    reply.header('content-security-policy', "script-src 'none'; sandbox")
    return reply.type(PLAIN.test(file) ? 'text/plain; charset=utf-8' : contentTypeOf(file)).send(fs.createReadStream(file))
  })
  /** 상태(확인함 · 보관 · 되돌리기, 사용자만) · 설명 · 이름(사용자만): { baseHash, state?, description?, name? } */
  app.patch<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid', replies(C.OutputOne), async (req): Promise<C.OutputOne> => {
    const b = parseBody(C.OutputPatchBody, req.body)
    return { output: patchOutput(wbOf(req.params.rid), req.params.oid, b, agentOf(req) === null, lib(req.params.rid)) }
  })
  /** 앱 안 편집기로 지금 판 고치기 (사용자만, 명세 92): { baseHash, text }. 「나」의 새 판이 된다 */
  app.put<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid/text', { bodyLimit: TEXT_BODY_MAX, ...replies(C.OutputOne) }, async (req): Promise<C.OutputOne> => {
    const b = parseBody(C.OutputTextBody, req.body)
    return { output: editOutputText(wbOf(req.params.rid), req.params.oid, b, agentOf(req) === null, lib(req.params.rid)) }
  })
  /** tikz 작업물 그리기 (명세 122): { v?, text? }. text(저장하기 전의 글)는 사용자만. 파일은 바뀌지 않는다 */
  app.post<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid/drawing', replies(C.OutputDrawing), async (req): Promise<C.OutputDrawing> => {
    const b = parseBody(C.OutputDrawBody, req.body ?? {})
    if (b.text !== undefined && agentOf(req) !== null) throw new WorkbenchError(403, t('저장하기 전의 글은 사용자의 화면에서만 그립니다', 'Only the user\'s screen draws unsaved text'))
    const file = outputFile(wbOf(req.params.rid), req.params.oid, b.v)
    if (!/\.tikz$/i.test(file)) throw new WorkbenchError(400, t('tikz 작업물만 이렇게 그립니다', 'Only tikz outputs are drawn this way'))
    return outputDrawing(b.text ?? await fs.promises.readFile(file, 'utf8'), tikzSetupOf(ctx.registry, wbOf(req.params.rid).repo))
  })
  /** 삭제 (사용자가 확인 창에서 누를 때만, 근거로 쓰이면 거절): { baseHash } */
  app.delete<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid', replies(C.OutputOk), async (req): Promise<C.OutputOk> => {
    const b = parseBody(C.OutputDeleteBody, req.body)
    deleteOutput(wbOf(req.params.rid), req.params.oid, b.baseHash, agentOf(req) === null, lib(req.params.rid))
    return { ok: true }
  })
  /** 폴더에서 보기 (맥 Finder · 윈도우 탐색기): 지금 판의 파일을 고른 채로 */
  app.post<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid/reveal', replies(C.OutputOk), async (req): Promise<C.OutputOk> => {
    const wb = wbOf(req.params.rid)
    const o = readOutput(wb, req.params.oid)
    await revealInFinder(o.missing ? path.join(wb.repo, o.folder) : outputFile(wb, o.id))
    return { ok: true }
  })
  /** 판 하나를 이 컴퓨터의 기본 앱으로 열기: { v? } */
  app.post<{ Params: { rid: string; oid: string } }>('/api/researches/:rid/outputs/:oid/open', replies(C.OutputOk), async (req): Promise<C.OutputOk> => {
    const b = parseBody(C.OutputOpenBody, req.body ?? {})
    const file = outputFile(wbOf(req.params.rid), req.params.oid, b.v)
    if (!b.print) await openWithSystem(file)
    else {
      if (!/\.html?$/i.test(file)) throw new WorkbenchError(400, t('HTML 슬라이드만 PDF로 내보냅니다', 'Only HTML slides are exported to PDF'))
      const page = path.join(await fs.promises.mkdtemp(path.join(os.tmpdir(), 'rw-print-')), path.basename(file))
      await fs.promises.writeFile(page, printPage(await fs.promises.readFile(file, 'utf8')), { mode: 0o600 })
      await openWithSystem(page)
    }
    return { ok: true }
  })
  /**
   * 건네기 (MCP output_add): 대화가 만든 파일을 workbench/outputs/<날짜>-<이름>/에 두고(저장소 안의 파일은 복사, 임시 폴더의 파일은 옮김) output.yaml을 쓴다.
   * 같은 대화가 같은 이름을 다시 건네면 새 판. 대화 이름은 이 컴퓨터의 대화 목록에서 채운다.
   * 공부 주제에 건네면(rid가 _study:<주제>) chapter(1부터)의 장에 잇는다. 장을 먼저 본다: 거절하면 파일을 옮기지 않는다
   */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/outputs', replies(C.OutputOne), async (req): Promise<C.OutputOne> => {
    const { chapter, ...b } = parseBody(C.OutputAddBody, req.body)
    const wb = wbOf(req.params.rid), topic = studyOfPlace(req.params.rid), library = ctx.registry.libraryPath
    const at = chapter === undefined ? undefined : { chapter: chapter - 1 }
    if (at && !topic) throw new WorkbenchError(400, t('장은 공부 주제에 건넬 때만 적습니다', 'A chapter is only for an output of a study topic'))
    if (topic && at) checkSpot(library, topic, at)
    if (topic) fs.mkdirSync(wb.root, { recursive: true })
    const chatTitle = b.chatTitle ?? (b.chat ? ctx.agentChats?.list().find((c) => c.id === b.chat)?.title : undefined)
    const output = await addOutput(wb, { ...b, ...(chatTitle && { chatTitle }) }, agentOf(req) ?? 'user', {
      tmpRoots: [os.tmpdir(), '/tmp'],
      ...(!topic && { lib: lib(req.params.rid) }),
    })
    if (topic && at) linkOutput(library, topic, at, { text: output.name, url: studyOutputUrl(req.params.rid, output.id) })
    return { output }
  })
}
