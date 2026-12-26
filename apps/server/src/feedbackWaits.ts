/**
 * 다른 PR을 기다리는 피드백 (명세 145): 처리 기록의 waits_pr이 가리키는 PR을 GitHub에서 읽고, 그 PR을 맡은 대화에 보낼 글을 만든다.
 * 기다림을 풀고 대화를 깨우는 일은 feedbackWaitChats.ts, 파일에 적는 일은 feedback.ts(endFeedbackWait)가 한다.
 */
import { z } from 'zod'
import { stateOf } from '@rw/core'
import type { FeedbackItem, FeedbackWait } from '@rw/core/contract/feedback'
import { HIGH_RISK_AREAS, prRisk } from './highRisk.js'
import { t } from './i18n.js'
import { ciOf, realGh } from './repoStatus.js'
import { WorkbenchError } from './workbench.js'

export type WaitPr = Pick<FeedbackWait, 'number' | 'title' | 'url' | 'state' | 'ci'> & { /** 끝 커밋 */ head: string; /** 합쳐지거나 닫힌 때 (ISO) */ ended?: string }
/** 앱 저장소의 PR 읽기. 읽지 못하면 던진다 */
export interface WaitPrs {
  read(number: number): Promise<WaitPr>
  /** 고위험이라 사용자의 허락이 있어야 합쳐지나 (파일 목록을 다 읽지 못하면 참, highRisk.ts) */
  risky(number: number): Promise<boolean>
}

const View = z.object({
  number: z.number(), title: z.string(), url: z.string(), state: z.enum(['OPEN', 'MERGED', 'CLOSED']), headRefOid: z.string().min(1), mergedAt: z.string().nullable().optional(), closedAt: z.string().nullable().optional(),
  statusCheckRollup: z.array(z.object({ status: z.string().optional(), conclusion: z.string().nullable().optional(), state: z.string().optional() }).passthrough()).nullable().optional(),
})
const STATE = { OPEN: 'open', MERGED: 'merged', CLOSED: 'closed' } as const

export const ghWaitPrs = (root: string, gh = realGh): WaitPrs => ({
  async read(number) {
    const v = View.parse(JSON.parse(await gh(root, ['pr', 'view', String(number), '--json', 'number,title,url,state,headRefOid,statusCheckRollup,mergedAt,closedAt'])))
    const ended = v.mergedAt ?? v.closedAt
    return { number: v.number, title: v.title, url: v.url, state: STATE[v.state], ci: ciOf(v.statusCheckRollup ?? []), head: v.headRefOid, ...(ended && { ended }) }
  },
  async risky(number) { return !!(await prRisk(gh, root, number, HIGH_RISK_AREAS)).risk },
})

/** 예제 모드: 열려 있고 검사를 통과한 고위험 PR */
export const sampleWaitPrs: WaitPrs = {
  async read(number) {
    return { number, title: t('기록 파일을 한 번만 읽는 캐시', 'A cache that reads the record file once'), url: `https://github.com/emergence-project/emergence-workbench/pull/${number}`, state: 'open', ci: 'passed', head: 'sample' }
  },
  async risky() { return true },
}

/** 이 항목이 기다린다고 적은 PR. 사용자가 닫은 항목은 기다리지 않는다. 사용자가 새 말을 보내 에이전트 차례가 된 항목도 기다림은 남아 있다 */
export const waitOf = (e: Pick<FeedbackItem, 'status'> & FeedbackItem): number | undefined => (stateOf(e) === '승인' ? undefined : e.status?.waits_pr)

/** 처리 기록에 waits_pr을 적기 전에: 다른 대화의 열려 있는 PR일 때만 받는다. 아니면 까닭과 함께 던진다 (아무것도 적기 전에 부른다) */
export async function checkWait(prs: WaitPrs | undefined, number: number, own?: number): Promise<void> {
  if (number === own) throw new WorkbenchError(400, t(`#${number}은 이 대화의 PR이라 waits_pr로 받지 않습니다. 다른 대화의 PR만 기다립니다`, `#${number} is this conversation's own PR, so waits_pr is not taken. Only another conversation's PR can be waited for`))
  if (!prs) throw new WorkbenchError(409, t('이 앱에서는 PR의 상태를 읽을 수 없어 waits_pr을 받지 않습니다', 'This app cannot read pull requests, so waits_pr is not taken'))
  let pr: WaitPr
  try { pr = await prs.read(number) } catch { throw new WorkbenchError(409, t(`PR #${number}을 읽지 못해 waits_pr을 받지 않습니다. 번호를 확인하고 잠시 뒤 다시 보내세요`, `Could not read PR #${number}, so waits_pr is not taken. Check the number and send again shortly`)) }
  if (pr.state === 'merged') throw new WorkbenchError(409, t(`PR #${number}은 이미 합쳐졌습니다. 기다리지 말고 main을 받아 이어서 하세요`, `PR #${number} is already merged. Do not wait: take main and carry on`))
  if (pr.state === 'closed') throw new WorkbenchError(409, t(`PR #${number}은 합쳐지지 않고 닫혔습니다. 기다릴 PR이 아닙니다`, `PR #${number} was closed without merging, so there is nothing to wait for`))
}

/** 「합치기 요청」이 그 PR을 만든 대화에 보내는 글. 허락이 아니다: 합치기의 관문과 허락 카드는 그대로다 */
export const mergeAskText = (number: number): string => t(
  `다른 피드백이 PR #${number}이 합쳐지기를 기다리고 있습니다. 합칠 준비를 해 주세요.\n\n1. main과 부딪히면 main을 받아 풀고 다시 올립니다.\n2. 고위험 PR인데 지금 커밋의 독립 검토가 없으면 검토를 받고, 심각한 지적을 고칩니다.\n3. 검사가 통과하면 app_merge를 부릅니다.\n\n이 글은 합쳐도 된다는 허락이 아닙니다. 허락이 필요한 PR은 app_merge가 여는 허락 카드에서 사용자가 정합니다. 합칠 수 없으면 까닭을 이 대화에 적어 주세요.`,
  `Another feedback item is waiting for PR #${number} to merge. Please get it ready to merge.\n\n1. If it conflicts with main, take main, resolve and submit again.\n2. If it is a high-risk pull request and this commit has no independent review yet, get one and fix the serious findings.\n3. Once the checks pass, call app_merge.\n\nThis message is not permission to merge. For a PR that needs permission, the user decides on the card app_merge opens. If it cannot be merged, write why in this conversation.`)
/** 합치기를 요청한 표시: 같은 PR의 같은 커밋에는 한 번만 (대화에 저장해 앱을 다시 켜도 남는다) */
export const askMark = (pr: Pick<WaitPr, 'number' | 'head'>): string => `${pr.number}:${pr.head}`
