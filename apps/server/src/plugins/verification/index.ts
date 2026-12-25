/**
 * 기계 검증 확장의 서버 쪽 (명세 123): 프로젝트의 블록과 그 상태를 한 목록으로 주고(list.ts), 블록 하나를 새 대화에 맡기고(handOver.ts),
 * 사용자가 허락한 검사 명령을 돌린다(check.ts). 블록의 정본은 노트의 Markdown, 상태의 정본은 작업의 주장과 판정, Lean 결과의 정본은 앱이 적은 결과 파일이다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { blockKindName, LIBRARY_RID, pluginInstalled } from '@rw/core'
import { TaskOne } from '@rw/core/contract/tasks'
import { ApprovedQuery, ArchiveBody, ApprovedTexts, CheckApproveBody, CheckStatus, HandBlockBody, MathlibFound, MathlibQuery, Material, MaterialQuery, MeaningBody, MeaningStart, MeaningStarted, Pair, PromoteBody, PromotePlan, VerificationAll, VerificationList } from '@rw/core/contract/verification'
import { claimsByBlock, VERIFICATION_MANIFEST } from '@rw/core/plugins/verification'
import type { FastifyRequest } from 'fastify'
import { isLeanProject } from '../../agentCache.js'
import { parseBody, replies } from '../../contract.js'
import { t } from '../../i18n.js'
import { listTasks } from '../../tasks.js'
import { WorkbenchError, type Workbench } from '../../workbench.js'
import type { ServerPlugin } from '../index.js'
import { labelBlock } from '../../noteBlocks.js'
import { setArchived } from './archive.js'
import { approvedTexts } from './approved.js'
import { approveCheck, checkStatus, fetchLibrary, lendEdit, lentPlaces, removeLibrary, revokeCheck, runCheck, stopCheck, type CheckAt } from './check.js'
import { CHECK_CONFIG } from './checkConfig.js'
import { makeCheckFolder } from './checkSetup.js'
import { verificationList } from './list.js'
import { mathlibRoot, searchMathlib } from './mathlib.js'
import { materialText } from './material.js'
import { startOk } from '../../routes/claudeAccounts.js'
import { saveMeaning, startMeaning } from './meaning.js'
import { promotePlan } from './promotePlan.js'
import { comparePair } from './versions.js'
import { CHECK_INSTRUCTIONS, registerCheckTools } from './mcp.js'

/** 이 프로젝트가 기계 검증을 쓰나: Lean 코드나 검사 설정이 있거나, 사용자가 맡긴 블록이 있다 */
const usedIn = (wb: Workbench): boolean => fs.existsSync(path.join(wb.repo, CHECK_CONFIG)) || isLeanProject(wb.repo) || claimsByBlock(listTasks(wb)).size > 0

export const verificationPlugin: ServerPlugin = {
  manifest: VERIFICATION_MANIFEST,
  mcp: { instructions: CHECK_INSTRUCTIONS, register: registerCheckTools, usedIn },
  lends: lentPlaces,
  routes: (app, ctx) => {
    const { registry, taskWbOf: wbOf } = ctx, place = () => ({ lib: registry.libraryPath, wbOf, recordsRoot: ctx.recordsRoot })
    const at = (rid: string): CheckAt => ({ rid, repo: ctx.wbOf(rid).repo, configDir: registry.configDir })
    /** 이 블록들의 Lean 결과가 있는 곳. 라이브러리의 코드는 짝 저장소에 있다 */
    const codeAt = (rid: string): CheckAt | undefined => { const code = rid === LIBRARY_RID ? registry.libraryCode : rid; return code === undefined ? undefined : at(code) }
    const status = (where: CheckAt): CheckStatus => {
      const pair = registry.list().find((r) => r.id === registry.libraryCode && r.id !== where.rid && r.available)
      const versions = pair && comparePair(where.repo, { project: pair.title, repo: at(pair.id).repo })
      return { ...checkStatus(where), ...(versions && { pair: versions }) }
    }
    /** 허락과 검증 코드 폴더 만들기는 사용자만 한다 */
    const userOnly = (req: FastifyRequest) => { if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('검사 설정은 사용자만 바꿉니다', 'Only the user changes the check settings')) }
    /** 오래 걸리는 일: 시작할 수 없는 까닭은 바로 답하고, 끝은 화면과 에이전트가 상태를 다시 읽어 안다 */
    const started = async (where: CheckAt, go: (where: CheckAt, on: () => boolean) => Promise<void>) => {
      const run = go(where, () => pluginInstalled(VERIFICATION_MANIFEST, ctx.registry.plugins))
      await Promise.race([run, new Promise((done) => setTimeout(done, 200))])
      run.catch(() => { /* 돌리다 난 오류는 상태에 있다 */ })
      return status(where)
    }
    const check = '/api/researches/:rid/verification/check'
    app.get<{ Params: { rid: string } }>(check, replies(CheckStatus), async (req) => status(at(req.params.rid)))
    app.post<{ Params: { rid: string } }>(`${check}/folder`, replies(CheckStatus), async (req) => { userOnly(req); makeCheckFolder(at(req.params.rid).repo); return status(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/approve`, replies(CheckStatus), async (req) => { userOnly(req); approveCheck(at(req.params.rid), parseBody(CheckApproveBody, req.body).print); return status(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/revoke`, replies(CheckStatus), async (req) => { userOnly(req); stopCheck(req.params.rid); revokeCheck(at(req.params.rid)); return status(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/lend`, replies(CheckStatus), async (req) => { userOnly(req); lendEdit(at(req.params.rid), parseBody(CheckApproveBody, req.body).print); return status(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/unlend`, replies(CheckStatus), async (req) => { userOnly(req); lendEdit(at(req.params.rid), undefined); return status(at(req.params.rid)) })
    // 받는 데 오래 걸리고 자리를 많이 쓴다: 사용자가 크기를 보고 누른 때만
    app.post<{ Params: { rid: string } }>(`${check}/library`, replies(CheckStatus), async (req) => { userOnly(req); return started(at(req.params.rid), (w, on) => fetchLibrary(w, { on })) })
    app.post<{ Params: { rid: string } }>(`${check}/library-remove`, replies(CheckStatus), async (req) => { userOnly(req); await removeLibrary(at(req.params.rid)); return status(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/stop`, replies(CheckStatus), async (req) => { stopCheck(req.params.rid, req.headers['x-rw-agent'] !== undefined); return status(at(req.params.rid)) })
    app.post<{ Params: { rid: string } }>(`${check}/run`, replies(CheckStatus), async (req) => started(at(req.params.rid), (w, on) => runCheck(w, { on })))
    const listOf = async (rid: string) => {
      const concepts = ctx.conceptIndex()
      await concepts?.ready()
      const others = rid === LIBRARY_RID ? registry.list().flatMap((r) => (r.available ? [{ rid: r.id, project: r.title, wb: ctx.wbOf(r.id) }] : [])) : []
      return verificationList(wbOf(rid), registry.libraryPath, concepts, codeAt(rid), others)
    }
    /** 프로젝트가 기댈 수 있는 라이브러리의 블록. 라이브러리는 프로젝트의 검증에 기대지 않으므로 거꾸로는 없다 */
    const known = async (rid: string) => (rid !== LIBRARY_RID && registry.libraryPath ? (await listOf(LIBRARY_RID)).blocks : [])
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification/promote', replies(PromotePlan), async (req) => {
      const { rid } = req.params, { label } = parseBody(MaterialQuery, req.query)
      if (rid === LIBRARY_RID || !registry.libraryPath) throw new WorkbenchError(409, t('라이브러리를 연결한 프로젝트의 블록만 올립니다', 'Only blocks of a project with a connected library can be moved'))
      return promotePlan(place(), (await listOf(rid)).blocks, label)
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/promote', replies(TaskOne), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('라이브러리에 올리는 것은 사용자만 합니다', 'Only the user moves a block to the library'))
      const { promote } = await import('./promote.js'), { rid } = req.params, body = parseBody(PromoteBody, req.body)
      startOk(req, ctx.agentChats, LIBRARY_RID, body.start)
      if (rid === LIBRARY_RID || !registry.libraryPath) throw new WorkbenchError(409, t('라이브러리를 연결한 프로젝트의 블록만 올립니다', 'Only blocks of a project with a connected library can be moved'))
      return { task: await promote(place(), body, { from: rid, own: (await listOf(rid)).blocks, code: registry.libraryCode, check: codeAt(LIBRARY_RID), known: await known(rid) }, ctx.agentChats) }
    })
    app.get('/api/verification/pair', replies(Pair), async (): Promise<Pair> => ({ rid: registry.libraryCode ?? null }))
    app.put('/api/verification/pair', replies(Pair), async (req): Promise<Pair> => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('짝 저장소는 사용자만 고릅니다', 'Only the user chooses the paired repository'))
      registry.setLibraryCode(parseBody(Pair, req.body).rid)
      return { rid: registry.libraryCode ?? null }
    })
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification', replies(VerificationList), async (req) => listOf(req.params.rid))
    app.get('/api/verification/all', replies(VerificationAll), async (): Promise<VerificationAll> => {
      const out: VerificationAll = { tagNames: {}, blocks: [], failed: [] }
      const shared = registry.libraryPath ? [{ id: LIBRARY_RID, title: t('지식 · 문헌 라이브러리', 'Knowledge · literature library'), available: true }] : []
      for (const { id: rid, title: project, available } of [...shared, ...registry.list()]) {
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
      return { text: materialText(wbOf(req.params.rid), [...(await listOf(req.params.rid)).blocks, ...await known(req.params.rid)], label) }
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/meaning/start', replies(MeaningStarted), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('뜻 점검은 사용자가 시작합니다', 'The user starts a meaning check'))
      const { rid } = req.params, { label, start } = parseBody(MeaningStart, req.body), wb = wbOf(rid)
      startOk(req, ctx.agentChats, rid, start)
      const b = (await listOf(rid)).blocks.find((x) => x.label === label)
      if (!b) throw new WorkbenchError(404, t('블록을 찾을 수 없습니다', 'The block was not found'))
      const linked = claimsByBlock(listTasks(wb)).get(label)
      return { chat: await startMeaning(wb, ctx.registry.libraryPath, { rid, shared: registry.libraryCode, label, title: b.title || blockKindName(b.kind), linked, lean: b.lean, start }, ctx.agentChats) }
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/meaning', replies(VerificationList), async (req) => {
      const { rid } = req.params, body = parseBody(MeaningBody, req.body), chat = ctx.agentChats?.get(body.chat), wb = wbOf(rid)
      // 라이브러리의 블록을 점검하는 대화는 짝 저장소에서 연다
      const mine = !!chat && (chat.rid === rid || !!chat.scope.also?.includes(rid))
      saveMeaning(wb, mine ? ctx.agentChats?.askedOf(body.chat) : undefined, body, { agent: chat?.agent ?? 'claude-code', model: chat?.model })
      ctx.agentChats?.askedReported(body.chat, true)
      ctx.broadcast({ type: 'tasks', research: rid, id: claimsByBlock(listTasks(wb)).get(body.label)?.task ?? '' })
      return listOf(rid)
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/archive', replies(VerificationList), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('블록의 보관은 사용자만 합니다', 'Only the user archives a block'))
      const { rid } = req.params, { block, on } = parseBody(ArchiveBody, req.body)
      setArchived(wbOf(rid).root, labelBlock(place(), rid, block), on)
      ctx.broadcast({ type: 'tasks', research: rid, id: '' })
      return listOf(rid)
    })
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification/approved', replies(ApprovedTexts), async (req) => {
      const { task, claim } = parseBody(ApprovedQuery, req.query)
      return approvedTexts(wbOf(req.params.rid), ctx.registry.libraryPath, task, claim)
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/hand-over', replies(TaskOne), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('블록을 맡기는 것은 사용자만 합니다', 'Only the user hands over a block'))
      // 대화를 여는 코드는 플러그인 등록부를 부른다: 등록할 때 부르면 서로 물리므로 맡길 때 불러온다
      const { handBlock } = await import('./handOver.js')
      const { rid } = req.params, body = parseBody(HandBlockBody, req.body)
      startOk(req, ctx.agentChats, rid, body.start)
      return { task: await handBlock(place(), rid, body, ctx.agentChats, codeAt(rid), { shared: registry.libraryCode, known: await known(rid) }) }
    })
  },
}
