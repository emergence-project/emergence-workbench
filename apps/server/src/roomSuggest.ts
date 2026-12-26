/**
 * 방 참가자의 앱 개선 제안 (12/26 사용자 결정, 피드백 「중앙 대화 › 방 › 참가자 권한」 안 A).
 * 참가자는 읽기 전용으로 한 번 답하고 끝나므로 앱 도구를 주지 않는다. 답에 아래 꼴의 칸을 적으면 앱이 읽어 중앙 대화에 피드백 카드를 연다(agentRoom.ts).
 * 카드는 묻기만 한다: 사용자가 「올리기」를 눌러야 피드백 파일에 적힌다(agentFeedbackCard.ts)
 */
import { FEEDBACK_CARD_KINDS, type FeedbackCardText } from '@rw/core/contract/agentChats'

const FENCE = 'app-feedback'

/** 제안할 수 있는 참가자에게 주는 안내 (memberPrompt) */
export const SUGGEST_GUIDE = [
  `You may suggest an improvement to this app (a bug, a missing feature, a confusing screen) when the user asks for one or when it matters to the question. Put each suggestion at the end of your answer in a block of exactly this form, in the user's language:`,
  `\`\`\`${FENCE}`,
  `kind: ${FEEDBACK_CARD_KINDS.join(' | ')}`,
  'target: <the screen and part, for example 중앙 대화 › 방 사람 줄>',
  'text: <what is wrong or needed; it may take several lines>',
  '```',
  'The app turns the block into a card and only the user can file it, so never say that it was filed. At most two blocks. Do not write a block when you have nothing to suggest.',
].join('\n')

const BLOCK = new RegExp(`^[ \\t]*\`\`\`${FENCE}[ \\t]*\\r?\\n([\\s\\S]*?)^[ \\t]*\`\`\`[ \\t]*$`, 'gm')
/** 한 답에서 읽는 제안 수 */
const MAX = 2

/** 답 글에서 제안을 떼어 낸다: rest = 제안을 뺀 글. 꼴이 맞지 않거나 셋째부터의 칸은 글에 그대로 둔다 (사용자가 읽을 수 있게) */
export function suggestionsOf(answer: string): { rest: string; found: FeedbackCardText[] } {
  const found: FeedbackCardText[] = []
  const rest = answer.replace(BLOCK, (whole, body: string) => {
    const m = /^\s*kind:[ \t]*(.+?)[ \t]*\r?\n\s*target:[ \t]*(.+?)[ \t]*\r?\n\s*text:[ \t]*([\s\S]+)$/.exec(body)
    const kind = FEEDBACK_CARD_KINDS.find((k) => k === m?.[1]), text = m?.[3]?.trim()
    if (!m || !kind || !text || found.length >= MAX) return whole
    found.push({ kind, target: m[2]!, text })
    return ''
  })
  return { rest: found.length ? rest.replace(/\n{3,}/g, '\n\n').trim() : answer, found }
}
