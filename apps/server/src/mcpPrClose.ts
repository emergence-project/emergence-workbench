/**
 * 앱 저장소의 다른 PR에 하는 MCP 도구 (앱 고치기 대화 · 중앙 대화).
 * pr_close · pr_comment: 허락은 판정이 카드로 묻고(agentPolicy.ts), 닫기와 올리기는 서버가 한다(prClose.ts · prComment.ts). doc_pr_retry: 앱 문서의 막힌 PR을 다시 시도한다(부르는 대화는 agentChatsAppPr.ts docRetry가 확인하고, appDocsWrite.ts retryPr가 한다)
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { PrCloseBody, PrClosed, PrCommentBody, PrCommented } from '@rw/core/contract/agentChats'
import { AppDocRetried, AppDocRetry } from '@rw/core/contract/appDocs'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }

/** chat = 앱 고치기 대화의 id. 없으면 중앙 대화 */
export function registerPrClose(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>, chat?: string): void {
  server.registerTool('pr_close', {
    title: 'Close a pull request',
    description: 'Close an open pull request of the app repository that is no longer needed, for example a duplicate or one that another pull request replaced. Read it first with github_read (pr-view) and make sure nothing in it is lost. Every call opens a permission card that only the user answers; it shows the title, your reason and the replacing pull request. The branch is kept, so the user can reopen it on GitHub. The app leaves a fixed sentence on GitHub; your reason is shown only on the card. Refused for a merged or closed pull request, one from a fork, and when a new commit arrives after the approval. One pull request per call.',
    inputSchema: {
      number: PrCloseBody.shape.number.describe('Pull request number'),
      why: PrCloseBody.shape.why.describe('Why it should be closed, one or two short sentences in the user\'s language'),
      replaced_by: PrCloseBody.shape.replaced_by.describe('Number of the pull request that replaced it, if any'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  }, async (a) => {
    const r = await post(chat ? `/api/agent-chats/${encodeURIComponent(chat)}/pr-close` : '/api/agent-central/pr-close', a)
    if (!r.ok) return r.error
    const b = PrClosed.parse(r.body)
    return { content: [{ type: 'text', text: `Closed pull request #${b.number} (${b.title}). Its branch is kept.` }] }
  })
  server.registerTool('pr_comment', {
    title: 'Comment on a pull request',
    description: 'Post one comment on a pull request of the app repository, when the user asks you to answer or discuss there. Read the comments first with github_read (pr-comments). Every call opens a permission card that only the user answers; it shows the pull request and the whole text, and exactly that text is posted once under the user\'s GitHub account. The repository can be public: do not name real research projects, people or anything private. Refused when the text has a key, token, email address, a path of this computer or invisible characters. GitHub notifies an @name, so put roles and code in backticks. It cannot edit or delete a comment, answer a review thread or approve.',
    inputSchema: {
      number: PrCommentBody.shape.number.describe('Pull request number'),
      body: PrCommentBody.shape.body.describe('The whole comment in GitHub Markdown, at most 10000 characters'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  }, async (a) => {
    const r = await post(chat ? `/api/agent-chats/${encodeURIComponent(chat)}/pr-comment` : '/api/agent-central/pr-comment', a)
    if (!r.ok) return r.error
    const b = PrCommented.parse(r.body)
    return { content: [{ type: 'text', text: `Posted the comment on pull request #${b.number}: ${b.url}` }] }
  })
  server.registerTool('doc_pr_retry', {
    title: 'Retry a blocked app document pull request',
    description: 'Retry a pull request that the app opened from the app documents screen (its title starts with "앱 문서:") and that is blocked, the same as the button 다시 시도 (Try again) there. It runs the failed checks again; the app then merges it by its usual rules, and a high-risk document still waits for the user. Read the failed log first with github_read: a retry helps when the failure was by chance or outside the text, not when the text itself breaks a check. The text does not change. Refused when the pull request is not blocked, when another conversation has it, and when it changes a lock. Approving and discarding stay with the user. For your own pull request use app_submit.',
    inputSchema: { number: AppDocRetry.shape.number.describe('Pull request number') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async (a) => {
    const r = await post(chat ? `/api/agent-chats/${encodeURIComponent(chat)}/doc-pr-retry` : '/api/agent-central/doc-pr-retry', a)
    if (!r.ok) return r.error
    const b = AppDocRetried.parse(r.body), at = `Pull request #${b.number} (${b.title})`
    const text = b.state === 'blocked' ? `${at} is still blocked: ${b.error ?? 'no reason given'}`
      : b.state === 'merged' ? `${at} is merged.`
      : b.rerun ? `${at}: the failed checks are running again. The app merges it by its usual rules when they pass.` : `${at} is being tried again (state: ${b.state}).`
    return { content: [{ type: 'text', text }] }
  })
}
