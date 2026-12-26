// 질문 카드의 차례 (피드백 12/23 17:00): 보내기 · 건너뛰기를 누르면 다음에 무엇을 하는지. 화면은 AgentQuestionCard.tsx

export type QuestionStep =
  /** 아직 답하지도 건너뛰지도 않은 질문으로 넘어간다 */
  | { go: number }
  /** 남은 질문이 없어 답한 것만 보낸다 */
  | { send: Record<string, string> }
  /** 모두 건너뜀: 보낼 답이 없으니 답하지 않고 닫는다 */
  | { close: true }

/** 「건너뛰기」를 이 시간(ms) 안에 이어 누르면 한 번으로 본다 */
export const SKIP_GAP = 500

/**
 * 이어 누른 「건너뛰기」를 거르는 문: 앞 누름에서 SKIP_GAP이 지나야 true. 넘어간 다음 질문의 단추가 같은 자리에 있어, 두 번 누르면 보지 못한 질문까지 건너뛴다.
 * 거른 누름도 앞 누름으로 세므로, 여러 번 이어 누르거나 키를 누르고 있어도 한 질문만 건너뛴다
 */
export function skipGate(): (now: number) => boolean {
  let before = -Infinity
  return (now) => {
    const ok = now - before >= SKIP_GAP
    before = now
    return ok
  }
}

/** at의 질문을 마친 뒤: 뒤쪽의 남은 질문, 없으면 앞쪽의 남은 질문, 다 마쳤으면 보내기 */
export function afterQuestion(questions: readonly string[], at: number, valueOf: (q: string) => string, skipped: readonly string[]): QuestionStep {
  const open = questions.map((q, i) => (i !== at && !valueOf(q) && !skipped.includes(q) ? i : -1)).filter((i) => i >= 0)
  const next = open.find((i) => i > at) ?? open[0]
  if (next !== undefined) return { go: next }
  const send = Object.fromEntries(questions.filter((q) => !skipped.includes(q)).map((q) => [q, valueOf(q)] as const).filter(([, v]) => v))
  return Object.keys(send).length ? { send } : { close: true }
}
