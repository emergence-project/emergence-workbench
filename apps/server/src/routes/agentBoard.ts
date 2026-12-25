// 작업 현황 (12/23, 명세 127): 한 대화가 관리하는 대화의 줄과 그 대화의 작업 설명. 줄은 화면만 부른다 (중앙 에이전트는 GET /api/agent-central)
import type { FastifyInstance } from 'fastify'
import { ChatBoard } from '@rw/core/contract/agentBoard'
import { withTasks } from '../agentBoard.js'
import { WorkNoteBody, WorkNoted, WorkOrderBody } from '@rw/core/contract/agentWork'
import type { WorkChats } from '../agentWorkChats.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { parseBody, replies } from '../contract.js'
import type { RouteContext } from './context.js'

export function registerAgentBoard(app: FastifyInstance, chats: WorkChats, ctx: Pick<RouteContext, 'registry' | 'wbOf'>): void {
  const tasks = (b: ChatBoard): ChatBoard => withTasks(b, (rid) => { try { return ctx.registry.ids().includes(rid) ? ctx.wbOf(rid) : undefined } catch { return undefined } })
  app.get<{ Params: { id: string } }>('/api/agent-chats/:id/board', replies(ChatBoard), async (req): Promise<ChatBoard> => tasks(chats.board(req.params.id)))

  /** 작업 설명 (MCP work_note, agentWorkChats.ts): 에이전트가 제 작업 목록을 적는다. 대화 기록만 고친다. 중앙의 도구는 대화 id를 몰라 서버가 중앙 대화를 찾는다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/work', replies(WorkNoted), async (req): Promise<WorkNoted> => chats.workNote(req.params.id, parseBody(WorkNoteBody, req.body)))
  app.post('/api/agent-central/work', replies(WorkNoted), async (req): Promise<WorkNoted> => chats.workNoteCentral(parseBody(WorkNoteBody, req.body)))
  /** 작업의 차례는 사용자만 정한다: MCP 입구가 붙이는 x-rw-agent가 있으면 화면이 아니다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/work-order', replies(ChatBoard), async (req): Promise<ChatBoard> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('작업의 차례는 사용자만 정합니다. 에이전트 도구로는 바꾸지 못합니다', 'Only the user sets the order of the work items. An agent tool cannot'))
    return tasks(chats.workOrder(req.params.id, parseBody(WorkOrderBody, req.body)))
  })
}
