// 중앙 대화 (11/16 "중앙 에이전트"): 화면은 중앙 상태 · 말하기, 중앙 에이전트는 앱 MCP(chat_*)로 하위 대화를 열고 · 보내고 · 닫는다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import type { CentralChats } from '../agentCentral.js'
import { parseBody, replies } from '../contract.js'

export function registerAgentCentral(app: FastifyInstance, chats: CentralChats): void {
  /** 중앙 대화 id와 하위 대화 (화면 · chat_list) */
  app.get('/api/agent-central', replies(C.CentralState), async (): Promise<C.CentralState> => chats.centralState())

  /** 에이전트 차례인 피드백 (feedback_turns) */
  app.get('/api/agent-central/feedback', replies(C.CentralFeedback), async (): Promise<C.CentralFeedback> => chats.feedbackTurns())

  /** 중앙 메모 (설정 › 에이전트, memo_write): 사용자가 정한 오래 갈 사실 */
  app.get('/api/agent-central/memo', replies(C.CentralMemo), async (): Promise<C.CentralMemo> => chats.memo())
  app.post('/api/agent-central/memo', replies(C.CentralMemo), async (req): Promise<C.CentralMemo> => chats.setMemo(parseBody(C.CentralMemoBody, req.body).text))

  /** 중앙 새로 시작 (11/30 사용자 결정): 넘길 요약 초안, 그리고 고친 요약으로 새 중앙을 열고 옛 중앙을 보관 (화면의 「새로 시작」 창만 부른다) */
  app.get('/api/agent-central/fresh', replies(C.CentralFreshDraft), async (): Promise<C.CentralFreshDraft> => chats.freshDraft())
  app.post('/api/agent-central/fresh', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    const b = parseBody(C.CentralFreshBody, req.body)
    return { chat: chats.freshStart(b.from, b.text) }
  })

  /** 사용자가 중앙에게 말하기 (중앙이 없으면 연다) */
  app.post('/api/agent-central/messages', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.talk(parseBody(C.CentralMessageBody, req.body)) }))

  /** 중앙 에이전트가 하위 대화를 연다 · 이어 보낸다 · 허락에 답한다 · 닫는다 (chat_open · chat_send · chat_answer · chat_close) */
  app.post('/api/agent-central/open', replies(C.CentralOpened), async (req): Promise<C.CentralOpened> => chats.openOrHold(parseBody(C.CentralOpenBody, req.body)))
  app.post('/api/agent-central/send', replies(C.CentralKidOne), async (req): Promise<C.CentralKidOne> => {
    const b = parseBody(C.CentralSendBody, req.body)
    return { kid: chats.sendKid(b.id, b.text) }
  })
  app.post('/api/agent-central/answer', replies(C.CentralKidOne), async (req): Promise<C.CentralKidOne> => ({ kid: chats.answerKid(parseBody(C.CentralAnswerBody, req.body)) }))
  app.post('/api/agent-central/close', replies(C.CentralKidOne), async (req): Promise<C.CentralKidOne> => {
    const b = parseBody(C.CentralCloseBody, req.body)
    return { kid: chats.closeKid(b.id, b.summary) }
  })

  /** 하위 대화가 아닌 대화를 보관한다 (chat_archive, 11/20): 다른 컴퓨터의 대화는 그 컴퓨터의 다음 맞추기 때 */
  app.post('/api/agent-central/archive', replies(C.CentralArchived), async (req): Promise<C.CentralArchived> => {
    const b = parseBody(C.CentralArchiveBody, req.body)
    return chats.archiveOrAsk(b.id, b.reason)
  })
  /** 끝난 대화를 보관함에서 꺼낸다 (chat_unarchive, 11/20). 지우기는 중앙에게 없다 */
  app.post('/api/agent-central/unarchive', replies(C.CentralArchived), async (req): Promise<C.CentralArchived> => {
    const b = parseBody(C.CentralArchiveBody, req.body)
    return chats.archiveOrAsk(b.id, b.reason, true)
  })
  /** 자리를 기다리는 앱 고치기의 여는 순서 (chat_priority, 11/20) */
  app.post('/api/agent-central/priority', replies(C.CentralHeldOrder), async (req): Promise<C.CentralHeldOrder> => chats.priority(parseBody(C.CentralPriorityBody, req.body)))

  /** 검토 역할 (11/23, agentCentralReview.ts): 의도 장부 (decision_add, 더하기만) · 깊은 검토 (chat_review) · 검토 중 보류 (pr_hold) */
  app.get('/api/agent-central/decisions', replies(C.CentralDecisions), async (): Promise<C.CentralDecisions> => chats.decisions())
  app.post('/api/agent-central/decisions', replies(C.CentralDecisions), async (req): Promise<C.CentralDecisions> => chats.addDecision(parseBody(C.CentralDecisionBody, req.body)))
  app.post('/api/agent-central/review', replies(C.CentralReviewStarted), async (req): Promise<C.CentralReviewStarted> => chats.startReview(parseBody(C.CentralReviewBody, req.body)))
  app.post('/api/agent-central/hold', replies(C.CentralHold), async (req): Promise<C.CentralHold> => {
    const b = parseBody(C.CentralHoldBody, req.body)
    return chats.hold(b.id, b.on, b.reason)
  })

  /** 다른 대화가 중앙에게 중재를 청한다 (central_help): 중앙을 깨운다 */
  app.post('/api/agent-central/help', replies(C.CentralHelped), async (req): Promise<C.CentralHelped> => {
    const b = parseBody(C.CentralHelpBody, req.body)
    return { central: chats.help(b.chat, b.text) }
  })
}
