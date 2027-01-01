/**
 * PR 닫기 (pr_close, 12/27 피드백 「PR을 닫는 도구」): 앱 고치기 대화와 중앙 대화가 겹치거나 다른 PR이 대신한 앱 저장소의 PR을 닫는다.
 * - 부르면 실행기(agentChatsRun.ts)가 판정 앞에 그 PR을 읽고(closeFacts), 판정(agentPolicy.ts)은 어느 권한에서나 일반 허락 카드로 묻는다(closeAsk). 사용자만 답하고 「늘」이 없다
 * - 사용자가 허락하면 그 PR 번호와 끝 커밋을 대화에 적는다(closeOk). 닫기(closeNow)는 그 허락이 있고, 다시 읽은 PR이 열려 있고 끝 커밋이 그대로일 때만 한다. 허락은 한 번 쓴다
 * - 브랜치는 지우지 않는다. GitHub에는 앱이 정한 문장만 남긴다: 저장소가 공개라 에이전트가 쓴 까닭은 카드에만 보인다
 * - 바깥 사람이 fork에서 연 PR은 닫지 않는다: 닫으면 그 사람에게 알림이 간다
 */
import { z } from 'zod'
import { PrCloseBody, type PrClosed } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'
import { realGh, type RepoGh } from './repoStatus.js'
import { WorkbenchError } from './workbench.js'

export const PR_CLOSE = 'pr_close'
/** 허락 카드의 열쇠 머리 (PR과 커밋마다 다르다: 「늘」로 기억되지 않는다) */
export const PR_CLOSE_KEY = 'pr_close:'

export interface ClosePr { number: number; title: string; url: string; state: 'OPEN' | 'MERGED' | 'CLOSED'; head: string; fork: boolean }
/** 앱 저장소의 PR 읽기와 닫기. 읽지 못하면 던진다 */
export interface ClosePrs { read(number: number): Promise<ClosePr>; close(number: number, comment: string): Promise<void> }
/** 카드에 보일 것 */
export interface CloseFacts { pr: ClosePr; why: string; by?: ClosePr }
/** 대화에 적어 두는 것 (agentChatsStored.ts Stored): 사용자가 허락 카드에서 닫아도 된다고 한 PR과 그때의 끝 커밋 */
export interface CloseMarks { closeOk?: { number: number; head: string; by?: number }[] }

const View = z.object({ number: z.number(), title: z.string(), url: z.string(), state: z.enum(['OPEN', 'MERGED', 'CLOSED']), headRefOid: z.string().min(1), isCrossRepository: z.boolean() })
export const ghClosePrs = (root: string, gh: RepoGh = realGh): ClosePrs => ({
  async read(number) {
    const v = View.parse(JSON.parse(await gh(root, ['pr', 'view', String(number), '--json', 'number,title,url,state,headRefOid,isCrossRepository'])))
    return { number: v.number, title: v.title, url: v.url, state: v.state, head: v.headRefOid, fork: v.isCrossRepository }
  },
  async close(number, comment) { await gh(root, ['pr', 'close', String(number), '--comment', comment]) },
})

const notRead = (n: number) => new WorkbenchError(502, t(`PR #${n}을 GitHub에서 읽지 못해 닫지 않았습니다. 번호를 확인하고 잠시 뒤 다시 부르세요`, `Pull request #${n} could not be read from GitHub, so nothing was closed. Check the number and call again in a moment`))
const readPr = (prs: ClosePrs, n: number): Promise<ClosePr> => prs.read(n).catch(() => { throw notRead(n) })

/** 닫을 수 있는 PR인가. 아니면 까닭과 함께 던진다 */
function closable(pr: ClosePr): void {
  if (pr.state === 'MERGED') throw new WorkbenchError(409, t(`PR #${pr.number}은 이미 합쳐져 닫을 것이 없습니다`, `Pull request #${pr.number} is already merged, so there is nothing to close`))
  if (pr.state === 'CLOSED') throw new WorkbenchError(409, t(`PR #${pr.number}은 이미 닫혀 있습니다`, `Pull request #${pr.number} is already closed`))
  if (pr.fork) throw new WorkbenchError(409, t(`PR #${pr.number}은 바깥 사람이 fork에서 연 것이라 앱이 닫지 않습니다. 사용자가 GitHub에서 정합니다`, `Pull request #${pr.number} was opened from a fork by someone else, so the app does not close it. The user decides on GitHub`))
}

/** 판정 앞: 카드에 보일 PR을 읽는다. 같은 PR의 앞 허락은 버린다 (이 카드에서 거절하면 허락이 남지 않는다) */
export async function closeFacts(c: CloseMarks, prs: ClosePrs | undefined, input: unknown): Promise<CloseFacts> {
  const b = PrCloseBody.safeParse(input)
  if (!b.success) throw new WorkbenchError(400, t('PR 번호(number)와 까닭(why)이 필요합니다', 'number and why are required'))
  const { number, why, replaced_by: other } = b.data
  c.closeOk = c.closeOk?.filter((x) => x.number !== number)
  if (!prs) throw new WorkbenchError(409, t('이 대화에서는 PR을 닫을 수 없습니다', 'Pull requests cannot be closed from this conversation'))
  if (other === number) throw new WorkbenchError(400, t('대신한 PR(replaced_by)은 닫을 PR과 달라야 합니다', 'replaced_by must be another pull request'))
  const [pr, by] = await Promise.all([readPr(prs, number), other === undefined ? undefined : readPr(prs, other)])
  closable(pr)
  return { pr, why: why.replace(/\s+/g, ' ').trim(), ...(by && { by }) }
}

const STATE = { OPEN: () => t('열림', 'open'), MERGED: () => t('합쳐짐', 'merged'), CLOSED: () => t('닫힘', 'closed') }
/** 허락 카드 (어느 권한에서나). 까닭 칸은 외부로 내보내기라 중앙이 대신 답하지 못한다 (critical.ts) */
export function closeAsk(f: CloseFacts): { kind: 'ask'; summary: string; key: string; label: string; once: true; critical: 'outside' } {
  return {
    kind: 'ask', key: `${PR_CLOSE_KEY}${f.pr.number}:${f.pr.head}`, once: true, critical: 'outside', label: t('PR 닫기', 'Close pull request'),
    summary: [
      t(`PR 닫기 · #${f.pr.number} ${f.pr.title}`, `Close pull request · #${f.pr.number} ${f.pr.title}`),
      `${t('에이전트가 적은 까닭', 'Reason given by the agent')}: ${f.why}`,
      ...(f.by ? [`${t('대신한 PR', 'Replaced by')}: #${f.by.number} ${f.by.title} (${STATE[f.by.state]()})`] : []),
      t('브랜치는 지우지 않습니다. GitHub에서 다시 열 수 있습니다.', 'The branch stays. You can reopen it on GitHub.'),
    ].join('\n'),
  }
}

/** pr_close의 판정 (agentPolicy.ts judgePr): 닫을 PR을 읽지 못했으면 막는다 (카드에 보일 것이 없다) */
export const closeVerdict = (f: CloseFacts | undefined): ReturnType<typeof closeAsk> | { kind: 'deny'; reason: string; message: string } =>
  f ? closeAsk(f) : { kind: 'deny', reason: t('이 대화에서는 PR을 닫지 않습니다', 'This conversation does not close pull requests'), message: 'Pull requests cannot be closed from this conversation. Tell the user which one should be closed and why.' }

/** 사용자가 허락한 PR을 적는다 (by = 카드에 보인 대신한 PR: GitHub에 적는 번호도 카드에 보인 것만) */
export const allowClose = (c: CloseMarks, f: CloseFacts): void => { c.closeOk = [...(c.closeOk ?? []).filter((x) => x.number !== f.pr.number), { number: f.pr.number, head: f.pr.head, ...(f.by && { by: f.by.number }) }] }

/** GitHub에 남기는 문장: 에이전트의 글은 넣지 않는다 */
const comment = (other?: number): string => [
  ...(other === undefined ? [] : [t(`대신한 PR: #${other}`, `Replaced by #${other}`)]),
  t('사용자의 허락을 받아 Emergence Workbench 앱에서 닫았습니다. 브랜치는 그대로 있습니다.', 'Closed from the Emergence Workbench app with the user\'s permission. The branch is kept.'),
].join('\n\n')

/** 닫는다. 사용자가 허락한 PR이고, 지금도 열려 있고, 끝 커밋이 허락한 때와 같을 때만 */
export async function closeNow(c: CloseMarks, prs: ClosePrs | undefined, b: PrCloseBody): Promise<PrClosed> {
  const ok = c.closeOk?.find((x) => x.number === b.number)
  if (!prs || !ok) throw new WorkbenchError(409, t(`사용자가 허락 카드에서 허락한 PR만 닫습니다 (#${b.number})`, `Only a pull request the user allowed on the permission card is closed (#${b.number})`))
  c.closeOk = c.closeOk?.filter((x) => x !== ok)
  const pr = await readPr(prs, b.number)
  closable(pr)
  if (pr.head !== ok.head) throw new WorkbenchError(409, t(`허락한 뒤 PR #${pr.number}에 새 커밋이 올라와 닫지 않았습니다. 새 커밋을 보고, 그래도 닫으려면 다시 부르세요`, `A new commit arrived on pull request #${pr.number} after the approval, so it was not closed. Look at the new commit and call again if it should still be closed`))
  try { await prs.close(pr.number, comment(ok.by)) } catch {
    // 닫은 뒤에 연결이 끊겼을 수 있다: 다시 읽어 닫혔으면 닫은 것으로 본다
    const after = await prs.read(pr.number).catch(() => undefined)
    if (after?.state !== 'CLOSED') throw new WorkbenchError(502, t(`GitHub이 PR #${pr.number}을 닫지 못했습니다. 상태를 확인한 뒤 다시 부르세요`, `GitHub did not close pull request #${pr.number}. Check its state, then call again`))
  }
  return { number: pr.number, title: pr.title, url: pr.url }
}
