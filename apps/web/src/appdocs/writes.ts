import type { AppDocCheck, AppDocs, AppDocWrite } from '../api'

/** 고친 글이 가는 길에서 화면이 고르는 것 (명세 133 PR 5) */
const WEEK = 7 * 24 * 3600_000
const machine = (w: AppDocWrite) => w.did.every((d) => d === 'compare' || d === 'review')
/** 그 글 위에 보일 고침 하나 (잠금을 바꾸는 일은 「정보」의 스위치에 보인다): 사용자에게 돌아온 글(그새 바뀜)이 먼저, 그다음 아직 끝나지 않은 것, 없으면 이레 안에 합친 것. 앱이 견주거나 확인한 결과를 적는 것은 막혔을 때만 보인다 */
export function writeOn(writes: readonly AppDocWrite[], path: string, now = Date.now()): AppDocWrite | undefined {
  const mine = writes.filter((w) => !w.lock && w.files.includes(path) && (!machine(w) || w.state === 'blocked')).sort((a, b) => b.at.localeCompare(a.at))
  return mine.find((w) => w.state === 'changed') ?? mine.find((w) => w.state !== 'merged') ?? mine.find((w) => w.undo && now - Date.parse(w.at) < WEEK)
}
/**
 * 대화의 카드에서 승인한 글(answeredAt)이 가는 일. 승인하면 그 일의 시각이 답한 때가 되고, 합치거나 더 고치면 늦어진다.
 * 글마다 열린 일은 하나라, 답한 때부터의 일 가운데 가장 이른 것이 그 승인이다. 이미 치워진 일이면 없다
 */
export function writeSince(writes: readonly AppDocWrite[], path: string, answeredAt: string): AppDocWrite | undefined {
  const from = Date.parse(answeredAt) - 60_000
  return writes.filter((w) => !w.lock && w.files.includes(path) && !machine(w) && Date.parse(w.at) >= from).sort((a, b) => a.at.localeCompare(b.at))[0]
}
/** 그 글의 잠금을 바꾸는 일: 바뀐 목록을 이 컴퓨터가 받을 때까지 */
export const lockOn = (writes: readonly AppDocWrite[], path: string): AppDocWrite | undefined => writes.find((w) => w.lock?.paths.includes(path) && !(w.state === 'merged' && w.lock.landed))
/** 합친 잠긴 글: 알림 종의 소식 */
export const lockedMerged = (writes: readonly AppDocWrite[], now = Date.now()) => writes.filter((w) => w.state === 'merged' && w.locked && !w.lock && !machine(w) && now - Date.parse(w.at) < WEEK)
/** 그 글에 에이전트가 글로 답하는 일 가운데 가장 새것 */
export const checkOn = (checks: readonly AppDocCheck[], path: string, kind: AppDocCheck['kind']) => checks.filter((c) => c.path === path && c.kind === kind).sort((a, b) => b.at.localeCompare(a.at))[0]
/** 앱이 움직이는 것이 있으면 목록을 자주 다시 받는다 */
export const moving = (list: AppDocs | undefined): boolean => !!list && (list.writes.some((w) => w.state === 'opening' || w.state === 'waiting') || list.checks.some((c) => c.state === 'running' && c.kind !== 'compare' && c.kind !== 'done'))
