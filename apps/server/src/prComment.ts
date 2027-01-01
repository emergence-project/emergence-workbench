/**
 * PR 댓글 (pr_comment, 1/2 피드백 「PR에 댓글을 남기는 도구」): 앱 고치기 대화와 중앙 대화가 앱 저장소의 PR에 댓글을 단다.
 * - PR 닫기(prClose.ts)와 같은 길이다. 부르면 실행기(agentChatsRun.ts)가 판정 앞에 그 PR을 읽고(commentFacts), 판정(agentPolicy.ts)은 어느 권한에서나 카드로 묻는다(commentAsk).
 *   사용자만 답하고 「늘」이 없다. 카드가 댓글 전문을 접지 않고 보이므로 문장을 치지 않고 버튼 한 번으로 허락한다 (1/2 사용자 결정, 12/9 「공개 게시는 문장」의 예외)
 * - 사용자가 허락하면 PR 번호와 글의 해시를 대화에 적는다(commentOk). 올리기(commentNow)는 번호와 글이 그것과 같을 때만 하고, 허락은 한 번 쓴다
 * - 저장소가 공개일 수 있어 열쇠 · 이메일 · 이 컴퓨터의 경로 · 보이지 않는 글자가 든 글은 카드를 띄우지 않고 거절한다
 */
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { PrCommentBody, type PrCommented } from '@rw/core/contract/agentChats'
import { prCommentParts, prCommentText } from '@rw/core'
import { t } from './i18n.js'
import { maskSecrets } from './mcpCentralRead.js'
import { ghClosePrs, type ClosePr } from './prClose.js'
import { realGh, type RepoGh } from './repoStatus.js'
import { WorkbenchError } from './workbench.js'

export const PR_COMMENT = 'pr_comment'
/** 허락 카드의 열쇠 머리 (PR과 글마다 다르다: 「늘」로 기억되지 않는다) */
export const PR_COMMENT_KEY = 'pr_comment:'

/** 앱 저장소의 PR 읽기와 댓글. url = 카드에 보인 그 PR의 주소. post = 올리고 댓글의 주소를 돌려준다, since = 그 뒤에 달린 댓글 */
export interface CommentPrs { read(number: number): Promise<ClosePr>; post(url: string, body: string): Promise<string>; since(url: string, at: string): Promise<{ body: string; url: string }[]> }
/** 카드에 보일 것 */
export interface CommentFacts { pr: ClosePr; body: string }
/** 대화에 적어 두는 것 (agentChatsStored.ts Stored): 사용자가 카드에서 올려도 된다고 한 PR과 글의 해시, 허락한 때 */
export interface CommentMarks { commentOk?: { number: number; url: string; hash: string; at: number }[] }
/** 허락하고 이만큼 지나도록 올리지 못했으면 다시 묻는다 */
const OK_MS = 10 * 60_000

const Made = z.object({ body: z.string().nullish().transform((x) => x ?? ''), url: z.string() })
/** 카드가 보인 PR의 댓글 길. gh가 저장소를 다시 고르게 두지 않는다: 읽은 PR과 다른 저장소에 올라가지 않게 */
function commentsAt(url: string): string {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)$/.exec(url)
  if (!m) throw new Error(`not a pull request address: ${url}`)
  return `repos/${m[1]}/${m[2]}/issues/${m[3]}/comments`
}
export const ghCommentPrs = (root: string, gh: RepoGh = realGh): CommentPrs => ({
  read: ghClosePrs(root, gh).read,
  // -f는 글을 그대로 보낸다 (-F는 @로 시작하는 글을 파일로 읽는다)
  async post(url, body) { return (await gh(root, ['api', '-X', 'POST', commentsAt(url), '-f', `body=${body}`, '--jq', '.html_url'])).trim() },
  async since(url, at) {
    const out = await gh(root, ['api', `${commentsAt(url)}?per_page=100&since=${encodeURIComponent(at)}`, '--jq', '.[] | {body, url: .html_url} | tojson'])
    return out.split('\n').filter(Boolean).map((l) => Made.parse(JSON.parse(l)))
  },
})

/** 카드 · 허락 · 올리기가 같은 글을 보게 다듬는다. 줄 끝의 빈칸은 카드에 보이지 않아 뺀다 */
const clean = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim()
const hashOf = (body: string): string => createHash('sha256').update(body).digest('hex')

/** 보이지 않는 글자를 안에 품는 이모지: 이음(U+200D)과 꼴 고름(U+FE0F)은 이 안에서만 둔다 */
const EMOJI = /(?!\p{Cn})\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D(?!\p{Cn})\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*|[0-9#*]\uFE0F?\u20E3/gu
/**
 * 카드에 보이지 않거나 글의 방향을 바꾸는 글자. 글자를 하나씩 적지 않고 유니코드의 갈래로 막는다: 제어 · 서식 · 비공개 · 미정 글자(C), 그리지 않아도 되는 글자(DI), 여느 빈칸이 아닌 빈칸(Z). 갈래 밖에서 비어 보일 수 있는 넷(빈 점자 등)을 더한다.
 * 에이전트가 읽은 바깥 글의 지시에 따라 댓글에 자료를 숨겨 내보내도 카드에는 보이지 않기 때문이다
 */
const HIDDEN = /[\p{C}\p{Default_Ignorable_Code_Point}\p{Z}\u2800\uFFFC\u2D7F\u{16FE4}\u{1D159}]/u
/** 숨는 글자의 번호 (U+200B). 없으면 undefined */
const hides = (body: string): string | undefined => {
  const c = HIDDEN.exec(body.replace(EMOJI, '').replace(/[\n\t ]/g, ''))?.[0].codePointAt(0)
  return c === undefined ? undefined : `U+${c.toString(16).toUpperCase().padStart(4, '0')}`
}
const LOCAL = /(?:^|[^A-Za-z0-9.])(?:\/(?:Users|home|root|Volumes|private|var\/folders)\/[^\s/]|~\/|[A-Za-z]:\\Users\\)/
/** 올리면 안 되는 글의 까닭. 없으면 undefined */
function unfit(body: string): string | undefined {
  const hidden = hides(body)
  if (hidden) return t(`카드에 보이지 않는 글자가 들어 있습니다 (${hidden}). 빼거나 여느 빈칸으로 바꾸고 다시 부르세요`, `The text has a character that the card cannot show (${hidden}). Remove it or use an ordinary space, then call again`)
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
    summary: prCommentText(`#${pr.number} ${pr.title.replace(/\s+/g, ' ').replace(/[\p{C}\p{Default_Ignorable_Code_Point}]/gu, '')} (${notes.join(' · ')})`, body),
  }
}

/**
 * 댓글 카드의 허락은 글 전문을 보인 화면에서 온 것만 받는다: 화면이 보인 글(seen)을 함께 보낸다.
 * 앱이 업데이트된 뒤 아직 새로 고치지 않은 화면은 이 카드를 세 줄로 접고 번호 키로도 허락한다
 */
export function seenWhole(it: { tool: string; summary: string }, seen: string | undefined): void {
  if (it.tool !== PR_COMMENT || (seen !== undefined && seen === prCommentParts(it.summary)?.body)) return
  throw new WorkbenchError(409, t('이 화면은 댓글 전문을 보이지 않습니다. 화면을 새로 고친 뒤 다시 답해 주세요', 'This screen does not show the whole comment. Reload the screen, then answer again'))
}

/** pr_comment의 판정 (agentPolicy.ts judgePr): 올릴 PR과 글을 읽지 못했으면 막는다 */
export const commentVerdict = (f: CommentFacts | undefined): ReturnType<typeof commentAsk> | { kind: 'deny'; reason: string; message: string } =>
  f ? commentAsk(f) : { kind: 'deny', reason: t('이 대화에서는 PR에 댓글을 달지 않습니다', 'This conversation does not comment on pull requests'), message: 'This conversation cannot comment on pull requests. Show the user the text instead.' }

/** 사용자가 허락한 PR과 글을 적는다 */
export const allowComment = (c: CommentMarks, f: CommentFacts): void => { c.commentOk = [...(c.commentOk ?? []).filter((x) => x.number !== f.pr.number), { number: f.pr.number, url: f.pr.url, hash: hashOf(f.body), at: Date.now() }] }

/** gh가 적은 거절(HTTP 4xx)의 줄. 없으면 올라갔는지 모른다 */
const refusal = (e: unknown): string | undefined => {
  const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
  return typeof err === 'string' ? err.split('\n').find((l) => /\(HTTP 4\d\d\)/.test(l))?.trim().slice(0, 200) : undefined
}

/** 올린다. 사용자가 카드에서 본 그 PR의 그 글일 때만, 한 번 */
export async function commentNow(c: CommentMarks, prs: CommentPrs | undefined, b: PrCommentBody): Promise<PrCommented> {
  const body = clean(b.body), hash = hashOf(body)
  const ok = c.commentOk?.find((x) => x.number === b.number && x.hash === hash && Date.now() - x.at < OK_MS)
  if (!prs || !ok) throw new WorkbenchError(409, t(`사용자가 허락 카드에서 허락한 댓글만 올립니다 (#${b.number})`, `Only a comment the user allowed on the permission card is posted (#${b.number})`))
  c.commentOk = c.commentOk?.filter((x) => x !== ok)
  // 이 컴퓨터의 시계가 GitHub보다 몇 분 빨라도 방금 단 댓글을 찾게 넉넉히
  const from = new Date(Date.now() - 5 * 60_000).toISOString()
  try { return { number: b.number, url: await prs.post(ok.url, body) } } catch (e) {
    const no = refusal(e)
    if (no) throw new WorkbenchError(502, t(`GitHub이 PR #${b.number}의 댓글을 받지 않았습니다: ${no}`, `GitHub did not take the comment on pull request #${b.number}: ${no}`))
    // 올린 뒤에 연결이 끊겼을 수 있다: 방금 달린 같은 글이 있으면 올린 것으로 본다 (두 번 올리지 않게). 없어도 늦게 올라갈 수 있어 먼저 확인하라고 한다
    const same = (await prs.since(ok.url, from).catch(() => [])).find((x) => clean(x.body) === body)
    if (same) return { number: b.number, url: same.url }
    throw new WorkbenchError(502, t(`PR #${b.number}에 댓글이 올라갔는지 확인하지 못했습니다. github_read(pr-comments)로 먼저 확인하세요`, `The app could not tell whether the comment on pull request #${b.number} was posted. Check with github_read (pr-comments) before calling again`))
  }
}
