/**
 * 맡은 대화에서 사용자가 답해 에이전트가 일하는 중인 피드백 (자동 처리는 사용자가 피드백 화면이 아니라 대화에 말한다).
 * 처리 기록은 에이전트가 새 답을 적을 때까지 그대로라, 이것을 보지 않으면 이미 답한 항목이 「내 차례」로 남는다.
 * 파일에 적지 않는다: 차례가 끝나면 새 답이 없는 항목은 다시 사용자 차례다.
 */
import type { ChatItem } from '@rw/core/contract/agentChats'
import type { FeedbackListItem } from './feedback.js'
import { keysOf } from './feedbackGroups.js'

interface Talk { feedback?: string; bundle?: string[]; state: string; items: ChatItem[] }
const WORKING = new Set(['running', 'queued'])
export const chatWorks = (c: { feedback?: string; state: string }): boolean => !!c.feedback && WORKING.has(c.state)

/** 마지막 처리(handled_at) 뒤에 그 대화로 말이 갔고, 대화가 아직 일하는 중인가 */
export function talkingNow(e: Pick<FeedbackListItem, 'key' | 'status'>, chats: readonly Talk[]): boolean {
  const handled = new Date(e.status?.handled_at ?? '').getTime()
  if (Number.isNaN(handled)) return false
  return chats.some((c) => chatWorks(c) && keysOf(c).includes(e.key)
    && c.items.some((it) => it.kind === 'user' && !it.auto && !it.relayed && Date.parse(it.at) >= handled))
}
