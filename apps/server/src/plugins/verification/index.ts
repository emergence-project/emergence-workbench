/**
 * 기계 검증 확장의 서버 쪽 (명세 123): 프로젝트의 블록과 그 상태를 한 목록으로 주고(list.ts), 블록 하나를 새 대화에 맡기고(handOver.ts),
 * 사용자가 허락한 검사 명령을 돌린다(check.ts). 블록의 정본은 노트의 Markdown, 상태의 정본은 작업의 주장과 판정, Lean 결과의 정본은 앱이 적은 결과 파일이다.
 */
import { blockKindName, pluginInstalled } from '@rw/core'
import { TaskOne } from '@rw/core/contract/tasks'
import { ApprovedQuery, ArchiveBody, ApprovedTexts, CheckApproveBody, CheckStatus, HandBlockBody, MathlibFound, MathlibQuery, Material, MaterialQuery, MeaningBody, MeaningStart, MeaningStarted, VerificationAll, VerificationList } from '@rw/core/contract/verification'
import { claimsByBlock, VERIFICATION_MANIFEST } from '@rw/core/plugins/verification'
import type { FastifyRequest } from 'fastify'
import { parseBody, replies } from '../../contract.js'
import { t } from '../../i18n.js'
import { listTasks } from '../../tasks.js'
import { WorkbenchError } from '../../workbench.js'
import type { ServerPlugin } from '../index.js'
import { labelBlock } from '../../noteBlocks.js'
import { setArchived } from './archive.js'
import { approvedTexts } from './approved.js'
import { approveCheck, checkStatus, fetchLibrary, removeLibrary, revokeCheck, runCheck, stopCheck, type CheckAt } from './check.js'
import { makeCheckFolder } from './checkSetup.js'
import { verificationList } from './list.js'
import { mathlibRoot, searchMathlib } from './mathlib.js'
import { materialText } from './material.js'
import { saveMeaning, startMeaning } from './meaning.js'
import { CHECK_INSTRUCTIONS, registerCheckTools } from './mcp.js'

export const verificationPlugin: ServerPlugin = {
  manifest: VERIFICATION_MANIFEST,
  mcp: { instructions: CHECK_INSTRUCTIONS, register: registerCheckTools },
  routes: (app, ctx) => {
    const at = (rid: string): CheckAt => ({ rid, repo: ctx.wbOf(rid).repo, configDir: ctx.registry.configDir })
    /** 허락과 검증 코드 폴더 만들기는 사용자만 한다 */
    const userOnly = (req: FastifyRequest) => { if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('검사 명령의 허락은 사용자만 합니다', 'Only the user approves the check command')) }
    /** 오래 걸리는 일: 시작할 수 없는 까닭은 바로 답하고, 끝은 화면과 에이전트가 상태를 다시 읽어 안다 */
    const started = async (where: CheckAt, go: (where: CheckAt, on: () => boolean) => Promise<void>) => {
      const run = go(where, () => pluginInstalled(VERIFICATION_MANIFEST, ctx.registry.plugins))
      await Promise.race([run, new Promise((done) => setTimeout(done, 200))])
      run.catch(() => { /* 돌리다 난 오류는 상태에 있다 */ })
      return checkStatus(where)
    }
    const check = '/api/researches/:rid/verification/check'
    app.get<{ Params: { rid: string } }>(check, replies(CheckStatus), async (req) => checkStatus(at(req.params.rid)))
    app.post<{ Params: { rid: string } }>(`${check}/folder`, replies(CheckStatus), async (req) => { userOnly(req); makeCheckFolder(at(req.params.rid).repo); return checkStatus(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/approve`, replies(CheckStatus), async (req) => { userOnly(req); approveCheck(at(req.params.rid), parseBody(CheckApproveBody, req.body).print); return checkStatus(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/revoke`, replies(CheckStatus), async (req) => { userOnly(req); stopCheck(req.params.rid); revokeCheck(at(req.params.rid)); return checkStatus(at(req.params.rid)) })
    // 받는 데 오래 걸리고 자리를 많이 쓴다: 사용자가 크기를 보고 누른 때만
    app.post<{ Params: { rid: string } }>(`${check}/library`, replies(CheckStatus), async (req) => { userOnly(req); return started(at(req.params.rid), (w, on) => fetchLibrary(w, { on })) })
    app.post<{ Params: { rid: string } }>(`${check}/library-remove`, replies(CheckStatus), async (req) => { userOnly(req); await removeLibrary(at(req.params.rid)); return checkStatus(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/stop`, replies(CheckStatus), async (req) => { stopCheck(req.params.rid, req.headers['x-rw-agent'] !== undefined); return checkStatus(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/run`, replies(CheckStatus), async (req) => started(at(req.params.rid), (w, on) => runCheck(w, { on })))
    const listOf = async (rid: string) => {
      const concepts = ctx.conceptIndex()
      await concepts?.ready()
      return verificationList(ctx.wbOf(rid), ctx.registry.libraryPath, concepts, at(rid))
    }
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification', replies(VerificationList), async (req) => listOf(req.params.rid))
    app.get('/api/verification/all', replies(VerificationAll), async (): Promise<VerificationAll> => {
      const out: VerificationAll = { tagNames: {}, blocks: [], failed: [] }
      for (const { id: rid, title: project, available } of ctx.registry.list()) {
        // 프로젝트 하나를 읽지 못해도 나머지는 보인다
        try {
          if (!available) throw new Error()
          const got = await listOf(rid)
          Object.assign(out.tagNames, got.tagNames)
          for (const b of got.blocks) out.blocks.push({ ...b, rid, project })
        } catch { out.failed.push(project) }
      }
      return out
    })
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification/mathlib', replies(MathlibFound), async (req) => {
      const root = mathlibRoot(at(req.params.rid)), { q } = parseBody(MathlibQuery, req.query)
      return root ? searchMathlib(root, q) : { total: 0, items: [], missing: true as const }
    })
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification/material', replies(Material), async (req) => {
      const { label } = parseBody(MaterialQuery, req.query)
      return { text: materialText(ctx.wbOf(req.params.rid), (await listOf(req.params.rid)).blocks, label) }
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/meaning/start', replies(MeaningStarted), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('뜻 점검은 사용자가 시작합니다', 'The user starts a meaning check'))
      const { rid } = req.params, { label, start } = parseBody(MeaningStart, req.body), wb = ctx.wbOf(rid)
      const b = (await listOf(rid)).blocks.find((x) => x.label === label)
      if (!b) throw new WorkbenchError(404, t('블록을 찾을 수 없습니다', 'The block was not found'))
      const linked = claimsByBlock(listTasks(wb)).get(label)
      return { chat: await startMeaning(wb, ctx.registry.libraryPath, { rid, label, title: b.title || blockKindName(b.kind), linked, lean: b.lean, start }, ctx.agentChats) }
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/meaning', replies(VerificationList), async (req) => {
      const { rid } = req.params, body = parseBody(MeaningBody, req.body), chat = ctx.agentChats?.get(body.chat), wb = ctx.wbOf(rid)
      saveMeaning(wb, chat?.rid === rid ? ctx.agentChats?.askedOf(body.chat) : undefined, body, { agent: chat?.agent ?? 'claude-code', model: chat?.model })
      ctx.agentChats?.askedReported(body.chat, true)
      ctx.broadcast({ type: 'tasks', research: rid, id: claimsByBlock(listTasks(wb)).get(body.label)?.task ?? '' })
      return listOf(rid)
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/archive', replies(VerificationList), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('블록의 보관은 사용자만 합니다', 'Only the user archives a block'))
      const { rid } = req.params, { block, on } = parseBody(ArchiveBody, req.body)
      setArchived(ctx.wbOf(rid).repo, labelBlock({ lib: ctx.registry.libraryPath, wbOf: ctx.wbOf, recordsRoot: ctx.recordsRoot }, rid, block), on)
      ctx.broadcast({ type: 'tasks', research: rid, id: '' })
      return listOf(rid)
    })
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification/approved', replies(ApprovedTexts), async (req) => {
      const { task, claim } = parseBody(ApprovedQuery, req.query)
      return approvedTexts(ctx.wbOf(req.params.rid), ctx.registry.libraryPath, task, claim)
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/hand-over', replies(TaskOne), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('블록을 맡기는 것은 사용자만 합니다', 'Only the user hands over a block'))
      // 대화를 여는 코드는 플러그인 등록부를 부른다: 등록할 때 부르면 서로 물리므로 맡길 때 불러온다
      const { handBlock } = await import('./handOver.js')
      const place = { lib: ctx.registry.libraryPath, wbOf: ctx.wbOf, recordsRoot: ctx.recordsRoot }
      return { task: await handBlock(place, req.params.rid, parseBody(HandBlockBody, req.body), ctx.agentChats, at(req.params.rid)) }
    })
  },
}
