/**
 * 피드백 처리의 결과로 적는 PR (12/26 피드백 「완료 조건」, agentFeedbackTick.ts가 쓴다).
 * 다른 대화의 PR이 이미 고쳤다고 적을 때(fixedByPr)와, 완료 조건에 app(✓)을 달 때(prInAppOrThrow) 그 번호를 확인한다.
 */
import { z } from 'zod'
import { t } from './i18n.js'
import type { RepoGh } from './repoStatus.js'
import { WorkbenchError } from './workbench.js'

/** GitHub에서 읽은 PR 하나. none = 그 번호의 PR이 없다 */
export type PrOnGithub = { state: 'OPEN' | 'CLOSED' | 'MERGED'; base: string; sha?: string } | 'none'
const View = z.object({ state: z.enum(['OPEN', 'CLOSED', 'MERGED']), baseRefName: z.string(), mergeCommit: z.object({ oid: z.string() }).nullish() })

/** 앱 저장소의 PR 하나를 번호로 읽는다. 읽지 못하면(연결 · 로그인) 던진다: 「없음」과 섞지 않는다 */
export const prReader = (gh: RepoGh, root: string) => async (pr: number): Promise<PrOnGithub> => {
  try {
    const v = View.parse(JSON.parse(await gh(root, ['pr', 'view', String(pr), '--json', 'state,baseRefName,mergeCommit'])))
    return { state: v.state, base: v.baseRefName, ...(v.mergeCommit && { sha: v.mergeCommit.oid }) }
  } catch (e) {
    const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
    if (/Could not resolve to a PullRequest/i.test(`${typeof err === 'string' ? err : ''}\n${e instanceof Error ? e.message : ''}`)) return 'none'
    throw e
  }
}

export interface FixedByDeps {
  inApp?: (sha: string) => Promise<boolean | undefined>
  prInApp?: (pr: number) => Promise<boolean | undefined>
  prOnGithub?: (pr: number) => Promise<PrOnGithub>
}

const refuse = (ko: string, en: string): never => { throw new WorkbenchError(409, t(ko, en)) }

/**
 * 다른 대화의 PR을 결과로 적어도 되는가. 'app' = 지금 도는 앱에 있다(GitHub을 묻지 않는다), 'later' = main에 합쳐졌지만 앱에는 아직 없다.
 * 끝내 ✓를 달 수 없을 번호는 적지 않고 까닭과 할 일을 말한다. GitHub을 읽지 못하면 적지 않는다: 확인 안 된 번호가 남으면 「0/n」에 다시 갇힌다
 */
export async function fixedByPr(d: FixedByDeps, pr: number): Promise<'app' | 'later'> {
  if (await d.prInApp?.(pr) === true) return 'app'
  const v = await d.prOnGithub?.(pr).catch(() => undefined)
  if (!v) return refuse(`GitHub에서 PR #${pr}을 읽지 못해 결과로 적지 않았습니다. 아무것도 적지 않았습니다. 되풀이하지 말고, GitHub 연결이 돌아온 뒤 한 번 다시 보내거나 사용자에게 알리세요`, `PR #${pr} could not be read from GitHub, so nothing was recorded. Do not retry in a loop: send it once more when GitHub is reachable again, or tell the user`)
  if (v === 'none') return refuse(`이 저장소에 PR #${pr}이 없습니다. 아무것도 적지 않았습니다. 고친 PR의 번호를 확인해 다시 보내세요`, `There is no PR #${pr} in this repository. Nothing was recorded. Check the number of the PR that fixed it and send again`)
  if (v.state === 'OPEN') return refuse(`PR #${pr}이 아직 합쳐지지 않았습니다. 아무것도 적지 않았습니다. 합쳐진 뒤에 반영으로 적으세요`, `PR #${pr} is still open. Nothing was recorded. Record 반영 after it is merged`)
  if (v.state === 'CLOSED') return refuse(`PR #${pr}은 합치지 않고 닫혔습니다. 아무것도 적지 않았습니다. 실제로 고친 PR을 찾아 적거나, 고쳐지지 않았으면 이 대화에서 고치세요`, `PR #${pr} was closed without merging. Nothing was recorded. Record the PR that really fixed it, or fix it in this conversation`)
  if (v.base !== 'main') return refuse(`PR #${pr}은 main이 아니라 ${v.base}에 합쳐졌습니다. 아무것도 적지 않았습니다. main에 합친 PR의 번호를 적으세요`, `PR #${pr} was merged into ${v.base}, not main. Nothing was recorded. Record the PR that was merged into main`)
  // 합친 커밋은 도는 앱에 있는데 prInApp이 아니라 한 것: 되돌렸거나 제목에 번호가 없다. 앱이 업데이트돼도 ✓를 받지 못한다
  if (v.sha && await d.inApp?.(v.sha) === true) return refuse(`PR #${pr}은 합쳐진 뒤 되돌려졌거나 커밋 제목에 번호가 없어, 도는 앱에 있다고 확인할 수 없습니다. 아무것도 적지 않았습니다. 다시 넣은 PR이 있으면 그 번호를 적고, 없으면 사용자에게 알리세요`, `PR #${pr} was reverted after its merge, or its commit title lacks the number, so the app cannot confirm it. Nothing was recorded. Record the PR that put it back, or tell the user`)
  return 'later'
}

/** 완료 조건의 app(✓) 앞에: 지금 처리의 결과(commit)가 PR 번호(#n)이고 그 PR이 지금 도는 앱에 들어 있는가. 아니면 까닭과 함께 던진다 */
export async function prInAppOrThrow(d: FixedByDeps, commit: string | undefined): Promise<true> {
  const m = /^#(\d+)$/.exec(commit ?? '')
  if (!m) return refuse(`지금 처리의 결과(${commit ?? '없음'})가 PR 번호(#n)가 아니라 app(✓)을 받지 않습니다. 반영을 pr과 함께 다시 적으세요`, `The result of this handling (${commit ?? 'none'}) is not a PR number (#n), so app (✓) is not taken. Record 반영 again with pr`)
  const v = await d.prInApp?.(Number(m[1]))
  if (v === true) return true
  return v === false
    ? refuse(`지금 도는 앱에 PR ${commit}이 아직 없습니다. 앱에 들어온 뒤 확인할 일이니, 앱이 업데이트될 때까지 다시 보내지 마세요. 그 뒤 앱에서 확인하고 보내세요`, `The running app does not contain PR ${commit} yet. This is to be checked once it is in the app: do not send it again until the app has updated, then check it in the app and send`)
    : refuse('지금 도는 앱 버전에 이 PR이 들어 있는지 확인할 수 없어 app(✓)을 받지 않습니다', 'Cannot check whether the running app version contains this PR, so app (✓) is not taken')
}
