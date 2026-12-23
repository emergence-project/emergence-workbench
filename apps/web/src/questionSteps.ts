// 질문 카드의 차례 (피드백 12/23 17:00): 보내기 · 건너뛰기를 누르면 다음에 무엇을 하는지. 화면은 AgentQuestionCard.tsx

export type QuestionStep =
  /** 아직 답하지도 건너뛰지도 않은 질문으로 넘어간다 */
  | { go: number }
  /** 남은 질문이 없어 답한 것만 보낸다 */
  | { send: Record<string, string> }
  /** 모두 건너뜀: 보낼 답이 없으니 답하지 않고 닫는다 */
  | { close: true }

/** at의 질문을 마친 뒤: 뒤쪽의 남은 질문, 없으면 앞쪽의 남은 질문, 다 마쳤으면 보내기 */
export function afterQuestion(questions: readonly string[], at: number, valueOf: (q: string) => string, skipped: readonly string[]): QuestionStep {
  const open = questions.map((q, i) => (i !== at && !valueOf(q) && !skipped.includes(q) ? i : -1)).filter((i) => i >= 0)
  const next = open.find((i) => i > at) ?? open[0]
  if (next !== undefined) return { go: next }
  const send = Object.fromEntries(questions.filter((q) => !skipped.includes(q)).map((q) => [q, valueOf(q)] as const).filter(([, v]) => v))
  return Object.keys(send).length ? { send } : { close: true }
}
