/**
 * PR 댓글 (pr_comment, 1/2 피드백 「PR에 댓글을 남기는 도구」): 앱 고치기 대화와 중앙 대화가 앱 저장소의 PR에 댓글을 단다.
 * - PR 닫기(prClose.ts)와 같은 길이다. 부르면 실행기(agentChatsRun.ts)가 판정 앞에 그 PR을 읽고(commentFacts), 판정(agentPolicy.ts)은 어느 권한에서나 카드로 묻는다(commentAsk).
 *   사용자만 답하고 「늘」이 없다. 카드가 댓글 전문을 접지 않고 보이므로 문장을 치지 않고 버튼 한 번으로 허락한다 (1/2 사용자 결정, 12/9 「공개 게시는 문장」의 예외)
 * - 사용자가 허락하면 PR 번호와 글의 해시를 대화에 적는다(commentOk). 올리기(commentNow)는 번호와 글이 그것과 같을 때만 하고, 허락은 한 번 쓴다
 * - 저장소가 공개일 수 있어 열쇠 · 이메일 · 이 컴퓨터의 경로 · 보이지 않는 글자가 든 글은 카드를 띄우지 않고 거절한다
 */
import { createHash } from 'node:crypto'
import { PrCommentBody, type PrCommented } from '@rw/core/contract/agentChats'
import { prCommentText } from '@rw/core'
import { t } from './i18n.js'
import { maskSecrets } from './mcpCentralRead.js'
import { ghClosePrs, type ClosePr } from './prClose.js'
import { realGh, type RepoGh } from './repoStatus.js'
import { WorkbenchError } from './workbench.js'

export const PR_COMMENT = 'pr_comment'
/** 허락 카드의 열쇠 머리 (PR과 글마다 다르다: 「늘」로 기억되지 않는다) */
export const PR_COMMENT_KEY = 'pr_comment:'

/** 앱 저장소의 PR 읽기와 댓글. post = 올리고 주소를 돌려준다, since = 그 뒤에 달린 댓글 */
export interface CommentPrs { read(number: number): Promise<ClosePr>; post(number: number, body: string): Promise<string>; since(number: number, at: string): Promise<{ body: string; url: string }[]> }
/** 카드에 보일 것 */
export interface CommentFacts { pr: ClosePr; body: string }
/** 대화에 적어 두는 것 (agentChatsStored.ts Stored): 사용자가 카드에서 올려도 된다고 한 PR과 글의 해시 */
export interface CommentMarks { commentOk?: { number: number; hash: string }[] }

export const ghCommentPrs = (root: string, gh: RepoGh = realGh): CommentPrs => ({
  read: ghClosePrs(root, gh).read,
  // -f는 글을 그대로 보낸다 (-F는 @로 시작하는 글을 파일로 읽는다)
  async post(number, body) { return (await gh(root, ['api', '-X', 'POST', `repos/{owner}/{repo}/issues/${number}/comments`, '-f', `body=${body}`, '--jq', '.html_url'])).trim() },
  async since(number, at) {
    const out = await gh(root, ['api', `repos/{owner}/{repo}/issues/${number}/comments?per_page=100&since=${encodeURIComponent(at)}`, '--jq', '.[] | {body, url: .html_url} | tojson'])
    return out.split('\n').filter(Boolean).map((l) => JSON.parse(l) as { body: string; url: string })
  },
})

/** 카드 · 허락 · 올리기가 같은 글을 보게 다듬는다 */
const clean = (s: string): string => s.replace(/\r\n?/g, '\n').trim()
const hashOf = (body: string): string => createHash('sha256').update(body).digest('hex')

/** 보이지 않거나 글의 방향을 바꾸는 글자: 카드에서 본 것과 올라가는 것이 달라진다. 그림 글자를 잇는 U+200D는 둔다 */
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u115F\u1160\u180E\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\u{E0000}-\u{E007F}]/u
const LOCAL = /(?:^|[^\w.])(?:\/(?:Users|home|private|var\/folders)\/[^\s/]|~\/|[A-Za-z]:\\Users\\)/
/** 올리면 안 되는 글의 까닭. 없으면 undefined */
function unfit(body: string): string | undefined {
  if (HIDDEN.test(body)) return t('카드에 보이지 않는 글자가 들어 있습니다. 그 글자를 빼고 다시 부르세요', 'The text has characters that the card cannot show. Remove them and call again')
  if (maskSecrets(body) !== body) return t('열쇠나 토큰, 이메일로 보이는 글이 들어 있습니다. 빼고 다시 부르세요', 'The text has something that looks like a key, token or email address. Remove it and call again')
  if (LOCAL.test(body)) return t('이 컴퓨터의 경로가 들어 있습니다. 저장소 안의 경로로 바꾸고 다시 부르세요', 'The text has a path of this computer. Use a path inside the repository and call again')
  return undefined
}

/** 판정 앞: 카드에 보일 PR과 글. 같은 PR에 준 앞 허락은 버린다 (이 카드에서 거절하면 허락이 남지 않는다) */
export async function commentFacts(c: CommentMarks, prs: CommentPrs | undefined, input: unknown): Promise<CommentFacts> {
  const b = PrCommentBody.safeParse(input)
  if (!b.success) throw new WorkbenchError(400, t('PR 번호(number)와 댓글(body, 10000자까지)이 필요합니다', 'number and body (at most 10000 characters) are required'))
  const number = b.data.number, body = clean(b.data.body)
  c.commentOk = c.commentOk?.filter((x) => x.number !== number)
  if (!prs) throw new WorkbenchError(409, t('이 대화에서는 PR에 댓글을 달 수 없습니다', 'This conversation cannot comment on pull requests'))
  const bad = unfit(body)
  if (bad) throw new WorkbenchError(400, bad)
  const pr = await prs.read(number).catch(() => { throw new WorkbenchError(502, t(`PR #${number}을 GitHub에서 읽지 못했습니다. 번호를 확인하고 잠시 뒤 다시 부르세요`, `Pull request #${number} could not be read from GitHub. Check the number and call again in a moment`)) })
  return { pr, body }
}

const STATE = { OPEN: () => t('열림', 'open'), MERGED: () => t('합쳐짐', 'merged'), CLOSED: () => t('닫힘', 'closed') }
/** 허락 카드 (어느 권한에서나). 까닭 칸은 외부로 내보내기라 중앙이 대신 답하지 못한다 (critical.ts) */
export function commentAsk({ pr, body }: CommentFacts): { kind: 'ask'; summary: string; key: string; label: string; once: true; critical: 'outside' } {
  const notes = [STATE[pr.state](), ...(pr.fork ? [t('바깥 사람이 연 PR', 'opened by someone outside')] : [])]
  return {
    kind: 'ask', key: `${PR_COMMENT_KEY}${pr.number}:${hashOf(body)}`, once: true, critical: 'outside', label: t('PR 댓글', 'Comment on pull request'),
    summary: prCommentText(`#${pr.number} ${pr.title} (${notes.join(' · ')})`, body),
  }
}

/** pr_comment의 판정 (agentPolicy.ts judgePr): 올릴 PR과 글을 읽지 못했으면 막는다 */
export const commentVerdict = (f: CommentFacts | undefined): ReturnType<typeof commentAsk> | { kind: 'deny'; reason: string; message: string } =>
  f ? commentAsk(f) : { kind: 'deny', reason: t('이 대화에서는 PR에 댓글을 달지 않습니다', 'This conversation does not comment on pull requests'), message: 'This conversation cannot comment on pull requests. Show the user the text instead.' }

/** 사용자가 허락한 PR과 글을 적는다 */
export const allowComment = (c: CommentMarks, f: CommentFacts): void => { c.commentOk = [...(c.commentOk ?? []).filter((x) => x.number !== f.pr.number), { number: f.pr.number, hash: hashOf(f.body) }] }

/** 올린다. 사용자가 카드에서 본 그 PR의 그 글일 때만, 한 번 */
export async function commentNow(c: CommentMarks, prs: CommentPrs | undefined, b: PrCommentBody): Promise<PrCommented> {
  const body = clean(b.body), hash = hashOf(body)
  const ok = c.commentOk?.find((x) => x.number === b.number && x.hash === hash)
  if (!prs || !ok) throw new WorkbenchError(409, t(`사용자가 허락 카드에서 허락한 댓글만 올립니다 (#${b.number})`, `Only a comment the user allowed on the permission card is posted (#${b.number})`))
  c.commentOk = c.commentOk?.filter((x) => x !== ok)
  const from = new Date(Date.now() - 60_000).toISOString()
  try { return { number: b.number, url: await prs.post(b.number, body) } } catch {
    // 올린 뒤에 연결이 끊겼을 수 있다: 방금 달린 같은 글이 있으면 올린 것으로 본다 (두 번 올리지 않게)
    const made = await prs.since(b.number, from).catch(() => undefined)
    const same = made?.find((x) => clean(x.body) === body)
    if (same) return { number: b.number, url: same.url }
    throw new WorkbenchError(502, made
      ? t(`GitHub이 PR #${b.number}의 댓글을 받지 않았습니다. 잠시 뒤 다시 부르세요`, `GitHub did not take the comment on pull request #${b.number}. Call again in a moment`)
      : t(`PR #${b.number}에 댓글이 올라갔는지 확인하지 못했습니다. github_read(pr-comments)로 먼저 확인하세요`, `The app could not tell whether the comment on pull request #${b.number} was posted. Check with github_read (pr-comments) before calling again`))
  }
}
