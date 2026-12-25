/**
 * app_submit의 답 글 (mcpChats.ts에서 나눔, 12/25 피드백 「app_submit」): 이미 있는 PR에 올렸을 때 「Updated PR」이라고만 해
 * 제목과 설명도 바뀐 것으로 읽혔다. 이제 바꿨는지, 바꾸지 못했으면 그 까닭(kept)을 적는다
 */
import { AppSubmitted } from '@rw/core/contract/agentChats'

export function submittedText(body: unknown): string {
  const b = AppSubmitted.parse(body)
  const head = b.created ? `Opened PR #${b.number}`
    : b.kept ? `Pushed to PR #${b.number}, but its title and body were NOT changed (${b.kept})`
      : `Pushed to PR #${b.number} and replaced its title and body with these`
  const notes = b.notes?.length ? `\n\nThe checks did not block, but ask you to look:\n${b.notes.map((n) => `- ${n}`).join('\n')}\nIf one applies, fix it and call app_submit again; otherwise carry on.` : ''
  return `${head}: ${b.url}. CI runs now (about 3 minutes); call app_checks to read the result.${notes}`
}
