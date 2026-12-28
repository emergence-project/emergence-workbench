import type { ChatOne } from '@rw/core/contract/agentChats'
import type { GuideCardAnswerBody } from '@rw/core/contract/agentGuideCard'
import { enc, json, req, send } from './http'

/** 지침 제안 카드에 답한다 (명세 126): approve = 파일에 넣기(texts = 고친 글), reject = 거절, say = 의견만. note = 답과 함께 보내는 의견 */
export const answerGuideCard = (id: string, card: string, answer: GuideCardAnswerBody['answer'], more: Pick<GuideCardAnswerBody, 'texts' | 'note'> = {}) =>
  req(`/api/agent-chats/${enc(id)}/guide-card`, send('POST', { card, answer, ...more })).then((r) => json<ChatOne>(r)).then((x) => x.chat)
