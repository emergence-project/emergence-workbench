/**
 * 처리 기록이 결과로 적는 PR (agentFeedbackTick.ts에서 나눔, 12/27 피드백 「처리 기록」).
 * 전에는 언제나 대화의 지금 PR이었다: 피드백을 고쳐 합친 대화가 상관없는 PR을 또 열면 그 번호가 처리의 결과로 적혔다
 */
import type { FeedbackListItem } from './feedback.js'
import type { Stored } from './agentChatsStored.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type PrState = Pick<Stored, 'pr' | 'merged' | 'lastMerged' | 'olderMerged'>

/**
 * 지금 PR을 앞 PR로 남긴다: 다시 맡거나 새 PR(next)을 올리기 앞에 부른다. 같은 PR에 다시 올린 것이면 그대로 둔다.
 * 번호가 바뀌었으면 합침을 아직 알아채지 못했어도(1분마다 본다) 남긴다: 잊으면 어느 PR의 결과인지 물을 수 없다
 */
export function keepPr(c: PrState, next?: number): void {
  if (!c.pr || c.pr.number === next) return
  if (c.lastMerged) c.olderMerged = [...(c.olderMerged ?? []), c.lastMerged]
  c.lastMerged = { pr: { ...c.pr }, sha: !c.merged || c.merged === 'merged' ? '' : c.merged }
}

/** 이 대화의 지금 PR(합쳤으면 그 커밋과), 없으면 다시 맡기 전에 합친 PR (12/25). merged = 합친 커밋 ('merged' = 커밋을 모름) */
export function currentPr(c: PrState): { number: number; merged?: string } | undefined {
  if (c.pr) return { number: c.pr.number, ...(c.merged && { merged: c.merged }) }
  return c.lastMerged && { number: c.lastMerged.pr.number, merged: c.lastMerged.sha || 'merged' }
}

/**
 * 「반영」이 결과로 적을 PR 번호. 이 대화의 PR이 없으면 undefined.
 * 답의 첫 줄이 밝힌 번호를 쓴다(「(#20)」 · 「#20」, 이 대화의 PR이거나 이 항목에 적혀 있던 번호만). 밝히지 않았으면 후보가 하나일 때만 그것이다.
 * 후보가 둘이면 짐작하지 않고 던진다 (12/27 독립 검토): 지금 PR로 짐작하면 상관없는 PR이, 적혀 있던 번호로 짐작하면 다시 고치기 전의 옛 PR이 적힌다
 */
export function resultNumber(c: PrState, status: FeedbackListItem['status'], note = ''): number | undefined {
  const now = currentPr(c)?.number
  if (now === undefined) return undefined
  const own = [...new Set([now, ...[...(c.olderMerged ?? []), ...(c.lastMerged ? [c.lastMerged] : [])].map((m) => m.pr.number).reverse()])]
  // 이 항목에 마지막으로 적힌 번호. 「확인 필요」 판은 번호가 없어 앞 판도 본다
  const last = [status?.commit, ...(status?.revised ?? []).map((r) => r.commit).reverse()].map((x) => Number(/^#(\d+)$/.exec(x ?? '')?.[1])).find(Boolean)
  const line = note.split('\n')[0]!, known = new Set(last ? [...own, last] : own)
  // 괄호 안의 번호가 앞선다: 「#10에 이어 수정 완료 (#20)」
  for (const form of [/\(#(\d+)\)/g, /#(\d+)/g]) {
    const said = new Set([...line.matchAll(form)].map((m) => Number(m[1])).filter((n) => known.has(n)))
    if (said.size === 1) return [...said][0]
  }
  const maybe = last ? [...new Set([last, now])] : own
  if (maybe.length === 1) return maybe[0]
  const list = maybe.map((n) => `#${n}`).join(' · ')
  throw new WorkbenchError(409, t(
    `어느 PR이 이 피드백을 고쳤는지 알 수 없어 아무것도 적지 않았습니다 (${list}). 답의 첫 줄에 고친 PR의 번호를 「수정 완료 (#번호)」로 밝혀 다시 보내세요. 이 피드백과 상관없는 PR의 번호는 적지 마세요`,
    `Which pull request fixed this feedback is not clear, so nothing was recorded (${list}). Name the one that fixed it in the first line of note, 「수정 완료 (#number)」, and send again. Do not name a pull request that has nothing to do with this feedback`))
}
