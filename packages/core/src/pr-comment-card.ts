/**
 * PR 댓글 허락 카드의 글 (1/2, 서버 prComment.ts가 쓰고 웹 AgentAskCards.tsx가 나눠 보인다): 첫 줄은 받는 PR, 빈 줄 뒤는 댓글 전문.
 * 받는 PR은 한 줄로 편다: 제목의 줄바꿈이 댓글인 척하지 못하게
 */
export const prCommentText = (to: string, body: string): string => `${to.replace(/\s+/g, ' ').trim()}\n\n${body}`
export function prCommentParts(summary: string): { to: string; body: string } | undefined {
  const at = summary.indexOf('\n\n')
  return at < 0 ? undefined : { to: summary.slice(0, at), body: summary.slice(at + 2) }
}
