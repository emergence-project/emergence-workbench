// 질문 카드 (12/13 사용자 「(가) 방법」, 피드백 12/10 09:52): 에이전트의 AskUserQuestion 입력을 읽어 카드에 그릴 질문으로, 사용자가 고른 답을 도구의 answers로.
// 허락 판정(agentPolicy.ts)은 거치지 않는다: 이 도구는 무엇도 바꾸지 않고 사용자에게 묻기만 한다. 읽지 못하는 입력이면 undefined라 전처럼 허락 카드로 간다
import { z } from 'zod'
import type { AskAnswer, AskQuestion, ChatItem } from '@rw/core/contract/agentChats'
import type { Answer } from './agentChatsBase.js'
import { clip } from './agentPolicy.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export const ASK_TOOL = 'AskUserQuestion'

const text = (n: number) => z.unknown().transform((v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)).optional()
const Input = z.object({
  questions: z.array(z.object({
    question: text(1000), header: text(40), multiSelect: z.unknown().optional(),
    options: z.array(z.object({ label: text(200), description: text(1000) })).min(1).max(8),
  })).min(1).max(4),
})

/** AskUserQuestion 입력의 질문들 (1–4개, 선택지 1–8개). 형식이 다르면 undefined */
export function questionsOf(input: Record<string, unknown>): AskQuestion[] | undefined {
  const r = Input.safeParse(input)
  if (!r.success) return undefined
  const out: AskQuestion[] = []
  for (const q of r.data.questions) {
    if (!q.question || q.options.some((o) => !o.label)) return undefined
    const options = q.options.map((o) => ({ label: o.label ?? '', ...(o.description && { description: o.description }) }))
    out.push({ question: q.question, ...(q.header && { header: q.header }), options, ...(q.multiSelect === true && { multi: true }) })
  }
  return out
}

/** 보낸 답이 카드의 질문에 맞는지: 하나 이상, 빈 답 없이, 카드의 질문만 (질문 글이 열쇠, 값은 고른 이름들을 「, 」로 잇거나 사용자가 쓴 글). 빠진 질문은 건너뛴 것 (12/23) */
export function answersFit(questions: readonly AskQuestion[], answers: Record<string, string>): boolean {
  const given = Object.entries(answers)
  return given.length > 0 && given.every(([k, v]) => v.trim().length > 0 && questions.some((q) => q.question === k))
}

/** 답이 없을 때 에이전트에게 함께 전하는 말: 승인이나 정하기를 맡긴 것으로 읽히지 않게 (한 질문 · 모두 건너뛰기 · 닫기가 같은 말) */
export const NO_ANSWER = 'This is not an approval and not a choice of any option. Do not do anything that needs this answer.'
/** 도구에 돌려줄 답에서 건너뛴 질문의 자리 */
export const SKIPPED = `(No answer: the user skipped this question. ${NO_ANSWER})`
/** 답이 하나도 없는 카드 (모두 건너뛰거나 닫음, 화면은 둘 다 deny로 보낸다)의 도구 거절 글 */
export const closedMessage = (note?: string): string =>
  `No answer: the user skipped or closed the questions without answering any. ${NO_ANSWER}${note ? ` The user said: ${note}` : ''}`
export function toolAnswers(questions: readonly AskQuestion[], answers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(questions.map((q) => [q.question, answers[q.question] ?? SKIPPED]))
}

type More = { note?: string; pressed?: true; answers?: Record<string, string> }

/** 질문 카드의 답 (agentChats.ts answer): 사용자만 화면에서 답한다. 답이면 건너뛴 질문을 빼고 하나 이상, 닫기(deny)는 할 말만 */
export function answerQuestions(it: Extract<ChatItem, { kind: 'ask' }>, a: AskAnswer, more: More, asks: Map<string, (a: Answer) => void>): void {
  if (!more.pressed) throw new WorkbenchError(403, t('질문 카드는 사용자만 화면에서 답합니다', 'Only the user answers a question card, on the screen'))
  const resolve = asks.get(it.id)
  if (it.answer || !resolve) throw new WorkbenchError(409, t('이미 답했거나 닫힌 질문입니다', 'These questions were already answered or closed'))
  if (a !== 'deny' && !(more.answers && answersFit(it.questions ?? [], more.answers))) throw new WorkbenchError(400, t('질문에 답을 하나 이상 골라 주세요', 'Answer at least one question'))
  it.answer = a === 'deny' ? 'deny' : 'allow'
  it.answeredAt = new Date().toISOString() // 다시 켠 뒤 이어 갈 때 지시보다 나중 답인지 견준다 (agentCardAnswers.ts)
  if (a === 'deny' && more.note) it.note = clip(more.note, 2000)
  if (a !== 'deny') it.picked = more.answers
  asks.delete(it.id)
  resolve({ answer: it.answer, ...(a === 'deny' && more.note && { note: more.note }), ...(a !== 'deny' && { answers: more.answers }) })
}
