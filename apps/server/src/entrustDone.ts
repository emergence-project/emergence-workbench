/**
 * 맡긴 명세의 완료 조건 확인 (명세 137 PR 2b): 조각이 모두 합쳐진 명세를 다른 에이전트가 확인했는지 보고, 못 미친 조건을 고치는 조각 하나로 묶는다.
 * - 확인하는 대화를 열고 답을 읽고 글에 적는 것은 이미 있는 완료의 확인이다 (명세 133 PR 2c, appDocsCheck.ts · appDocsDone.ts). 같은 글에는 한 번만 열린다. 여기서는 그 줄과, 글에 적힌 조건의 결과를 읽기만 한다.
 * - 조건의 글도, 「확인함」도, 「완료」도 여기서 적지 않는다.
 * 순수 함수다: 대화를 열고 멈추는 것은 entrust.ts가 한다
 */
import { unsureOf, type SpecCondition } from '@rw/core'
import type { AppDoc, AppDocs } from '@rw/core/contract/appDocs'
import type { EntrustCheck, EntrustUnit } from '@rw/core/contract/entrust'
import { t } from './i18n.js'

const MIN = 60_000
export const CHECK_LIMITS = {
  /** 못 미친 조건을 고치는 조각의 수 */
  fixes: 2,
  /** 합친 것과 근거가 앱 문서에 들어오기를 기다리는 시간 */
  settle: 5 * MIN,
  /** 앞의 글을 확인하다 실패한 줄일 수 있다: 이만큼 지나도 새 확인이 열리지 않으면 그 실패를 믿는다 */
  failed: 10 * MIN,
  /** 마지막으로 합친 뒤 확인이 끝나기를 기다리는 시간 */
  check: 120 * MIN,
} as const

/** 고치는 조각의 이름: 「조건 수정 1」. PR의 `명세:` 줄에도 이 이름이 적힌다 */
const FIX = '조건 수정'
export const isFix = (unit: string): boolean => unit.startsWith(`${FIX} `)

/** 앱 문서의 확인 대화와 쓰는 일 */
export type CheckFacts = Pick<AppDocs, 'checks' | 'writes'>
/** 이번 실행에서 보는 것. age = 명세마다 마지막으로 합친 뒤(없으면 시작한 뒤)의 시간. 앱이 꺼져 있던 시간은 세지 않는다. stopped = 돈이 들 수 있어 확인을 멈춘 명세와 그 이유 */
export interface Ran { merged: EntrustUnit[]; left: EntrustUnit[]; doing?: EntrustUnit | undefined; age: Readonly<Record<string, number>>; stopped: Readonly<Record<string, string>> }
/** ok = 확인이 끝남 (사용자 확인은 남을 수 있다), wait = 확인을 기다림, fix = 못 미친 조건을 고칠 차례, left = 이번에는 더 하지 않음 */
export type Done = { state: 'ok' } | { state: 'wait' | 'left'; why: string } | { state: 'fix'; unit: string; short: SpecCondition[] }

/** 못 미친 이유. 확인 대화의 결과는 「날짜 · 어긋남 · 이유 · 앱이 연 확인 대화」로 적힌다 (core doc-check.ts reviewSpec) */
export const shortWhy = (c: SpecCondition): string => (c.rejected ? t(`사용자가 「아님」으로 답함: ${c.rejected}`, `You answered "No": ${c.rejected}`)
  : c.review && !c.review.ok && !c.review.claimed ? /·\s*어긋남\s*·\s*(.+?)\s*·[^·]*$/.exec(c.review.text)?.[1] ?? c.review.text : t('근거가 적혀 있지 않음', 'No evidence is written'))
const short = (doc: AppDoc) => doc.spec!.conditions.list.filter((c) => !c.built || c.rejected)
const unread = (doc: AppDoc) => doc.spec!.conditions.list.filter((c) => c.built && !c.rejected && !c.reviewed)
const listed = (all: readonly SpecCondition[]) => all.map((c) => `${c.id} ${shortWhy(c)}`).join(' · ')

/** 조각이 모두 합쳐진 명세의 확인이 어디까지 왔나 */
export function doneOf(doc: AppDoc, run: Ran, f: CheckFacts): Done {
  const left = (why: string): Done => ({ state: 'left', why }), wait = (why: string): Done => ({ state: 'wait', why })
  const { list, countable } = doc.spec!.conditions, of = <T extends { spec: string }>(all: readonly T[]) => all.filter((x) => x.spec === doc.path)
  if (!countable || !list.length) return left(t('번호가 적힌 완료 조건이 없어 확인하지 못함', 'It has no numbered conditions, so they could not be checked'))
  if (run.doing?.spec === doc.path) return wait(t('못 미친 조건을 고치는 중', 'The conditions that fell short are being fixed'))
  const age = run.age[doc.path] ?? 0, late = age >= CHECK_LIMITS.check
  // 결과가 main에 닿기 전에 고치기를 맡기면, 새 대화가 그 결과를 읽지 못하고 같은 글을 고쳐 부딪힌다
  if (f.writes.some((w) => w.files.includes(doc.path) && w.state !== 'merged' && w.state !== 'changed')) return late ? left(t('이 명세에 적는 PR이 2시간 넘게 합쳐지지 않음', 'The pull request that writes in this spec was not merged for more than 2 hours')) : wait(t('확인한 결과를 적는 PR이 합쳐지기를 기다립니다', 'Waits until the pull request with the check results is merged'))
  if (doc.spec!.unread) return late ? left(t('앱이 적은 확인의 기록을 2시간 넘게 읽지 못함', 'The records of the checks could not be read for more than 2 hours')) : wait(t('앱이 적은 확인의 기록을 다시 읽습니다', 'Reads the records of the checks again'))
  const bad = short(doc)
  if (!bad.length && !unread(doc).length) return { state: 'ok' }
  if (age < CHECK_LIMITS.settle) return wait(t('합친 것을 main에서 받아 완료 조건을 볼 차례입니다', 'Fetches what was merged, then looks at the conditions'))
  if (bad.some((c) => c.rejected)) return left(listed(bad))
  if (bad.length) {
    const fixes = of(run.merged).filter((x) => isFix(x.unit)).length
    if (of(run.left).some((x) => isFix(x.unit))) return left(t(`고치는 조각을 남겨 더 고치지 않음: ${listed(bad)}`, `The fixing part was left, so nothing more is fixed: ${listed(bad)}`))
    return fixes < CHECK_LIMITS.fixes ? { state: 'fix', unit: `${FIX} ${fixes + 1}`, short: bad } : left(t(`${CHECK_LIMITS.fixes}번 고친 뒤에도 못 미침: ${listed(bad)}`, `Still short after ${CHECK_LIMITS.fixes} fixes: ${listed(bad)}`))
  }
  const rows = f.checks.filter((r) => r.kind === 'done'), mine = rows.filter((r) => r.path === doc.path).at(-1), stopped = run.stopped[doc.path]
  if (mine?.state !== 'running' && stopped) return left(t(`돈이 들 수 있어 확인을 멈춤: ${stopped}`, `The check was stopped, because it could cost money: ${stopped}`))
  // 확인은 한 번에 하나만 열린다: 다른 명세를 확인하는 동안에는 이 명세의 새 확인이 아직 열리지 않았을 수 있다
  if (mine?.state === 'failed' && age >= CHECK_LIMITS.failed && !rows.some((r) => r.state === 'running')) return left(t(`확인하지 못함: ${mine.error ?? ''}`, `The check failed: ${mine.error ?? ''}`))
  if (late && mine?.state !== 'running' && rows.some((r) => r.state === 'running')) return left(t('다른 명세의 확인이 끝나지 않아 2시간 안에 확인이 열리지 않음', 'The check did not open within 2 hours, because the check of another spec has not finished'))
  if (late) return left(t('확인이 2시간 안에 끝나지 않음', 'The check did not finish within 2 hours'))
  return wait(mine?.state === 'running' ? t('다른 에이전트가 완료 조건을 확인하는 중입니다', 'Another agent is checking the conditions') : t('완료 조건의 확인이 열리기를 기다립니다', 'Waits until the check of the conditions opens'))
}

/** 고른 명세 가운데 조각이 모두 합쳐진 것의 확인 결과 (보고) */
export const checkedOf = (list: readonly string[], docs: readonly AppDoc[], run: Ran, f: CheckFacts): EntrustCheck[] => list.flatMap((path) => {
  const doc = docs.find((x) => x.path === path), units = doc?.course?.units ?? []
  if (!doc?.spec || doc.spec.archived || !units.some((u) => u.units.length) || units.some((u) => u.units.length && u.state !== 'merged')) return []
  const d = doneOf(doc, run, f), all = doc.spec.conditions.list, asks = all.filter((c) => c.user && !c.confirmed && !c.rejected), user = asks.length
  return [{
    spec: path, state: d.state === 'ok' ? (user ? 'user' as const : 'done' as const) : d.state === 'left' ? 'left' as const : 'wait' as const,
    ok: all.filter((c) => c.review?.ok && c.built && !c.rejected).length, short: short(doc).map((c) => ({ id: c.id, why: shortWhy(c) })), unread: unread(doc).map((c) => c.id), user,
    unsure: asks.flatMap((c) => { const why = unsureOf(c); return why ? [{ id: c.id, why }] : [] }),
    why: d.state === 'wait' || d.state === 'left' ? d.why : null,
  }]
})
