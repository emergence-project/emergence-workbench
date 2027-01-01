// 프로젝트 제안 (명세 164). 요청 · 응답 모양은 @rw/core/contract/projectProposals, 저장은 projectProposals.ts
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID, proposalsOn } from '@rw/core'
import * as C from '@rw/core/contract/projectProposals'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { addProposal, answerProposal, scanProposals, screenProposals } from '../projectProposals.js'
import { taskOfChat } from '../taskReport2.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export function registerProjectProposals(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, wbOf, broadcast } = ctx
  type P = { rid: string }
  const on = (rid: string) => rid !== LIBRARY_RID && proposalsOn(registry.agents, rid)
  const needOn = (rid: string) => { if (!on(rid)) throw new WorkbenchError(403, t('이 프로젝트에서는 에이전트의 제안이 꺼져 있습니다', 'Agent proposals are off in this project')) }
  /** 이 프로젝트의 대화 (없거나 다른 프로젝트의 대화면 거절): 나온 곳과 거르는 대화를 앱이 확인한다 */
  const chatIn = (rid: string, id: string) => {
    const c = ctx.agentChats?.listAll().find((x) => x.id === id && x.rid === rid)
    if (!c) throw new WorkbenchError(403, t('이 프로젝트의 앱 안 대화만 쓸 수 있습니다', 'Only a conversation of this project in the app can do this'))
    return c
  }
  app.get<{ Params: P }>('/api/researches/:rid/proposals', replies(C.ProposalList), async (req): Promise<C.ProposalList> => {
    const wb = wbOf(req.params.rid)
    return on(req.params.rid) ? { on: true, ...scanProposals(wb) } : { on: false, proposals: [], broken: [] }
  })
  /** 에이전트의 제안 (MCP proposal_add) */
  app.post<{ Params: P }>('/api/researches/:rid/proposals', replies(C.ProposalOne), async (req): Promise<C.ProposalOne> => {
    const { rid } = req.params, wb = wbOf(rid), body = parseBody(C.ProposalBody, req.body)
    needOn(rid)
    const chat = chatIn(rid, body.chat), index = ctx.conceptIndex()
    if (ctx.agentChats?.askedOf(body.chat)) throw new WorkbenchError(403, t('일 하나만 맡은 대화는 제안하지 않습니다', 'A conversation opened for one job does not propose'))
    if (body.evidence.some((e) => e.kind === 'concept')) await index?.ready() // 색인을 다시 쓰는 중이면 있는 개념노트도 없다고 읽힌다
    const proposal = addProposal(wb, body, { agent: chat.agent, model: chat.model, task: taskOfChat(wb, body.chat)?.id }, { library: registry.libraryPath, ...(index && { concept: (name) => !!index.resolve(name) }) })
    broadcast({ type: 'research', research: rid })
    return { proposal }
  })
  /** 거르기의 판정 (MCP proposal_screen): 앱이 거르라고 연 대화만 */
  app.post<{ Params: P }>('/api/researches/:rid/proposals/screen', replies(C.ProposalScreened), async (req): Promise<C.ProposalScreened> => {
    const { rid } = req.params, wb = wbOf(rid), body = parseBody(C.ProposalScreenBody, req.body)
    needOn(rid)
    chatIn(rid, body.chat)
    if (ctx.agentChats?.askedOf(body.chat)?.kind !== 'proposals') throw new WorkbenchError(403, t('앱이 제안을 거르라고 연 대화만 판정합니다', 'Only a conversation that the app opened for screening gives verdicts'))
    const saved = screenProposals(wb, body)
    broadcast({ type: 'research', research: rid })
    return { saved }
  })
  /** 사용자의 답: 나중에 · 쓰지 않기 · 되살리기 */
  app.post<{ Params: P & { id: string } }>('/api/researches/:rid/proposals/:id/answer', replies(C.ProposalOne), async (req): Promise<C.ProposalOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('제안에는 사용자가 앱에서 직접 답합니다. 에이전트 도구로는 하지 못합니다', 'Only the user answers a proposal, in the app. An agent tool cannot do it'))
    const { rid, id } = req.params, wb = wbOf(rid), body = parseBody(C.ProposalAnswerBody, req.body)
    needOn(rid)
    const proposal = answerProposal(wb, id, body)
    broadcast({ type: 'research', research: rid })
    return { proposal }
  })
}
