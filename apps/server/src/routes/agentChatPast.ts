// 지난 대화의 글을 화면에 보이는 길 (agentChatFind.ts). 사용자의 화면만 부른다: 에이전트의 도구가 다른 대화의 글을 이 길로 읽지 않는다.
// 대화가 서버 컴퓨터에서 돌 때는 넘기기 전에 routes/chatPlace.ts가 같은 요청을 거절한다 (SCREEN_READ)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import { parseBody, replies } from '../contract.js'
import type { SharedChats } from '../agentShare.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'

export function registerAgentChatPast(app: FastifyInstance, chats: SharedChats): void {
  /** 대화의 글에서 찾기 (보관함 · 다른 컴퓨터의 대화까지). 화면이 다음 글자를 쳐 그만두면 멈춘다 */
  app.get('/api/agent-chats/find', replies(C.ChatFound), async (req, reply): Promise<C.ChatFound> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('지난 대화에서 찾기는 사용자가 화면에서 합니다', 'Only the user searches past conversations, on the screen'))
    return { hits: await chats.findSaid(parseBody(C.ChatFindQuery, req.query).q, { stopped: () => reply.raw.destroyed }) }
  })
  /** 마지막 400줄 앞의 줄: 「이전 n개」를 누를 때만 받는다 */
  app.get<{ Params: { id: string } }>('/api/agent-chats/:id/older', replies(C.ChatOlder), async (req): Promise<C.ChatOlder> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('대화의 앞부분은 사용자가 화면에서 봅니다', 'Only the user opens the earlier part of a conversation, on the screen'))
    return { items: await chats.olderItems(req.params.id) }
  })
}
