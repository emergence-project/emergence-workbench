// 질문 카드 (12/13 사용자 「(가) 방법」, 피드백 12/10 09:52): 에이전트의 AskUserQuestion 입력을 읽어 카드에 그릴 질문으로, 사용자가 고른 답을 도구의 answers로.
// 허락 판정(agentPolicy.ts)은 거치지 않는다: 이 도구는 무엇도 바꾸지 않고 사용자에게 묻기만 한다. 읽지 못하는 입력이면 undefined라 전처럼 허락 카드로 간다
import type { AskQuestion } from '@rw/core/contract/agentChats'

export const ASK_TOOL = 'AskUserQuestion'

const text = (v: unknown, n: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)

/** AskUserQuestion 입력의 질문들 (1–4개, 선택지 2–4개). 형식이 다르면 undefined */
export function questionsOf(input: Record<string, unknown>): AskQuestion[] | undefined {
  if (!Array.isArray(input.questions) || !input.questions.length || input.questions.length > 4) return undefined
  const out: AskQuestion[] = []
  for (const q of input.questions as unknown[]) {
    if (!q || typeof q !== 'object') return undefined
    const o = q as Record<string, unknown>
    const question = text(o.question, 1000)
    if (!question || !Array.isArray(o.options) || o.options.length < 1 || o.options.length > 8) return undefined
    const options: AskQuestion['options'] = []
    for (const x of o.options as unknown[]) {
      const label = x && typeof x === 'object' ? text((x as Record<string, unknown>).label, 200) : undefined
      if (!label) return undefined
      const description = text((x as Record<string, unknown>).description, 1000)
      options.push({ label, ...(description && { description }) })
    }
    const header = text(o.header, 40)
    out.push({ question, ...(header && { header }), options, ...(o.multiSelect === true && { multi: true }) })
  }
  return out
}

/** 보낸 답이 카드의 질문마다 하나씩 있는지 (질문 글이 열쇠, 값은 고른 이름들을 「, 」로 잇거나 사용자가 쓴 글) */
export function answersFit(questions: readonly AskQuestion[], answers: Record<string, string>): boolean {
  return questions.every((q) => typeof answers[q.question] === 'string' && answers[q.question]!.trim().length > 0)
    && Object.keys(answers).every((k) => questions.some((q) => q.question === k))
}
