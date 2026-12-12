/**
 * 기록 카드 ⋯의 「수정」 · 「삭제」를 보일지 (명세 59, 소개 › 기록 카드).
 * 답이 달렸거나 답함 · 끝냄인 기록은 고치지 않고, 답이 달린 기록은 지우지 않는다.
 * 서버도 같은 규칙으로 막는다(`apps/server/src/comments.ts`의 checkTextEditable · deleteComment)
 */
export function recordLocks(c: { answers: readonly unknown[]; state?: string | null }): { edit: boolean; remove: boolean } {
  const answered = c.answers.length > 0
  return { edit: !answered && c.state !== '답함' && c.state !== '끝냄', remove: !answered }
}
