import type { ChatOne } from '@rw/core/contract/agentChats'
import type { GuideCardAnswerBody } from '@rw/core/contract/agentGuideCard'
import { enc, json, req, send } from './http'

/** 지침 제안 카드에 답한다 (명세 126): approve = 파일에 넣기, reject = 거절 */
export const answerGuideCard = (id: string, card: string, answer: GuideCardAnswerBody['answer']) =>
  req(`/api/agent-chats/${enc(id)}/guide-card`, send('POST', { card, answer })).then((r) => json<ChatOne>(r)).then((x) => x.chat)
