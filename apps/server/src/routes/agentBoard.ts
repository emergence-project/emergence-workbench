// 작업 현황 (12/23, 명세 127): 한 대화가 관리하는 대화의 줄. 화면만 부른다 (중앙 에이전트는 GET /api/agent-central)
import type { FastifyInstance } from 'fastify'
import { ChatBoard } from '@rw/core/contract/agentBoard'
import { withTasks } from '../agentBoard.js'
import type { CentralOpenChats } from '../agentCentralOpen.js'
import { replies } from '../contract.js'
import type { RouteContext } from './context.js'

export function registerAgentBoard(app: FastifyInstance, chats: CentralOpenChats, ctx: Pick<RouteContext, 'registry' | 'wbOf'>): void {
  app.get<{ Params: { id: string } }>('/api/agent-chats/:id/board', replies(ChatBoard), async (req): Promise<ChatBoard> =>
    withTasks(chats.board(req.params.id), (rid) => { try { return ctx.registry.ids().includes(rid) ? ctx.wbOf(rid) : undefined } catch { return undefined } }))
}
