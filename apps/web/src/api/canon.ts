// 정본으로 옮기기 (명세 156 PR 3): 노트 하나를 옮기는 길과 후보 카드 (서버 routes/canon.ts)
import type { CanonAnswerBody, CanonBodies, CanonCards, CanonMoveBody, CanonMoved } from '@rw/core/contract/canon'
import type { Chat } from '@rw/core/contract/agentChats'
import { enc, json, req, send } from './http'

export type { CanonBodies, CanonCard, CanonMoved } from '@rw/core/contract/canon'

export const canonApi = {
  /** 창을 열 때 본문의 해시. 옮길 때 이것과 견준다 */
  bodies: (rid: string, files: string[]) => req(`/api/researches/${enc(rid)}/canon/bodies?${files.map((f) => `file=${enc(f)}`).join('&')}`).then((r) => json<CanonBodies>(r)).then((r) => r.notes),
  /** 노트 하나를 정본으로. 본문이 그새 바뀌었으면 ConflictError */
  move: (rid: string, body: CanonMoveBody) => req(`/api/researches/${enc(rid)}/canon`, send('POST', body)).then((r) => json<CanonMoved>(r)),
  /** 이 프로젝트에서 답을 기다리는 후보 카드 */
  cards: (rid: string) => req(`/api/researches/${enc(rid)}/canon/cards`).then((r) => json<CanonCards>(r)).then((r) => r.cards),
  answer: (chat: string, body: CanonAnswerBody) => req(`/api/agent-chats/${enc(chat)}/canon-card`, send('POST', body)).then((r) => json<{ chat: Chat }>(r)).then((r) => r.chat),
}
