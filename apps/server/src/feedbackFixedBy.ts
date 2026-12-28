/**
 * 피드백 처리의 결과로 적는 PR (12/26 피드백 「완료 조건」, agentFeedbackTick.ts가 쓴다).
 * 다른 대화의 PR이 이미 고쳤다고 적을 때(fixedByPr)와, 완료 조건에 app(✓)을 달 때(prInAppOrThrow) 그 번호를 확인한다.
 */
import type { PrOnGithub } from './commitsInApp.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export interface FixedByDeps {
  prInApp?: (pr: number) => Promise<boolean | undefined>
  prOnMain?: (pr: number) => Promise<boolean | undefined>
  prOnGithub?: (pr: number) => Promise<PrOnGithub>
}

const refuse = (ko: string, en: string): never => { throw new WorkbenchError(409, t(ko, en)) }

/** main에 합쳤는데 최신 main의 기록에는 없는 PR: 앱이 업데이트돼도 ✓를 받지 못한다 */
const refuseReverted = (pr: number) => refuse(`PR #${pr}은 합쳐진 뒤 main에서 되돌려졌거나 커밋 제목에 번호가 없어, 앱에 있다고 확인할 수 없습니다. 아무것도 적지 않았습니다. 다시 넣은 PR이 있으면 그 번호를 적고, 없으면 사용자에게 알리세요`, `PR #${pr} was reverted on main after its merge, or its commit title lacks the number, so the app cannot confirm it. Nothing was recorded. Record the PR that put it back, or tell the user`)

/**
 * 다른 대화의 PR을 결과로 적어도 되는가. 'app' = 지금 도는 앱에 있다, 'later' = main에 합쳐졌지만 앱에는 아직 없다.
 * 끝내 ✓를 달 수 없을 번호는 적지 않고 까닭과 할 일을 말한다. 도는 앱이 옛 버전이면 되돌림이 아직 보이지 않으므로 최신 main도 본다.
 * GitHub이나 main을 읽지 못하면 적지 않는다: 확인 안 된 번호가 남으면 「0/n」에 다시 갇힌다. 도는 앱에 있는 PR만 main을 못 읽어도 받는다
 */
export async function fixedByPr(d: FixedByDeps, pr: number): Promise<'app' | 'later'> {
  if (await d.prInApp?.(pr) === true) return await d.prOnMain?.(pr) === false ? refuseReverted(pr) : 'app'
  const v = await d.prOnGithub?.(pr).catch(() => undefined)
  if (!v) return refuse(`GitHub에서 PR #${pr}을 읽지 못해 결과로 적지 않았습니다. 아무것도 적지 않았습니다. 되풀이하지 말고, GitHub 연결이 돌아온 뒤 한 번 다시 보내거나 사용자에게 알리세요`, `PR #${pr} could not be read from GitHub, so nothing was recorded. Do not retry in a loop: send it once more when GitHub is reachable again, or tell the user`)
  if (v === 'none') return refuse(`이 저장소에 PR #${pr}이 없습니다. 아무것도 적지 않았습니다. 고친 PR의 번호를 확인해 다시 보내세요`, `There is no PR #${pr} in this repository. Nothing was recorded. Check the number of the PR that fixed it and send again`)
  if (v.state === 'OPEN') return refuse(`PR #${pr}이 아직 합쳐지지 않았습니다. 아무것도 적지 않았습니다. 합쳐진 뒤에 반영으로 적으세요`, `PR #${pr} is still open. Nothing was recorded. Record 반영 after it is merged`)
  if (v.state === 'CLOSED') return refuse(`PR #${pr}은 합치지 않고 닫혔습니다. 아무것도 적지 않았습니다. 실제로 고친 PR을 찾아 적거나, 고쳐지지 않았으면 이 대화에서 고치세요`, `PR #${pr} was closed without merging. Nothing was recorded. Record the PR that really fixed it, or fix it in this conversation`)
  if (v.base !== 'main') return refuse(`PR #${pr}은 main이 아니라 ${v.base}에 합쳐졌습니다. 아무것도 적지 않았습니다. main에 합친 PR의 번호를 적으세요`, `PR #${pr} was merged into ${v.base}, not main. Nothing was recorded. Record the PR that was merged into main`)
  const onMain = await d.prOnMain?.(pr)
  if (onMain === undefined) return refuse(`최신 main을 읽지 못해 PR #${pr}이 되돌려졌는지 확인할 수 없습니다. 아무것도 적지 않았습니다. 되풀이하지 말고, GitHub 연결이 돌아온 뒤 한 번 다시 보내거나 사용자에게 알리세요`, `The latest main could not be read, so whether PR #${pr} was reverted is unknown. Nothing was recorded. Do not retry in a loop: send it once more when GitHub is reachable again, or tell the user`)
  return onMain ? 'later' : refuseReverted(pr)
}

/**
 * PR을 열지 않은 피드백 대화의 결과가 모두 지금 도는 앱에 있는가 (12/28 피드백 「끝난 피드백의 대화는 보관」).
 * 고친 것이 없는 답은 기다릴 것이 없다. 반영은 다른 대화의 PR(#n)이 앱에 들어와야 하고, 확인할 수 없으면 아니라고 본다
 */
export async function resultsInApp(d: FixedByDeps, handlings: readonly ({ state?: string; commit?: string } | undefined)[]): Promise<boolean> {
  for (const s of handlings) {
    if (s?.state !== '반영') continue
    const m = /^#(\d+)$/.exec(s.commit ?? '')
    if (!m || (await d.prInApp?.(Number(m[1]))) !== true) return false
  }
  return true
}

/** 완료 조건의 app(✓) 앞에: 지금 처리의 결과(commit)가 PR 번호(#n)이고 그 PR이 지금 도는 앱에 들어 있는가. 아니면 까닭과 함께 던진다 */
export async function prInAppOrThrow(d: FixedByDeps, commit: string | undefined): Promise<true> {
  const m = /^#(\d+)$/.exec(commit ?? '')
  if (!m) return refuse(`지금 처리의 결과(${commit ?? '없음'})가 PR 번호(#n)가 아니라 app(✓)을 받지 않습니다. 이 대화에서 고쳤으면 PR을 올린 뒤 반영을 다시 적고, 다른 대화의 합쳐진 PR이 고쳤으면 그 번호를 pr로 함께 적으세요`, `The result of this handling (${commit ?? 'none'}) is not a PR number (#n), so app (✓) is not taken. If this conversation fixed it, open its pull request and record 반영 again; if a merged pull request of another conversation fixed it, record 반영 with that number as pr`)
  const v = await d.prInApp?.(Number(m[1]))
  if (v === true) return true
  return v === false
    ? refuse(`지금 도는 앱에 PR ${commit}이 아직 없습니다. 앱에 들어온 뒤 확인할 일이니, 앱이 업데이트될 때까지 다시 보내지 마세요. 그 뒤 앱에서 확인하고 보내세요`, `The running app does not contain PR ${commit} yet. This is to be checked once it is in the app: do not send it again until the app has updated, then check it in the app and send`)
    : refuse('지금 도는 앱 버전에 이 PR이 들어 있는지 확인할 수 없어 app(✓)을 받지 않습니다', 'Cannot check whether the running app version contains this PR, so app (✓) is not taken')
}
