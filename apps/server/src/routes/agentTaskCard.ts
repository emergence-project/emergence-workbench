// 작업 제안 카드의 길 (12/26 피드백 19:15, ../agentTaskCard.ts). task_propose는 카드를 열 뿐이다. 만들기는 화면의 사용자만 누르고, 이때 처음 작업 파일이 생긴다
import type { FastifyInstance } from 'fastify'
import { ChatOne } from '@rw/core/contract/agentChats'
import { ScreenAnswerBody, ScreenAskBody, ScreenShown } from '@rw/core/contract/screenCard'
import { TaskAskBody, TaskAsked, TaskCardAnswerBody } from '@rw/core/contract/taskCard'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import type { TaskDoor } from '../agentTaskCard.js'
import { resolveLink } from '../conceptLinks.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { listMaterials } from '../materials.js'
import { libraryBibEntries } from '../papers.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export function registerAgentTaskCard(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'registry' | 'taskWbOf' | 'conceptIndex'>): void {
  const door: TaskDoor = {
    wbOf: ctx.taskWbOf,
    concept: (name) => { const ix = ctx.conceptIndex(); return !!ix && !!resolveLink(ix, name) },
    paper: (rid, key) => {
      const wb = ctx.taskWbOf(rid)
      return [...listMaterials(wb.root, wb.readResearch().sources).bib, ...libraryBibEntries(ctx.registry.libraryPath)].some((e) => e.key === key)
    },
  }
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/task', replies(TaskAsked), async (req): Promise<TaskAsked> => chats.taskAsk(req.params.id, parseBody(TaskAskBody, req.body), door))
  /** 부품으로 조립한 카드 (명세 176, ../agentScreenCard.ts): 근거를 찾는 길이 작업 카드의 참고 자료와 같다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/screen', replies(ScreenShown), async (req): Promise<ScreenShown> => chats.screenShow(req.params.id, parseBody(ScreenAskBody, req.body), door))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/screen-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('문제는 사용자가 카드에서 직접 답합니다', 'Only the user answers a question, on the card in that conversation'))
    return { chat: chats.screenAnswer(req.params.id, parseBody(ScreenAnswerBody, req.body)) }
  })
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/task-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('작업 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers a task card, on the card in that conversation'))
    return { chat: chats.taskAnswer(req.params.id, parseBody(TaskCardAnswerBody, req.body), door) }
  })
}
