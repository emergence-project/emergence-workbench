/** 맡긴 명세의 보고에 적는 것 (명세 137 PR 2 · 2b): 남은 조각의 수, 보고의 첫마디, 에이전트가 정한 것. 순수 함수다 */
import type { AppDoc } from '@rw/core/contract/appDocs'
import type { EntrustRun } from '@rw/core/contract/entrust'
import { goalShort } from './entrustGoal.js'
import { unitKey } from './entrustPick.js'
import { t } from './i18n.js'

/** 고른 것 가운데 아직 합치지 않은 조각의 수. 이번에 남긴 것은 명세의 상태가 바뀌었거나 목록에서 뺐어도 센다 */
function remain(list: readonly string[], run: Pick<EntrustRun, 'merged' | 'left'>, docs: readonly AppDoc[]): number {
  const had = new Set(run.merged.map((x) => unitKey(x.spec, x.unit)))
  const open = new Set(run.left.map((x) => unitKey(x.spec, x.unit)))
  for (const path of list) {
    const doc = docs.find((x) => x.path === path), units = (doc?.course?.units ?? []).filter((u) => u.units.length)
    if (doc?.spec?.archived || doc?.spec?.state === '완료' || doc?.spec?.state === '확인 기다림') continue
    if (!units.length) open.add(path)
    for (const u of units) { const key = unitKey(path, `PR ${u.units[0]}`); if (u.state !== 'merged' && !had.has(key)) open.add(key) }
  }
  return open.size
}

/** 보고의 첫마디. why = 끝난 이유. 「모두 마침」은 완료 조건의 확인까지 끝나고 사용자 확인도 남지 않았을 때만이다 */
export function endWhy(list: readonly string[], run: Pick<EntrustRun, 'merged' | 'left' | 'checked' | 'goals'>, docs: readonly AppDoc[], why: string): string {
  const n = remain(list, run, docs), short = run.checked.filter((x) => x.state === 'left' || x.state === 'wait').length, user = run.checked.reduce((m, x) => m + x.user, 0)
  if (n) return t(`${n}개를 남기고 끝남 · ${why}`, `Ended with ${n} left · ${why}`)
  if (short) return t(`조각은 모두 합쳤고 명세 ${short}개의 완료 조건이 남음 · ${why}`, `All parts are merged, but the conditions of ${short} specs are left · ${why}`)
  const goal = goalShort(run.goals), mine = user && t(`사용자 확인 ${user}개가 남음`, `${user} checks by you are left`)
  if (goal) return [t('조각은 모두 합침', 'All parts are merged'), goal, mine].filter(Boolean).join(' · ')
  if (run.goals.length) return [t('목표의 조건이 모두 채워져 끝남', 'Ended because every condition of the goal is met'), mine].filter(Boolean).join(' · ')
  return user ? t(`사용자 확인 ${user}개만 남음`, `Only ${user} checks by you are left`) : t('모두 마침', 'All finished')
}

/** 맡은 명세마다 처음에 없던 판단: main과 열린 PR의 것 */
export const judgedSince = (before: Readonly<Record<string, readonly string[]>>, docs: readonly AppDoc[]): EntrustRun['judged'] => Object.entries(before).flatMap(([spec, had]) => {
  const course = docs.find((x) => x.path === spec)?.course
  return [...(course?.judgments ?? []), ...(course?.branches ?? []).flatMap((b) => b.judgments)].filter((j, i, all) => !had.includes(j.id) && all.findIndex((y) => y.id === j.id) === i).map((j) => ({ spec, id: j.id, text: j.text, decided: j.decided }))
})
