/** 대화가 올린 PR의 CI 값: 받은 결과를 대화에 적고(setCi), 화면에 줄 모양으로 바꾼다(checksOf). 「이 대화」 기본정보의 CI 줄 (12/23 피드백) */
import type { ChatChecks } from '@rw/core/contract/agentCi'
import type { Stored } from './agentChatsStored.js'
import type { AppChecks } from './appWorktree.js'
import { t } from './i18n.js'

const PASSED = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL'])
/** 올린 뒤 이만큼 지나도 열린 PR이 없으면 닫힌 PR로 본다 (막 올린 PR은 목록에 늦게 나올 수 있다) */
export const NO_PR_MS = 5 * 60_000
/** 끝난 CI를 다시 묻는 간격: GitHub에서 다시 돌린 검사와 늦게 걸린 검사가 줄에 들어오게 (PR이 열려 있는 동안만) */
export const RECHECK_MS = 10 * 60_000
/** 올린 뒤 이만큼 지나도 걸린 검사가 하나도 없으면 검사가 없는 PR로 본다 (기다리는 검사는 QUEUED 줄로 보이므로 여기에 들지 않는다) */
export const NO_CHECKS_MS = 30 * 60_000

/** 새로 올림: 도는 중부터 다시 센다 */
export function startCi(c: Stored, at: string): void {
  c.ci = 'pending'; c.ciSince = at
  delete c.ciFailed; delete c.ciPassed
}

/** 받은 결과를 적는다. 화면에 보이는 것이 바뀌었으면 true */
export function setCi(c: Stored, r: AppChecks): boolean {
  const ci = !r.done ? 'pending' : r.ok ? 'passed' : 'failed'
  // main과 부딪혀 시험 CI가 시작하지 않은 PR (12/25): 나온 검사는 모두 통과라, 실패 줄에 그 까닭을 한 줄로 적는다
  const failed = ci !== 'failed' ? undefined : r.conflict ? [{ name: t('main과 부딪힘: 시험 CI가 시작하지 않음', 'Conflicts with main: the test CI did not start') }] : r.checks.filter((x) => !PASSED.has(x.state)).map((x) => ({ name: x.name, ...(x.link && { link: x.link }) }))
  if (ci === c.ci && JSON.stringify(failed) === JSON.stringify(c.ciFailed)) return false
  c.ci = ci
  if (ci === 'passed') c.ciPassed = new Date().toISOString()
  else delete c.ciPassed
  if (failed) c.ciFailed = failed
  else delete c.ciFailed
  return true
}

/** 화면에 줄 CI. PR이 없거나 합쳤으면 없다. 보관한 대화는 더 묻지 않으므로 끝난 결과만 */
export function checksOf(c: Stored): ChatChecks | undefined {
  if (!c.pr || !c.ci || c.merged || (c.archived && c.ci === 'pending')) return undefined
  return { state: c.ci, ...(c.ciSince && { since: c.ciSince }), ...(c.ciFailed && { failed: c.ciFailed.map((x) => ({ ...x })) }) }
}
